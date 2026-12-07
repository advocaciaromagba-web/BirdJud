// O que cada tipo de trabalho faz, e como a plataforma os agenda.
//
// Todo trabalho de escritorio roda dentro de comEscritorio(): mesmo no
// trabalhador, que conecta com o papel do plano de controle, o codigo de
// negocio continua vendo so o escritorio da vez.
import { cadastrarPeloPedido } from "./cadastro-pelo-pedido";
import { continuarCampanha, gerarCodigosFaltantes } from "./codigos-do-escritorio";
import { enviarAgendasDoEscritorio } from "./netlead";
import { conferirEntregas } from "./entrega-do-escritorio";
import { comEscritorio, prismaPlataforma } from "./prisma";
import { competenciaDe, definirConsumo } from "./consumo";
import { moduloAtivo, type Modulo } from "./modulos";
import { enfileirar, FalhaTemporaria } from "./fila";
import { limparLimitesVencidos } from "./limite";
import { expurgarAcessosDeSuporte } from "./plataforma";
import { limparPedidosVencidosDeTodos } from "./redefinicao";
import { aplicarRegua } from "./cobranca";
import { purgarEncerrados } from "./encerramento";
import { capturarPublicacoes } from "./publicacoes";
import { sincronizarCobrancas, SemContaDeCobranca } from "./cobrancas";
import { sincronizarMensalidades } from "./mensalidades";
import { varrerAsaas } from "./conferencia-do-asaas";
import { fecharMesesPendentes } from "./fechamento-de-caixa";
import { arquivarVencidos, separarAgendaETarefas } from "./agenda-do-escritorio";
import {
  arquivosParaEspelhar,
  espelharArquivo,
  organizarPastas,
} from "./nuvem-do-escritorio";
import { emitirParcelasDevidas, preverTodosOsRecebimentos } from "./honorarios-do-escritorio";
import { importarProcessosPendentes } from "./processos-do-djen";
import { gerarContasDoMes } from "./contas-do-escritorio";
import { marcarPublicacoesRepetidas } from "./duplicados-do-escritorio";
import {
  enviarAvisosNoWhatsapp,
  enviarAvisosPendentes,
  gerarAvisos,
  gerarAvisosFinanceiros,
  gerarResumoDoDia,
} from "./avisos";
import { triarPendentes } from "./triagem-do-escritorio";
import { emitirNotaDaFatura } from "./nota-da-plataforma";
import { conferirPendentes } from "./assinatura-do-escritorio";

export type Contexto = { escritorioId: string | null; dados: unknown };

/** Apura o retrato de uso do mes: o que alimenta franquia e fatura. */
async function apurarConsumo({ escritorioId, dados }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("APURAR_CONSUMO exige escritório.");
  const competencia =
    typeof dados === "object" && dados !== null && "competencia" in dados
      ? String((dados as { competencia: unknown }).competencia)
      : competenciaDe();

  const numeros = await comEscritorio(escritorioId, async (db) => ({
    registros:
      (await db.cliente.count()) +
      (await db.processo.count()) +
      (await db.compromisso.count()),
    usuarios: await db.usuario.count({ where: { ativo: true } }),
  }));

  await definirConsumo(
    escritorioId,
    "REGISTROS",
    numeros.registros,
    competencia,
  );
  await definirConsumo(
    escritorioId,
    "USUARIOS_ATIVOS",
    numeros.usuarios,
    competencia,
  );
}

/**
 * Passa a regua de cobranca: gera a fatura do mes quando o teste acabou e
 * ajusta o status do escritorio conforme o atraso.
 */
async function ruaDeCobranca({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("REGUA_DE_COBRANCA exige escritório.");
  await aplicarRegua(escritorioId);
}

/**
 * Apaga os dados de escritorios encerrados ha mais tempo que o prazo de
 * retencao. Trabalho da plataforma: nao e por escritorio, varre todos.
 */
async function purgar(): Promise<void> {
  const resultado = await purgarEncerrados();
  if (resultado.apagados > 0) {
    console.log(
      `Purga: ${resultado.apagados} escritorio(s): ${resultado.escritorios.join(", ")}`,
    );
  }
}

/**
 * Captura as publicacoes do DJEN das OABs monitoradas pelo escritorio.
 *
 * Falha de uma OAB nao interrompe as outras (ver publicacoes.ts); o que chega
 * aqui como erro e falha do trabalho inteiro, e a fila cuida da retentativa.
 */
/**
 * Depois de capturar, procura o mesmo ato repetido.
 *
 * Aqui e nao em outro trabalho porque a repeticao so existe depois da captura,
 * e deixar para o dia seguinte seria mostrar o prazo em dobro por um dia.
 */
async function capturar({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("CAPTURAR_PUBLICACOES exige escritório.");
  const resultado = await capturarPublicacoes(escritorioId);
  if (resultado.processosNovos > 0) {
    console.log(`CAPTURAR_PUBLICACOES ${escritorioId}: ${resultado.processosNovos} processo(s) novo(s) cadastrado(s).`);
  }
  // OAB que ainda nao teve os processos do ano buscados (cadastrada antes
  // desta rotina existir, ou cuja busca falhou): busca agora, em trabalho
  // proprio, para nao atrasar a captura do dia.
  if (
    (await comEscritorio(escritorioId, (db) =>
      db.oabMonitorada.count({ where: { ativo: true, processosImportadosEm: null } }),
    )) > 0 &&
    !(await prismaPlataforma().trabalho.findFirst({
      where: { escritorioId, tipo: "IMPORTAR_PROCESSOS", estado: { in: ["PENDENTE", "EXECUTANDO"] } },
      select: { id: true },
    }))
  ) {
    await enfileirar("IMPORTAR_PROCESSOS", escritorioId);
  }

  // Antes de levantar a falha de alguma OAB: o que entrou, entrou, e marcar a
  // repeticao do que entrou nao depende de as outras OABs terem dado certo.
  const repetidas = await marcarPublicacoesRepetidas(escritorioId);
  if (repetidas.repetidas > 0 || repetidas.pareceRepetida > 0) {
    console.log(
      `CAPTURAR_PUBLICACOES ${escritorioId}: ${repetidas.repetidas} repetida(s), ` +
        `${repetidas.pareceRepetida} a conferir.`,
    );
  }

  // A LEITURA VEM JUNTO COM A CAPTURA, e nao num passo depois: a publicacao
  // precisa chegar na tela ja com a sugestao de agendamento ou tarefa. Leitura
  // que depende de um segundo trabalho — ou de alguem clicar — e leitura que
  // nao acontece nos dias cheios, que sao os dias em que o prazo escapa.
  //
  // Antes da falha de OAB, de proposito: o que entrou, entrou, e ler o que
  // entrou nao depende de as outras OABs terem dado certo.
  const triadas = await triarPendentes(escritorioId);
  if (triadas > 0) {
    console.log(`CAPTURAR_PUBLICACOES ${escritorioId}: ${triadas} lida(s) pela IA.`);
  }

  if (resultado.falhas.length > 0) {
    const nomes = resultado.falhas
      .map((f) => `${f.oab}: ${f.motivo}`)
      .join(" | ");
    const mensagem = `Falha em ${resultado.falhas.length} OAB(s) — ${nomes}`;
    // DJEN fora do ar (5xx, sem resposta): tentar de novo em 1 minuto e
    // desistir em 5 e o jeito certo de perder o dia. Espera 90 minutos entre
    // as tentativas; a captura cobre os dias anteriores, nada se perde.
    if (resultado.falhas.every((f) => djenIndisponivel(f.motivo))) {
      throw new FalhaTemporaria(mensagem, 90);
    }
    throw new Error(mensagem);
  }
}

/** O motivo e o DJEN caido, nao um dado nosso. */
export function djenIndisponivel(motivo: string): boolean {
  return /DJEN respondeu 5\d\d|fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|sem resposta|timeout/i.test(motivo);
}

/**
 * Gera os avisos do escritorio e envia os pendentes.
 *
 * Gerar e enviar no mesmo trabalho porque o que interessa e o aviso CHEGAR;
 * se o envio falhar, a geracao ja aconteceu e a proxima rodada tenta de novo
 * sem duplicar.
 */
async function avisar({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("AVISAR exige escritório.");

  await gerarAvisos(escritorioId);

  // O resumo do dia so sai quando ha dia: ver resumo-do-dia.ts.
  await gerarResumoDoDia(escritorioId);

  // Vencimento de conta e de recebimento entra na mesma fila de avisos, so
  // que para ADMIN: o financeiro e fechado por papel, e o e-mail nao pode
  // abrir por fora o que a tela fecha por dentro.
  if (await moduloAtivo(escritorioId, "FINANCEIRO")) {
    await gerarAvisosFinanceiros(escritorioId);
  }

  const envio = await enviarAvisosPendentes(escritorioId);
  if (envio.semRemetente) {
    // Nao e erro do trabalho: e configuracao que falta no escritorio. Repetir
    // a tentativa nao ajuda, e marcar como falha encheria a fila de ruido.
    console.log(
      `AVISAR ${escritorioId}: e-mail não conectado, avisos aguardando.`,
    );
  }

  // O WhatsApp so tem pendente se o modulo estiver contratado — a geracao
  // cuida disso. Falta de numero conectado tambem nao e falha do trabalho.
  const zap = await enviarAvisosNoWhatsapp(escritorioId);
  if (zap.semNumero) {
    console.log(
      `AVISAR ${escritorioId}: WhatsApp não conectado, avisos aguardando.`,
    );
  }

  const falhas = envio.falhas + zap.falhas;
  if (falhas > 0) {
    throw new Error(`${falhas} aviso(s) não enviado(s).`);
  }
}

/**
 * Confere no Asaas o que mudou nas cobrancas em aberto do escritorio.
 *
 * Escritorio sem conta conectada nao e falha do trabalho: e configuracao que
 * falta, e repetir a tentativa nao ajudaria — vira aviso no log.
 */
async function sincronizarCobrancasDoEscritorio({
  escritorioId,
}: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("SINCRONIZAR_COBRANCAS exige escritório.");

  // Primeiro as mensalidades: o Asaas gera cada boleto delas, e a cobranca
  // nova tem de existir aqui antes da conferencia de quem pagou.
  let mensalidades: Awaited<ReturnType<typeof sincronizarMensalidades>> | null = null;
  let resultado;
  try {
    mensalidades = await sincronizarMensalidades(escritorioId);
    if (mensalidades.novas) {
      console.log(`SINCRONIZAR_COBRANCAS ${escritorioId}: ${mensalidades.novas} cobrança(s) nova(s) de mensalidade.`);
    }
    resultado = await sincronizarCobrancas(escritorioId);
    // Conferencia contra o Asaas: so conta o que esta la e nao aqui, para a
    // tela avisar. Falha nela nao derruba a sincronizacao.
    try {
      const deFora = await varrerAsaas(escritorioId);
      if (deFora) console.log(`SINCRONIZAR_COBRANCAS ${escritorioId}: ${deFora} cobrança(s) no Asaas fora do sistema.`);
    } catch (erro) {
      console.error(`SINCRONIZAR_COBRANCAS ${escritorioId}: conferência do Asaas falhou — ${(erro as Error).message}`);
    }
  } catch (erro) {
    if (erro instanceof SemContaDeCobranca) {
      console.log(
        `SINCRONIZAR_COBRANCAS ${escritorioId}: conta Asaas não conectada.`,
      );
      return;
    }
    throw erro;
  }

  const falhas = [
    ...resultado.falhas.map((f) => `${f.cobranca}: ${f.motivo}`),
    ...(mensalidades?.falhas ?? []).map((f) => `mensalidade ${f}`),
  ];
  if (falhas.length > 0) {
    const motivos = falhas.join(" | ");
    throw new Error(
      `Falha em ${falhas.length} cobrança(s) ou mensalidade(s) — ${motivos}`,
    );
  }
}

/**
 * Faxina do que vence sozinho: janela de limite de tentativas e pedido de
 * redefinicao de senha. Roda para a plataforma toda, uma vez por dia.
 *
 * Nao e cosmetico: pedido de redefinicao usado ou vencido e uma linha que so
 * serve para quem for ler a tabela depois.
 */
async function limparVencidos(): Promise<void> {
  const janelas = await limparLimitesVencidos();
  const pedidos = await limparPedidosVencidosDeTodos();
  // Registro de acesso do suporte: 12 meses de guarda (ver plataforma.ts).
  const acessos = await expurgarAcessosDeSuporte();
  console.log(
    `limpeza: ${janelas} janela(s) de limite, ${pedidos} pedido(s) de senha e ${acessos} acesso(s) de suporte com mais de 12 meses`,
  );
}

/**
 * Emite as parcelas de contrato de honorarios que entraram na janela.
 *
 * So mexe em contrato com emissao automatica ligada. Parcela que o cadastro
 * do cliente impede, ou que ja venceu sem nunca ter sido emitida, NAO e falha
 * do trabalho: e decisao que espera alguem. Vira linha no log e fica na tela.
 */
async function emitirHonorarios({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("EMITIR_HONORARIOS exige escritório.");

  // Antes de emitir: todo contrato com as parcelas a receber no financeiro.
  // Idempotente; pega os contratos gravados antes de a previsao existir.
  const previstas = await preverTodosOsRecebimentos(escritorioId);
  if (previstas > 0) console.log(`EMITIR_HONORARIOS ${escritorioId}: ${previstas} parcela(s) prevista(s) no financeiro.`);

  let r;
  try {
    r = await emitirParcelasDevidas(escritorioId);
  } catch (erro) {
    if (erro instanceof SemContaDeCobranca) {
      console.log(`EMITIR_HONORARIOS ${escritorioId}: conta Asaas não conectada.`);
      return;
    }
    throw erro;
  }

  if (r.emitidas.length > 0) {
    console.log(`EMITIR_HONORARIOS ${escritorioId}: ${r.emitidas.join(" | ")}`);
  }
  if (r.falhas.length > 0) {
    console.log(
      `EMITIR_HONORARIOS ${escritorioId}: esperando decisão — ${r.falhas.join(" | ")}`,
    );
  }
}

/**
 * Gera as contas a pagar do mes a partir das despesas fixas vigentes.
 *
 * Roda todo dia, e nao uma vez por mes: assim a despesa fixa cadastrada no
 * dia 12 ja vira conta do mes corrente sem ninguem precisar lembrar de clicar
 * em nada. Repetir nao duplica.
 */
async function gerarContasAPagar({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("GERAR_CONTAS_A_PAGAR exige escritório.");
  const r = await gerarContasDoMes(escritorioId);
  if (r.criados > 0) {
    console.log(`GERAR_CONTAS_A_PAGAR ${escritorioId}: ${r.criados} conta(s) do mes.`);
  }
  // Fechamento de caixa: todo mes completo sem foto ganha a sua. Falha aqui
  // nao derruba as contas do mes, que ja foram geradas.
  try {
    const fechados = await fecharMesesPendentes(escritorioId);
    if (fechados.length) console.log(`GERAR_CONTAS_A_PAGAR ${escritorioId}: caixa fechado de ${fechados.join(", ")}.`);
  } catch (erro) {
    console.error(`GERAR_CONTAS_A_PAGAR ${escritorioId}: fechamento de caixa falhou — ${(erro as Error).message}`);
  }
}

/**
 * So os lembretes de compromisso, de hora em hora.
 *
 * Por que separado de AVISAR: a regua tem um marco de UMA HORA, e um marco de
 * uma hora com rotina diaria nunca dispara. Mas rodar o AVISAR inteiro de hora
 * em hora arrastaria junto o resumo do dia e o financeiro, que sao do dia e
 * nao da hora — e qualquer um deles falhando derrubaria o lembrete da
 * audiencia que comeca em quarenta minutos.
 *
 * Gerar e enviar e barato e idempotente: a chave do aviso ja impede o
 * repetido, e o envio so olha o que esta pendente.
 */
async function lembrar({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("LEMBRAR exige escritório.");

  // Primeiro a entrega do que ja saiu: reenvio automatico vencido entra na
  // fila e sai nesta mesma passada; o que precisa de alguem vira alerta.
  const entregas = await conferirEntregas(escritorioId);
  if (entregas.reenviados || entregas.alertas) {
    console.log(`LEMBRAR ${escritorioId}: ${entregas.reenviados} reenvio(s) automatico(s), ${entregas.alertas} alerta(s) de entrega.`);
  }
  await gerarAvisos(escritorioId);
  await enviarAvisosPendentes(escritorioId);
  await enviarAvisosNoWhatsapp(escritorioId);
  // Codigo de atendimento (contra o falso advogado): cria o de quem entrou por
  // importacao, agenda ou publicacao, e continua os lembretes semanais de quem
  // o administrador ja avisou. Falha aqui nao derruba o lembrete de audiencia.
  try {
    await gerarCodigosFaltantes(escritorioId);
    const campanha = await continuarCampanha(escritorioId);
    if (campanha.enviados) console.log(`LEMBRAR ${escritorioId}: ${campanha.enviados} lembrete(s) de seguranca do codigo.`);
  } catch (erro) {
    console.error(`LEMBRAR ${escritorioId}: codigo de atendimento: ${(erro as Error).message}`.slice(0, 300));
  }
  // A rodada do NetLead pega o que o gancho das telas perdeu (NetLead fora na
  // hora, servidor reiniciando). Falha la nao derruba o lembrete daqui.
  await enviarAgendasDoEscritorio(escritorioId).catch((erro) => console.error(`LEMBRAR ${escritorioId}: NetLead: ${(erro as Error).message}`));
}

/**
 * Busca no DJEN os processos dos ultimos 12 meses de cada OAB nova e os
 * cadastra, ligados ao cliente quando as partes batem. Ver
 * processos-do-djen.ts.
 */
async function importarProcessos({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("IMPORTAR_PROCESSOS exige escritório.");
  const r = await importarProcessosPendentes(escritorioId);
  console.log(
    `IMPORTAR_PROCESSOS ${escritorioId}: ${r.comunicacoes} comunicacao(oes), ${r.criados} processo(s) novo(s), ` +
      `${r.comCliente} já com cliente, ${r.segredos} em segredo (a mão)` +
      (r.falhas.length ? `, ${r.falhas.length} janela(s) com falha — ${r.falhas.slice(0, 3).join(" | ")}` : ""),
  );
}

/**
 * Toda publicacao passa pela triagem.
 *
 * Roda logo depois da captura, na mesma madrugada: a publicacao que chega as
 * 3h tem de estar na tela com sugestao quando o escritorio abrir. Triagem que
 * depende de alguem clicar e triagem que nao acontece nos dias cheios — que
 * sao justamente os dias em que o prazo escapa.
 */
async function triar({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("TRIAR_PUBLICACOES exige escritório.");
  const feitas = await triarPendentes(escritorioId);
  if (feitas > 0) {
    console.log(`TRIAR_PUBLICACOES ${escritorioId}: ${feitas} publicacao(oes).`);
  }
}

/**
 * Arquiva o que venceu na agenda: sai da tela, entra na auditoria.
 *
 * Roda uma vez por dia, para todo escritorio — nao depende de modulo: a
 * agenda e do sistema base. Ver arquivarVencidos para o que sai e o que fica.
 */
async function arquivarAgenda({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("ARQUIVAR_AGENDA exige escritório.");
  // Peca e prazo que ainda estavam na agenda ou na tela de Prazos vao para
  // Tarefas (separarAgendaETarefas). Idempotente: depois da primeira vez, nao
  // acha nada.
  const separados = await separarAgendaETarefas(escritorioId);
  if (separados.deCompromissos || separados.dePrazos) {
    console.log(`ARQUIVAR_AGENDA ${escritorioId}: ${separados.deCompromissos} compromisso(s) e ${separados.dePrazos} prazo(s) passaram para Tarefas.`);
  }
  const r = await arquivarVencidos(escritorioId);
  if (r.arquivados > 0) {
    console.log(`ARQUIVAR_AGENDA ${escritorioId}: ${r.arquivados} — ${r.titulos.join(" | ")}`);
  }
}

/**
 * Poe a nuvem do escritorio em dia: cria a pasta de quem ainda nao tem e
 * copia os documentos de cliente que ainda nao foram.
 *
 * Entra na fila na conexao, a cada cliente novo e a cada documento anexado.
 * Faz um lote e, sobrando, se reagenda — escritorio com mil clientes nao
 * prende a fila dele por meia hora seguida.
 *
 * Documento que falha na copia nao derruba o lote: fica para a proxima, e o
 * erro vai para o log. A copia e conveniencia; o documento esta no sistema.
 */
async function organizarNuvem({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("ORGANIZAR_NUVEM exige escritório.");
  const pastas = await organizarPastas(escritorioId);
  if (!pastas.conectada) return;

  const pendentes = await arquivosParaEspelhar(escritorioId, 30);
  let copiados = 0;
  const falhas: string[] = [];
  for (const id of pendentes) {
    try {
      if ((await espelharArquivo(escritorioId, id)) === "copiado") copiados += 1;
    } catch (erro) {
      falhas.push(`${id}: ${(erro as Error).message}`.slice(0, 160));
    }
  }

  if (pastas.criadas || copiados || falhas.length) {
    console.log(
      `ORGANIZAR_NUVEM ${escritorioId}: ${pastas.criadas} pasta(s), ${copiados} copia(s)` +
        (falhas.length ? `, ${falhas.length} falha(s) — ${falhas.join(" | ")}` : ""),
    );
  }
  // Sobrou trabalho de verdade (e nao so falha repetida): mais um lote.
  if (pastas.restantes > 0 || (pendentes.length === 30 && copiados > 0)) {
    await enfileirar("ORGANIZAR_NUVEM", escritorioId, {}, new Date(Date.now() + 30_000));
  } else if (falhas.length > 0) {
    // Falhou: tenta de novo daqui a 6 horas, sem esperar o proximo documento
    // anexado (antes, o arquivo que falhava ficava fora da nuvem ate alguem
    // subir outro). Um pendente so na fila: nao empilha.
    const jaNaFila = await prismaPlataforma().trabalho.count({
      where: { escritorioId, tipo: "ORGANIZAR_NUVEM", estado: "PENDENTE" },
    });
    if (jaNaFila === 0) {
      await enfileirar("ORGANIZAR_NUVEM", escritorioId, {}, new Date(Date.now() + 6 * 3_600_000));
    }
  }
}

/**
 * Andamento das assinaturas no Autentique, de hora em hora: quem ja assinou
 * aparece na tela sem esperar alguem clicar em "conferir".
 */
async function conferirAssinaturas({ escritorioId }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("CONFERIR_ASSINATURAS exige escritório.");
  const r = await conferirPendentes(escritorioId);
  if (r.mudaram || r.falhas.length) {
    console.log(
      `CONFERIR_ASSINATURAS ${escritorioId}: ${r.conferidos} conferido(s), ${r.mudaram} com novidade` +
        (r.falhas.length ? `, ${r.falhas.length} falha(s) — ${r.falhas.join(" | ")}` : ""),
    );
  }
  // Todos falharam: o Autentique esta fora. Falha o trabalho para aparecer.
  if (r.falhas.length && r.conferidos === 0) throw new FalhaTemporaria(`Autentique não respondeu: ${r.falhas[0]}`, 20);
}

/**
 * Nota fiscal da mensalidade (Blackbird -> escritorio), quando a fatura e
 * paga. Recusada pela Sefin, o trabalho falha: aparece no console, e o
 * operador corrige o cadastro e emite de novo pela ficha do escritorio.
 */
async function emitirNotaDaPlataforma({ escritorioId, dados }: Contexto): Promise<void> {
  const bruto = (dados ?? {}) as { faturaId?: unknown };
  const faturaId = typeof bruto.faturaId === "string" ? bruto.faturaId : null;
  if (!escritorioId || !faturaId) throw new Error("EMITIR_NOTA_DA_PLATAFORMA exige escritório e fatura.");
  const nota = await emitirNotaDaFatura(faturaId, "AUTOMATICA");
  if (nota.status === "REJEITADA") throw new Error(`nota da fatura ${faturaId} recusada: ${nota.erro ?? "sem detalhe"}`);
  console.log(`ok   EMITIR_NOTA_DA_PLATAFORMA ${escritorioId}: ${nota.status} ${nota.numeroNaPrefeitura ?? ""}`.trim());
}

/**
 * Manda a foto da agenda ao NetLead de quem ligou. Com `usuarios` nos dados,
 * so dessas pessoas (o compromisso delas mudou); sem, de todo o escritorio.
 */
async function agendaNoNetlead({ escritorioId, dados }: Contexto): Promise<void> {
  if (!escritorioId) throw new Error("NETLEAD exige escritório.");
  const bruto = (dados ?? {}) as { usuarios?: unknown };
  const so = Array.isArray(bruto.usuarios) ? bruto.usuarios.filter((x): x is string => typeof x === "string") : undefined;
  await enviarAgendasDoEscritorio(escritorioId, so);
}

/** Le os documentos pessoais enviados pelo link e faz o primeiro cadastro (ou completa). */
async function cadastroDoPedido({ escritorioId, dados }: Contexto): Promise<void> {
  const pedidoId = typeof (dados as { pedidoId?: unknown } | null)?.pedidoId === "string" ? (dados as { pedidoId: string }).pedidoId : null;
  if (!escritorioId || !pedidoId) throw new Error("CADASTRO_DO_PEDIDO exige escritório e pedido.");
  await cadastrarPeloPedido(escritorioId, pedidoId);
}

export const EXECUTORES: Record<string, (ctx: Contexto) => Promise<void>> = {
  CADASTRO_DO_PEDIDO: cadastroDoPedido,
  AVISAR: avisar,
  LEMBRAR: lembrar,
  SINCRONIZAR_COBRANCAS: sincronizarCobrancasDoEscritorio,
  EMITIR_HONORARIOS: emitirHonorarios,
  GERAR_CONTAS_A_PAGAR: gerarContasAPagar,
  CAPTURAR_PUBLICACOES: capturar,
  IMPORTAR_PROCESSOS: importarProcessos,
  TRIAR_PUBLICACOES: triar,
  APURAR_CONSUMO: apurarConsumo,
  REGUA_DE_COBRANCA: ruaDeCobranca,
  PURGAR_ENCERRADOS: purgar,
  LIMPAR_VENCIDOS: limparVencidos,
  ARQUIVAR_AGENDA: arquivarAgenda,
  ORGANIZAR_NUVEM: organizarNuvem,
  EMITIR_NOTA_DA_PLATAFORMA: emitirNotaDaPlataforma,
  CONFERIR_ASSINATURAS: conferirAssinaturas,
  NETLEAD: agendaNoNetlead,
};

/** Trabalhos que rodam uma vez para a plataforma toda, nao por escritorio. */
export const TRABALHOS_DA_PLATAFORMA = new Set([
  "PURGAR_ENCERRADOS",
  "LIMPAR_VENCIDOS",
]);

/** Modulo exigido por tipo de trabalho. Sem modulo, so o nucleo. */
const MODULO_DO_TRABALHO: Record<string, Modulo | undefined> = {
  // Escritorio que nao contratou publicacoes nao gera trabalho de captura.
  CADASTRO_DO_PEDIDO: "IA",
  CAPTURAR_PUBLICACOES: "PUBLICACOES_DJEN",
  IMPORTAR_PROCESSOS: "PUBLICACOES_DJEN",
  TRIAR_PUBLICACOES: "PUBLICACOES_DJEN",
  AVISAR: "EMAIL",
  LEMBRAR: "EMAIL",
  SINCRONIZAR_COBRANCAS: "COBRANCAS",
  EMITIR_HONORARIOS: "COBRANCAS",
  GERAR_CONTAS_A_PAGAR: "FINANCEIRO",
  APURAR_CONSUMO: undefined,
  REGUA_DE_COBRANCA: undefined,
  LIMPAR_VENCIDOS: undefined,
  ARQUIVAR_AGENDA: undefined,
  ORGANIZAR_NUVEM: "NUVEM",
  EMITIR_NOTA_DA_PLATAFORMA: undefined,
  CONFERIR_ASSINATURAS: "ASSINATURA",
  NETLEAD: undefined,
};

/**
 * Espalha um trabalho por todos os escritorios que podem receber.
 *
 * Escritorio encerrado ou suspenso fica de fora, e quem nao contratou o
 * modulo daquele trabalho tambem. E o lugar onde "rotina para o escritorio"
 * vira "uma rotina por escritorio".
 */
export async function espalhar(
  tipo: string,
  dados: Record<string, unknown> = {},
): Promise<number> {
  // Trabalho da plataforma entra uma vez so, sem escritorio.
  if (TRABALHOS_DA_PLATAFORMA.has(tipo)) {
    await enfileirar(tipo, null, dados);
    return 1;
  }

  // A regua precisa alcancar tambem quem ja esta suspenso: e o pagamento
  // dele que devolve o escritorio ao ar. Encerrado fica de fora sempre.
  const alcance =
    tipo === "REGUA_DE_COBRANCA"
      ? ["TESTE", "ATIVO", "INADIMPLENTE", "SUSPENSO"]
      : ["TESTE", "ATIVO", "INADIMPLENTE"];

  const escritorios = await prismaPlataforma().escritorio.findMany({
    where: { status: { in: alcance } },
    select: { id: true },
  });

  const modulo = MODULO_DO_TRABALHO[tipo];
  let agendados = 0;

  for (const escritorio of escritorios) {
    if (modulo && !(await moduloAtivo(escritorio.id, modulo))) continue;
    try {
      await enfileirar(tipo, escritorio.id, dados);
    } catch (erro) {
      // Escritorio purgado entre a lista e a fila: a chave estrangeira recusa.
      // Pula ele, e so ele — parar aqui deixaria os escritorios seguintes sem
      // a rotina da vez.
      if ((erro as { code?: string }).code === "P2003") continue;
      throw erro;
    }
    agendados += 1;
  }
  return agendados;
}
