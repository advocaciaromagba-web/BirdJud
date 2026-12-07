// Desativar alguem da equipe: o trabalho em aberto PASSA para outra pessoa,
// nada e excluido.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comEscritorio, prismaPlataforma, semEscritorio } from "../src/lib/prisma";
import { editarPessoa } from "../src/lib/equipe";
import { trabalhoEmAberto } from "../src/lib/desligamento";

const d = process.env.DATABASE_URL ? describe : describe.skip;
d("desativar alguem da equipe", () => {
  let esc = "";
  let admin = "";
  let ana = "";
  let bia = "";
  let fora = "";
  const m = Math.random().toString(36).slice(2);
  const DIA = 86_400_000;
  const pessoa = (db: Parameters<Parameters<typeof comEscritorio>[1]>[0], nome: string, papel = "ADVOGADO", ativo = true) =>
    db.usuario.create({ data: semEscritorio({ nome, email: `${nome.toLowerCase()}-${m}@teste.br`, senhaHash: "x", papel, ativo }) });

  beforeAll(async () => {
    esc = (await prismaPlataforma().escritorio.create({ data: { slug: `desl-${m}`, nome: "Desligamento", faixa: "ATE_10" } })).id;
    await comEscritorio(esc, async (db) => {
      admin = (await pessoa(db, "Admin", "ADMIN")).id;
      ana = (await pessoa(db, "Ana")).id;
      bia = (await pessoa(db, "Bia")).id;
      fora = (await pessoa(db, "Fora", "ADVOGADO", false)).id;
      await db.tarefa.createMany({
        data: [
          { titulo: "Contestação", vencimento: new Date(Date.now() + 3 * DIA), responsavelId: ana },
          { titulo: "Réplica", vencimento: new Date(Date.now() - 2 * DIA), responsavelId: ana },
          { titulo: "Já entregue", vencimento: new Date(Date.now() - 5 * DIA), responsavelId: ana, situacao: "CONCLUIDA", concluidaEm: new Date() },
          { titulo: "Da Bia", vencimento: new Date(Date.now() + DIA), responsavelId: bia },
        ].map((t) => semEscritorio(t)),
      });
      await db.compromisso.createMany({
        data: [
          { titulo: "Audiência", tipo: "AUDIENCIA", inicio: new Date(Date.now() + 4 * DIA), responsavelId: ana },
          { titulo: "Audiência antiga", tipo: "AUDIENCIA", inicio: new Date(Date.now() - 30 * DIA), responsavelId: ana },
        ].map((c) => semEscritorio(c)),
      });
      await db.aviso.create({ data: semEscritorio({ usuarioId: ana, canal: "EMAIL", tipo: "LEMBRETE", chave: `x-${m}`, destino: "a@b.c", assunto: "x", corpo: "x" }) });
    });
  });
  afterAll(async () => {
    await prismaPlataforma().escritorio.delete({ where: { id: esc } }).catch(() => {});
  });

  it("conta o que esta em aberto: tarefa nao concluida e compromisso de hoje em diante", async () => {
    expect(await trabalhoEmAberto(esc, ana)).toEqual({ tarefas: 2, compromissos: 1 });
  });

  it("quem assume tem de ser outra pessoa, ativa, do escritorio", async () => {
    await expect(editarPessoa(esc, ana, { ativo: false, passarPara: ana }, admin)).rejects.toThrow(/outra pessoa/);
    await expect(editarPessoa(esc, ana, { ativo: false, passarPara: fora }, admin)).rejects.toThrow(/ativa/);
    await expect(editarPessoa(esc, ana, { ativo: false, passarPara: "nao-existe" }, admin)).rejects.toThrow(/ativa/);
    // Recusou: a Ana continua ativa e com o trabalho dela.
    expect(await trabalhoEmAberto(esc, ana)).toEqual({ tarefas: 2, compromissos: 1 });
    expect((await comEscritorio(esc, (db) => db.usuario.findFirstOrThrow({ where: { id: ana } }))).ativo).toBe(true);
  });

  it("desativar passa o que esta aberto, guarda o historico e nada e excluido", async () => {
    const antes = await comEscritorio(esc, async (db) => [await db.tarefa.count(), await db.compromisso.count()]);
    const r = await editarPessoa(esc, ana, { ativo: false, passarPara: bia }, admin);
    expect(r.ativo).toBe(false);
    expect(r.passou).toEqual({ tarefas: 2, compromissos: 1, para: "Bia" });
    const depois = await comEscritorio(esc, async (db) => ({
      total: [await db.tarefa.count(), await db.compromisso.count()],
      daBia: await db.tarefa.count({ where: { responsavelId: bia } }),
      concluidaDaAna: await db.tarefa.count({ where: { responsavelId: ana, situacao: "CONCLUIDA" } }),
      antigoDaAna: await db.compromisso.count({ where: { responsavelId: ana } }),
      audienciaDaBia: await db.compromisso.count({ where: { responsavelId: bia, titulo: "Audiência" } }),
      aviso: await db.aviso.findFirstOrThrow({ where: { chave: `x-${m}` } }),
    }));
    expect(depois.total).toEqual(antes);
    expect(depois.daBia).toBe(3);
    expect(depois.concluidaDaAna).toBe(1);
    expect(depois.antigoDaAna).toBe(1);
    expect(depois.audienciaDaBia).toBe(1);
    expect(depois.aviso.estado).toBe("CANCELADO");
  });

  it("sem escolha, o trabalho fica com quem desativou; reativar nao devolve nada sozinho", async () => {
    const r = await editarPessoa(esc, bia, { ativo: false }, admin);
    expect(r.passou).toEqual({ tarefas: 3, compromissos: 1, para: "Admin" });
    const volta = await editarPessoa(esc, bia, { ativo: true }, admin);
    expect(volta.passou).toBeNull();
    expect(await trabalhoEmAberto(esc, bia)).toEqual({ tarefas: 0, compromissos: 0 });
  });
});
