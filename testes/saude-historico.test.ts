import { describe, expect, it } from "vitest";
import { DIA, HORA, piorPorPeriodo, projetar, type Amostra } from "../src/lib/saude-historico";

const GB = 1024 ** 3;
const a = (em: string, extra: Partial<Amostra> = {}): Amostra => ({ em: new Date(em), bancoBytes: GB, arquivosBytes: GB, conexoes: 5, conexoesMaximo: 100, filaPendentes: 0, filaAtrasados: 0, latenciaMs: 1, ...extra });

describe("historico de saude", () => {
  it("mostra o pior momento de cada hora, e nao a media", () => {
    const serie = piorPorPeriodo(
      [a("2026-12-01T10:00:00Z", { filaPendentes: 2 }), a("2026-12-01T10:15:00Z", { filaPendentes: 40 }), a("2026-12-01T10:45:00Z", { filaPendentes: 1 }), a("2026-12-01T12:00:00Z", { filaPendentes: 3 })],
      HORA,
      "filaPendentes",
    );
    expect(serie.map((p) => p.valor)).toEqual([40, 3]);
    expect(serie[0].inicio.toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });
  it("por dia junta as horas do mesmo dia; serie vazia nao quebra", () => {
    expect(piorPorPeriodo([a("2026-12-01T01:00:00Z", { conexoes: 9 }), a("2026-12-01T23:00:00Z", { conexoes: 30 }), a("2026-12-02T01:00:00Z", { conexoes: 4 })], DIA, "conexoes").map((p) => p.valor)).toEqual([30, 4]);
    expect(piorPorPeriodo([], HORA, "conexoes")).toEqual([]);
  });
  it("so projeta com 7 dias de historico", () => {
    const curto = [a("2026-12-01T00:00:00Z"), a("2026-12-05T00:00:00Z", { bancoBytes: 2 * GB })];
    expect(projetar(curto, "bancoBytes", 10 * GB)).toBeNull();
    expect(projetar([a("2026-12-01T00:00:00Z")], "bancoBytes", 10 * GB)).toBeNull();
  });
  it("projeta pelo crescimento medido, e nao preve nada quando nao cresce", () => {
    const p = projetar([a("2026-12-01T00:00:00Z", { bancoBytes: 1 * GB }), a("2026-12-11T00:00:00Z", { bancoBytes: 2 * GB })], "bancoBytes", 10 * GB);
    expect(p).toMatchObject({ diasDeHistorico: 10, diasAteEncher: 80 });
    expect(p?.ocupado).toBeCloseTo(0.2);
    const parado = projetar([a("2026-12-01T00:00:00Z", { arquivosBytes: 3 * GB }), a("2026-12-11T00:00:00Z", { arquivosBytes: 2 * GB })], "arquivosBytes", 10 * GB);
    expect(parado?.diasAteEncher).toBeNull();
    expect(projetar([a("2026-12-01T00:00:00Z"), a("2026-12-11T00:00:00Z")], "bancoBytes", 0)).toBeNull();
  });
});
