// Tira e le o retrato de saude da plataforma. Roda no trabalhador, a cada 15
// minutos, pelo plano de controle. So numero: nenhum dado de escritorio.
import { performance } from "node:perf_hooks";
import { prismaPlataforma } from "./prisma";
import { medirArquivos, medirBanco } from "./saude-do-espaco";
import { DIA, DIAS_GUARDADOS, type Amostra } from "./saude-historico";

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

export async function tirarAmostra(): Promise<void> {
  const db = prismaPlataforma();
  const t0 = performance.now();
  await db.$queryRaw`SELECT 1`;
  const latenciaMs = performance.now() - t0;
  const [banco, arquivos, conexoes, fila] = await Promise.all([
    medirBanco(),
    medirArquivos(),
    db.$queryRaw<Array<{ total: bigint; maximo: number }>>`
      SELECT (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()) AS total,
             current_setting('max_connections')::int AS maximo`,
    db.$queryRaw<Array<{ pendentes: bigint; atrasados: bigint }>>`
      SELECT count(*) FILTER (WHERE "estado" = 'PENDENTE' AND "agendadoPara" <= now()) AS pendentes,
             count(*) FILTER (WHERE "estado" = 'PENDENTE' AND "agendadoPara" < now() - interval '5 minutes') AS atrasados
      FROM "Trabalho"`,
  ]);
  await db.amostraDeSaude.create({
    data: {
      bancoBytes: BigInt(Math.round(banco.usadoBytes)),
      arquivosBytes: BigInt(Math.round(arquivos.usadoBytes)),
      conexoes: n(conexoes[0]?.total),
      conexoesMaximo: n(conexoes[0]?.maximo),
      filaPendentes: n(fila[0]?.pendentes),
      filaAtrasados: n(fila[0]?.atrasados),
      latenciaMs,
    },
  });
  // O que passou do prazo de guarda sai na mesma passada: a tabela nao cresce para sempre.
  await db.amostraDeSaude.deleteMany({ where: { em: { lt: new Date(Date.now() - DIAS_GUARDADOS * DIA) } } });
}

export async function amostrasDosUltimos(dias: number, agora = new Date()): Promise<Amostra[]> {
  const linhas = await prismaPlataforma().amostraDeSaude.findMany({ where: { em: { gte: new Date(agora.getTime() - dias * DIA) } }, orderBy: { em: "asc" } });
  return linhas.map((l) => ({ ...l, bancoBytes: Number(l.bancoBytes), arquivosBytes: Number(l.arquivosBytes) }));
}
