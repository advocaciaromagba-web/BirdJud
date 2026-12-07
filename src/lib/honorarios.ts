// Honorarios: o contrato que vira cobranca.
//
// Quando o contrato ja diz valor, forma e quantas parcelas, nao ha nada para
// alguem digitar todo mes — e digitar todo mes e onde nasce a parcela
// esquecida e a parcela em dobro. Aqui so se calcula: o plano de parcelas, a
// proxima que falta e se ela ja chegou perto do vencimento.
//
// Nada neste arquivo toca banco nem provedor. Por isso da para testar cada
// regra sozinha, que e o que se quer de um modulo que decide valor a cobrar.

/** Dinheiro em centavos, sempre. Nenhuma conta de honorario em ponto flutuante. */
export const TIPOS = ["VALOR", "PERCENTUAL", "MISTO", "BENEFICIO"] as const;
export type TipoDeHonorario = (typeof TIPOS)[number];

/** Quantos dias antes do vencimento a parcela seguinte e emitida. */
export const ANTECEDENCIA_DIAS = 10;

/** Teto de parcelas. Acima disso quase sempre e erro de digitacao. */
export const MAXIMO_DE_PARCELAS = 60;

export type Contrato = {
  tipo: TipoDeHonorario;
  /** O TOTAL da parte fixa, em centavos. */
  valorCentavos: number | null;
  /**
   * Quanto desse total e pago a vista, na assinatura.
   *
   * Zero ou nulo e "sem entrada". Com entrada, a primeira cobranca e ela, e o
   * que sobra e que se divide em `parcelas` — e por isso que o contrato de
   * "entrada mais 3x" gera QUATRO cobrancas, nao tres.
   */
  entradaCentavos: number | null;
  /** Percentual de exito em centesimos: 30% = 3000. */
  percentualBp: number | null;
  /** Em quantas vezes o que sobra depois da entrada e dividido. */
  parcelas: number;
  /** So no tipo BENEFICIO: quantas das primeiras parcelas do beneficio concedido. */
  parcelasDoBeneficio?: number | null;
  /** Dia do primeiro vencimento, "AAAA-MM-DD". */
  primeiroVencimento: string | null;
  descricao: string | null;
  ativo: boolean;
};

export type Parcela = {
  numero: number;
  total: number;
  valorCentavos: number;
  /** "AAAA-MM-DD". */
  vencimento: string;
  descricao: string;
};

export type Plano =
  | { emiteSozinho: false; motivo: string; parcelas: [] }
  | { emiteSozinho: true; motivo: null; parcelas: Parcela[] };

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * O mesmo dia do mes, N meses adiante, preso ao ultimo dia do mes curto.
 *
 * Somar 30 dias a cada parcela — o jeito obvio — faz o vencimento andar para
 * tras: dia 31/01 vira 02/03, depois 01/04. Quem contratou "todo dia 10"
 * espera dia 10. Fevereiro e quem obriga o limite: 31/01 + 1 mes e 28/02,
 * nao 03/03.
 */
export function mesesAdiante(diaISO: string, meses: number): string {
  const [a, m, d] = diaISO.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/**
 * Divide o total em N parcelas inteiras em centavos.
 *
 * A sobra vai na ULTIMA: 100,00 em 3 da 33,33 + 33,33 + 33,34. A soma das
 * parcelas tem de bater com o total ate o ultimo centavo — se nao bater, o
 * cliente paga a mais ou a menos e ninguem percebe.
 */
export function dividir(totalCentavos: number, quantidade: number): number[] {
  const porParcela = Math.floor(totalCentavos / quantidade);
  const partes = Array.from({ length: quantidade }, () => porParcela);
  partes[quantidade - 1] = totalCentavos - porParcela * (quantidade - 1);
  return partes;
}

/**
 * Monta as parcelas do contrato, ou diz por que nao monta.
 *
 * PERCENTUAL nao gera parcela: o valor so existe quando a acao termina, e
 * quanto e depende do resultado. MISTO gera so a entrada, pela mesma razao —
 * o exito vira cobranca a mao, na hora certa.
 */
export function planoDoContrato(contrato: Contrato): Plano {
  const recusa = (motivo: string): Plano => ({ emiteSozinho: false, motivo, parcelas: [] });

  if (!contrato.ativo) return recusa("O contrato está encerrado.");
  if (contrato.tipo === "PERCENTUAL") {
    return recusa("Honorário só por êxito não tem parcela fixa: a cobrança sai quando a ação terminar.");
  }
  if (contrato.tipo === "BENEFICIO") {
    // O valor depende do beneficio que o INSS conceder: nao ha o que emitir antes.
    return recusa("Honorário sobre o benefício não tem parcela fixa: a cobrança sai quando o INSS conceder e pagar.");
  }

  const total = contrato.valorCentavos ?? 0;
  if (total <= 0) return recusa("O contrato está sem valor.");

  const entrada = contrato.entradaCentavos ?? 0;
  if (entrada < 0) return recusa("A entrada não pode ser negativa.");
  if (entrada > total) return recusa("A entrada é maior que o valor do contrato.");

  const quantidade = Math.round(contrato.parcelas);
  if (!Number.isFinite(quantidade) || quantidade < 1) return recusa("O contrato não diz em quantas parcelas.");
  if (quantidade > MAXIMO_DE_PARCELAS) {
    return recusa(`Mais de ${MAXIMO_DE_PARCELAS} parcelas: confira o contrato.`);
  }

  const aParcelar = total - entrada;
  // Entrada que cobre o contrato inteiro e pagamento a vista, nao entrada:
  // gerar "entrada + 1 parcela de zero" seria mandar um boleto de R$ 0,00.
  const temEntrada = entrada > 0 && aParcelar > 0;
  const vezes = aParcelar > 0 ? quantidade : 0;
  if (vezes > aParcelar) {
    // 10 parcelas de R$ 0,50 ate existem; 200 parcelas de R$ 1,00 total nao.
    return recusa("São mais parcelas que centavos: o valor ou a quantidade está errada.");
  }

  const primeiro = contrato.primeiroVencimento;
  if (!primeiro || !DIA.test(primeiro)) return recusa("Falta a data do primeiro vencimento.");

  const base = contrato.descricao?.trim()
    ? `Honorários advocatícios — ${contrato.descricao.trim()}`
    : "Honorários advocatícios";
  const rotulo = contrato.tipo === "MISTO" ? `${base} (parte fixa)` : base;

  const parcelas: Parcela[] = [];
  // Quantas cobrancas o contrato tem ao todo: a entrada conta como uma.
  const totalDeCobrancas = (temEntrada ? 1 : 0) + (aParcelar > 0 ? vezes : 1);

  if (temEntrada) {
    parcelas.push({
      numero: 1,
      total: totalDeCobrancas,
      valorCentavos: entrada,
      vencimento: primeiro,
      descricao: `${rotulo} — entrada`,
    });
  }

  const sobra = temEntrada ? aParcelar : total;
  const emQuantas = temEntrada ? vezes : Math.max(1, vezes);
  const valores = dividir(sobra, emQuantas);
  // Com entrada, a primeira parcela vence no mes SEGUINTE a ela: cobrar as
  // duas no mesmo dia e cobrar duas vezes no dia da assinatura.
  const deslocamento = temEntrada ? 1 : 0;

  valores.forEach((valorCentavos, i) => {
    const numero = (temEntrada ? 1 : 0) + i + 1;
    parcelas.push({
      numero,
      total: totalDeCobrancas,
      valorCentavos,
      vencimento: mesesAdiante(primeiro, i + deslocamento),
      descricao:
        totalDeCobrancas > 1
          ? `${rotulo} — parcela ${numero}/${totalDeCobrancas}`
          : rotulo,
    });
  });

  return { emiteSozinho: true, motivo: null, parcelas };
}

/**
 * Como a contratacao se chama, para a tela e para a peca.
 *
 * Derivado, nunca gravado: o nome tem de seguir os numeros. Gravar "a vista" e
 * depois alguem mudar para 3 parcelas deixaria um contrato que se diz uma
 * coisa e cobra outra.
 */
export function comoSeContrata(contrato: Contrato): string {
  if (contrato.tipo === "BENEFICIO") {
    const n = contrato.parcelasDoBeneficio ?? 0;
    const p = contrato.percentualBp ? percentualEmTexto(contrato.percentualBp) : "?";
    return `${n || "?"} ${n === 1 ? "parcela" : "parcelas"} do benefício + ${p} dos atrasados`;
  }
  const total = contrato.valorCentavos ?? 0;
  const entrada = contrato.entradaCentavos ?? 0;
  const vezes = Math.max(1, Math.round(contrato.parcelas));
  const exito = contrato.percentualBp ? `${percentualEmTexto(contrato.percentualBp)} de êxito` : null;

  if (total <= 0) return exito ?? "sem valor definido";

  let fixo: string;
  if (entrada > 0 && entrada < total) fixo = `entrada mais ${vezes}x`;
  else if (vezes > 1) fixo = `${vezes}x`;
  else fixo = "à vista";

  return exito ? `${fixo} + ${exito}` : fixo;
}

/** A primeira parcela do plano que ainda nao virou cobranca. */
export function proximaParcela(plano: Plano, jaGeradas: number[]): Parcela | null {
  if (!plano.emiteSozinho) return null;
  const feitas = new Set(jaGeradas);
  return plano.parcelas.find((p) => !feitas.has(p.numero)) ?? null;
}

/**
 * A parcela ja entrou na janela de emissao?
 *
 * Uma parcela por vez, perto do vencimento, e nao as doze de uma so: assim da
 * para corrigir valor ou encerrar o contrato no meio sem deixar boleto vivo na
 * rua, que e cobranca que o escritorio nao consegue mais desfazer sozinho.
 */
export function naJanela(
  vencimentoISO: string,
  hojeISO: string,
  antecedencia = ANTECEDENCIA_DIAS,
): boolean {
  const limite = new Date(`${hojeISO}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + antecedencia);
  return vencimentoISO <= limite.toISOString().slice(0, 10);
}

/**
 * O vencimento ja passou?
 *
 * Parcela atrasada nao sai sozinha. O provedor recusa boleto com vencimento no
 * passado, e emitir com a data de hoje mudaria caladamente o que o contrato
 * diz. Entao ela fica na tela, dizendo que atrasou, e quem olha decide com que
 * data cobrar.
 */
export function vencida(vencimentoISO: string, hojeISO: string): boolean {
  return vencimentoISO < hojeISO;
}

/** O que falta no cadastro do cliente para a cobranca sair no provedor. */
export function impedimentos(cliente: { nome: string; documento: string | null }): string[] {
  const faltas: string[] = [];
  if (!cliente.nome?.trim()) faltas.push("cliente sem nome");
  const doc = (cliente.documento ?? "").replace(/\D/g, "");
  if (doc.length !== 11 && doc.length !== 14) faltas.push("cliente sem CPF ou CNPJ válido");
  return faltas;
}

/** Como o percentual aparece na tela: 3000 -> "30%", 1250 -> "12,5%". */
export function percentualEmTexto(bp: number): string {
  return `${(bp / 100).toFixed(2).replace(/\.?0+$/, "").replace(".", ",")}%`;
}

// ---------------------------------------------------------------------------
// Honorario sobre o beneficio previdenciario (tipo BENEFICIO)
//
// As N primeiras parcelas mensais do beneficio concedido (vincendas), pagas a
// medida que o cliente as recebe, mais um percentual sobre as parcelas
// vencidas (os atrasados). O TETO e de cada escritorio: combinar menos e
// cortesia; mais do que o teto, o sistema recusa — na tela, na gravacao e na
// peca.
// ---------------------------------------------------------------------------

export type TetoDoBeneficio = { parcelas: number; percentualBp: number };

/** O de uso corrente na advocacia previdenciaria; cada escritorio ajusta o seu. */
export const TETO_PADRAO_DO_BENEFICIO: TetoDoBeneficio = { parcelas: 4, percentualBp: 3000 };

/** Limites do proprio teto: acima disso e erro de digitacao, nao politica de honorarios. */
export const TETO_MAXIMO_DO_BENEFICIO: TetoDoBeneficio = { parcelas: 12, percentualBp: 5000 };

/** A mensagem do que esta errado, ou null quando os termos cabem no teto do escritorio. */
export function conferirBeneficio(parcelas: number | null | undefined, percentualBp: number | null | undefined, teto: TetoDoBeneficio): string | null {
  if (parcelas == null || !Number.isInteger(parcelas) || parcelas < 1) {
    return `Informe quantas parcelas do benefício (de 1 a ${teto.parcelas}).`;
  }
  if (parcelas > teto.parcelas) {
    return `No máximo ${teto.parcelas} parcela(s) do benefício neste escritório: menos é cortesia, mais não.`;
  }
  if (percentualBp == null || !(percentualBp > 0)) {
    return `Informe o percentual sobre os atrasados (até ${percentualEmTexto(teto.percentualBp)}).`;
  }
  if (percentualBp > teto.percentualBp) {
    return `No máximo ${percentualEmTexto(teto.percentualBp)} sobre os atrasados neste escritório: menos é cortesia, mais não.`;
  }
  return null;
}

/** O teto que o administrador quer gravar e aceitavel? */
export function conferirTeto(teto: TetoDoBeneficio): string | null {
  if (!Number.isInteger(teto.parcelas) || teto.parcelas < 1 || teto.parcelas > TETO_MAXIMO_DO_BENEFICIO.parcelas) {
    return `O teto de parcelas do benefício vai de 1 a ${TETO_MAXIMO_DO_BENEFICIO.parcelas}.`;
  }
  if (!Number.isInteger(teto.percentualBp) || teto.percentualBp < 100 || teto.percentualBp > TETO_MAXIMO_DO_BENEFICIO.percentualBp) {
    return `O teto do percentual dos atrasados vai de 1% a ${percentualEmTexto(TETO_MAXIMO_DO_BENEFICIO.percentualBp)}.`;
  }
  return null;
}

const POR_EXTENSO = ["", "uma", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze"];

/**
 * O que vai escrito no contrato. Uma frase so, para caber no lugar de
 * `{{honorarios.beneficio}}` em qualquer modelo.
 */
export function clausulaDoBeneficio(parcelas: number, percentualBp: number): string {
  const quantas =
    parcelas === 1
      ? "à 1 (uma) primeira parcela mensal"
      : `às ${parcelas} (${POR_EXTENSO[parcelas] ?? parcelas}) primeiras parcelas mensais`;
  return (
    `(a) o valor equivalente ${quantas} do benefício que vier a ser concedido ou restabelecido ao CLIENTE ` +
    "(parcelas vincendas), devido à medida que o CLIENTE receber cada uma delas; e " +
    `(b) ${percentualEmTexto(percentualBp)} sobre o proveito econômico bruto das parcelas vencidas ` +
    "(valores atrasados) que o CLIENTE vier a receber, devidos no momento do recebimento"
  );
}
