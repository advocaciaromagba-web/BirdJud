// Busca na tela Processos: um campo so, pelo numero ou pelo nome da parte
// (07/12/2026, vindo do sistema da Advocacia Roma). Puro.
//
// Numero: compara so os digitos, entao acha colado da publicacao (com
// mascara), digitado corrido ou por um pedaco. Menos de 3 digitos nao e
// tratado como numero: casaria com quase tudo.
//
// Parte: sem depender de acento nem de maiuscula, palavras em qualquer ordem.
// Procura no cliente, nas partes do processo e nas partes lidas em TODAS as
// publicacoes dele: e o que permite achar "aquele contra o banco tal", que
// muitas vezes nao e o cliente.

export type ProcessoBuscavel = {
  numero: string;
  cliente: string | null;
  /** Partes do cadastro do processo e das publicacoes dele, sem repeticao. */
  partes: string[];
  vara?: string | null;
  tribunal?: string | null;
};

export function semAcentoMinusculo(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const soDigitos = (t: string) => t.replace(/\D/g, "");

export function pareceNumero(termo: string): boolean {
  return /^[\d.\-/\s]+$/.test(termo) && soDigitos(termo).length >= 3;
}

const palavrasDe = (termo: string) => semAcentoMinusculo(termo).split(/\s+/).filter(Boolean);

export function processoCasa(p: ProcessoBuscavel, termoBruto: string): boolean {
  const termo = termoBruto.trim();
  if (!termo) return true;
  if (pareceNumero(termo)) return soDigitos(p.numero).includes(soDigitos(termo));
  const onde = semAcentoMinusculo([p.cliente ?? "", ...p.partes, p.vara ?? "", p.tribunal ?? ""].join(" | "));
  return palavrasDe(termo).every((palavra) => onde.includes(palavra));
}

/**
 * As partes que explicam por que o processo apareceu, quando o nome buscado
 * nao esta no cliente: sem isso a linha viria sem nada que lembrasse a busca.
 */
export function partesQueCasaram(p: ProcessoBuscavel, termoBruto: string): string[] {
  const termo = termoBruto.trim();
  if (!termo || pareceNumero(termo)) return [];
  const palavras = palavrasDe(termo);
  const visivel = semAcentoMinusculo(p.cliente ?? "");
  if (palavras.every((palavra) => visivel.includes(palavra))) return [];
  return p.partes.filter((nome) => {
    const n = semAcentoMinusculo(nome);
    return palavras.some((palavra) => n.includes(palavra));
  });
}

/** Os nomes das partes de um JSON [{nome, polo}], seja do processo ou da publicacao. */
export function nomesDasPartes(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.map((x) => (x && typeof x === "object" && typeof (x as { nome?: unknown }).nome === "string" ? (x as { nome: string }).nome.trim() : "")).filter(Boolean);
}

/** Junta listas de nomes sem repetir o mesmo nome com outra caixa ou acento. */
export function semRepetir(nomes: string[]): string[] {
  const vistos = new Set<string>();
  return nomes.filter((n) => {
    const chave = semAcentoMinusculo(n).replace(/\s+/g, " ");
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}
