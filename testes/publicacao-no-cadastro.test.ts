import { describe, expect, it } from "vitest";
import { partesContrarias, publicacaoCasa } from "../src/lib/publicacao-no-cadastro";

describe("parte contraria tirada do cadastro", () => {
  it("tira o cliente, com acento, caixa ou nome abreviado diferentes", () => {
    expect(partesContrarias(["MARIA HELENA DO PRADO", "Banco do Nordeste S/A"], "Maria Helena do Prado")).toEqual(["Banco do Nordeste S/A"]);
    expect(partesContrarias(["Construtora Aurora", "Condomínio Jardim"], "Construtora Aurora Ltda")).toEqual(["Condomínio Jardim"]);
  });
  it("nao repete e respeita o limite", () => {
    expect(partesContrarias(["Banco X", "BANCO X", "União", "INSS", "Estado"], "João", 2)).toEqual(["Banco X", "União"]);
  });
  it("sem cliente no cadastro nao chuta o lado", () => {
    expect(partesContrarias(["Banco X", "João"], null)).toEqual([]);
  });
  it("nome curto parecido nao e tomado pelo cliente", () => {
    expect(partesContrarias(["Ana", "Ana Paula Souza"], "Ana Paula Souza")).toEqual(["Ana"]);
  });
});

describe("filtro da tela de publicacoes", () => {
  const p = { numeroProcesso: "00056789020265050003", cliente: "Maria Helena do Prado", partes: ["M. H. P."], contrarias: ["Banco do Nordeste S/A"], orgao: "3ª Vara do Trabalho", tribunal: "TRT5" };
  it("pelo numero, pelo cliente e pela parte contraria", () => {
    expect(publicacaoCasa(p, "5678-90")).toBe(true);
    expect(publicacaoCasa(p, "prado maria")).toBe(true);
    expect(publicacaoCasa(p, "NORDESTE")).toBe(true);
    expect(publicacaoCasa(p, "itau")).toBe(false);
    expect(publicacaoCasa(p, "  ")).toBe(true);
  });
});
