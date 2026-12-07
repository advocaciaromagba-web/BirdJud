// A lista de documentos que o escritorio pede, por tipo de acao (07/12/2026,
// vindo do sistema da Advocacia Roma). Puro.
//
// Em codigo, e nao perguntado a IA a cada pedido: a lista de uma trabalhista
// tem de ser a mesma na segunda e na sexta. Quem pede tira e acrescenta
// itens na hora.
//
// REGRA: so os documentos PESSOAIS sao obrigatorios. O cliente manda o que
// tem; antes de enviar ve o que falta e confirma.
//
// Nenhuma lista pede senha (nem a do GOV.BR): a pagina e publica, e senha
// pedida por link e o formato de um golpe. Item escrito a mao que peca senha
// e recusado.

export type ItemDoPedido = {
  /** Estavel dentro do pedido: e o que liga o arquivo ao item. */
  chave: string;
  nome: string;
  /** Uma linha para o cliente saber o que fotografar. */
  ajuda?: string;
  obrigatorio: boolean;
};

/** Os tres que identificam a pessoa. Sao tambem os que a IA le para o cadastro. */
export const PESSOAIS: ItemDoPedido[] = [
  { chave: "identidade", nome: "Documento de identidade com foto (RG, CIN ou CNH)", ajuda: "Frente e verso, sem cortar as bordas.", obrigatorio: true },
  { chave: "cpf", nome: "CPF", ajuda: "Só se o número não aparecer no documento de identidade.", obrigatorio: false },
  { chave: "residencia", nome: "Comprovante de residência dos últimos 3 meses", ajuda: "Conta de luz, água, telefone ou internet.", obrigatorio: true },
];

const item = (chave: string, nome: string, ajuda?: string): ItemDoPedido => ({ chave, nome, ajuda, obrigatorio: false });

export const ACOES = ["TRABALHISTA", "RURAL", "PREVIDENCIARIO", "FAMILIA", "CONSUMIDOR", "CIVEL", "OUTRA"] as const;
export type Acao = (typeof ACOES)[number];

export const ROTULO_DA_ACAO: Record<Acao, string> = {
  TRABALHISTA: "Reclamação trabalhista",
  RURAL: "Dívida e crédito rural",
  PREVIDENCIARIO: "INSS e previdência",
  FAMILIA: "Família (divórcio, pensão, guarda, inventário)",
  CONSUMIDOR: "Consumidor e bancos",
  CIVEL: "Cível e contratos",
  OUTRA: "Outra ação",
};

const DA_ACAO: Record<Acao, ItemDoPedido[]> = {
  TRABALHISTA: [
    item("ctps", "Carteira de trabalho", "As páginas da foto, da qualificação e do contrato. Se for digital, o PDF do aplicativo."),
    item("contrato-trabalho", "Contrato de trabalho e aditivos"),
    item("holerites", "Holerites (contracheques)", "Os que tiver, de preferência os últimos 12 meses."),
    item("rescisao", "Termo de rescisão e aviso prévio"),
    item("fgts", "Extrato do FGTS"),
    item("ponto", "Cartões ou registros de ponto"),
    item("conversas", "Conversas, e-mails e fotos que provem o que aconteceu", "Prints de WhatsApp com a data visível."),
    item("atestados", "Atestados e laudos médicos", "Se a ação envolver doença ou acidente."),
  ],
  RURAL: [
    item("cedula", "Cédula ou contrato do financiamento rural"),
    item("extrato-divida", "Extrato de evolução da dívida", "O banco é obrigado a fornecer."),
    item("notificacao", "Notificação ou carta de cobrança do banco"),
    item("matricula", "Matrícula do imóvel rural", "Atualizada, do cartório de registro de imóveis."),
    item("car-ccir", "CAR, CCIR e ITR da propriedade"),
    item("laudo-safra", "Laudo de perda de safra ou relatório técnico"),
    item("notas-producao", "Notas fiscais de venda da produção e de compra de insumos"),
    item("seguro", "Apólice de seguro rural ou Proagro"),
  ],
  PREVIDENCIARIO: [
    item("cnis", "Extrato do CNIS", "Tirado no aplicativo ou site Meu INSS."),
    item("ctps", "Carteira de trabalho", "Todas as que tiver."),
    item("carta-inss", "Carta de concessão ou de indeferimento do INSS"),
    item("processo-inss", "Cópia do processo administrativo do INSS"),
    item("laudos", "Laudos, exames e atestados médicos", "Para benefício por incapacidade."),
    item("carnes", "Carnês e guias de contribuição"),
    item("prova-rural", "Documentos da atividade rural", "Para aposentadoria rural: notas, contratos, certidões."),
  ],
  FAMILIA: [
    item("certidao-casamento", "Certidão de casamento ou de nascimento", "Atualizada."),
    item("certidao-filhos", "Certidão de nascimento dos filhos"),
    item("renda", "Comprovantes de renda", "Seus e, se tiver, da outra parte."),
    item("despesas", "Comprovantes das despesas dos filhos", "Escola, plano de saúde, remédios."),
    item("bens", "Documentos dos bens", "Imóveis, veículos, contas."),
    item("obito", "Certidão de óbito", "Para inventário."),
  ],
  CONSUMIDOR: [
    item("contrato", "Contrato ou proposta assinada"),
    item("faturas", "Faturas, boletos e comprovantes de pagamento"),
    item("extratos", "Extratos da conta ou do cartão", "Com os lançamentos discutidos."),
    item("protocolos", "Protocolos de atendimento e reclamações"),
    item("negativacao", "Comprovante de negativação", "Consulta ao Serasa ou SPC."),
    item("conversas", "Conversas, e-mails e prints"),
  ],
  CIVEL: [
    item("contrato", "Contrato e aditivos"),
    item("comprovantes", "Comprovantes de pagamento e recibos"),
    item("notificacoes", "Notificações enviadas ou recebidas"),
    item("conversas", "Conversas, e-mails e fotos que provem os fatos"),
    item("documentos-bem", "Documentos do imóvel ou do veículo", "Quando a ação tratar de um bem."),
  ],
  OUTRA: [],
};

export function ehAcao(valor: unknown): valor is Acao {
  return typeof valor === "string" && (ACOES as readonly string[]).includes(valor);
}

/** A lista inteira sugerida para a acao: os pessoais primeiro. */
export function itensDaAcao(acao: Acao): ItemDoPedido[] {
  return [...PESSOAIS, ...DA_ACAO[acao]];
}

export const MAXIMO_DE_ITENS = 30;

/** Pede senha, codigo de acesso ou credencial? Nenhum pedido pode. */
export function pedeSenha(texto: string): boolean {
  const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return /\b(senha|password|pin|token|codigo de (acesso|seguranca|verificacao)|login|usuario e senha|cvv)\b/.test(t);
}

/** Uma chave curta e estavel a partir do nome de um item escrito a mao. */
function chaveDe(nome: string, usadas: Set<string>): string {
  const base =
    nome
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "item";
  let chave = base;
  for (let n = 2; usadas.has(chave); n += 1) chave = `${base}-${n}`;
  return chave;
}

/**
 * A lista que o escritorio montou, pronta para gravar — ou o motivo da recusa.
 * Os obrigatorios sao SEMPRE os pessoais (identidade e residencia): a tela nao
 * decide isso, para um pedido nao nascer exigindo o que o cliente nao tem.
 */
export function montarItens(brutos: { chave?: string; nome: string; ajuda?: string }[]): { itens: ItemDoPedido[] } | { erro: string } {
  const usadas = new Set<string>();
  const itens: ItemDoPedido[] = [];
  for (const b of brutos) {
    const nome = (b.nome ?? "").trim().replace(/\s+/g, " ").slice(0, 160);
    if (nome.length < 2) continue;
    const ajuda = (b.ajuda ?? "").trim().slice(0, 240) || undefined;
    if (pedeSenha(nome) || (ajuda && pedeSenha(ajuda))) {
      return { erro: `"${nome}": o pedido não pode pedir senha nem código de acesso. Senha pedida por link é o formato de um golpe.` };
    }
    const pessoal = PESSOAIS.find((p) => p.chave === b.chave);
    const chave = pessoal && !usadas.has(pessoal.chave) ? pessoal.chave : chaveDe(nome, usadas);
    usadas.add(chave);
    itens.push({ chave, nome: pessoal?.nome ?? nome, ajuda: pessoal?.ajuda ?? ajuda, obrigatorio: pessoal?.obrigatorio ?? false });
  }
  if (itens.length === 0) return { erro: "Escolha ao menos um documento para pedir." };
  if (itens.length > MAXIMO_DE_ITENS) return { erro: `No máximo ${MAXIMO_DE_ITENS} documentos por pedido.` };
  return { itens };
}

/** Le a lista gravada (JSON) com seguranca: o que nao tiver forma de item sai. */
export function itensGravados(json: unknown): ItemDoPedido[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((x): x is ItemDoPedido => Boolean(x) && typeof x === "object" && typeof (x as ItemDoPedido).chave === "string" && typeof (x as ItemDoPedido).nome === "string")
    .map((x) => ({ chave: x.chave, nome: x.nome, ajuda: typeof x.ajuda === "string" ? x.ajuda : undefined, obrigatorio: x.obrigatorio === true }));
}

/** O que ainda nao chegou, separando o que e obrigatorio. Conferido com o que DE FATO chegou. */
export function oQueFalta(itens: ItemDoPedido[], recebidosPorItem: Record<string, number>): { obrigatorios: ItemDoPedido[]; outros: ItemDoPedido[] } {
  const faltam = itens.filter((i) => !(recebidosPorItem[i.chave] > 0));
  return { obrigatorios: faltam.filter((i) => i.obrigatorio), outros: faltam.filter((i) => !i.obrigatorio) };
}

/**
 * Nome do arquivo guardado: comeca pelo que o documento E, para a pasta do
 * cliente ficar legivel e para a leitura por IA saber escolher (o RG e o
 * comprovante de residencia sao reconhecidos pelo nome).
 */
export function nomeDoArquivo(itemChave: string, itemNome: string, ordem: number, extensao: string): string {
  const base =
    itemChave === "identidade"
      ? "RG ou CNH"
      : itemChave === "cpf"
        ? "CPF"
        : itemChave === "residencia"
          ? "Comprovante de residência"
          : itemNome.replace(/\(.*?\)/g, "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return `${base} - ${ordem}.${extensao}`;
}

/**
 * O texto que abre no WhatsApp do escritorio, com a relacao e o link ja
 * escritos. Quem aperta enviar e a pessoa. Diz que o link nao pede senha: e
 * o que o cliente precisa saber para desconfiar de um link que peca.
 */
export function mensagemDoPedido(nomeDeQuemEnvia: string, escritorio: string, itens: ItemDoPedido[], endereco: string): string {
  const primeiro = nomeDeQuemEnvia.trim().split(/\s+/)[0] ?? "";
  return [
    `Olá${primeiro ? `, ${primeiro}` : ""}. Aqui é do ${escritorio}.`,
    "Para dar andamento, precisamos destes documentos:",
    ...itens.map((i) => `• ${i.nome}${i.obrigatorio ? "" : " (se tiver)"}`),
    "",
    "Envie por este link, direto do celular, fotografando cada um:",
    endereco,
    "",
    "O link só serve para enviar os documentos. Ele não pede senha de nada.",
  ].join("\n");
}
