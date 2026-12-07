import { describe, expect, it } from "vitest";
import { clausulaDoBeneficio, comoSeContrata, conferirBeneficio, conferirTeto, planoDoContrato, TETO_PADRAO_DO_BENEFICIO, type Contrato } from "../src/lib/honorarios";
import { contratoSobreBeneficio, MODELO_PADRAO } from "../src/lib/modelos-padrao";
import { valoresDaPeca } from "../src/lib/modelos-do-escritorio";

const teto = TETO_PADRAO_DO_BENEFICIO;
const contrato: Contrato = { tipo: "BENEFICIO", valorCentavos: null, entradaCentavos: null, percentualBp: 3000, parcelas: 1, parcelasDoBeneficio: 4, primeiroVencimento: null, descricao: "aposentadoria por idade", ativo: true };

describe("honorario sobre o beneficio previdenciario", () => {
  it("o padrao e 4 parcelas e 30% dos atrasados", () => {
    expect(teto).toEqual({ parcelas: 4, percentualBp: 3000 });
    expect(conferirBeneficio(4, 3000, teto)).toBeNull();
  });
  it("menos que o teto e cortesia e passa; mais, nao", () => {
    expect(conferirBeneficio(2, 2000, teto)).toBeNull();
    expect(conferirBeneficio(5, 3000, teto)).toMatch(/No máximo 4 parcela/);
    expect(conferirBeneficio(4, 3001, teto)).toMatch(/No máximo 30%/);
    expect(conferirBeneficio(null, 3000, teto)).toMatch(/quantas parcelas/);
    expect(conferirBeneficio(0, 3000, teto)).toMatch(/quantas parcelas/);
    expect(conferirBeneficio(4, null, teto)).toMatch(/percentual/);
    expect(conferirBeneficio(4, 0, teto)).toMatch(/percentual/);
  });
  it("o teto e de cada escritorio, dentro de limites que barram erro de digitacao", () => {
    expect(conferirBeneficio(6, 2000, { parcelas: 6, percentualBp: 2000 })).toBeNull();
    expect(conferirTeto({ parcelas: 6, percentualBp: 2500 })).toBeNull();
    expect(conferirTeto({ parcelas: 40, percentualBp: 3000 })).toMatch(/1 a 12/);
    expect(conferirTeto({ parcelas: 4, percentualBp: 9000 })).toMatch(/50%/);
    expect(conferirTeto({ parcelas: 0, percentualBp: 3000 })).not.toBeNull();
  });
  it("nao gera parcela fixa: o valor depende do beneficio", () => {
    const plano = planoDoContrato(contrato);
    expect(plano.emiteSozinho).toBe(false);
    expect(plano.motivo).toMatch(/INSS/);
    expect(comoSeContrata(contrato)).toBe("4 parcelas do benefício + 30% dos atrasados");
    expect(comoSeContrata({ ...contrato, parcelasDoBeneficio: 1, percentualBp: 2550 })).toBe("1 parcela do benefício + 25,5% dos atrasados");
  });
  it("a clausula diz as parcelas por extenso e o percentual dos atrasados", () => {
    const c = clausulaDoBeneficio(4, 3000);
    expect(c).toContain("às 4 (quatro) primeiras parcelas mensais do benefício");
    expect(c).toContain("30% sobre o proveito econômico bruto das parcelas vencidas");
    expect(clausulaDoBeneficio(1, 2000)).toContain("à 1 (uma) primeira parcela mensal");
  });
  it("o contrato do sistema troca so os itens 1.1 e 1.3 e mantem a numeracao", () => {
    const normal = MODELO_PADRAO.CONTRATO;
    const inss = contratoSobreBeneficio();
    expect(inss).toHaveLength(normal.length);
    const mudou = inss.map((l, i) => (l.texto !== normal[i].texto ? l.texto.slice(0, 4) : null)).filter(Boolean);
    expect(mudou).toEqual(["1.1.", "1.3."]);
    expect(inss.find((l) => l.texto.startsWith("1.1."))?.texto).toContain("{{honorarios.beneficio}}");
    expect(inss.some((l) => l.texto.includes("{{honorarios.valor}}"))).toBe(false);
  });
  it("o campo so tem valor no contrato sobre beneficio", () => {
    const base = { cliente: { nome: "Maria" }, escritorio: { nome: "Banca" } } as unknown as Parameters<typeof valoresDaPeca>[0];
    const com = valoresDaPeca({ ...base, contrato: { tipo: "BENEFICIO", valorCentavos: null, entradaCentavos: null, percentualBp: 3000, parcelas: 1, parcelasDoBeneficio: 4, primeiroVencimento: null, descricao: null, ativo: true } });
    expect(com["honorarios.beneficio"]).toContain("4 (quatro)");
    expect(com["honorarios.contratacao"]).toBe("4 parcelas do benefício + 30% dos atrasados");
    const sem = valoresDaPeca({ ...base, contrato: { tipo: "VALOR", valorCentavos: 100000, entradaCentavos: null, percentualBp: null, parcelas: 1, primeiroVencimento: null, descricao: null, ativo: true } });
    expect(sem["honorarios.beneficio"]).toBeNull();
  });
});
