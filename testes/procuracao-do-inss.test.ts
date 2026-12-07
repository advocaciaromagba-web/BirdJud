// A procuracao do INSS segue o formulario do instituto (Anexo XXII da IN
// PRES/INSS 128/2022). O que se prova: o texto do formulario esta la, o
// cadastro preenche os campos, e campo em branco TRAVA a peca dizendo de onde
// tirar o dado.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { MODELO_PADRAO } from "../src/lib/modelos-padrao";
import { CHAVES_CONHECIDAS } from "../src/lib/modelos";
import { gerarPeca, ModeloRecusado } from "../src/lib/modelos-do-escritorio";
import { ASSINA_POR_PADRAO } from "../src/lib/autentique";
import { prismaPlataforma } from "../src/lib/prisma";

const texto = MODELO_PADRAO.PROCURACAO_INSS.map((l) => l.texto).join("\n");

describe("o modelo da procuracao do INSS", () => {
  it("traz o cabecalho, as opcoes e o Termo de Responsabilidade do formulario", () => {
    expect(texto).toContain("ANEXO XXII");
    expect(texto).toContain("INSTRUÇÃO NORMATIVA PRES/INSS Nº 128, DE 28 DE MARÇO DE 2022");
    expect(texto).toContain("poderes especiais para representá-lo perante o INSS");
    for (const opcao of ["cadastro de senha", "comprovação de vida", "receber mensalidades de benefícios", "requerer benefícios, revisão e interpor recursos", "residência no exterior"]) {
      expect(texto).toContain(opcao);
    }
    expect(texto).toContain("TERMO DE RESPONSABILIDADE");
    expect(texto).toContain("artigos 171 e 299 do Código Penal");
    expect(texto).toContain("(Assinatura do procurador)");
  });
  it("marca so a finalidade de requerer beneficios; receber pelo cliente fica desmarcado", () => {
    const marcadas = MODELO_PADRAO.PROCURACAO_INSS.filter((l) => l.texto.includes("( X )")).map((l) => l.texto);
    expect(marcadas).toEqual(["( X ) requerer benefícios, revisão e interpor recursos."]);
  });
  it("todo campo usado e conhecido do sistema, e o termo vai em folha propria", () => {
    for (const campo of texto.match(/\{\{[^}]+\}\}/g) ?? []) expect(CHAVES_CONHECIDAS.has(campo.slice(2, -2)), campo).toBe(true);
    expect(MODELO_PADRAO.PROCURACAO_INSS.find((l) => l.texto === "TERMO DE RESPONSABILIDADE")?.novaPagina).toBe(true);
  });
  it("vai para assinatura do cliente (a procuracao) e do advogado (o termo)", () => {
    expect(ASSINA_POR_PADRAO.PROCURACAO_INSS).toBe("AMBOS");
  });
});

const d = process.env.DATABASE_URL ? describe : describe.skip;
d("gerar a procuracao do INSS", () => {
  let esc = "";
  const completo = {
    cliente: { nome: "Maria Helena do Prado", documento: "529.982.247-25", email: null, telefone: null, rg: "08.455.321-70 SSP/BA", nacionalidade: "brasileira", estadoCivil: "casada", profissao: "lavradora", endereco: { logradouro: "Rua das Acácias", numero: "214", bairro: "Centro", cidade: "Cruz das Almas", uf: "BA", cep: "44380000" } },
    escritorio: { nome: "Banca Previdenciária", cidade: "Salvador", telefoneAtendimento: null, enderecos: [{ logradouro: "Av. Sete de Setembro", numero: "100", bairro: "Centro", cidade: "Salvador", uf: "BA", cep: "40060000" }] },
    advogados: [{ nome: "Helena Vasconcelos", oab: "41235/BA", cpf: "111.444.777-35", rg: null, nacionalidade: "brasileira", estadoCivil: "solteira" }],
    hoje: new Date("2026-12-07T12:00:00Z"),
  };
  beforeAll(async () => {
    esc = (await prismaPlataforma().escritorio.create({ data: { slug: `pinss-${Math.random().toString(36).slice(2)}`, nome: "Banca Previdenciária" } })).id;
  });
  afterAll(async () => {
    await prismaPlataforma().escritorio.delete({ where: { id: esc } }).catch(() => {});
  });

  it("com o cadastro completo sai em duas folhas, preenchida, sem campo em branco", async () => {
    const p = await gerarPeca(esc, "PROCURACAO_INSS", completo as never, "PDF");
    if (process.env.GUARDAR_PDF) writeFileSync(process.env.GUARDAR_PDF, p.arquivo);
    expect(p.semValor).toEqual([]);
    expect(p.paginas).toBe(2);
    expect(p.texto).toContain("Nome: Maria Helena do Prado");
    expect(p.texto).toContain("529.982.247-25");
    expect(p.texto).toContain("lavradora");
    expect(p.texto).toContain("Nome: Helena Vasconcelos");
    expect(p.texto).toContain("OAB 41235/BA");
    expect(p.texto).toContain("Av. Sete de Setembro");
    expect(p.texto).toContain("(Assinatura do outorgante)");
  });

  it("campo em branco trava a peca e diz de onde tirar o dado", async () => {
    const semRg = { ...completo, cliente: { ...completo.cliente, rg: null, profissao: null }, advogados: [{ ...completo.advogados[0], cpf: null }] };
    const erro = await gerarPeca(esc, "PROCURACAO_INSS", semRg as never, "PDF").catch((e) => e);
    expect(erro).toBeInstanceOf(ModeloRecusado);
    expect(erro.message).toContain("o RG do cliente");
    expect(erro.message).toContain("a profissão do cliente");
    expect(erro.message).toContain("o CPF do advogado (em Equipe, Editar)");
    expect(erro.message).not.toContain("nacionalidade do cliente");
  });

  it("sem advogado que assine, ou para empresa, nao sai", async () => {
    await expect(gerarPeca(esc, "PROCURACAO_INSS", { ...completo, advogados: [] } as never, "PDF")).rejects.toThrow(/um advogado que assine/);
    await expect(gerarPeca(esc, "PROCURACAO_INSS", { ...completo, cliente: { ...completo.cliente, documento: "11.222.333/0001-81" } } as never, "PDF")).rejects.toThrow(/não se aplica a empresa/);
  });

  it("menor sem RG e sem profissao usa as duas excecoes do formulario, e quem assina e quem representa", async () => {
    const menor = {
      ...completo,
      cliente: { ...completo.cliente, rg: null, profissao: null, estadoCivil: "solteiro", menor: true, nascimento: new Date("2015-03-10") },
      representantes: [{ nome: "Joana do Prado", cpf: "935.411.347-80", rg: null, nacionalidade: "brasileira", estadoCivil: "casada", profissao: "lavradora", mesmoEnderecoDaEmpresa: false, endereco: null, parentesco: "mãe" }],
    };
    const p = await gerarPeca(esc, "PROCURACAO_INSS", menor as never, "PDF");
    expect(p.texto).toContain("Certidão de nascimento");
    expect(p.texto).toContain("menor de idade");
    expect(p.texto).toContain("representado(a) por Joana do Prado");
  });
});

import { procuradorDoInss } from "../src/lib/qualificacao";
describe("quem e o procurador na procuracao do INSS", () => {
  const todos = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("sai o escolhido na tela; sem escolha, o advogado que esta gerando", () => {
    expect(procuradorDoInss(todos, "c", "b")).toEqual([{ id: "c" }]);
    expect(procuradorDoInss(todos, undefined, "b")).toEqual([{ id: "b" }]);
  });
  it("quem gera nao e advogado, ou a escolha nao existe: o primeiro da lista, nunca vazio", () => {
    expect(procuradorDoInss(todos, undefined, "apoio")).toEqual([{ id: "a" }]);
    expect(procuradorDoInss(todos, "desligado", "apoio")).toEqual([{ id: "a" }]);
    expect(procuradorDoInss([], "a", "a")).toEqual([]);
  });
});
