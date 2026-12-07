import { describe, expect, it } from "vitest";
import { nomesDasPartes, pareceNumero, partesQueCasaram, processoCasa, semRepetir } from "../src/lib/busca-de-processos";

const p = { numero: "00056789020265050003", cliente: "Maria Helena do Prado", partes: ["Maria Helena do Prado", "Banco do Nordeste S/A"], vara: "3ª Vara do Trabalho", tribunal: "TRT5" };

describe("busca na tela Processos", () => {
  it("numero com mascara, corrido ou por pedaco", () => {
    expect(processoCasa(p, "0005678-90.2026.5.05.0003")).toBe(true);
    expect(processoCasa(p, "00056789020265050003")).toBe(true);
    expect(processoCasa(p, "5678-90")).toBe(true);
    expect(processoCasa(p, "9999")).toBe(false);
  });
  it("menos de tres digitos nao e numero", () => {
    expect(pareceNumero("05")).toBe(false);
    expect(pareceNumero("056")).toBe(true);
    expect(pareceNumero("3a vara")).toBe(false);
  });
  it("parte sem acento, sem maiuscula e em qualquer ordem", () => {
    expect(processoCasa(p, "nordeste banco")).toBe(true);
    expect(processoCasa(p, "MARIA prado")).toBe(true);
    expect(processoCasa(p, "banco do brasil")).toBe(false);
    expect(processoCasa(p, "vara trabalho")).toBe(true);
    expect(processoCasa(p, "")).toBe(true);
  });
  it("mostra a parte que casou so quando o cliente nao explica o resultado", () => {
    expect(partesQueCasaram(p, "nordeste")).toEqual(["Banco do Nordeste S/A"]);
    expect(partesQueCasaram(p, "maria")).toEqual([]);
    expect(partesQueCasaram(p, "5678")).toEqual([]);
  });
  it("le as partes do JSON e nao repete o mesmo nome", () => {
    expect(nomesDasPartes([{ nome: " Banco X ", polo: "P" }, { polo: "A" }, null, "solto"])).toEqual(["Banco X"]);
    expect(nomesDasPartes(null)).toEqual([]);
    expect(semRepetir(["Banco do Nordeste", "BANCO DO  NORDESTE", "João"])).toEqual(["Banco do Nordeste", "João"]);
  });
});
