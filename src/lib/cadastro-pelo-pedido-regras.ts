// O primeiro cadastro, feito pelos documentos pessoais que o cliente enviou
// pelo link (07/12/2026, vindo do sistema da Advocacia Roma). Puro: as
// travas, e por isso tem teste.
//
//   - o nome do pedido tem de CABER no nome do documento: quem o escritorio
//     chamou de "Maria Prado" e a "Maria Helena do Prado" do RG; documento de
//     outra pessoa nao cria nem completa nada;
//   - CPF igual ao de um cliente JUNTA ao cadastro que existe, em vez de
//     criar outro;
//   - nome igual sem CPF para confirmar NAO e decidido sozinho: vira
//     conferencia do escritorio, a um clique;
//   - empresa e menor de idade nao nascem sozinhos: os dois pedem dados que
//     um RG nao traz (quem assina, quem representa).
import { cnpjValido, cpfValido, digitosDe } from "./documentos";
import { mesmoNome } from "./cadastro-pelos-documentos";
import type { Leitura } from "./leitura-documento";

export type ClienteExistente = { id: string; nome: string; documento: string | null };

export type DecisaoDoPedido =
  | { acao: "CRIAR"; nome: string }
  | { acao: "COMPLETAR"; clienteId: string }
  | { acao: "CONFERIR"; clienteId: string; nome: string; motivo: string }
  | { acao: "NADA"; motivo: string };

const PEQUENAS = new Set(["de", "da", "do", "das", "dos", "e"]);

function pedacos(nome: string): string[] {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]+/g, " ")
    .split(/\s+/)
    .filter((p) => p && !PEQUENAS.has(p));
}

/** O nome que o escritorio escreveu no pedido cabe no nome do documento? */
export function nomeCabeNoDocumento(doPedido: string, doDocumento: string): boolean {
  const a = pedacos(doPedido);
  const b = new Set(pedacos(doDocumento));
  if (a.length === 0 || b.size === 0) return false;
  // Um nome so ("Maria") caberia em metade dos documentos do pais.
  if (a.length < 2) return false;
  return a.every((p) => b.has(p));
}

/** "MARIA HELENA DO PRADO" -> "Maria Helena do Prado": como vai aparecer no cadastro e nas pecas. */
export function nomeDeCadastro(nome: string): string {
  return nome
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .split(" ")
    .map((p, i) => (i > 0 && PEQUENAS.has(p) ? p : p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1)))
    .join(" ");
}

function idadeEm(nascimento: string, hoje: Date): number | null {
  const d = new Date(`${nascimento}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  let anos = hoje.getUTCFullYear() - d.getUTCFullYear();
  if (hoje.getUTCMonth() < d.getUTCMonth() || (hoje.getUTCMonth() === d.getUTCMonth() && hoje.getUTCDate() < d.getUTCDate())) anos -= 1;
  return anos;
}

export function decidirCadastroDoPedido(entrada: { nomeDoPedido: string; leitura: Leitura; clientes: ClienteExistente[]; hoje?: Date }): DecisaoDoPedido {
  const { nomeDoPedido, leitura, clientes } = entrada;
  const hoje = entrada.hoje ?? new Date();
  const nomeLido = leitura.campos.nome?.valor?.trim();
  if (!nomeLido || leitura.campos.nome?.confianca === "BAIXA") {
    return { acao: "NADA", motivo: "A leitura não trouxe, com clareza, o nome de quem é o documento. Cadastre a mão, conferindo com os arquivos enviados." };
  }
  if (!nomeCabeNoDocumento(nomeDoPedido, nomeLido) && !mesmoNome(nomeDoPedido, nomeLido)) {
    return { acao: "NADA", motivo: `O documento enviado está em nome de "${nomeLido}", que não confere com o nome do pedido ("${nomeDoPedido}"). Nada foi cadastrado.` };
  }
  const lido = leitura.campos.documento?.valor ?? "";
  const digitos = digitosDe(lido);
  if (digitos.length === 14 && cnpjValido(lido)) {
    return { acao: "NADA", motivo: "Os documentos são de uma empresa. O cadastro de empresa pede quem assina por ela: faça a mão." };
  }
  const nascimento = leitura.campos.nascimento?.valor;
  const idade = nascimento ? idadeEm(nascimento, hoje) : null;
  if (idade !== null && idade < 18) {
    return { acao: "NADA", motivo: "Os documentos são de um menor de idade. O cadastro do menor nasce a partir de quem o representa: faça pela ficha do responsável." };
  }

  const cpf = digitos.length === 11 && cpfValido(lido) ? digitos : null;
  if (cpf) {
    const doMesmoCpf = clientes.find((c) => digitosDe(c.documento ?? "") === cpf);
    if (doMesmoCpf) return { acao: "COMPLETAR", clienteId: doMesmoCpf.id };
  }
  // Nome igual a um cadastro SEM CPF: pode ser a mesma pessoa, cadastrada so
  // com o nome, ou um homonimo. Quem sabe e o escritorio.
  const semCpf = clientes.find((c) => !digitosDe(c.documento ?? "") && mesmoNome(c.nome, nomeLido));
  if (semCpf) {
    return { acao: "CONFERIR", clienteId: semCpf.id, nome: nomeDeCadastro(nomeLido), motivo: `Já existe um cadastro com este nome ("${semCpf.nome}"), sem CPF para confirmar. É a mesma pessoa?` };
  }
  // Sem CPF lido, nome igual a alguem COM CPF tambem nao se decide sozinho.
  if (!cpf) {
    const homonimo = clientes.find((c) => mesmoNome(c.nome, nomeLido));
    if (homonimo) {
      return { acao: "CONFERIR", clienteId: homonimo.id, nome: nomeDeCadastro(nomeLido), motivo: `Já existe um cadastro com este nome ("${homonimo.nome}"), e o CPF não foi lido nos documentos. É a mesma pessoa?` };
    }
  }
  return { acao: "CRIAR", nome: nomeDeCadastro(nomeLido) };
}
