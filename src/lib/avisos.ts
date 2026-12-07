// Geracao e envio dos avisos do escritorio.
//
// Sao duas etapas separadas de proposito:
//
//   gerar  — decide QUEM recebe O QUE, e grava cada aviso como pendente;
//   enviar — pega os pendentes e entrega pelo canal.
//
// Separadas, a rotina pode rodar de novo sem duplicar (a chave de idempotencia
// resolve), e uma falha de SMTP nao faz o sistema esquecer que devia avisar.
import { quandoAvisarTarefa } from "./janela-de-avisos";
import { comEscritorio, prismaPlataforma, semEscritorio } from "./prisma";
import { enviarLote, SemRemetente, type Mensagem } from "./email";
import { registrarConsumo } from "./consumo";
import { moduloAtivo } from "./modulos";
import {
  enviarModelo,
  FalhaNoWhatsapp,
  paraE164BR,
  SemNumeroDeWhatsapp,
} from "./whatsapp";
import { limparParametro, MODELOS, modeloDoTipo } from "./modelos-whatsapp";
import { dataHoraBR, diaEmBrasilia } from "./datas";
import {
  MAIOR_ANTECEDENCIA_HORAS,
  MARCOS,
  TIPOS_COM_REGUA,
  marcoAgora,
  quandoComMarco,
  HORA_DO_AVISO_DO_FATAL,
  marcoDoFatal,
  type Marco,
} from "./regua-de-lembretes";
import { diasUteisAte } from "./prazos";
import { calendarioDoEscritorio } from "./prazos-do-escritorio";
import {
  assuntoDaDesignacao,
  assuntoDoAgendamento,
  corpoDaDesignacao,
  corpoDoAgendamento,
  assuntoDoLembrete,
  assuntoDoLembreteAoParticipante,
  assuntoDoResumo,
  corpoDoLembrete,
  corpoDoLembreteAoParticipante,
  corpoDoResumo,
} from "./textos-aviso";
import { paraAvisarNoCompromisso } from "./participantes-do-escritorio";
import { CompromissoNaoEncontrado } from "./agenda-do-escritorio";
import { type AvisoManual as Manual } from "./avisos-manuais";
import { dominioDaPlataforma } from "./dominio";
import { depoisDaFalha } from "./entrega-do-escritorio";
import { contasParaAvisar } from "./contas-do-escritorio";
import { fatosDoDia } from "./resumo-do-escritorio";
import {
  corpoDoResumo as corpoDoResumoDoDia,
  montarResumo,
} from "./resumo-do-dia";

const HORA = 60 * 60 * 1000;

/**
 * Antecedencia do lembrete de compromisso.
 *
 * Mantida por compatibilidade: a regua de verdade vive em
 * regua-de-lembretes.ts, com tres marcos (3 dias, 24 horas, 1 hora).
 */
export const ANTECEDENCIA_HORAS = 24;

/**
 * O pedaco do marco dentro da chave do aviso.
 *
 * O marco de 24 HORAS devolve string vazia DE PROPOSITO: e a chave que ja
 * existia antes da regua. Se ele ganhasse prefixo, todo compromisso ja avisado
 * ontem seria avisado de novo no primeiro dia depois do deploy — o cliente
 * receberia duas vezes, e ninguem ligaria uma coisa a outra.
 */
function pedacoDoMarco(marco: Marco): string {
  return marco.chave === "24h" ? "" : `${marco.chave}:`;
}

/** Tentativas de envio antes de o aviso parar em FALHOU. */
export const MAX_TENTATIVAS = 3;

export type ResultadoDaGeracao = {
  resumos: number;
  lembretes: number;
};

/** Quem recebe por WhatsApp: quis receber, tem telefone legivel, e o modulo esta contratado. */
function telefoneDoUsuario(
  usuario: { recebeWhatsapp: boolean; telefone: string | null },
  moduloLigado: boolean,
): string | null {
  if (!moduloLigado || !usuario.recebeWhatsapp) return null;
  return paraE164BR(usuario.telefone);
}

/** Dia em que o aviso foi gerado, para compor a chave: "2026-09-18". */
export function diaDaChave(data: Date): string {
  return data.toISOString().slice(0, 10);
}

export async function gerarAvisos(
  escritorioId: string,
  agora = new Date(),
): Promise<ResultadoDaGeracao> {
  const escritorio = await prismaPlataforma().escritorio.findUniqueOrThrow({
    where: { id: escritorioId },
    select: { nome: true, slug: true, telefoneAtendimento: true },
  });
  const dominio = dominioDaPlataforma();
  const endereco = `https://${escritorio.slug}.${dominio}`;

  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");

  // O telefone do escritorio entra em TODA mensagem: este numero notifica e
  // nao recebe. Sem telefone cadastrado, a frase diz para procurar o
  // escritorio — melhor que um travessao no meio de "ligue para —".
  const telefone = escritorio.telefoneAtendimento?.trim() || "o escritório";

  const resumos = await gerarResumos(
    escritorioId,
    escritorio.nome,
    telefone,
    endereco,
    agora,
    comWhatsapp,
  );
  const lembretes = await gerarLembretes(
    escritorioId,
    escritorio.nome,
    telefone,
    endereco,
    agora,
    comWhatsapp,
  );

  const lembretesDeTarefas = await gerarLembretesDeTarefas(escritorioId, agora);

  return { resumos, lembretes: lembretes + lembretesDeTarefas };
}

async function gerarResumos(
  escritorioId: string,
  nomeEscritorio: string,
  telefoneDoEscritorio: string,
  endereco: string,
  agora: Date,
  comWhatsapp: boolean,
): Promise<number> {
  const dia = diaDaChave(agora);

  const { publicacoes, usuarios } = await comEscritorio(
    escritorioId,
    async (db) => ({
      publicacoes: await db.publicacao.findMany({
        where: { lida: false, arquivada: false },
        orderBy: [{ urgente: "desc" }, { dataDisponibilizacao: "desc" }],
        take: 50,
      }),
      usuarios: await db.usuario.findMany({
        where: { ativo: true, recebeResumo: true },
      }),
    }),
  );

  // Sem publicacao nao lida, nao ha resumo. E-mail vazio todo dia treina a
  // equipe a ignorar o remetente — justamente o que nao se pode perder.
  if (publicacoes.length === 0 || usuarios.length === 0) return 0;

  const urgentes = publicacoes.filter((p) => p.urgente).length;
  const assunto = assuntoDoResumo(publicacoes.length, urgentes);
  const corpo = corpoDoResumo(nomeEscritorio, publicacoes, endereco);

  const modelo = modeloDoTipo("RESUMO_PUBLICACOES");

  let criados = 0;
  for (const usuario of usuarios) {
    const criado = await criarAviso(escritorioId, {
      usuarioId: usuario.id,
      canal: "EMAIL",
      tipo: "RESUMO_PUBLICACOES",
      chave: `resumo:${dia}:${usuario.id}`,
      destino: usuario.email,
      assunto,
      corpo,
    });
    if (criado) criados += 1;

    const telefone = telefoneDoUsuario(usuario, comWhatsapp);
    if (!telefone || !modelo) continue;

    const criadoZap = await criarAviso(escritorioId, {
      usuarioId: usuario.id,
      canal: "WHATSAPP",
      tipo: "RESUMO_PUBLICACOES",
      // Chave propria por canal: o mesmo aviso sai uma vez por caminho, e
      // ligar o WhatsApp hoje nao reenvia o e-mail de ontem.
      chave: `zap:resumo:${dia}:${usuario.id}`,
      destino: telefone,
      assunto,
      corpo,
      modelo: modelo.nome,
      parametros: [
        limparParametro(nomeEscritorio),
        String(publicacoes.length),
        String(urgentes),
        limparParametro(telefoneDoEscritorio),
      ],
    });
    if (criadoZap) criados += 1;
  }
  return criados;
}

async function gerarLembretes(
  escritorioId: string,
  nomeEscritorio: string,
  telefoneDoEscritorio: string,
  endereco: string,
  agora: Date,
  comWhatsapp: boolean,
): Promise<number> {
  const limite = new Date(agora.getTime() + MAIOR_ANTECEDENCIA_HORAS * HORA);

  const { compromissos, usuarios } = await comEscritorio(
    escritorioId,
    async (db) => ({
      compromissos: await db.compromisso.findMany({
        where: { concluido: false, inicio: { gte: agora, lte: limite } },
        include: { processo: { select: { numero: true } } },
        orderBy: { inicio: "asc" },
        take: 100,
      }),
      usuarios: await db.usuario.findMany({
        where: { ativo: true, recebeLembretes: true },
      }),
    }),
  );

  if (compromissos.length === 0 || usuarios.length === 0) return 0;

  const modelo = modeloDoTipo("LEMBRETE_COMPROMISSO");
  const quando = dataHoraBR;

  let criados = 0;
  for (const compromisso of compromissos) {
    // Um marco por rodada. A rotina roda de hora em hora e a chave guarda o
    // que ja saiu, entao quem esta a 50 horas recebe o de 3 dias hoje e o de
    // 24 horas amanha sem que isto aqui precise saber disso.
    const marco = marcoAgora(compromisso.tipo, compromisso.inicio, agora);
    if (!marco) continue;
    const m = pedacoDoMarco(marco);

    const dados = {
      titulo: compromisso.titulo,
      tipo: compromisso.tipo,
      inicio: compromisso.inicio,
      local: compromisso.local,
      numeroProcesso: compromisso.processo?.numero ?? null,
    };
    const assunto = `${assuntoDoLembrete(dados)} (${marco.rotulo})`;
    const corpo = corpoDoLembrete(nomeEscritorio, dados, endereco);

    for (const usuario of usuarios) {
      const criado = await criarAviso(escritorioId, {
        usuarioId: usuario.id,
        canal: "EMAIL",
        tipo: "LEMBRETE_COMPROMISSO",
        compromissoId: compromisso.id,
        // Um lembrete por marco, por compromisso e por pessoa, para sempre.
        chave: `lembrete:${m}${compromisso.id}:${usuario.id}`,
        destino: usuario.email,
        assunto,
        corpo,
      });
      if (criado) criados += 1;

      const telefone = telefoneDoUsuario(usuario, comWhatsapp);
      if (!telefone || !modelo) continue;

      const criadoZap = await criarAviso(escritorioId, {
        usuarioId: usuario.id,
        canal: "WHATSAPP",
        tipo: "LEMBRETE_COMPROMISSO",
        compromissoId: compromisso.id,
        chave: `zap:lembrete:${m}${compromisso.id}:${usuario.id}`,
        destino: telefone,
        assunto,
        corpo,
        modelo: modelo.nome,
        parametros: [
          limparParametro(nomeEscritorio),
          limparParametro(dados.titulo),
          limparParametro(quandoComMarco(quando.format(dados.inicio), marco)),
          limparParametro(
            dados.local ??
              (dados.numeroProcesso
                ? `Processo ${dados.numeroProcesso}`
                : null),
          ),
          limparParametro(telefoneDoEscritorio),
        ],
      });
      if (criadoZap) criados += 1;
    }

    // ----- quem vai ao compromisso e nao trabalha no escritorio -----
    //
    // Texto proprio: quem recebe precisa saber ONDE e QUANDO estar, nao como o
    // escritorio chamou aquilo internamente. E a chave leva o id do
    // participante, nao o do usuario: um compromisso tem varios, e cada um
    // recebe o seu.
    const { avisar } = await paraAvisarNoCompromisso(escritorioId, compromisso.id);
    for (const pessoa of avisar) {
      const assuntoDele = `${assuntoDoLembreteAoParticipante(nomeEscritorio, dados)} (${marco.rotulo})`;
      const corpoDele = corpoDoLembreteAoParticipante(
        nomeEscritorio,
        pessoa.nome,
        dados,
      );

      if (pessoa.email) {
        const criadoEmail = await criarAviso(escritorioId, {
          usuarioId: null,
          participanteId: pessoa.participanteId,
          canal: "EMAIL",
          tipo: "LEMBRETE_AO_PARTICIPANTE",
          compromissoId: compromisso.id,
          chave: `participante:${m}${compromisso.id}:${pessoa.participanteId}`,
          destino: pessoa.email,
          assunto: assuntoDele,
          corpo: corpoDele,
        });
        if (criadoEmail) criados += 1;
      }

      const modeloDele = modeloDoTipo("LEMBRETE_AO_PARTICIPANTE");
      if (!pessoa.telefone || !comWhatsapp || !modeloDele) continue;

      const criadoZapDele = await criarAviso(escritorioId, {
        usuarioId: null,
        participanteId: pessoa.participanteId,
        canal: "WHATSAPP",
        tipo: "LEMBRETE_AO_PARTICIPANTE",
        compromissoId: compromisso.id,
        chave: `zap:participante:${m}${compromisso.id}:${pessoa.participanteId}`,
        destino: pessoa.telefone,
        assunto: assuntoDele,
        corpo: corpoDele,
        modelo: modeloDele.nome,
        parametros: [
          limparParametro(pessoa.nome),
          limparParametro(nomeEscritorio),
          limparParametro(dados.titulo),
          limparParametro(quandoComMarco(quando.format(dados.inicio), marco)),
          limparParametro(
            dados.local ??
              (dados.numeroProcesso ? `Processo ${dados.numeroProcesso}` : null),
          ),
          limparParametro(telefoneDoEscritorio),
        ],
      });
      if (criadoZapDele) criados += 1;
    }
  }
  return criados;
}

/**
 * O resumo do dia, para quem recebe lembretes.
 *
 * DIA SEM NADA NAO GERA MENSAGEM — ver resumo-do-dia.ts. Esta e a regra que
 * mantem o resumo util: um e-mail que chega todo dia dizendo "nada para hoje"
 * ensina a pessoa a ignorar o resumo, e no dia do prazo vencendo ela nao le.
 *
 * Vai para todo mundo que quis receber, nao so para advogado: prazo sem
 * responsavel marcado nao pode virar problema de ninguem.
 */
export async function gerarResumoDoDia(
  escritorioId: string,
  agora = new Date(),
): Promise<number> {
  const escritorio = await prismaPlataforma().escritorio.findUniqueOrThrow({
    where: { id: escritorioId },
    select: { nome: true, slug: true, telefoneAtendimento: true },
  });
  const endereco = `https://${escritorio.slug}.${dominioDaPlataforma()}`;

  const fatos = await fatosDoDia(escritorioId, agora);
  const resumo = montarResumo(fatos, escritorio.nome);
  if (resumo.vazio) return 0;

  const corpo = corpoDoResumoDoDia(fatos, escritorio.nome, endereco);
  const dia = diaDaChave(agora);
  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");
  const modelo = modeloDoTipo("RESUMO_DO_DIA");

  const usuarios = await comEscritorio(escritorioId, (db) =>
    db.usuario.findMany({ where: { ativo: true, recebeLembretes: true } }),
  );

  let criados = 0;
  for (const usuario of usuarios) {
    const criado = await criarAviso(escritorioId, {
      usuarioId: usuario.id,
      canal: "EMAIL",
      tipo: "RESUMO_DO_DIA",
      chave: `dia:${dia}:${usuario.id}`,
      destino: usuario.email,
      assunto: resumo.assunto,
      corpo,
    });
    if (criado) criados += 1;

    const telefone = telefoneDoUsuario(usuario, comWhatsapp);
    if (!telefone || !modelo) continue;

    const criadoZap = await criarAviso(escritorioId, {
      usuarioId: usuario.id,
      canal: "WHATSAPP",
      tipo: "RESUMO_DO_DIA",
      // Chave propria por canal: ligar o WhatsApp hoje nao reenvia o e-mail
      // de ontem.
      chave: `zap:dia:${dia}:${usuario.id}`,
      destino: telefone,
      assunto: resumo.assunto,
      // No WhatsApp vai a linha, nao o corpo: o corpo e HTML.
      corpo: resumo.linha,
      modelo: modelo.nome,
      parametros: [
        limparParametro(escritorio.nome),
        limparParametro(resumo.linha),
        limparParametro(escritorio.telefoneAtendimento?.trim() || "o escritório"),
      ],
    });
    if (criadoZap) criados += 1;
  }

  return criados;
}

/**
 * Avisos de vencimento: contas a pagar e recebimentos previstos.
 *
 * Para o ADMIN, e a conta a pagar tambem para quem tem a area DESPESAS (quem
 * paga as contas). O financeiro do escritorio e fechado por papel e por senha
 * de administracao; mandar "conta a pagar de R$ 8.000 vence amanha" por
 * e-mail para todo mundo abriria por fora exatamente o que a tela fecha por
 * dentro.
 *
 * Usa a mesma chave de "recebe lembretes" dos compromissos, de proposito: um
 * segundo interruptor so para dinheiro seria mais um lugar para alguem
 * esquecer de ligar.
 */
export async function gerarAvisosFinanceiros(
  escritorioId: string,
  agora = new Date(),
): Promise<number> {
  const [contas, administradores, pagadores, escritorio] = await Promise.all([
    contasParaAvisar(escritorioId, agora),
    comEscritorio(escritorioId, (db) =>
      db.usuario.findMany({
        where: { ativo: true, papel: "ADMIN", recebeLembretes: true },
        select: { id: true, email: true },
      }),
    ),
    // Quem paga as contas do escritorio (area DESPESAS liberada a mao) recebe
    // o aviso da CONTA A PAGAR, que e o trabalho dele e ja aparece na tela
    // dele. O que o escritorio tem a RECEBER continua so com o administrador.
    comEscritorio(escritorioId, (db) =>
      db.usuario.findMany({
        where: { ativo: true, papel: { not: "ADMIN" }, recebeLembretes: true, permissoesDeArea: { some: { area: "DESPESAS", permitido: true } } },
        select: { id: true, email: true },
      }),
    ),
    prismaPlataforma().escritorio.findUniqueOrThrow({
      where: { id: escritorioId },
      select: { slug: true },
    }),
  ]);
  if (contas.length === 0 || administradores.length === 0) return 0;
  const endereco = `https://${escritorio.slug}.${dominioDaPlataforma()}`;

  let criados = 0;
  for (const conta of contas) {
    const destinatarios = conta.tipo.startsWith("CONTA_") ? [...administradores, ...pagadores] : administradores;
    for (const admin of destinatarios) {
      const criado = await criarAviso(escritorioId, {
        usuarioId: admin.id,
        canal: "EMAIL",
        tipo: conta.tipo,
        chave: `${conta.chave}:${admin.id}`,
        destino: admin.email,
        assunto: conta.titulo,
        corpo: `${conta.corpo}\n\nAbra em ${endereco}${conta.rota}`,
      });
      if (criado) criados += 1;
    }
  }
  return criados;
}

type NovoAviso = {
  /** Nulo quando o aviso vai para alguem de fora: cliente, testemunha. */
  usuarioId: string | null;
  canal: "EMAIL" | "WHATSAPP";
  tipo: string;
  chave: string;
  destino: string;
  assunto: string;
  corpo: string;
  modelo?: string;
  parametros?: string[];
  /** O compromisso que gerou o aviso — e a prova de que a pessoa foi avisada. */
  compromissoId?: string;
  /** De quem e o contato: o reenvio usa o contato ATUAL do cadastro. */
  participanteId?: string;
  /** Quem do escritorio disparou: recebe o alerta se nao chegar. */
  enviadoPorId?: string | null;
  /** So sai a partir daqui. Ausente = na hora. */
  liberarEm?: Date | null;
};

/** Devolve false quando o aviso ja existia — e o que torna a rotina repetivel. */
async function criarAviso(
  escritorioId: string,
  aviso: NovoAviso,
): Promise<boolean> {
  return comEscritorio(escritorioId, async (db) => {
    const existente = await db.aviso.findFirst({
      where: { chave: aviso.chave },
      select: { id: true },
    });
    if (existente) return false;

    // Quem respondeu "parar" no WhatsApp nao recebe mais por WhatsApp — e a
    // conferencia e AQUI, na geracao, e nao na hora de enviar: um aviso
    // pendente que nunca sai ficaria para sempre na fila, somando tentativa.
    // O e-mail continua: o pedido foi sobre o WhatsApp.
    if (aviso.canal === "WHATSAPP") {
      // A Meta recusa (#132000) modelo com numero de parametros diferente do
      // aprovado — e a recusa so aparece depois, como mensagem nao entregue.
      // Aqui o erro e do codigo, nao do destinatario: nao entra na fila.
      const esperado = Object.values(MODELOS).find((m) => m.nome === aviso.modelo)?.parametros.length;
      const enviados = Array.isArray(aviso.parametros) ? aviso.parametros.length : 0;
      if (esperado !== undefined && esperado !== enviados) {
        console.error(
          `aviso ${aviso.tipo}: modelo ${aviso.modelo} espera ${esperado} parametro(s), vieram ${enviados}. Não enviado.`,
        );
        return false;
      }
      const bloqueado = await db.bloqueioDeWhatsapp.findFirst({
        where: { telefone: aviso.destino },
        select: { id: true },
      });
      if (bloqueado) return false;
    }

    await db.aviso.create({
      data: semEscritorio({
        ...aviso,
        parametros: aviso.parametros ?? undefined,
      }),
    });
    return true;
  });
}

export type ResultadoDoEnvio = {
  enviados: number;
  falhas: number;
  semRemetente: boolean;
};

export async function enviarAvisosPendentes(
  escritorioId: string,
): Promise<ResultadoDoEnvio> {
  const pendentes = await comEscritorio(escritorioId, (db) =>
    db.aviso.findMany({
      where: {
        estado: "PENDENTE",
        canal: "EMAIL",
        tentativas: { lt: MAX_TENTATIVAS },
        OR: [{ liberarEm: null }, { liberarEm: { lte: new Date() } }],
      },
      orderBy: { criadoEm: "asc" },
      take: 200,
    }),
  );
  if (pendentes.length === 0)
    return { enviados: 0, falhas: 0, semRemetente: false };

  const mensagens: Mensagem[] = pendentes.map((aviso) => ({
    para: aviso.destino,
    assunto: aviso.assunto,
    texto: aviso.corpo,
  }));

  let resultado: Awaited<ReturnType<typeof enviarLote>>;
  try {
    resultado = await enviarLote(escritorioId, mensagens);
  } catch (erro) {
    if (erro instanceof SemRemetente) {
      // Nao e falha do aviso: e configuracao que falta. Os avisos ficam
      // pendentes e saem no dia em que o escritorio conectar o e-mail.
      return { enviados: 0, falhas: 0, semRemetente: true };
    }
    throw erro;
  }

  const falhou = new Map(resultado.falhas.map((f) => [f.para, f.motivo]));
  const falharam: string[] = [];

  await comEscritorio(escritorioId, async (db) => {
    for (const aviso of pendentes) {
      const motivo = falhou.get(aviso.destino);
      if (!motivo) {
        await db.aviso.update({
          where: { id: aviso.id },
          data: { estado: "ENVIADO", enviadoEm: new Date(), erro: null },
        });
        continue;
      }
      const tentativas = aviso.tentativas + 1;
      const esgotou = tentativas >= MAX_TENTATIVAS;
      await db.aviso.update({
        where: { id: aviso.id },
        data: {
          tentativas,
          erro: motivo.slice(0, 500),
          // Esgotadas as tentativas, para de tentar — mas a linha fica, para
          // o escritorio ver que aquele aviso nunca chegou.
          estado: esgotou ? "FALHOU" : "PENDENTE",
          falhouEm: esgotou ? new Date() : null,
        },
      });
      if (esgotou) falharam.push(aviso.id);
    }
  });
  // Fora da transacao: o alerta abre a sua.
  for (const id of falharam) await depoisDaFalha(escritorioId, id);

  if (resultado.enviadas > 0) {
    await registrarConsumo(escritorioId, "EMAIL_ENVIADO", resultado.enviadas);
  }

  return {
    enviados: resultado.enviadas,
    falhas: resultado.falhas.length,
    semRemetente: false,
  };
}

export type ResultadoDoEnvioNoWhatsapp = {
  enviados: number;
  falhas: number;
  semNumero: boolean;
};

/**
 * Entrega os avisos pendentes do canal WhatsApp.
 *
 * Um por vez, de proposito: a Cloud API e uma mensagem por chamada, e o que
 * importa aqui e que a falha de um numero nao contamine os outros. Erro que a
 * Meta ja disse ser definitivo (modelo que nao existe, numero que nao tem
 * WhatsApp) para na hora em FALHOU — insistir tres vezes no mesmo "nao" so
 * atrasa os que dariam certo e gasta a nota de qualidade do numero.
 */
export async function enviarAvisosNoWhatsapp(
  escritorioId: string,
): Promise<ResultadoDoEnvioNoWhatsapp> {
  const pendentes = await comEscritorio(escritorioId, (db) =>
    db.aviso.findMany({
      where: {
        estado: "PENDENTE",
        canal: "WHATSAPP",
        tentativas: { lt: MAX_TENTATIVAS },
        OR: [{ liberarEm: null }, { liberarEm: { lte: new Date() } }],
      },
      orderBy: { criadoEm: "asc" },
      take: 200,
    }),
  );
  if (pendentes.length === 0)
    return { enviados: 0, falhas: 0, semNumero: false };

  let enviados = 0;
  let falhas = 0;

  for (const aviso of pendentes) {
    const parametros = Array.isArray(aviso.parametros)
      ? (aviso.parametros as unknown[]).map((p) => String(p))
      : [];

    if (!aviso.modelo || parametros.length === 0) {
      // Aviso de WhatsApp sem modelo nao tem como sair: marca e segue.
      await marcarFalha(
        escritorioId,
        aviso.id,
        MAX_TENTATIVAS,
        "Aviso sem modelo aprovado.",
      );
      falhas += 1;
      continue;
    }

    try {
      const { idNaMeta } = await enviarModelo({
        para: aviso.destino,
        modelo: aviso.modelo,
        parametros,
      });
      // O id da Meta e o que liga o retorno de entrega (entregue, lida,
      // falhou) a este aviso — ver entrega-do-escritorio.ts.
      await marcarEnviado(escritorioId, aviso.id, idNaMeta);
      enviados += 1;
    } catch (erro) {
      if (erro instanceof SemNumeroDeWhatsapp) {
        // Configuracao que falta, nao falha do aviso: os pendentes ficam de pe
        // e saem no dia em que a PLATAFORMA configurar o numero. Nao e algo
        // que o escritorio resolva — o numero e um so, e e nosso.
        return { enviados, falhas, semNumero: true };
      }
      if (!(erro instanceof FalhaNoWhatsapp)) throw erro;

      const tentativas = erro.definitivo
        ? MAX_TENTATIVAS
        : aviso.tentativas + 1;
      await marcarFalha(escritorioId, aviso.id, tentativas, erro.message, erro.codigo);
      falhas += 1;
    }
  }

  if (enviados > 0)
    await registrarConsumo(escritorioId, "WHATSAPP_MSG", enviados);
  return { enviados, falhas, semNumero: false };
}

/**
 * ENVIADO, com o id da Meta. O id nunca pode impedir a marcacao: a mensagem
 * JA saiu, e um aviso que ficasse PENDENTE sairia de novo na proxima rodada.
 * Id repetido (nao deveria acontecer) fica de fora, e so o retorno de
 * entrega daquele aviso se perde.
 */
async function marcarEnviado(escritorioId: string, id: string, idNaMeta: string): Promise<void> {
  const base = { estado: "ENVIADO", enviadoEm: new Date(), erro: null, erroCodigo: null };
  try {
    await comEscritorio(escritorioId, (db) => db.aviso.update({ where: { id }, data: { ...base, idNaMeta } }));
  } catch (erro) {
    if ((erro as { code?: string }).code !== "P2002") throw erro;
    console.error(`aviso ${id}: id da Meta repetido (${idNaMeta}); gravado sem ele.`);
    await comEscritorio(escritorioId, (db) => db.aviso.update({ where: { id }, data: base }));
  }
}

async function marcarFalha(
  escritorioId: string,
  id: string,
  tentativas: number,
  motivo: string,
  codigo: number | null = null,
): Promise<void> {
  const falhou = tentativas >= MAX_TENTATIVAS;
  await comEscritorio(escritorioId, (db) =>
    db.aviso.update({
      where: { id },
      data: {
        tentativas,
        erro: motivo.slice(0, 500),
        erroCodigo: codigo,
        estado: falhou ? "FALHOU" : "PENDENTE",
        falhouEm: falhou ? new Date() : null,
      },
    }),
  );
  // Falhou de vez: reenvio automatico ou alerta para a equipe.
  if (falhou) await depoisDaFalha(escritorioId, id);
}

// ---------------------------------------------------------------------------
// Avisos que saem NA HORA, e nao pela regua
// ---------------------------------------------------------------------------
//
// A regua avisa do que vai acontecer. Estes dois avisam do que ACABOU de
// acontecer: uma tarefa ficou com alguem, um compromisso foi marcado. Quem
// precisa saber precisa saber agora — nao na proxima rodada da fila.
//
// Sao gravados como qualquer outro aviso, com chave de idempotencia, e saem
// pelo mesmo caminho. Quem chama enfileira um LEMBRAR logo em seguida, e o
// trabalhador entrega em segundos.

/** Dados do compromisso como os textos e os modelos esperam. */
async function paraOTexto(escritorioId: string, compromissoId: string) {
  const c = await comEscritorio(escritorioId, (db) =>
    db.compromisso.findFirst({
      where: { id: compromissoId },
      include: {
        processo: { select: { numero: true } },
        cliente: { select: { nome: true } },
      },
    }),
  );
  if (!c) return null;
  return {
    compromisso: c,
    dados: {
      titulo: c.titulo,
      tipo: c.tipo,
      inicio: c.inicio,
      local: c.local,
      numeroProcesso: c.processo?.numero ?? null,
    },
  };
}

async function daBanca(escritorioId: string) {
  const e = await prismaPlataforma().escritorio.findUniqueOrThrow({
    where: { id: escritorioId },
    select: { nome: true, slug: true, telefoneAtendimento: true },
  });
  return {
    nome: e.nome,
    telefone: e.telefoneAtendimento?.trim() || "o escritório",
    endereco: `https://${e.slug}.${dominioDaPlataforma()}`,
  };
}

/**
 * Avisa quem ficou com a tarefa.
 *
 * So a pessoa designada. Mandar para o escritorio inteiro faria cada um achar
 * que e do outro — que e exatamente o problema que ter responsavel resolve.
 */
export async function avisarDesignacao(
  escritorioId: string,
  compromissoId: string,
  designadoPor: string | null = null,
): Promise<number> {
  const achado = await paraOTexto(escritorioId, compromissoId);
  if (!achado?.compromisso.responsavelId) return 0;

  const responsavel = await comEscritorio(escritorioId, (db) =>
    db.usuario.findFirst({
      where: { id: achado.compromisso.responsavelId!, ativo: true },
      select: { id: true, nome: true, email: true, telefone: true, recebeWhatsapp: true },
    }),
  );
  if (!responsavel) return 0;

  // Quem designou para si mesmo nao precisa de aviso: acabou de digitar.
  if (designadoPor && designadoPor === responsavel.id) return 0;

  const quemDesignou = designadoPor
    ? ((
        await comEscritorio(escritorioId, (db) =>
          db.usuario.findFirst({ where: { id: designadoPor }, select: { nome: true } }),
        )
      )?.nome ?? null)
    : null;

  const banca = await daBanca(escritorioId);
  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");
  const { dados } = achado;
  // A chave leva o responsavel: redesignar para outra pessoa avisa a nova, e
  // devolver para a primeira nao a avisa de novo.
  const chave = `designado:${compromissoId}:${responsavel.id}`;
  let criados = 0;

  if (
    await criarAviso(escritorioId, {
      usuarioId: responsavel.id,
      canal: "EMAIL",
      tipo: "TAREFA_DESIGNADA",
      compromissoId,
      chave,
      destino: responsavel.email,
      assunto: assuntoDaDesignacao(dados),
      corpo: corpoDaDesignacao(banca.nome, quemDesignou, dados, banca.endereco),
    })
  ) {
    criados += 1;
  }

  const modelo = modeloDoTipo("TAREFA_DESIGNADA");
  const telefone = telefoneDoUsuario(responsavel, comWhatsapp);
  if (telefone && modelo) {
    const criadoZap = await criarAviso(escritorioId, {
      usuarioId: responsavel.id,
      canal: "WHATSAPP",
      tipo: "TAREFA_DESIGNADA",
      compromissoId,
      chave: `zap:${chave}`,
      destino: telefone,
      assunto: assuntoDaDesignacao(dados),
      corpo: corpoDaDesignacao(banca.nome, quemDesignou, dados, banca.endereco),
      modelo: modelo.nome,
      parametros: [
        limparParametro(banca.nome),
        limparParametro(dados.titulo),
        limparParametro(dataHoraBR.format(dados.inicio)),
        limparParametro(
          achado.compromisso.cliente?.nome ??
            (dados.numeroProcesso ? `Processo ${dados.numeroProcesso}` : null),
        ),
        limparParametro(banca.telefone),
      ],
    });
    if (criadoZap) criados += 1;
  }

  return criados;
}

/**
 * Avisa quem vai comparecer de que o compromisso foi marcado.
 *
 * E a PRIMEIRA noticia, nao o lembrete — por isso sai na hora de marcar, e
 * nao tres dias antes. Quem e marcado para uma audiencia daqui a dois meses
 * precisa saber hoje, nao daqui a oito semanas.
 */
export async function avisarAgendamento(
  escritorioId: string,
  compromissoId: string,
  enviadoPorId: string | null = null,
): Promise<number> {
  const achado = await paraOTexto(escritorioId, compromissoId);
  if (!achado) return 0;
  // So encontro: tarefa e prazo sao trabalho do escritorio, e quem esta de
  // fora nao tem o que fazer com esse aviso.
  if (!TIPOS_COM_REGUA.has(achado.compromisso.tipo)) return 0;

  const banca = await daBanca(escritorioId);
  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");
  const modelo = modeloDoTipo("COMPROMISSO_MARCADO");
  const { dados } = achado;

  const { avisar } = await paraAvisarNoCompromisso(escritorioId, compromissoId);
  let criados = 0;

  for (const pessoa of avisar) {
    const chave = `marcado:${compromissoId}:${pessoa.participanteId}`;
    const assunto = assuntoDoAgendamento(banca.nome, dados);
    const corpo = corpoDoAgendamento(banca.nome, pessoa.nome, dados);

    if (pessoa.email) {
      if (
        await criarAviso(escritorioId, {
          usuarioId: null,
          participanteId: pessoa.participanteId,
          enviadoPorId,
          canal: "EMAIL",
          tipo: "COMPROMISSO_MARCADO",
          compromissoId,
          chave,
          destino: pessoa.email,
          assunto,
          corpo,
        })
      ) {
        criados += 1;
      }
    }

    if (!pessoa.telefone || !comWhatsapp || !modelo) continue;
    const criadoZap = await criarAviso(escritorioId, {
      usuarioId: null,
      participanteId: pessoa.participanteId,
      enviadoPorId,
      canal: "WHATSAPP",
      tipo: "COMPROMISSO_MARCADO",
      compromissoId,
      chave: `zap:${chave}`,
      destino: pessoa.telefone,
      assunto,
      corpo,
      modelo: modelo.nome,
      parametros: [
        limparParametro(pessoa.nome),
        limparParametro(banca.nome),
        limparParametro(dados.titulo),
        limparParametro(dataHoraBR.format(dados.inicio)),
        limparParametro(
          dados.local ??
            (dados.numeroProcesso ? `Processo ${dados.numeroProcesso}` : null),
        ),
        limparParametro(banca.telefone),
      ],
    });
    if (criadoZap) criados += 1;
  }

  return criados;
}

export { AVISOS_MANUAIS, ROTULO_DO_AVISO_MANUAL, type AvisoManual } from "./avisos-manuais";

export type ResultadoDoAvisoManual = {
  /** Quantos avisos foram gravados para sair. */
  criados: number;
  /** Quem nao tem telefone nem e-mail. */
  semContato: string[];
  /** Quem so tem telefone, num escritorio sem WhatsApp. */
  soPorWhatsappDesligado: string[];
  /** Cliente com o envio automatico desligado no cadastro. */
  envioDesligado: string[];
};

/**
 * Manda AGORA, a pedido de alguem do escritorio, o aviso que a regua mandaria
 * sozinha — a confirmacao ou um dos lembretes — para todos os participantes.
 *
 * A chave leva a hora do pedido: cada clique e um envio novo, de proposito.
 * Quem clica em "Avisar" quer que a pessoa receba de novo, nao que o sistema
 * responda "ja foi". E cada envio fica na auditoria como mais um aviso.
 *
 * Grava e deixa para o trabalhador entregar (LEMBRAR na fila), como os
 * outros: a tela nao espera a Meta nem o SMTP.
 */
export async function avisarAgora(
  escritorioId: string,
  compromissoId: string,
  qual: Manual,
  enviadoPorId: string | null = null,
): Promise<ResultadoDoAvisoManual> {
  const achado = await paraOTexto(escritorioId, compromissoId);
  if (!achado) throw new CompromissoNaoEncontrado();

  const banca = await daBanca(escritorioId);
  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");
  const { dados } = achado;
  const { avisar, semContato, soPorWhatsappDesligado, envioDesligado } =
    await paraAvisarNoCompromisso(escritorioId, compromissoId);

  const marco = MARCOS.find((m) => m.chave === (qual === "LEMBRETE_1H" ? "1h" : "24h"))!;
  const carimbo = Date.now();
  let criados = 0;

  for (const pessoa of avisar) {
    const base = `manual:${qual}:${carimbo}:${compromissoId}:${pessoa.participanteId}`;
    const texto =
      qual === "AGENDADO"
        ? {
            tipo: "COMPROMISSO_MARCADO",
            assunto: assuntoDoAgendamento(banca.nome, dados),
            corpo: corpoDoAgendamento(banca.nome, pessoa.nome, dados),
            modelo: modeloDoTipo("COMPROMISSO_MARCADO"),
            parametros: [
              limparParametro(pessoa.nome),
              limparParametro(banca.nome),
              limparParametro(dados.titulo),
              limparParametro(dataHoraBR.format(dados.inicio)),
              limparParametro(
                dados.local ??
                  (dados.numeroProcesso ? `Processo ${dados.numeroProcesso}` : null),
              ),
              limparParametro(banca.telefone),
            ],
          }
        : {
            tipo: "LEMBRETE_AO_PARTICIPANTE",
            assunto: `${assuntoDoLembreteAoParticipante(banca.nome, dados)} (${marco.rotulo})`,
            corpo: corpoDoLembreteAoParticipante(banca.nome, pessoa.nome, dados),
            modelo: modeloDoTipo("LEMBRETE_AO_PARTICIPANTE"),
            parametros: [
              limparParametro(pessoa.nome),
              limparParametro(banca.nome),
              limparParametro(dados.titulo),
              limparParametro(quandoComMarco(dataHoraBR.format(dados.inicio), marco)),
              limparParametro(
                dados.local ??
                  (dados.numeroProcesso ? `Processo ${dados.numeroProcesso}` : null),
              ),
              limparParametro(banca.telefone),
            ],
          };

    if (pessoa.email) {
      if (
        await criarAviso(escritorioId, {
          usuarioId: null,
          participanteId: pessoa.participanteId,
          enviadoPorId,
          canal: "EMAIL",
          tipo: texto.tipo,
          compromissoId,
          chave: base,
          destino: pessoa.email,
          assunto: texto.assunto,
          corpo: texto.corpo,
        })
      ) {
        criados += 1;
      }
    }

    if (!pessoa.telefone || !comWhatsapp || !texto.modelo) continue;
    if (
      await criarAviso(escritorioId, {
        usuarioId: null,
        participanteId: pessoa.participanteId,
        enviadoPorId,
        canal: "WHATSAPP",
        tipo: texto.tipo,
        compromissoId,
        chave: `zap:${base}`,
        destino: pessoa.telefone,
        assunto: texto.assunto,
        corpo: texto.corpo,
        modelo: texto.modelo.nome,
        parametros: texto.parametros,
      })
    ) {
      criados += 1;
    }
  }

  return { criados, semContato, soPorWhatsappDesligado, envioDesligado };
}

// ---------------------------------------------------------------------------
// Tarefas: o aviso de que ficou com voce, e o lembrete antes da entrega
// ---------------------------------------------------------------------------
//
// Tarefa e trabalho de UMA pessoa — o responsavel. Por isso os dois avisos
// vao so para ele, por e-mail e, se ele recebe, por WhatsApp. Os modelos sao
// os que ja estao aprovados: birdjud_tarefa_designada e
// birdjud_lembrete_compromisso (que diz "lembrete de {{2}} em {{3}}").

const dataBR = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });

type TarefaNoAviso = {
  id: string;
  titulo: string;
  vencimento: Date;
  prazoFatal: Date | null;
  numeroProcesso: string | null;
  cliente: { nome: string } | null;
};

function sobreATarefa(t: TarefaNoAviso): string {
  return [
    t.cliente?.nome ?? null,
    t.numeroProcesso ? `Processo ${t.numeroProcesso}` : null,
    t.prazoFatal ? `prazo fatal ${dataBR.format(t.prazoFatal)}` : null,
  ]
    .filter(Boolean)
    .join(" - ") || "sem processo";
}

/** Avisa o responsavel de que a tarefa ficou com ele. Quem designou para si nao recebe. */
export async function avisarTarefaDesignada(
  escritorioId: string,
  tarefaId: string,
  designadoPor: string | null,
  agora = new Date(),
): Promise<number> {
  const t = await comEscritorio(escritorioId, (db) =>
    db.tarefa.findFirst({
      where: { id: tarefaId },
      include: {
        cliente: { select: { nome: true } },
        responsavel: { select: { id: true, nome: true, email: true, telefone: true, recebeWhatsapp: true, ativo: true } },
      },
    }),
  );
  if (!t || t.meta || !t.responsavel.ativo) return 0;
  if (designadoPor && designadoPor === t.responsavelId) return 0;

  const banca = await daBanca(escritorioId);
  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");
  const quando = dataHoraBR.format(t.vencimento);
  const sobre = sobreATarefa(t);
  const assunto = `Tarefa para você: ${t.titulo}`;
  const corpo = [
    `No escritório ${banca.nome}, a tarefa "${t.titulo}" ficou com você.`,
    `Entrega: ${quando}.`,
    t.prazoFatal ? `Prazo fatal: ${dataBR.format(t.prazoFatal)}.` : null,
    `Sobre: ${sobre}.`,
    "",
    `Abra em ${banca.endereco}/tarefas`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  // A chave leva o responsavel: passar para outra pessoa avisa a nova.
  const chave = `tarefa-designada:${t.id}:${t.responsavelId}`;
  // Duas entregas por dia (12h e 18h), salvo urgencia: ver janela-de-avisos.ts.
  const liberarEm = quandoAvisarTarefa(t, agora);
  let criados = 0;

  if (
    await criarAviso(escritorioId, {
      usuarioId: t.responsavelId,
      canal: "EMAIL",
      tipo: "TAREFA_DESIGNADA",
      chave,
      destino: t.responsavel.email,
      assunto,
      corpo,
      enviadoPorId: designadoPor,
        liberarEm,
    })
  ) {
    criados += 1;
  }

  const modelo = modeloDoTipo("TAREFA_DESIGNADA");
  const telefone = telefoneDoUsuario(t.responsavel, comWhatsapp);
  if (telefone && modelo) {
    if (
      await criarAviso(escritorioId, {
        usuarioId: t.responsavelId,
        canal: "WHATSAPP",
        tipo: "TAREFA_DESIGNADA",
        chave: `zap:${chave}`,
        destino: telefone,
        assunto,
        corpo,
        enviadoPorId: designadoPor,
        liberarEm,
        modelo: modelo.nome,
        parametros: [
          limparParametro(banca.nome),
          limparParametro(t.titulo),
          limparParametro(quando),
          limparParametro(sobre),
          limparParametro(banca.telefone),
        ],
      })
    ) {
      criados += 1;
    }
  }
  return criados;
}

/**
 * Mudou a prioridade ou a entrega da tarefa: o aviso que ainda nao saiu e
 * remarcado. Sem isso, quem cria como MEDIA as 13h e corrige para URGENTE
 * com entrega hoje ficava com o aviso parado ate as 18h. Devolve quantos
 * avisos ficaram liberados para sair agora.
 */
export async function remarcarAvisoDaTarefa(escritorioId: string, tarefaId: string, agora = new Date()): Promise<number> {
  return comEscritorio(escritorioId, async (db) => {
    const t = await db.tarefa.findFirst({ where: { id: tarefaId }, select: { prioridade: true, vencimento: true } });
    if (!t) return 0;
    const pendentes = await db.aviso.findMany({
      where: {
        estado: "PENDENTE",
        tipo: "TAREFA_DESIGNADA",
        liberarEm: { not: null },
        OR: [{ chave: { startsWith: `tarefa-designada:${tarefaId}:` } }, { chave: { startsWith: `zap:tarefa-designada:${tarefaId}:` } }],
      },
      select: { id: true },
    });
    if (!pendentes.length) return 0;
    const liberarEm = quandoAvisarTarefa(t, agora);
    await db.aviso.updateMany({ where: { id: { in: pendentes.map((p) => p.id) } }, data: { liberarEm } });
    return liberarEm === null ? pendentes.length : 0;
  });
}

const ANTECEDENCIA_DA_TAREFA_HORAS = 24;

/**
 * Ate onde a busca olha para o fatal. Quatro dias uteis podem atravessar o
 * recesso de 20/12 a 20/01 (CPC 220) — um mes sem dia util —, por isso a
 * janela e larga e quem decide e a conta em dias uteis, nao a janela.
 */
const JANELA_DO_FATAL_DIAS = 45;

function horaEmBrasilia(agora: Date): number {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(agora),
  );
}

/**
 * Lembrete ao responsavel 24 horas antes da ENTREGA e, separado, a regua do
 * PRAZO FATAL: quatro dias uteis antes, no dia util anterior e no proprio dia
 * (marcoDoFatal). A chave leva a data e o marco: mudar a data rearma os
 * lembretes, e o mesmo marco nunca avisa duas vezes.
 */
export async function gerarLembretesDeTarefas(escritorioId: string, agora = new Date()): Promise<number> {
  const limite = new Date(agora.getTime() + ANTECEDENCIA_DA_TAREFA_HORAS * HORA);
  const limiteDoFatal = new Date(agora.getTime() + JANELA_DO_FATAL_DIAS * 24 * HORA);
  // Aviso de fatal so de manha em diante: o da madrugada some na pilha.
  const avisaFatal = horaEmBrasilia(agora) >= HORA_DO_AVISO_DO_FATAL;
  const tarefas = await comEscritorio(escritorioId, (db) =>
    db.tarefa.findMany({
      where: {
        meta: false,
        situacao: { not: "CONCLUIDA" },
        OR: [
          { vencimento: { gt: agora, lte: limite } },
          ...(avisaFatal ? [{ prazoFatal: { gt: agora, lte: limiteDoFatal } }] : []),
        ],
      },
      include: {
        cliente: { select: { nome: true } },
        responsavel: { select: { id: true, email: true, telefone: true, recebeWhatsapp: true, ativo: true } },
      },
      orderBy: { prazoFatal: "asc" },
      take: 500,
    }),
  );
  if (tarefas.length === 0) return 0;

  const banca = await daBanca(escritorioId);
  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");
  const modelo = modeloDoTipo("LEMBRETE_COMPROMISSO");
  const calendario = await calendarioDoEscritorio(escritorioId);
  const hojeISO = diaEmBrasilia(agora);

  // UMA mensagem por pessoa, com tudo que venceu o marco nesta rodada —
  // e nao uma por tarefa (21/10/2026). Cada marco continua com a sua chave,
  // para nao repetir; a chave do aviso agrupado e a lista das chaves dos
  // marcos, e "ja avisado" e conferido por marco.
  type Marco = { chave: string; linha: string; titulo: string; quando: string; rotulo: string; sobre: string };
  const porPessoa = new Map<string, { responsavel: (typeof tarefas)[number]["responsavel"]; marcos: Marco[] }>();

  for (const t of tarefas) {
    if (!t.responsavel.ativo) continue;
    const marcos: { qual: string; quando: Date; rotulo: string; comHora: boolean }[] = [];
    if (t.vencimento > agora && t.vencimento <= limite) {
      marcos.push({ qual: "ENTREGA", quando: t.vencimento, rotulo: "entrega", comHora: true });
    }
    if (avisaFatal && t.prazoFatal && t.prazoFatal > agora) {
      const marco = marcoDoFatal(diasUteisAte(hojeISO, diaEmBrasilia(t.prazoFatal), calendario));
      if (marco) {
        marcos.push({ qual: `FATAL-${marco.chave}`, quando: t.prazoFatal, rotulo: `PRAZO FATAL, ${marco.rotulo}`, comHora: false });
      }
    }
    for (const m of marcos) {
      const quando = m.comHora ? dataHoraBR.format(m.quando) : dataBR.format(m.quando);
      const grupo = porPessoa.get(t.responsavelId) ?? { responsavel: t.responsavel, marcos: [] };
      grupo.marcos.push({
        chave: `tarefa-lembrete:${m.qual}:${t.id}:${m.quando.toISOString()}:${t.responsavelId}`,
        linha: `- "${t.titulo}": ${m.rotulo}: ${quando}. Sobre: ${sobreATarefa(t)}.`,
        titulo: t.titulo,
        quando,
        rotulo: m.rotulo,
        sobre: sobreATarefa(t),
      });
      porPessoa.set(t.responsavelId, grupo);
    }
  }
  if (porPessoa.size === 0) return 0;

  // O que ja saiu: a chave de cada marco aparece dentro da chave do aviso
  // agrupado que o levou.
  const desde = new Date(agora.getTime() - 30 * 24 * HORA);
  const anteriores = await comEscritorio(escritorioId, (db) =>
    db.aviso.findMany({
      where: { tipo: "LEMBRETE_TAREFA", canal: "EMAIL", criadoEm: { gte: desde } },
      select: { chave: true },
    }),
  );
  const jaAvisados = new Set(anteriores.flatMap((a) => a.chave.split("|")));

  let criados = 0;
  for (const [usuarioId, grupo] of porPessoa) {
    const novos = grupo.marcos.filter((m) => !jaAvisados.has(m.chave));
    if (!novos.length) continue;
    const chave = novos.map((m) => m.chave).join("|");
    const um = novos.length === 1 ? novos[0] : null;
    const assunto = um
      ? `Lembrete: ${um.titulo} (${um.rotulo}: ${um.quando})`
      : `Lembrete: ${novos.length} tarefas com prazo chegando`;
    const corpo = [
      um
        ? `No escritório ${banca.nome}: "${um.titulo}" tem ${um.rotulo}: ${um.quando}.`
        : `No escritório ${banca.nome}, ${novos.length} tarefas suas estão com prazo chegando:`,
      um ? `Sobre: ${um.sobre}.` : "",
      ...(um ? [] : novos.map((m) => m.linha)),
      "",
      `Abra em ${banca.endereco}/tarefas`,
    ]
      .filter((l, i, arr) => l !== "" || arr[i - 1] !== "")
      .join("\n");

    if (
      await criarAviso(escritorioId, {
        usuarioId,
        canal: "EMAIL",
        tipo: "LEMBRETE_TAREFA",
        chave,
        destino: grupo.responsavel.email,
        assunto,
        corpo,
      })
    ) {
      criados += 1;
    }

    const telefone = telefoneDoUsuario(grupo.responsavel, comWhatsapp);
    if (!telefone || !modelo) continue;
    if (
      await criarAviso(escritorioId, {
        usuarioId,
        canal: "WHATSAPP",
        tipo: "LEMBRETE_TAREFA",
        chave: `zap:${chave}`,
        destino: telefone,
        assunto,
        corpo,
        modelo: modelo.nome,
        parametros: [
          limparParametro(banca.nome),
          limparParametro(um ? um.titulo : `${novos.length} tarefas`),
          limparParametro(um ? `${um.quando} (${um.rotulo})` : "prazos próximos"),
          limparParametro(
            um ? um.sobre : novos.map((m) => `${m.titulo} (${m.rotulo} ${m.quando})`).join("; ").slice(0, 900),
          ),
          limparParametro(banca.telefone),
        ],
      })
    ) {
      criados += 1;
    }
  }
  return criados;
}

/**
 * Avisa o titular do certificado que ha nota fiscal esperando a assinatura
 * dele. Sem titular gravado (certificado anterior a este fluxo), avisa os
 * administradores — alguem com o e-CNPJ precisa saber.
 *
 * O WhatsApp usa o modelo de designacao, que ja esta aprovado: e, de fato,
 * uma tarefa que ficou com ele.
 */
export async function avisarNotaParaAssinar(
  escritorioId: string,
  notaId: string,
  titularId: string | null,
  preparadaPor: string | null,
): Promise<number> {
  const nota = await comEscritorio(escritorioId, (db) =>
    db.notaFiscal.findFirst({
      where: { id: notaId },
      select: { id: true, valorCentavos: true, tomadorNome: true, ambiente: true },
    }),
  );
  if (!nota) return 0;
  const pessoas = await comEscritorio(escritorioId, (db) =>
    db.usuario.findMany({
      where: titularId ? { id: titularId, ativo: true } : { ativo: true, papel: "ADMIN" },
      select: { id: true, nome: true, email: true, telefone: true, recebeWhatsapp: true },
    }),
  );
  if (pessoas.length === 0) return 0;

  const banca = await daBanca(escritorioId);
  const comWhatsapp = await moduloAtivo(escritorioId, "WHATSAPP");
  const valor = (nota.valorCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const teste = nota.ambiente === "PRODUCAO" ? "" : " (teste)";
  const titulo = `Assinar NFS-e de ${valor} para ${nota.tomadorNome}${teste}`;
  const assunto = `NFS-e aguardando sua assinatura: ${valor} para ${nota.tomadorNome}${teste}`;
  const corpo = [
    `No escritório ${banca.nome}, uma nota fiscal de ${valor} para ${nota.tomadorNome} foi preparada${teste}.`,
    "Ela só é emitida depois da sua assinatura com o certificado e-CNPJ (a senha é pedida na hora).",
    "",
    `Abra em ${banca.endereco}/notas`,
  ].join("\n");

  let criados = 0;
  for (const p of pessoas) {
    if (preparadaPor && preparadaPor === p.id) continue;
    const chave = `nfse-assinar:${nota.id}:${p.id}`;
    if (
      await criarAviso(escritorioId, {
        usuarioId: p.id,
        canal: "EMAIL",
        tipo: "NFSE_ASSINATURA",
        chave,
        destino: p.email,
        assunto,
        corpo,
        enviadoPorId: preparadaPor,
      })
    ) {
      criados += 1;
    }
    const modelo = modeloDoTipo("TAREFA_DESIGNADA");
    const telefone = telefoneDoUsuario(p, comWhatsapp);
    if (telefone && modelo) {
      if (
        await criarAviso(escritorioId, {
          usuarioId: p.id,
          canal: "WHATSAPP",
          tipo: "NFSE_ASSINATURA",
          chave: `zap:${chave}`,
          destino: telefone,
          assunto,
          corpo,
          enviadoPorId: preparadaPor,
          modelo: modelo.nome,
          parametros: [
            limparParametro(banca.nome),
            limparParametro(titulo),
            limparParametro("agora"),
            limparParametro("Notas fiscais"),
            limparParametro(banca.telefone),
          ],
        })
      ) {
        criados += 1;
      }
    }
  }
  return criados;
}

/**
 * O cliente confirmou o envio dos documentos pelo link: avisa quem fez o
 * pedido. So e-mail, e so com o modulo: o pedido tambem aparece como
 * "enviado" em Clientes, para quem nao tem e-mail conectado.
 */
export async function avisarDocumentosRecebidos(
  escritorioId: string,
  pedido: { id: string; nome: string; arquivos: number; faltou: string[]; criadoPorId: string | null },
): Promise<boolean> {
  if (!pedido.criadoPorId || !(await moduloAtivo(escritorioId, "EMAIL"))) return false;
  const quem = await comEscritorio(escritorioId, (db) =>
    db.usuario.findFirst({ where: { id: pedido.criadoPorId!, ativo: true }, select: { id: true, email: true } }),
  );
  if (!quem?.email) return false;
  const banca = await daBanca(escritorioId);
  return criarAviso(escritorioId, {
    usuarioId: quem.id,
    canal: "EMAIL",
    tipo: "DOCUMENTOS_RECEBIDOS",
    chave: `documentos-recebidos:${pedido.id}`,
    destino: quem.email,
    assunto: `Documentos recebidos: ${pedido.nome}`,
    corpo: [
      `${pedido.nome} enviou ${pedido.arquivos} arquivo(s) pelo link do pedido de documentos.`,
      pedido.faltou.length ? `Não enviou: ${pedido.faltou.join("; ")}.` : "Enviou tudo o que foi pedido.",
      "",
      `Confira em ${banca.endereco}/clientes`,
    ].join("\n"),
  });
}
