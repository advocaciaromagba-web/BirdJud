// Depois que o cliente confirma o envio: avisar o escritorio e, com a
// identidade na mao e o modulo de IA, fazer o primeiro cadastro (ou completar
// o que existe). As travas moram em cadastro-pelo-pedido-regras.ts.
import { Prisma } from "@prisma/client";
import { comEscritorio, semEscritorio } from "./prisma";
import * as disco from "./armazenamento";
import { enfileirar } from "./fila";
import { moduloAtivo } from "./modulos";
import { registrarConsumo } from "./consumo";
import { avisarDocumentosRecebidos } from "./avisos";
import { garantirCodigo } from "./codigos-do-escritorio";
import { MAXIMO_DE_ANEXOS, MAXIMO_DE_BYTES, milTokens, pedirSobreDocumentos, type Anexo } from "./ia";
import { interpretar, montarInstrucao, type Leitura } from "./leitura-documento";
import { decidirPreenchimento, instrucaoDaPasta, motivoDeNaoSerDoCliente, ROTULO_DO_CAMPO, type ClienteParaCompletar } from "./cadastro-pelos-documentos";
import { gravarOQueFalta } from "./completar-cadastro";
import { decidirCadastroDoPedido } from "./cadastro-pelo-pedido-regras";
import type { Conclusao } from "./pedido-de-documentos";

/** Os itens que identificam a pessoa: sao os unicos que a IA le aqui. */
const PESSOAIS = ["identidade", "cpf", "residencia"];

const SISTEMA =
  "Você é um assistente de cadastro de um escritório de advocacia. " +
  "Você lê documentos e devolve só o que está escrito neles; na dúvida, não devolve.";

const VAZIO: Omit<ClienteParaCompletar, "nome"> = { documento: null, rg: null, nascimento: null, nacionalidade: null, estadoCivil: null, profissao: null, endereco: null };

/** Chamado pela rota publica, logo depois de o envio ser confirmado. */
export async function depoisDeEnviado(r: Extract<Conclusao, { enviado: true }>): Promise<void> {
  const pedido = await comEscritorio(r.escritorioId, (db) => db.pedidoDeDocumentos.findFirst({ where: { id: r.pedidoId }, select: { criadoPorId: true } }));
  await avisarDocumentosRecebidos(r.escritorioId, { id: r.pedidoId, nome: r.nome, arquivos: r.arquivos, faltou: r.faltou, criadoPorId: pedido?.criadoPorId ?? null });
  await enfileirar("LEMBRAR", r.escritorioId);
  // A leitura leva dezenas de segundos: vai para o trabalhador, nao fica na
  // chamada de quem esta com o celular na mao.
  if (await moduloAtivo(r.escritorioId, "IA")) await enfileirar("CADASTRO_DO_PEDIDO", r.escritorioId, { pedidoId: r.pedidoId });
}

async function anotar(escritorioId: string, pedidoId: string, cadastro: "FEITO" | "CONFERIR" | "NAO_FEITO", recado: string, extra: { clienteId?: string; dados?: unknown } = {}) {
  await comEscritorio(escritorioId, (db) =>
    db.pedidoDeDocumentos.updateMany({
      where: { id: pedidoId },
      data: {
        cadastro,
        cadastroRecado: recado.slice(0, 600),
        ...(extra.clienteId ? { clienteId: extra.clienteId } : {}),
        cadastroDados: extra.dados === undefined ? undefined : (extra.dados as object),
      },
    }),
  );
}

/** Liga ao cliente o pedido e os arquivos que chegaram por ele: caem na pasta do cliente. */
async function ligarAoCliente(escritorioId: string, pedidoId: string, clienteId: string) {
  await comEscritorio(escritorioId, async (db) => {
    await db.arquivo.updateMany({ where: { pedidoId, clienteId: null }, data: { clienteId } });
    await db.pedidoDeDocumentos.updateMany({ where: { id: pedidoId }, data: { clienteId } });
  });
}

const rotulos = (campos: string[]) => campos.map((c) => ROTULO_DO_CAMPO[c as keyof typeof ROTULO_DO_CAMPO] ?? c).join(", ");

async function completar(escritorioId: string, pedidoId: string, clienteId: string, leitura: Leitura): Promise<void> {
  const cliente = await comEscritorio(escritorioId, (db) =>
    db.cliente.findFirst({ where: { id: clienteId }, select: { nome: true, documento: true, rg: true, nascimento: true, nacionalidade: true, estadoCivil: true, profissao: true, endereco: true } }),
  );
  if (!cliente) return anotar(escritorioId, pedidoId, "NAO_FEITO", "O cadastro não foi encontrado.");
  const gravados = await gravarOQueFalta(escritorioId, clienteId, decidirPreenchimento(cliente, leitura));
  await ligarAoCliente(escritorioId, pedidoId, clienteId);
  await anotar(
    escritorioId,
    pedidoId,
    "FEITO",
    gravados.length
      ? `Cadastro de ${cliente.nome} completado pelos documentos: ${rotulos(gravados)}. Confira na ficha.`
      : `Os documentos foram guardados na pasta de ${cliente.nome}. O cadastro já tinha o que eles trazem.`,
    { clienteId },
  );
}

async function criar(escritorioId: string, pedidoId: string, nome: string, leitura: Leitura): Promise<void> {
  const pedido = await comEscritorio(escritorioId, (db) => db.pedidoDeDocumentos.findFirst({ where: { id: pedidoId }, select: { telefone: true, email: true } }));
  const decisao = decidirPreenchimento({ ...VAZIO, nome }, leitura);
  const { endereco, nascimento, ...texto } = decisao.preencher;
  const campos = Object.keys(decisao.preencher);
  const cliente = await comEscritorio(escritorioId, (db) =>
    db.cliente.create({
      data: semEscritorio({
        nome,
        // Telefone e e-mail sao os que o ESCRITORIO informou no pedido, nunca os lidos no papel.
        telefone: pedido?.telefone ?? null,
        email: pedido?.email ?? null,
        ...texto,
        ...(nascimento ? { nascimento: new Date(`${nascimento}T00:00:00Z`) } : {}),
        ...(endereco ? { endereco: { ...endereco, rua: endereco.logradouro } } : {}),
        camposLidosPorIA: campos,
        observacoes: "Cadastro criado pelos documentos enviados pelo link do pedido. Confira com os arquivos.",
      }),
      select: { id: true, nome: true },
    }),
  );
  await garantirCodigo(escritorioId, cliente.id).catch((erro) => console.error(`codigo de atendimento: ${(erro as Error).message}`));
  await ligarAoCliente(escritorioId, pedidoId, cliente.id);
  await anotar(escritorioId, pedidoId, "FEITO", `Cadastro de ${cliente.nome} criado pelos documentos${campos.length ? `: ${rotulos(campos)}` : ""}. Confira na ficha.`, { clienteId: cliente.id });
}

/** O trabalho da fila: le os documentos pessoais do pedido e cadastra, completa ou deixa para o escritorio. */
export async function cadastrarPeloPedido(escritorioId: string, pedidoId: string): Promise<void> {
  const pedido = await comEscritorio(escritorioId, (db) =>
    db.pedidoDeDocumentos.findFirst({
      where: { id: pedidoId },
      select: {
        id: true,
        nome: true,
        clienteId: true,
        cadastro: true,
        criadoPorId: true,
        arquivos: { where: { itemDoPedido: { in: PESSOAIS } }, orderBy: { criadoEm: "asc" }, select: { id: true, nome: true, tipo: true, tamanhoBytes: true, itemDoPedido: true } },
      },
    }),
  );
  // Rodar duas vezes nao cadastra duas vezes.
  if (!pedido || pedido.cadastro) return;
  if (!pedido.arquivos.some((a) => a.itemDoPedido === "identidade")) {
    return anotar(escritorioId, pedidoId, "NAO_FEITO", "O documento de identidade não foi enviado: sem ele o cadastro não é feito sozinho.");
  }

  // A identidade primeiro: e ela que diz de quem sao os papeis.
  const ordem = [...pedido.arquivos].sort((a, b) => PESSOAIS.indexOf(a.itemDoPedido ?? "") - PESSOAIS.indexOf(b.itemDoPedido ?? ""));
  const anexos: Anexo[] = [];
  let bytes = 0;
  for (const a of ordem) {
    if (anexos.length >= MAXIMO_DE_ANEXOS || bytes + a.tamanhoBytes > MAXIMO_DE_BYTES) continue;
    const dados = await disco.ler(escritorioId, a.id).catch(() => null);
    if (!dados?.byteLength) continue;
    anexos.push({ nome: a.nome, tipo: a.tipo, dados });
    bytes += dados.byteLength;
  }
  if (anexos.length === 0) return anotar(escritorioId, pedidoId, "NAO_FEITO", "Os arquivos enviados não puderam ser abertos para a leitura.");

  const resultado = await pedirSobreDocumentos(SISTEMA, anexos, `${montarInstrucao("CLIENTE")}\n${instrucaoDaPasta(pedido.nome)}`, "medium");
  const leitura = interpretar("CLIENTE", resultado.texto);
  await comEscritorio(escritorioId, (db) =>
    db.analiseIA.create({
      data: semEscritorio({
        usuarioId: pedido.criadoPorId,
        tipo: "LEITURA_PEDIDO",
        modelo: resultado.modelo,
        resultado: JSON.stringify({ pedidoId, lidos: anexos.map((a) => a.nome), leitura }),
        tokensEntrada: resultado.tokensEntrada,
        tokensSaida: resultado.tokensSaida,
      }),
    }),
  );
  await registrarConsumo(escritorioId, "IA_MIL_TOKENS", milTokens(resultado.tokensEntrada, resultado.tokensSaida));

  // Pedido feito para um cliente ja cadastrado: so completa, e so se os
  // documentos forem dele.
  if (pedido.clienteId) {
    const cliente = await comEscritorio(escritorioId, (db) => db.cliente.findFirst({ where: { id: pedido.clienteId! }, select: { nome: true, documento: true } }));
    if (!cliente) return anotar(escritorioId, pedidoId, "NAO_FEITO", "O cadastro do pedido não existe mais.");
    const motivo = motivoDeNaoSerDoCliente(cliente, leitura);
    if (motivo) return anotar(escritorioId, pedidoId, "NAO_FEITO", motivo);
    return completar(escritorioId, pedidoId, pedido.clienteId, leitura);
  }

  const clientes = await comEscritorio(escritorioId, (db) => db.cliente.findMany({ select: { id: true, nome: true, documento: true }, take: 20000 }));
  const decisao = decidirCadastroDoPedido({ nomeDoPedido: pedido.nome, leitura, clientes });
  if (decisao.acao === "NADA") return anotar(escritorioId, pedidoId, "NAO_FEITO", decisao.motivo);
  if (decisao.acao === "COMPLETAR") return completar(escritorioId, pedidoId, decisao.clienteId, leitura);
  if (decisao.acao === "CONFERIR") return anotar(escritorioId, pedidoId, "CONFERIR", decisao.motivo, { dados: { leitura, candidatoId: decisao.clienteId, nome: decisao.nome } });
  return criar(escritorioId, pedidoId, decisao.nome, leitura);
}

/** A resposta do escritorio a conferencia: e a mesma pessoa (completa) ou e outra (cria). */
export async function resolverConferencia(escritorioId: string, pedidoId: string, mesmaPessoa: boolean): Promise<boolean> {
  const pedido = await comEscritorio(escritorioId, (db) => db.pedidoDeDocumentos.findFirst({ where: { id: pedidoId, cadastro: "CONFERIR" }, select: { cadastroDados: true } }));
  const dados = pedido?.cadastroDados as { leitura?: Leitura; candidatoId?: string; nome?: string } | null | undefined;
  if (!dados?.leitura || !dados.candidatoId || !dados.nome) return false;
  // Sai do estado de conferencia ANTES de gravar: dois cliques nao criam dois cadastros.
  const mudou = await comEscritorio(escritorioId, (db) => db.pedidoDeDocumentos.updateMany({ where: { id: pedidoId, cadastro: "CONFERIR" }, data: { cadastro: null, cadastroDados: Prisma.DbNull } }));
  if (mudou.count === 0) return false;
  if (mesmaPessoa) await completar(escritorioId, pedidoId, dados.candidatoId, dados.leitura);
  else await criar(escritorioId, pedidoId, dados.nome, dados.leitura);
  return true;
}
