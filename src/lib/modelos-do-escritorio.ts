// O modelo no banco e no disco, e a peca pronta.
//
// A regra de preencher mora em modelos.ts, pura e testada; a mexida no .docx
// em docx.ts. Aqui so se guarda, se escolhe qual modelo vale e se junta os
// dados do cliente, do contrato e do escritorio.
import { garantirCodigo } from "./codigos-do-escritorio";
import { folhaDoCodigo } from "./codigo-de-atendimento";
import type { Prisma } from "@prisma/client";
import { comEscritorio, semEscritorio } from "./prisma";
import { gravar, ler, apagar } from "./armazenamento";
import { emReais, porExtenso } from "./dinheiro";
import { formatarDocumento } from "./documentos";
import { enderecoEmLinha, ehPessoaJuridica, qualificacao } from "./representantes";
import { clausulaDoMenor, porQuem, problemaDoMenor } from "./menor";
import { clausulaDoBeneficio, conferirBeneficio, comoSeContrata, percentualEmTexto, planoDoContrato, type TipoDeHonorario } from "./honorarios";
import {
  cidadeEData,
  enderecoEmLinha as enderecoDaSede,
  linhasDeAssinatura,
  qualificacaoDoEscritorio,
  qualificacaoDosAdvogados,
  sedeDe,
  type AdvogadoParaQualificar,
} from "./qualificacao";
import { ehFemininoPeloCadastro } from "./qualificacao";
import {
  lerTextos,
  montarDocx,
  trocarTextos,
  CAMINHO_DO_TEXTO,
  DocxInvalido,
  acrescentarAoCorpo,
  xmlDasLinhas,
} from "./docx";
import {
  camposDoModelo,
  estruturaDoDocumento,
  preencher,
  textoDoDocumento,
  ESPECIES,
  NOME_DA_ESPECIE,
  type Especie,
} from "./modelos";
import { montarPdf } from "./pdf";
import { contratoSobreBeneficio, MODELO_PADRAO, nomeDoArquivoPadrao } from "./modelos-padrao";
import { tetoDoBeneficio } from "./honorarios-do-escritorio";

export { DocxInvalido };

/** Teto do modelo. Papel timbrado com imagem passa de 1 MB sem querer. */
export const TAMANHO_MAXIMO_MB = 5;

/** Procuracao do INSS: cada campo obrigatorio e de onde o escritorio tira o dado. */
const DE_ONDE_VEM: Record<string, string> = {
  "cliente.nacionalidade": "a nacionalidade do cliente (está no RG ou na certidão)",
  "cliente.estado_civil": "o estado civil do cliente (certidão de casamento ou de nascimento)",
  "outorgante.identidade": "o RG do cliente (peça o documento de identidade)",
  "cliente.documento": "o CPF do cliente",
  "outorgante.profissao": "a profissão do cliente (pergunte a ele ou veja a carteira de trabalho)",
  "cliente.endereco": "o endereço do cliente (peça um comprovante de residência)",
  "procurador.nome": "um advogado que assine as peças (cadastre em Equipe, com OAB)",
  "procurador.nacionalidade": "a nacionalidade do advogado (em Equipe, Editar)",
  "procurador.estado_civil": "o estado civil do advogado (em Equipe, Editar)",
  "procurador.identidade": "a OAB ou o RG do advogado (em Equipe, Editar)",
  "procurador.cpf": "o CPF do advogado (em Equipe, Editar)",
  "procurador.endereco": "o endereço do escritório (em Configurações)",
};

export class ModeloRecusado extends Error {
  readonly status = 422;
  constructor(motivo: string) {
    super(motivo);
    this.name = "ModeloRecusado";
  }
}

export class ModeloNaoEncontrado extends Error {
  readonly status = 404;
  constructor() {
    super("Modelo não encontrado.");
    this.name = "ModeloNaoEncontrado";
  }
}

export function ehEspecie(valor: string): valor is Especie {
  return (ESPECIES as readonly string[]).includes(valor);
}

/**
 * Guarda o modelo que o escritorio enviou e o torna o vigente da especie.
 *
 * O anterior NAO e apagado: vira inativo. A peca que saiu ontem saiu daquele
 * texto, e um dia alguem vai perguntar qual era.
 */
export async function guardarModelo(
  escritorioId: string,
  especie: Especie,
  arquivo: { nome: string; conteudo: Buffer },
  enviadoPor: string | null = null,
): Promise<{ id: string; usados: string[]; desconhecidos: string[] }> {
  if (arquivo.conteudo.byteLength === 0) {
    throw new ModeloRecusado("O arquivo está vazio.");
  }
  if (arquivo.conteudo.byteLength > TAMANHO_MAXIMO_MB * 1024 * 1024) {
    throw new ModeloRecusado(`O modelo passa de ${TAMANHO_MAXIMO_MB} MB.`);
  }

  // Abrir antes de gravar: modelo que o sistema nao consegue ler nao entra,
  // senao o erro so apareceria na hora de emitir a peca para o cliente.
  const partes = await lerTextos(arquivo.conteudo);
  const usados = new Set<string>();
  const desconhecidos = new Set<string>();
  for (const xml of Object.values(partes)) {
    const c = camposDoModelo(xml);
    c.usados.forEach((u) => usados.add(u));
    c.desconhecidos.forEach((d) => desconhecidos.add(d));
  }
  const campos = {
    usados: [...usados].sort(),
    desconhecidos: [...desconhecidos].sort(),
  };

  const anterior = await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.findFirst({ where: { especie, ativo: true } }),
  );
  if (anterior) {
    await comEscritorio(escritorioId, (db) =>
      db.modeloDeDocumento.update({
        where: { id: anterior.id },
        data: { ativo: false, substituidoEm: new Date() },
      }),
    );
  }

  const criado = await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.create({
      data: semEscritorio({
        especie,
        nomeDoArquivo: arquivo.nome.slice(0, 200),
        tamanhoBytes: arquivo.conteudo.byteLength,
        hash: "",
        campos: campos as unknown as Prisma.InputJsonValue,
        enviadoPor,
      }),
      select: { id: true },
    }),
  );

  const { hash } = await gravar(escritorioId, criado.id, arquivo.conteudo);
  await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.update({ where: { id: criado.id }, data: { hash } }),
  );

  return { id: criado.id, ...campos };
}

/**
 * Exclui o modelo que o escritorio mandou; passa a valer o do sistema.
 *
 * Para so trocar qual sai na peca sem perder o arquivo, e fixarModelo. Aqui o
 * arquivo some do disco: e papel do escritorio, e ele pediu para tirar. O
 * registro fica inativo, com o nome e a data, para a conferencia.
 */
export async function voltarAoPadrao(
  escritorioId: string,
  especie: Especie,
): Promise<void> {
  const atual = await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.findFirst({ where: { especie, ativo: true } }),
  );
  if (!atual) throw new ModeloNaoEncontrado();

  await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.update({
      where: { id: atual.id },
      data: { ativo: false, substituidoEm: new Date() },
    }),
  );
  await apagar(escritorioId, atual.id);
}

export type ModeloVigente = {
  especie: Especie;
  /** O que sai na peca HOJE: true = o do escritorio; false = o do sistema. */
  doEscritorio: boolean;
  /** O escritorio tem um modelo proprio guardado, em uso ou nao. */
  temProprio: boolean;
  id: string | null;
  /** O nome do arquivo do escritorio, quando ha. */
  nomeDoArquivo: string;
  usados: string[];
  desconhecidos: string[];
  enviadoEm: Date | null;
};

export async function modelosVigentes(escritorioId: string): Promise<ModeloVigente[]> {
  const ativos = await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.findMany({ where: { ativo: true } }),
  );
  const porEspecie = new Map(ativos.map((m) => [m.especie, m]));

  return ESPECIES.map((especie) => {
    const m = porEspecie.get(especie);
    if (!m) {
      return {
        especie,
        doEscritorio: false,
        temProprio: false,
        id: null,
        nomeDoArquivo: nomeDoArquivoPadrao(especie),
        usados: [],
        desconhecidos: [],
        enviadoEm: null,
      };
    }
    const campos = (m.campos ?? {}) as { usados?: string[]; desconhecidos?: string[] };
    return {
      especie,
      doEscritorio: m.emUso,
      temProprio: true,
      id: m.id,
      nomeDoArquivo: m.nomeDoArquivo,
      usados: campos.usados ?? [],
      desconhecidos: campos.desconhecidos ?? [],
      enviadoEm: m.criadoEm,
    };
  });
}

/** Qual arquivo baixar: o que sai hoje, ou um dos dois de proposito. */
export type QualModelo = "VIGENTE" | "SISTEMA" | "ESCRITORIO";

/**
 * O .docx da especie.
 *
 * VIGENTE (o padrao, e o que a peca usa) e o do escritorio quando ele esta
 * fixado em uso; senao, o do sistema. SISTEMA e ESCRITORIO servem para baixar
 * um dos dois de proposito — para comparar, ou adaptar o do sistema mesmo
 * tendo o proprio guardado.
 */
export async function arquivoDoModelo(
  escritorioId: string,
  especie: Especie,
  qual: QualModelo = "VIGENTE",
  /** O modelo do SISTEMA tem uma versao propria para o honorario sobre beneficio. */
  sobreBeneficio = false,
): Promise<{ conteudo: Buffer; doEscritorio: boolean; nomeDoArquivo: string }> {
  const m =
    qual === "SISTEMA"
      ? null
      : await comEscritorio(escritorioId, (db) =>
          db.modeloDeDocumento.findFirst({ where: { especie, ativo: true } }),
        );
  if (qual === "ESCRITORIO" && !m) throw new ModeloNaoEncontrado();
  if (!m || (qual === "VIGENTE" && !m.emUso)) {
    return {
      conteudo: await montarDocx(especie === "CONTRATO" && sobreBeneficio ? contratoSobreBeneficio() : MODELO_PADRAO[especie]),
      doEscritorio: false,
      nomeDoArquivo: nomeDoArquivoPadrao(especie),
    };
  }
  return { conteudo: await ler(escritorioId, m.id), doEscritorio: true, nomeDoArquivo: m.nomeDoArquivo };
}

/**
 * Fixa qual modelo sai na peca: o do escritorio ou o do sistema.
 *
 * O arquivo do escritorio fica guardado nos dois casos — trocar e um clique,
 * e nada se perde. Fixar o do escritorio sem ter mandado um e erro.
 */
export async function fixarModelo(
  escritorioId: string,
  especie: Especie,
  usar: "ESCRITORIO" | "SISTEMA",
): Promise<void> {
  const atual = await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.findFirst({ where: { especie, ativo: true }, select: { id: true } }),
  );
  if (!atual) {
    if (usar === "SISTEMA") return;
    throw new ModeloNaoEncontrado();
  }
  await comEscritorio(escritorioId, (db) =>
    db.modeloDeDocumento.update({ where: { id: atual.id }, data: { emUso: usar === "ESCRITORIO" } }),
  );
}

/** Como a forma aparece na peca: em portugues, nao em caixa alta de banco. */
const NOME_DA_FORMA: Record<string, string> = {
  BOLETO: "boleto",
  PIX: "Pix",
  CARTAO: "cartao",
  QUALQUER: "Pix, boleto ou cartão, a escolha do CONTRATANTE",
};

const MES = [
  "janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function porExtensoData(d: Date): string {
  return `${d.getUTCDate()} de ${MES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

function emDia(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10).split("-").reverse().join("/") : null;
}

/**
 * O representante como vem do banco.
 *
 * `endereco` e coluna JSON, entao chega como `unknown`. A conversao fica aqui,
 * em um lugar so, em vez de cada rota empurrar um `as`.
 */
export type RepresentanteDoBanco = {
  nome: string;
  cpf: string;
  rg: string | null;
  nacionalidade: string | null;
  estadoCivil: string | null;
  profissao: string | null;
  mesmoEnderecoDaEmpresa: boolean;
  endereco: unknown;
  /** So no cliente menor (menor.ts). */
  parentesco?: string | null;
  email?: string | null;
};

type ParaQualificar = Parameters<typeof qualificacao>[0];

function comoRepresentante(r: RepresentanteDoBanco): ParaQualificar {
  return { ...r, endereco: (r.endereco ?? null) as ParaQualificar["endereco"] };
}

type Cliente = {
  nome: string;
  documento: string | null;
  email: string | null;
  telefone: string | null;
  endereco: unknown;
  rg?: string | null;
  nascimento?: Date | null;
  nacionalidade?: string | null;
  estadoCivil?: string | null;
  profissao?: string | null;
  /** Menor de idade: sai com quem o representa (menor.ts). */
  menor?: boolean;
};

const texto = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** "15/03/1980": data de nascimento como se escreve em documento. */
export function nascimentoEmTexto(d: Date | null | undefined): string | null {
  if (!d) return null;
  // Coluna DATE: meia-noite UTC. Formatar em UTC evita virar o dia anterior.
  return d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

/**
 * A qualificacao do cliente, como entra na peca.
 *
 * Pessoa fisica com o que houver no cadastro; pessoa juridica pelo
 * representante, porque quem assina por uma empresa e uma pessoa. O que nao
 * foi preenchido nao aparece — melhor uma qualificacao curta que uma com
 * "estado civil: ___" impresso.
 */
export function qualificacaoDoCliente(
  cliente: Cliente,
  representantes: RepresentanteDoBanco[] = [],
  hoje: Date = new Date(),
): string {
  const doc = cliente.documento ? formatarDocumento(cliente.documento) : null;
  const endereco = enderecoEmLinha((cliente.endereco ?? null) as never);

  // Pessoa fisica: nacionalidade, estado civil, profissao e RG, quando
  // houver, antes do CPF — e no feminino quando a propria pessoa escreveu
  // assim ("brasileira", "casada"). Sem esses campos, o texto e o de sempre.
  const pj = ehPessoaJuridica(cliente.documento);
  const f = !pj && ehFemininoPeloCadastro(cliente);
  const rg = pj ? null : texto(cliente.rg);
  const partes = [
    pj ? null : texto(cliente.nacionalidade),
    pj ? null : texto(cliente.estadoCivil),
    pj ? null : texto(cliente.profissao),
    rg ? `${f ? "portadora" : "portador"} do RG nº ${rg}` : null,
    doc ? `${f ? "inscrita" : pj ? "inscrita" : "inscrito"} no ${pj ? "CNPJ" : "CPF"} sob o nº ${doc}` : null,
    endereco ? `com endereço em ${endereco}` : null,
  ].filter(Boolean);

  const base = partes.length > 0 ? `${cliente.nome}, ${partes.join(", ")}` : cliente.nome;

  // Menor: no nome dele, com quem exerce o poder familiar. O endereco de quem
  // representa, quando "o mesmo", e o do menor.
  if (cliente.menor && !pj) {
    const clausula = clausulaDoMenor(
      { nascimento: cliente.nascimento, feminino: f },
      representantes.map((r) => ({
        parentesco: r.parentesco ?? null,
        qualificacao: qualificacao(comoRepresentante(r), (cliente.endereco ?? null) as never, porQuem(r.parentesco).feminino),
      })),
      hoje,
    );
    if (clausula) return `${base}, ${clausula}`;
  }

  if (ehPessoaJuridica(cliente.documento) && representantes.length > 0) {
    const quem = representantes
      .map((r) => qualificacao(comoRepresentante(r), (cliente.endereco ?? null) as never))
      .join("; ");
    return `${base}, neste ato representada por ${quem}`;
  }
  return base;
}

export type DadosDaPeca = {
  cliente: Cliente;
  representantes?: RepresentanteDoBanco[];
  escritorio: {
    nome: string;
    cidade: string | null;
    telefoneAtendimento: string | null;
    razaoSocial?: string | null;
    cnpj?: string | null;
    registroOab?: string | null;
    enderecos?: unknown;
  };
  /** Quem assina a peca pelo escritorio. */
  advogados?: AdvogadoParaQualificar[];
  processo?: { numero: string; vara: string | null; tribunal: string | null } | null;
  contrato?: {
    forma?: string;
    tipo: string;
    valorCentavos: number | null;
    entradaCentavos: number | null;
    percentualBp: number | null;
    parcelas: number;
    parcelasDoBeneficio?: number | null;
    primeiroVencimento: Date | null;
    descricao: string | null;
    ativo: boolean;
  } | null;
  /**
   * So para a procuracao: a acao desta via. Cliente com varias acoes
   * contratadas recebe uma procuracao por acao, cada uma com a sua finalidade.
   */
  acao?: string | null;
  /** So para o recibo: o que foi recebido. */
  recibo?: {
    valorCentavos: number;
    referenteA: string;
    forma: string | null;
    quando: Date;
  } | null;
  hoje?: Date;
  /**
   * De quem e a peca. Com ele, o CONTRATO sai com o codigo de atendimento do
   * cliente (criado na hora, se ainda nao houver) e a folha do codigo no fim.
   */
  clienteId?: string;
  /** Preenchido por gerarPeca a partir de clienteId; quem chama nao informa. */
  codigoDeAtendimento?: string | null;
};

/** Os valores de cada campo do modelo. null quando o cadastro nao tem. */
export function valoresDaPeca(d: DadosDaPeca): Record<string, string | null> {
  const hoje = d.hoje ?? new Date();
  const c = d.contrato ?? null;

  // O valor de cada parcela vem do mesmo calculo que emite a cobranca: o
  // contrato impresso e o boleto tem de dizer o mesmo numero.
  const plano = c
    ? planoDoContrato({
        tipo: c.tipo as TipoDeHonorario,
        parcelasDoBeneficio: c.parcelasDoBeneficio ?? null,
        valorCentavos: c.valorCentavos,
        entradaCentavos: c.entradaCentavos,
        percentualBp: c.percentualBp,
        parcelas: c.parcelas,
        primeiroVencimento: c.primeiroVencimento
          ? c.primeiroVencimento.toISOString().slice(0, 10)
          : null,
        descricao: c.descricao,
        ativo: c.ativo,
      })
    : null;
  const primeira = plano?.emiteSozinho ? plano.parcelas[0] : null;

  const procurador = (d.advogados ?? [])[0] ?? null;

  return {
    "cliente.nome": d.cliente.nome,
    "cliente.qualificacao": qualificacaoDoCliente(d.cliente, d.representantes ?? [], hoje),
    "cliente.documento": d.cliente.documento ? formatarDocumento(d.cliente.documento) : null,
    "cliente.endereco": enderecoEmLinha((d.cliente.endereco ?? null) as never) || null,
    "cliente.email": d.cliente.email,
    "cliente.telefone": d.cliente.telefone,
    "cliente.codigo_atendimento": d.codigoDeAtendimento ?? null,
    "cliente.rg": texto(d.cliente.rg),
    "cliente.nascimento": nascimentoEmTexto(d.cliente.nascimento),
    "cliente.nacionalidade": texto(d.cliente.nacionalidade),
    "cliente.estado_civil": texto(d.cliente.estadoCivil),
    "cliente.profissao": texto(d.cliente.profissao),
    // Procuracao do INSS: os campos do formulario do instituto. As duas
    // excecoes do menor (sem RG, sem profissao) nao afirmam nada que o
    // cadastro nao diga.
    "outorgante.identidade": texto(d.cliente.rg) ?? (d.cliente.menor ? "Certidão de nascimento" : null),
    "outorgante.profissao": texto(d.cliente.profissao) ?? (d.cliente.menor ? "menor de idade" : null),
    "outorgante.assinatura":
      d.cliente.menor && (d.representantes ?? []).length
        ? `${d.cliente.nome}, representado(a) por ${(d.representantes ?? []).map((r) => r.nome).join(" e ")}`
        : d.cliente.nome,
    // O formulario tem UM procurador: o primeiro advogado da peca.
    "procurador.nome": procurador?.nome ?? null,
    "procurador.nacionalidade": texto(procurador?.nacionalidade),
    "procurador.estado_civil": texto(procurador?.estadoCivil),
    "procurador.identidade": procurador?.oab ? `OAB ${procurador.oab}` : texto(procurador?.rg),
    "procurador.cpf": procurador?.cpf ? formatarDocumento(procurador.cpf) : null,
    "procurador.endereco": enderecoDaSede(sedeDe(d.escritorio.enderecos)) || null,
    "representante.qualificacao":
      (d.representantes ?? [])
        .map((r) => qualificacao(comoRepresentante(r), (d.cliente.endereco ?? null) as never))
        .join("; ") || null,
    "escritorio.nome": d.escritorio.nome,
    "escritorio.cidade": d.escritorio.cidade,
    "escritorio.telefone": d.escritorio.telefoneAtendimento,
    "escritorio.qualificacao": qualificacaoDoEscritorio(d.escritorio),
    "escritorio.cnpj": d.escritorio.cnpj ? formatarDocumento(d.escritorio.cnpj) : null,
    "escritorio.endereco": enderecoDaSede(sedeDe(d.escritorio.enderecos)) || null,
    "advogados.qualificacao": (d.advogados ?? []).length
      ? qualificacaoDosAdvogados(d.advogados!)
      : null,
    "advogados.assinaturas": (d.advogados ?? []).length
      ? linhasDeAssinatura(d.advogados!)
          .map((a) => `_______________________________\n${a.nome}${a.oab ? `\n${a.oab}` : ""}`)
          .join("\n\n")
      : null,
    "processo.numero": d.processo?.numero ?? null,
    "processo.vara": d.processo?.vara ?? null,
    "processo.tribunal": d.processo?.tribunal ?? null,
    "honorarios.valor": c?.valorCentavos ? emReais(c.valorCentavos) : null,
    "honorarios.valor_por_extenso": c?.valorCentavos ? porExtenso(c.valorCentavos) : null,
    "honorarios.parcelas": c ? String(c.parcelas) : null,
    "honorarios.parcela_valor": primeira ? emReais(primeira.valorCentavos) : null,
    "honorarios.percentual": c?.percentualBp ? percentualEmTexto(c.percentualBp) : null,
    "honorarios.descricao": d.acao?.trim() || c?.descricao || null,
    "honorarios.primeiro_vencimento": emDia(c?.primeiroVencimento ?? null),
    "honorarios.entrada": c?.entradaCentavos ? emReais(c.entradaCentavos) : null,
    "honorarios.beneficio":
      c?.tipo === "BENEFICIO" && c.parcelasDoBeneficio && c.percentualBp ? clausulaDoBeneficio(c.parcelasDoBeneficio, c.percentualBp) : null,
    "honorarios.forma": c?.forma ? (NOME_DA_FORMA[c.forma] ?? c.forma) : null,
    "honorarios.contratacao": c
      ? comoSeContrata({
          tipo: c.tipo as TipoDeHonorario,
        parcelasDoBeneficio: c.parcelasDoBeneficio ?? null,
          valorCentavos: c.valorCentavos,
          entradaCentavos: c.entradaCentavos,
          percentualBp: c.percentualBp,
          parcelas: c.parcelas,
          primeiroVencimento: null,
          descricao: null,
          ativo: c.ativo,
        })
      : null,
    "recibo.valor": d.recibo ? emReais(d.recibo.valorCentavos) : null,
    "recibo.valor_por_extenso": d.recibo ? porExtenso(d.recibo.valorCentavos) : null,
    "recibo.referente_a": d.recibo?.referenteA ?? null,
    "recibo.forma": d.recibo?.forma ?? null,
    "recibo.data": d.recibo ? emDia(d.recibo.quando) : null,
    "data.hoje": porExtensoData(hoje),
    "data.cidade_e_data": cidadeEData(d.escritorio.cidade, hoje),
  };
}

const paraNomeDeArquivo = (texto: string, tamanho: number) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, tamanho)
    .replace(/-$/, "");

/**
 * Nome do arquivo da peca. A acao entra no nome: duas procuracoes do mesmo
 * cliente no mesmo dia virariam um arquivo so na nuvem, e a trava de envio
 * repetido compara por este nome.
 */
export function nomeDoArquivoDaPeca(especie: Especie, cliente: string, acao: string | null | undefined, formato: string): string {
  const partes = [especie.toLowerCase(), acao?.trim() ? paraNomeDeArquivo(acao, 50) : "", paraNomeDeArquivo(cliente, 40) || "cliente"];
  return `${partes.filter(Boolean).join("-")}.${formato.toLowerCase()}`;
}

/** Titulo do documento (PDF e Autentique), com a acao quando houver. */
export function tituloDaPeca(especie: Especie, cliente: string, acao?: string | null): string {
  return `${NOME_DA_ESPECIE[especie]}${acao?.trim() ? ` (${acao.trim()})` : ""} - ${cliente}`;
}

/** Em que arquivo a peca sai. */
export const FORMATOS = ["DOCX", "PDF"] as const;
export type Formato = (typeof FORMATOS)[number];

export function ehFormato(valor: string): valor is Formato {
  return (FORMATOS as readonly string[]).includes(valor);
}

export const TIPO_DO_FORMATO: Record<Formato, string> = {
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  PDF: "application/pdf",
};

export type PecaPronta = {
  arquivo: Buffer;
  nomeDoArquivo: string;
  formato: Formato;
  doEscritorio: boolean;
  semValor: string[];
  desconhecidos: string[];
  /** Texto corrido da peca, para a previa na tela. */
  texto: string;
  /**
   * O modelo tem imagem — quase sempre o timbre.
   *
   * Importa so no PDF: o .docx sai com a imagem porque e o arquivo do
   * escritorio intocado; o PDF e desenhado aqui e nao a traz. Quem gera precisa
   * ser avisado disso ANTES de mandar o PDF para o cliente.
   */
  temImagem: boolean;
  /** So no PDF: caracteres que a fonte nao escreve e sairam como "?". */
  caracteresTrocados: string[];
  /** So no PDF. */
  paginas: number | null;
};

/** Imagem dentro do .docx, nas duas formas que o Word usa. */
const TEM_IMAGEM = /<a:blip|<v:imagedata|<pic:pic/;

/**
 * A peca pronta: o modelo vigente com os campos trocados.
 *
 * Devolve TAMBEM o que ficou sem valor e o que o sistema nao conhece. A tela
 * mostra isso antes do download: peca com buraco tem de ser vista antes de ir
 * para a mao do cliente, nao depois.
 */
export async function gerarPeca(
  escritorioId: string,
  especie: Especie,
  dados: DadosDaPeca,
  formato: Formato = "DOCX",
): Promise<PecaPronta> {
  // Menor sem quem o represente nao sai: ato do absolutamente incapaz sem
  // representacao e nulo (CC 166, I), e o do relativamente, anulavel.
  if (dados.cliente.menor) {
    const problema = problemaDoMenor(dados.cliente.nascimento, dados.hoje ?? new Date());
    if (problema) throw new ModeloRecusado(problema);
    if (!(dados.representantes ?? []).length) {
      throw new ModeloRecusado(
        "Cliente menor sem quem o represente: cadastre a mãe, o pai ou o responsável legal na ficha antes de gerar o documento.",
      );
    }
  }
  const sobreBeneficio = especie === "CONTRATO" && dados.contrato?.tipo === "BENEFICIO";
  if (sobreBeneficio) {
    // A peca nao sai acima do teto do escritorio, mesmo que o contrato tenha
    // sido gravado antes de o teto baixar.
    const problema = conferirBeneficio(dados.contrato?.parcelasDoBeneficio, dados.contrato?.percentualBp, await tetoDoBeneficio(escritorioId));
    if (problema) throw new ModeloRecusado(`Honorário sobre o benefício: ${problema}`);
  }
  if (especie === "PROCURACAO_INSS" && ehPessoaJuridica(dados.cliente.documento)) {
    throw new ModeloRecusado("A procuração do INSS é do segurado ou do dependente: não se aplica a empresa.");
  }
  const { conteudo, doEscritorio } = await arquivoDoModelo(escritorioId, especie, "VIGENTE", sobreBeneficio);
  // O cliente nao assina contrato sem o codigo de atendimento impresso nele.
  const codigo = especie === "CONTRATO" && dados.clienteId ? await garantirCodigo(escritorioId, dados.clienteId) : null;
  const valores = valoresDaPeca({ ...dados, codigoDeAtendimento: codigo });

  // Cabecalho e rodape sao arquivos proprios dentro do .docx, e e justamente
  // onde mora o timbre. Preencher so o corpo deixaria `{{...}}` impresso no
  // alto da folha.
  const partes = await lerTextos(conteudo);
  const novas: Record<string, string> = {};
  const semValor = new Set<string>();
  const desconhecidos = new Set<string>();
  for (const [nome, xml] of Object.entries(partes)) {
    const r = preencher(xml, valores);
    novas[nome] = r.xml;
    r.semValor.forEach((s) => semValor.add(s));
    r.desconhecidos.forEach((d) => desconhecidos.add(d));
  }

  // A procuracao do INSS nao sai com campo em branco: a agencia devolve, e o
  // cliente volta para casa. Diz o que falta e de onde tirar.
  if (especie === "PROCURACAO_INSS") {
    const faltam = Object.entries(DE_ONDE_VEM).filter(([campo]) => semValor.has(campo));
    if (faltam.length) {
      throw new ModeloRecusado(`A procuração do INSS não sai com campo em branco. Falta: ${faltam.map(([, oQue]) => oQue).join("; ")}.`);
    }
  }

  // A folha do codigo entra no fim de TODO contrato, seja o modelo do sistema
  // ou o do escritorio: e ela que o cliente procura no dia da ligacao estranha.
  // Vai no XML, antes de qualquer desenho, para o .docx e o PDF sairem iguais.
  if (codigo && novas[CAMINHO_DO_TEXTO]) {
    const banca = { nome: dados.escritorio.nome, telefone: dados.escritorio.telefoneAtendimento?.trim() || "o telefone do escritório" };
    novas[CAMINHO_DO_TEXTO] = acrescentarAoCorpo(novas[CAMINHO_DO_TEXTO], xmlDasLinhas(folhaDoCodigo(codigo, dados.cliente.nome, banca)));
  }

  const temImagem = Object.values(partes).some((xml) => TEM_IMAGEM.test(xml));

  // O PDF e desenhado a partir do MESMO XML ja preenchido. Nao ha um segundo
  // caminho de preenchimento: se houvesse, um dia o .docx e o PDF da mesma peca
  // diriam valores diferentes, e ninguem saberia qual foi assinado.
  const pdf =
    formato === "PDF"
      ? await montarPdf(estruturaDoDocumento(novas[CAMINHO_DO_TEXTO]), {
          titulo: tituloDaPeca(especie, dados.cliente.nome, dados.acao),
        })
      : null;

  return {
    arquivo: pdf ? pdf.arquivo : await trocarTextos(conteudo, novas),
    nomeDoArquivo: nomeDoArquivoDaPeca(especie, dados.cliente.nome, dados.acao, formato),
    formato,
    doEscritorio,
    semValor: [...semValor].sort(),
    desconhecidos: [...desconhecidos].sort(),
    texto: textoDoDocumento(novas[CAMINHO_DO_TEXTO]),
    temImagem,
    caracteresTrocados: pdf?.caracteresTrocados ?? [],
    paginas: pdf?.paginas ?? null,
  };
}
