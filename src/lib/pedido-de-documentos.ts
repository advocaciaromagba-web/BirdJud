// Pedir documentos ao cliente por link e QR Code (07/12/2026, vindo do
// sistema da Advocacia Roma). O escritorio monta a lista; o cliente abre o
// link no celular, fotografa cada documento e envia.
//
// E a primeira pagina do sistema em que alguem de FORA envia arquivo sem
// login. Do outro lado pode estar qualquer pessoa com o link, entao:
//   - o link da direito a uma coisa so: mandar arquivo para AQUELE pedido.
//     Nao mostra documento de volta, nao lista nome de arquivo, nao baixa nada;
//   - token de 32 bytes aleatorios; o pedido vence em 30 dias e pode ser
//     cancelado;
//   - todo arquivo e conferido pelo conteudo (arquivo-recebido.ts);
//   - tetos por arquivo, por documento e por pedido;
//   - apagar exige que o arquivo seja daquele pedido, e so enquanto aberto.
import { randomBytes } from "node:crypto";
import { comEscritorio, prismaPlataforma, semEscritorio } from "./prisma";
import { guardarArquivo, apagarArquivo } from "./arquivos";
import { limparArquivoRecebido } from "./arquivo-recebido";
import { dominioDaPlataforma } from "./dominio";
import QRCode from "qrcode";
import { itensGravados, mensagemDoPedido, nomeDoArquivo, oQueFalta, type ItemDoPedido } from "./documentos-por-acao";
import { telefoneParaWaMe } from "./codigo-de-atendimento";

export const VALIDADE_DIAS = 30;
export const MAXIMO_POR_ARQUIVO_MB = 12;
export const MAXIMO_POR_ITEM = 12;
export const MAXIMO_POR_PEDIDO = 120;

const DIA = 24 * 60 * 60 * 1000;

export class PedidoRecusado extends Error {
  constructor(
    mensagem: string,
    readonly status = 400,
  ) {
    super(mensagem);
    this.name = "PedidoRecusado";
  }
}

export function novoToken(): string {
  return randomBytes(32).toString("base64url");
}

/** O formato do token, antes de ir ao banco: o que nao tem a forma nem e procurado. */
export function tokenTemForma(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function enderecoDoPedido(slug: string, token: string): string {
  return `https://${slug}.${dominioDaPlataforma()}/enviar/${token}`;
}

export type NovoPedido = {
  clienteId?: string | null;
  nome?: string | null;
  telefone?: string | null;
  email?: string | null;
  acao: string;
  itens: ItemDoPedido[];
};

export async function criarPedido(escritorioId: string, criadoPorId: string, novo: NovoPedido) {
  return comEscritorio(escritorioId, async (db) => {
    let nome = (novo.nome ?? "").trim();
    let telefone = (novo.telefone ?? "").trim() || null;
    let email = (novo.email ?? "").trim() || null;
    if (novo.clienteId) {
      const cliente = await db.cliente.findFirst({ where: { id: novo.clienteId }, select: { nome: true, telefone: true, email: true } });
      if (!cliente) throw new PedidoRecusado("Cliente não encontrado.");
      // O contato e o do CADASTRO: o link nao sai para numero digitado na hora.
      nome = cliente.nome;
      telefone = cliente.telefone;
      email = cliente.email;
    }
    if (nome.length < 2) throw new PedidoRecusado("Diga o nome de quem vai enviar os documentos.");
    return db.pedidoDeDocumentos.create({
      data: semEscritorio({
        token: novoToken(),
        clienteId: novo.clienteId || null,
        nome: nome.slice(0, 160),
        telefone,
        email,
        acao: novo.acao,
        itens: novo.itens,
        expiraEm: new Date(Date.now() + VALIDADE_DIAS * DIA),
        criadoPorId,
      }),
    });
  });
}

export type PedidoNaLista = {
  id: string;
  token: string;
  nome: string;
  clienteId: string | null;
  telefone: string | null;
  acao: string;
  situacao: "ABERTO" | "ENVIADO" | "CANCELADO" | "VENCIDO";
  criadoEm: Date;
  enviadoEm: Date | null;
  expiraEm: Date;
  itens: (ItemDoPedido & { recebidos: number })[];
  arquivos: number;
  cadastro: string | null;
  cadastroRecado: string | null;
};

function situacaoDe(p: { situacao: string; expiraEm: Date }, agora = new Date()): PedidoNaLista["situacao"] {
  if (p.situacao === "ABERTO" && p.expiraEm.getTime() < agora.getTime()) return "VENCIDO";
  return p.situacao === "ENVIADO" || p.situacao === "CANCELADO" ? p.situacao : "ABERTO";
}

function contar(arquivos: { itemDoPedido: string | null }[]): Record<string, number> {
  const por: Record<string, number> = {};
  for (const a of arquivos) if (a.itemDoPedido) por[a.itemDoPedido] = (por[a.itemDoPedido] ?? 0) + 1;
  return por;
}

export async function pedidosDoEscritorio(escritorioId: string, limite = 60): Promise<PedidoNaLista[]> {
  const pedidos = await comEscritorio(escritorioId, (db) =>
    db.pedidoDeDocumentos.findMany({
      orderBy: { criadoEm: "desc" },
      take: limite,
      include: { arquivos: { select: { itemDoPedido: true } } },
    }),
  );
  return pedidos.map((p) => {
    const por = contar(p.arquivos);
    return {
      id: p.id,
      token: p.token,
      nome: p.nome,
      clienteId: p.clienteId,
      telefone: p.telefone,
      acao: p.acao,
      situacao: situacaoDe(p),
      criadoEm: p.criadoEm,
      enviadoEm: p.enviadoEm,
      expiraEm: p.expiraEm,
      itens: itensGravados(p.itens).map((i) => ({ ...i, recebidos: por[i.chave] ?? 0 })),
      arquivos: p.arquivos.length,
      cadastro: p.cadastro,
      cadastroRecado: p.cadastroRecado,
    };
  });
}

/** Cancela: o link para de aceitar arquivo. O que ja chegou fica guardado. */
export async function cancelarPedido(escritorioId: string, id: string): Promise<boolean> {
  const r = await comEscritorio(escritorioId, (db) => db.pedidoDeDocumentos.updateMany({ where: { id, situacao: "ABERTO" }, data: { situacao: "CANCELADO" } }));
  return r.count > 0;
}

// ---------------------------------------------------------------------------
// O lado publico: tudo entra pelo token.
// ---------------------------------------------------------------------------

type PedidoAchado = { id: string; escritorioId: string; situacao: PedidoNaLista["situacao"]; nome: string; clienteId: string | null; itens: ItemDoPedido[]; criadoPorId: string | null };

/**
 * O pedido do token, ou null. Lido pelo plano de controle porque aqui nao ha
 * sessao que diga o escritorio: o token E a credencial, e so o que tem a forma
 * certa chega ao banco. Escritorio encerrado nao recebe mais nada.
 */
export async function pedidoDoToken(token: string): Promise<(PedidoAchado & { escritorio: { nome: string; slug: string } }) | null> {
  if (!tokenTemForma(token)) return null;
  const p = await prismaPlataforma().pedidoDeDocumentos.findUnique({
    where: { token },
    select: { id: true, escritorioId: true, situacao: true, expiraEm: true, nome: true, clienteId: true, itens: true, criadoPorId: true, escritorio: { select: { nome: true, slug: true, status: true } } },
  });
  if (!p || p.escritorio.status === "ENCERRADO") return null;
  return {
    id: p.id,
    escritorioId: p.escritorioId,
    situacao: situacaoDe(p),
    nome: p.nome,
    clienteId: p.clienteId,
    itens: itensGravados(p.itens),
    criadoPorId: p.criadoPorId,
    escritorio: { nome: p.escritorio.nome, slug: p.escritorio.slug },
  };
}

export type VisaoPublica = {
  situacao: PedidoNaLista["situacao"];
  escritorio: string;
  primeiroNome: string;
  /** De cada item, so QUANTOS arquivos chegaram e o id de cada um (para apagar). Nunca o nome nem o conteudo. */
  itens: (ItemDoPedido & { recebidos: string[] })[];
};

async function arquivosDoPedido(escritorioId: string, pedidoId: string) {
  return comEscritorio(escritorioId, (db) =>
    db.arquivo.findMany({ where: { pedidoId }, select: { id: true, itemDoPedido: true }, orderBy: { criadoEm: "asc" } }),
  );
}

export async function visaoPublica(token: string): Promise<VisaoPublica | null> {
  const p = await pedidoDoToken(token);
  if (!p) return null;
  const arquivos = p.situacao === "ABERTO" ? await arquivosDoPedido(p.escritorioId, p.id) : [];
  return {
    situacao: p.situacao,
    escritorio: p.escritorio.nome,
    primeiroNome: p.nome.trim().split(/\s+/)[0] ?? "",
    itens: p.itens.map((i) => ({ ...i, recebidos: arquivos.filter((a) => a.itemDoPedido === i.chave).map((a) => a.id) })),
  };
}

async function abertoOuRecusa(token: string): Promise<PedidoAchado> {
  const p = await pedidoDoToken(token);
  if (!p) throw new PedidoRecusado("Este link não existe ou não vale mais.", 404);
  if (p.situacao !== "ABERTO") {
    throw new PedidoRecusado(
      p.situacao === "ENVIADO" ? "Estes documentos já foram enviados. Se faltou algum, peça um novo link ao escritório." : "Este link não vale mais. Peça um novo ao escritório.",
      410,
    );
  }
  return p;
}

export async function receberArquivo(token: string, itemChave: string, conteudo: Buffer): Promise<{ id: string }> {
  const p = await abertoOuRecusa(token);
  const item = p.itens.find((i) => i.chave === itemChave);
  if (!item) throw new PedidoRecusado("Este documento não faz parte do pedido.");
  if (conteudo.byteLength > MAXIMO_POR_ARQUIVO_MB * 1024 * 1024) throw new PedidoRecusado(`Arquivo maior que ${MAXIMO_POR_ARQUIVO_MB} MB.`, 413);

  const ja = await arquivosDoPedido(p.escritorioId, p.id);
  if (ja.length >= MAXIMO_POR_PEDIDO) throw new PedidoRecusado("Este pedido já recebeu o máximo de arquivos. Fale com o escritório.", 409);
  const doItem = ja.filter((a) => a.itemDoPedido === itemChave).length;
  if (doItem >= MAXIMO_POR_ITEM) throw new PedidoRecusado(`Este documento já tem ${MAXIMO_POR_ITEM} arquivos. Apague um para mandar outro.`, 409);

  const limpo = await limparArquivoRecebido(conteudo);
  const guardado = await guardarArquivo(p.escritorioId, {
    nome: nomeDoArquivo(item.chave, item.nome, doItem + 1, limpo.extensao),
    tipo: limpo.tipo,
    conteudo: limpo.conteudo,
    usuarioId: null,
    // Com cadastro, ja cai na pasta do cliente; sem, fica so no pedido.
    clienteId: p.clienteId,
    descricao: `Enviado por ${p.nome}, pelo link do pedido de documentos.`.slice(0, 200),
    pedidoId: p.id,
    itemDoPedido: item.chave,
  });
  return { id: guardado.id };
}

/** Apaga uma foto que a pessoa acabou de mandar (saiu torta). So do proprio pedido, e so enquanto aberto. */
export async function apagarDoPedido(token: string, arquivoId: string): Promise<void> {
  const p = await abertoOuRecusa(token);
  const arquivo = await comEscritorio(p.escritorioId, (db) => db.arquivo.findFirst({ where: { id: arquivoId, pedidoId: p.id }, select: { id: true } }));
  if (!arquivo) throw new PedidoRecusado("Arquivo não encontrado neste pedido.", 404);
  await apagarArquivo(p.escritorioId, arquivo.id);
}

export type Conclusao =
  | { enviado: false; falta: { obrigatorios: string[]; outros: string[] } }
  | { enviado: true; pedidoId: string; escritorioId: string; nome: string; arquivos: number; faltou: string[] };

/**
 * Dois passos, tambem no servidor: sem `ciente`, devolve o que falta e nao
 * envia nada. A conferencia usa o que DE FATO chegou, nao o que a tela do
 * celular diz. Faltando documento OBRIGATORIO, nao envia nem com `ciente`.
 */
export async function concluirPedido(token: string, ciente: boolean): Promise<Conclusao> {
  const p = await abertoOuRecusa(token);
  const arquivos = await arquivosDoPedido(p.escritorioId, p.id);
  if (arquivos.length === 0) throw new PedidoRecusado("Nenhum documento foi enviado ainda.");
  const falta = oQueFalta(p.itens, contar(arquivos));
  if (falta.obrigatorios.length > 0 || (!ciente && falta.outros.length > 0)) {
    return { enviado: false, falta: { obrigatorios: falta.obrigatorios.map((i) => i.nome), outros: falta.outros.map((i) => i.nome) } };
  }
  const mudou = await comEscritorio(p.escritorioId, (db) =>
    db.pedidoDeDocumentos.updateMany({ where: { id: p.id, situacao: "ABERTO" }, data: { situacao: "ENVIADO", enviadoEm: new Date() } }),
  );
  if (mudou.count === 0) throw new PedidoRecusado("Estes documentos já foram enviados.", 410);
  return { enviado: true, pedidoId: p.id, escritorioId: p.escritorioId, nome: p.nome, arquivos: arquivos.length, faltou: falta.outros.map((i) => i.nome) };
}

/** O que a tela precisa para entregar o pedido: o link, o QR e o WhatsApp ja escrito. */
export async function entregaDoPedido(escritorioId: string, pedido: { token: string; nome: string; telefone: string | null; itens: unknown }) {
  const e = await prismaPlataforma().escritorio.findUniqueOrThrow({ where: { id: escritorioId }, select: { slug: true, nome: true } });
  const link = enderecoDoPedido(e.slug, pedido.token);
  const mensagem = mensagemDoPedido(pedido.nome, e.nome, itensGravados(pedido.itens), link);
  // O numero e o do pedido, que para cliente cadastrado veio do cadastro.
  const numero = telefoneParaWaMe(pedido.telefone);
  return {
    link,
    qr: await QRCode.toDataURL(link, { errorCorrectionLevel: "M", margin: 2, width: 480 }),
    whatsapp: numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}` : null,
    mensagem,
  };
}
