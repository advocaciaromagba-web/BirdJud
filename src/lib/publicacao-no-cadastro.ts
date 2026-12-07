// A publicacao de processo ja cadastrado vem com o que o cadastro sabe
// (07/12/2026, vindo do sistema da Advocacia Roma). Puro.
//
// A publicacao chega so com o numero e, em segredo de justica, sem parte
// nenhuma. Quem le precisa saber de quem e o processo antes de abrir: o
// cliente sai do cadastro; a parte contraria, das partes do processo e das
// publicacoes anteriores dele, tirando o proprio cliente.
import { semAcentoMinusculo, semRepetir } from "./busca-de-processos";

const chave = (nome: string) => semAcentoMinusculo(nome).replace(/[^a-z0-9]+/g, " ").trim();

/** O nome e o do cliente? Igual, ou um contido no outro (nome abreviado no diario). */
function ehOCliente(nome: string, cliente: string): boolean {
  const a = chave(nome);
  const b = chave(cliente);
  if (!a || !b) return false;
  return a === b || (a.length >= 8 && b.includes(a)) || (b.length >= 8 && a.includes(b));
}

/**
 * Quem esta do outro lado: as partes conhecidas do processo, sem o cliente.
 * Sem cliente no cadastro nao ha como saber o lado, e nao se chuta.
 */
export function partesContrarias(partes: string[], cliente: string | null, limite = 3): string[] {
  if (!cliente) return [];
  return semRepetir(partes.filter((nome) => nome.trim() && !ehOCliente(nome, cliente))).slice(0, limite);
}

export type PublicacaoBuscavel = {
  numeroProcesso: string | null;
  cliente: string | null;
  partes: string[];
  contrarias: string[];
  orgao: string | null;
  tribunal: string | null;
};

/** Filtro da tela de Publicacoes: numero (por digitos) ou nomes, sem acento, em qualquer ordem. */
export function publicacaoCasa(p: PublicacaoBuscavel, termoBruto: string): boolean {
  const termo = termoBruto.trim();
  if (!termo) return true;
  const digitos = termo.replace(/\D/g, "");
  if (/^[\d.\-/\s]+$/.test(termo) && digitos.length >= 3) return (p.numeroProcesso ?? "").replace(/\D/g, "").includes(digitos);
  const onde = semAcentoMinusculo([p.cliente ?? "", ...p.partes, ...p.contrarias, p.orgao ?? "", p.tribunal ?? ""].join(" | "));
  return semAcentoMinusculo(termo).split(/\s+/).filter(Boolean).every((palavra) => onde.includes(palavra));
}
