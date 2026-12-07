// Tarefa e compromisso nao nascem em duplicidade (07/12/2026, vindo do
// sistema da Advocacia Roma). Puro: a regra do que e "a mesma coisa".
//
// O mesmo ato chega ao escritorio por mais de um caminho: duas publicacoes do
// mesmo despacho (uma para cada parte, ou a mesma no dia seguinte), o
// documento lido duas vezes, a audiencia lancada pela Agenda e depois aceita
// na publicacao. Cada caminho criava a sua tarefa ou a sua audiencia sem
// olhar o que ja existia: dois prazos iguais na lista e, pior, duas
// audiencias do mesmo processo, cada uma mandando o seu lembrete ao cliente.
//
//   TAREFA: mesmo processo, entrega no mesmo dia e titulo equivalente, entre
//   as abertas, de qualquer responsavel. Mesmo processo e mesmo dia com
//   titulos diferentes sao duas providencias (replica e quesitos vencem
//   juntos) e passam.
//
//   COMPROMISSO: mesmo processo, mesmo tipo e mesmo dia. Mesmo processo e
//   mesmo tipo em OUTRA data nao e duplicidade certa (remarcacao ou segunda
//   audiencia): nao se decide aqui, pergunta-se a quem esta criando.

const FUSO = "America/Sao_Paulo";
const DIA = 24 * 60 * 60 * 1000;

/** "AAAA-MM-DD" no horario do escritorio: o dia em que o prazo ou o ato cai. */
export function diaNoEscritorio(instante: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(instante);
}

/** Meia-noite e a meia-noite seguinte do dia do instante, no horario do escritorio. */
export function limitesDoDia(instante: Date): { inicio: Date; fim: Date } {
  const inicio = new Date(`${diaNoEscritorio(instante)}T00:00:00-03:00`);
  return { inicio, fim: new Date(inicio.getTime() + DIA) };
}

/** So os digitos do numero do processo, ou null quando nao ha um numero inteiro. */
export function chaveDoProcesso(numero: string | null | undefined): string | null {
  const d = (numero ?? "").replace(/\D/g, "");
  return d.length >= 15 ? d : null;
}

/** Palavras que nao distinguem uma providencia da outra. */
const VAZIAS = new Set([
  "de", "da", "do", "das", "dos", "a", "o", "as", "os", "e", "em", "no", "na", "nos", "nas", "para", "por", "com",
  "se", "que", "ao", "aos", "um", "uma", "sobre", "pelo", "pela", "prazo", "processo", "autos",
]);

/** O titulo comparavel: sem acento, sem pontuacao, sem o numero do processo. */
export function tituloLimpo(titulo: string): string {
  return titulo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function palavrasQueContam(titulo: string): Set<string> {
  return new Set(tituloLimpo(titulo).split(" ").filter((p) => p.length > 1 && !VAZIAS.has(p)));
}

/**
 * Dois titulos dizem a mesma providencia?
 *
 * Igual depois de limpo decide sozinho. Fora isso, o menor tem de estar quase
 * todo dentro do maior (3 de cada 4 palavras) e os dois tem de ter tamanho
 * parecido: "Juntar documentos" nao e o mesmo que "Juntar documentos, rol de
 * testemunhas e quesitos ao perito". Titulo curto ("Contestação") tem palavra
 * de menos para comparar por semelhanca: ai so vale a igualdade.
 */
export function tituloEquivalente(a: string, b: string): boolean {
  if (tituloLimpo(a) === tituloLimpo(b)) return true;
  const pa = palavrasQueContam(a);
  const pb = palavrasQueContam(b);
  const [menor, maior] = pa.size <= pb.size ? [pa, pb] : [pb, pa];
  if (menor.size < 3) return false;
  if (menor.size / maior.size < 0.5) return false;
  let comuns = 0;
  for (const p of menor) if (maior.has(p)) comuns += 1;
  return comuns / menor.size >= 0.75;
}

export type TarefaComparavel = {
  titulo: string;
  vencimento: Date;
  processoId: string | null;
  numeroProcesso: string | null;
  responsavelId: string;
};

/** O processo da tarefa, por onde der para comparar: o numero ou o cadastro. */
function processoDaTarefa(t: TarefaComparavel): string | null {
  return chaveDoProcesso(t.numeroProcesso) ?? (t.processoId ? `id:${t.processoId}` : null);
}

/**
 * A tarefa nova e a mesma que esta, que ja existe e esta aberta?
 *
 * Com processo: mesmo processo, mesmo dia, titulo equivalente, nao importa o
 * responsavel (o mesmo prazo lancado para duas pessoas e duplicidade). Sem
 * processo, so o identico: mesmo titulo, mesmo dia, mesma pessoa.
 */
export function mesmaTarefa(nova: TarefaComparavel, existente: TarefaComparavel): boolean {
  if (diaNoEscritorio(nova.vencimento) !== diaNoEscritorio(existente.vencimento)) return false;
  const pn = processoDaTarefa(nova);
  const pe = processoDaTarefa(existente);
  if (pn && pe) {
    // Um lado so com o numero e o outro so com o cadastro nao se comparam
    // por aqui; o chamador entrega os dois preenchidos quando existem.
    const mesmoProcesso = pn === pe || (nova.processoId !== null && nova.processoId === existente.processoId);
    return mesmoProcesso && tituloEquivalente(nova.titulo, existente.titulo);
  }
  if (pn || pe) return false;
  return nova.responsavelId === existente.responsavelId && tituloLimpo(nova.titulo) === tituloLimpo(existente.titulo);
}

export type CompromissoComparavel = {
  titulo: string;
  tipo: string;
  inicio: Date;
  processoId: string | null;
  clienteId: string | null;
};

/** Audiencia e pericia sao atos unicos do processo: outra data pede a pergunta da remarcacao. */
const ATOS_QUE_REMARCAM = new Set(["AUDIENCIA", "PERICIA"]);

/**
 * O que o compromisso novo e em relacao a um que ja existe:
 *   MESMO       ja esta na agenda;
 *   OUTRA_DATA  mesma audiencia ou pericia do processo, em outro dia (remarcada?);
 *   null        nada a ver.
 */
export function relacaoEntreCompromissos(
  novo: CompromissoComparavel,
  existente: CompromissoComparavel,
  agora = new Date(),
): "MESMO" | "OUTRA_DATA" | null {
  const mesmoDia = diaNoEscritorio(novo.inicio) === diaNoEscritorio(existente.inicio);
  if (novo.processoId && existente.processoId) {
    if (novo.processoId !== existente.processoId || novo.tipo !== existente.tipo) return null;
    if (mesmoDia) return "MESMO";
    // O que ja passou nao e remarcacao: e a audiencia anterior do processo.
    return ATOS_QUE_REMARCAM.has(novo.tipo) && existente.inicio.getTime() > agora.getTime() ? "OUTRA_DATA" : null;
  }
  if (novo.processoId || existente.processoId) return null;
  // Sem processo, so o identico: mesmo cliente, mesmo tipo, mesma hora, mesmo titulo.
  return novo.tipo === existente.tipo &&
    novo.clienteId === existente.clienteId &&
    novo.inicio.getTime() === existente.inicio.getTime() &&
    tituloLimpo(novo.titulo) === tituloLimpo(existente.titulo)
    ? "MESMO"
    : null;
}
