import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mesmaTarefa, relacaoEntreCompromissos, tituloEquivalente, diaNoEscritorio } from "../src/lib/duplicidade";
import { acharCompromissoIgual, acharTarefaIgual } from "../src/lib/duplicidade-do-escritorio";
import { comEscritorio, prismaPlataforma, semEscritorio } from "../src/lib/prisma";

const N = "0005678-90.2026.5.05.0003";
const t = (titulo: string, quando: string, extra: Partial<{ numeroProcesso: string | null; processoId: string | null; responsavelId: string }> = {}) => ({
  titulo,
  vencimento: new Date(quando),
  numeroProcesso: N as string | null,
  processoId: null as string | null,
  responsavelId: "u1",
  ...extra,
});

describe("titulos que dizem a mesma providencia", () => {
  it("igual, com acento, caixa e numero do processo diferentes", () => {
    expect(tituloEquivalente("Contestação", "CONTESTACAO")).toBe(true);
    expect(tituloEquivalente(`Contestação — ${N}`, "Contestação")).toBe(true);
  });
  it("quase igual, com tres palavras ou mais", () => {
    expect(tituloEquivalente("Manifestação sobre o laudo pericial", "Manifestação sobre laudo pericial do perito")).toBe(true);
  });
  it("titulo curto so vale igual; providencias diferentes nao se confundem", () => {
    expect(tituloEquivalente("Contestação", "Réplica")).toBe(false);
    expect(tituloEquivalente("Juntar documentos", "Juntar documentos, rol de testemunhas e quesitos ao perito")).toBe(false);
    expect(tituloEquivalente("Recurso de apelação", "Recurso especial")).toBe(false);
  });
});

describe("a mesma tarefa", () => {
  it("mesmo processo, mesmo dia e mesmo titulo, mesmo com outro responsavel", () => {
    expect(mesmaTarefa(t("Contestação", "2026-12-14T12:00:00Z"), t("contestacao", "2026-12-14T20:00:00Z", { responsavelId: "u2" }))).toBe(true);
  });
  it("outro dia, outro processo ou outro titulo: sao duas", () => {
    expect(mesmaTarefa(t("Contestação", "2026-12-14T12:00:00Z"), t("Contestação", "2026-12-15T12:00:00Z"))).toBe(false);
    expect(mesmaTarefa(t("Contestação", "2026-12-14T12:00:00Z"), t("Contestação", "2026-12-14T12:00:00Z", { numeroProcesso: "0801234-56.2026.8.05.0001" }))).toBe(false);
    expect(mesmaTarefa(t("Réplica", "2026-12-14T12:00:00Z"), t("Quesitos ao perito", "2026-12-14T12:00:00Z"))).toBe(false);
  });
  it("o dia e o do escritorio: 23h de Brasilia nao vira o dia seguinte", () => {
    expect(diaNoEscritorio(new Date("2026-12-15T02:00:00Z"))).toBe("2026-12-14");
    expect(mesmaTarefa(t("Contestação", "2026-12-14T12:00:00Z"), t("Contestação", "2026-12-15T02:00:00Z"))).toBe(true);
  });
  it("sem processo, so o identico e da mesma pessoa", () => {
    const sem = { numeroProcesso: null };
    expect(mesmaTarefa(t("Ligar para o cartório", "2026-12-14T12:00:00Z", sem), t("Ligar para o cartorio", "2026-12-14T15:00:00Z", sem))).toBe(true);
    expect(mesmaTarefa(t("Ligar para o cartório", "2026-12-14T12:00:00Z", sem), t("Ligar para o cartório", "2026-12-14T15:00:00Z", { ...sem, responsavelId: "u2" }))).toBe(false);
    expect(mesmaTarefa(t("Contestação", "2026-12-14T12:00:00Z", sem), t("Contestação", "2026-12-14T12:00:00Z"))).toBe(false);
  });
  it("processo so pelo cadastro tambem compara", () => {
    const a = { numeroProcesso: null, processoId: "p1" };
    expect(mesmaTarefa(t("Contestação", "2026-12-14T12:00:00Z", a), t("Contestação", "2026-12-14T12:00:00Z", { processoId: "p1" }))).toBe(true);
  });
});

describe("o mesmo compromisso", () => {
  const agora = new Date("2026-12-01T12:00:00Z");
  const c = (tipo: string, quando: string, processoId: string | null = "p1", titulo = "Audiência de instrução") => ({ titulo, tipo, inicio: new Date(quando), processoId, clienteId: null });
  it("mesmo processo, tipo e dia", () => {
    expect(relacaoEntreCompromissos(c("AUDIENCIA", "2026-12-15T17:30:00Z"), c("AUDIENCIA", "2026-12-15T13:00:00Z"), agora)).toBe("MESMO");
  });
  it("audiencia do mesmo processo em outra data futura pede a pergunta; a que ja passou, nao", () => {
    expect(relacaoEntreCompromissos(c("AUDIENCIA", "2026-12-20T17:30:00Z"), c("AUDIENCIA", "2026-12-15T17:30:00Z"), agora)).toBe("OUTRA_DATA");
    expect(relacaoEntreCompromissos(c("AUDIENCIA", "2026-12-20T17:30:00Z"), c("AUDIENCIA", "2026-11-10T17:30:00Z"), agora)).toBeNull();
  });
  it("atendimento em outra data e outro atendimento; outro tipo ou outro processo nao tem relacao", () => {
    expect(relacaoEntreCompromissos(c("COMPROMISSO", "2026-12-20T17:30:00Z"), c("COMPROMISSO", "2026-12-15T17:30:00Z"), agora)).toBeNull();
    expect(relacaoEntreCompromissos(c("PERICIA", "2026-12-15T17:30:00Z"), c("AUDIENCIA", "2026-12-15T17:30:00Z"), agora)).toBeNull();
    expect(relacaoEntreCompromissos(c("AUDIENCIA", "2026-12-15T17:30:00Z", "p2"), c("AUDIENCIA", "2026-12-15T17:30:00Z"), agora)).toBeNull();
  });
  it("sem processo, so o identico", () => {
    expect(relacaoEntreCompromissos(c("COMPROMISSO", "2026-12-15T17:30:00Z", null, "Reunião"), c("COMPROMISSO", "2026-12-15T17:30:00Z", null, "reuniao"), agora)).toBe("MESMO");
    expect(relacaoEntreCompromissos(c("COMPROMISSO", "2026-12-15T17:30:00Z", null, "Reunião"), c("COMPROMISSO", "2026-12-15T18:30:00Z", null, "Reunião"), agora)).toBeNull();
  });
});

const d = process.env.DATABASE_URL ? describe : describe.skip;
d("a conferencia contra o banco", () => {
  let esc = "";
  let u = "";
  let proc = "";
  const marca = Date.now();
  const amanha = new Date(Date.now() + 5 * 86_400_000);
  beforeAll(async () => {
    esc = (await prismaPlataforma().escritorio.create({ data: { slug: `dup-${marca}`, nome: "Dup" } })).id;
    await comEscritorio(esc, async (db) => {
      u = (await db.usuario.create({ data: semEscritorio({ nome: "Rafael", email: `dup-${marca}@teste.br`, senhaHash: "x", papel: "ADMIN" }) })).id;
      proc = (await db.processo.create({ data: semEscritorio({ numero: "00056789020265050003" }) })).id;
      await db.tarefa.create({ data: semEscritorio({ titulo: "Contestação", vencimento: amanha, responsavelId: u, processoId: proc, numeroProcesso: N }) });
      await db.tarefa.create({ data: semEscritorio({ titulo: "Réplica", vencimento: amanha, responsavelId: u, processoId: proc, numeroProcesso: N, situacao: "CONCLUIDA" }) });
      await db.compromisso.create({ data: semEscritorio({ titulo: "Audiência de instrução", tipo: "AUDIENCIA", inicio: amanha, processoId: proc }) });
    });
  });
  afterAll(async () => {
    await prismaPlataforma().escritorio.delete({ where: { id: esc } }).catch(() => {});
  });

  it("acha a tarefa aberta igual e diz qual e", async () => {
    const igual = await acharTarefaIgual(esc, { titulo: "CONTESTACAO", vencimento: amanha, numeroProcesso: N, processoId: proc, responsavelId: "outro" });
    expect(igual?.duplicada.especie).toBe("TAREFA");
    expect(igual?.message).toContain("Rafael");
  });
  it("tarefa concluida nao impede lancar de novo", async () => {
    expect(await acharTarefaIgual(esc, { titulo: "Réplica", vencimento: amanha, numeroProcesso: N, processoId: proc, responsavelId: u })).toBeNull();
  });
  it("audiencia no mesmo dia ja esta na agenda; em outro dia, pergunta da remarcacao", async () => {
    const base = { titulo: "Audiência", tipo: "AUDIENCIA", processoId: proc, clienteId: null };
    expect((await acharCompromissoIgual(esc, { ...base, inicio: amanha }))?.duplicada.relacao).toBe("MESMO");
    const outra = await acharCompromissoIgual(esc, { ...base, inicio: new Date(amanha.getTime() + 3 * 86_400_000) });
    expect(outra?.duplicada.relacao).toBe("OUTRA_DATA");
    expect(outra?.message).toContain("remarcada");
    expect(await acharCompromissoIgual(esc, { ...base, tipo: "PERICIA", inicio: amanha })).toBeNull();
  });
});
