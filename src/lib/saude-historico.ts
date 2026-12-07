// O historico de saude da plataforma (07/12/2026, vindo do sistema da
// Advocacia Roma). Puro: como a serie e resumida e como se projeta o disco.
//
// O painel mostra SEMPRE o pior momento do periodo: a media de uma hora
// esconde os cinco minutos em que a fila travou, e e deles que se quer saber.

export type Amostra = {
  em: Date;
  bancoBytes: number;
  arquivosBytes: number;
  conexoes: number;
  conexoesMaximo: number;
  filaPendentes: number;
  filaAtrasados: number;
  latenciaMs: number;
};

export type Metrica = Exclude<keyof Amostra, "em">;

export const HORA = 60 * 60 * 1000;
export const DIA = 24 * HORA;
/** Quanto tempo de historico se guarda. */
export const DIAS_GUARDADOS = 90;
/** De quanto em quanto tempo o trabalhador tira o retrato. */
export const INTERVALO_DA_AMOSTRA = 15 * 60 * 1000;

export type Ponto = { inicio: Date; valor: number };

/** O pior valor de cada balde de tempo (hora ou dia), em ordem. Balde sem amostra nao aparece. */
export function piorPorPeriodo(amostras: Amostra[], tamanhoMs: number, metrica: Metrica): Ponto[] {
  const baldes = new Map<number, number>();
  for (const a of amostras) {
    const balde = Math.floor(a.em.getTime() / tamanhoMs) * tamanhoMs;
    baldes.set(balde, Math.max(baldes.get(balde) ?? -Infinity, a[metrica]));
  }
  return [...baldes.entries()].sort((x, y) => x[0] - y[0]).map(([inicio, valor]) => ({ inicio: new Date(inicio), valor }));
}

export type Projecao = {
  diasDeHistorico: number;
  /** Crescimento medido, em bytes por dia (pode ser negativo: limpeza). */
  porDia: number;
  /** Dias ate encher no ritmo medido; null quando nao esta crescendo. */
  diasAteEncher: number | null;
  ocupado: number;
};

/** Historico minimo para projetar: com menos, um dia de importacao vira "enche em uma semana". */
export const DIAS_PARA_PROJETAR = 7;

/**
 * Quando o disco enche, pelo crescimento MEDIDO entre a primeira e a ultima
 * amostra. So com 7 dias ou mais de historico; sem isso, null, e a tela diz
 * que ainda nao ha o que projetar.
 */
export function projetar(amostras: Amostra[], metrica: "bancoBytes" | "arquivosBytes", limiteBytes: number): Projecao | null {
  if (amostras.length < 2 || !(limiteBytes > 0)) return null;
  const ordenadas = [...amostras].sort((a, b) => a.em.getTime() - b.em.getTime());
  const primeira = ordenadas[0];
  const ultima = ordenadas[ordenadas.length - 1];
  const dias = (ultima.em.getTime() - primeira.em.getTime()) / DIA;
  if (dias < DIAS_PARA_PROJETAR) return null;
  const porDia = (ultima[metrica] - primeira[metrica]) / dias;
  const resta = limiteBytes - ultima[metrica];
  return {
    diasDeHistorico: Math.floor(dias),
    porDia,
    diasAteEncher: porDia > 0 ? Math.max(0, Math.floor(resta / porDia)) : null,
    ocupado: ultima[metrica] / limiteBytes,
  };
}
