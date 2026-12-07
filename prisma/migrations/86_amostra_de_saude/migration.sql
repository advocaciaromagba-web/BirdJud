-- Historico de saude da plataforma (07/12/2026, vindo do sistema da Advocacia
-- Roma). O painel de escalabilidade media banco, fila e conexoes so no
-- instante em que era aberto; o trabalhador passa a tirar um retrato a cada
-- 15 minutos. So numero: nenhum dado de escritorio.
CREATE TABLE IF NOT EXISTS "AmostraDeSaude" (
  "id" TEXT NOT NULL,
  "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "bancoBytes" BIGINT NOT NULL,
  "arquivosBytes" BIGINT NOT NULL,
  "conexoes" INTEGER NOT NULL,
  "conexoesMaximo" INTEGER NOT NULL,
  "filaPendentes" INTEGER NOT NULL,
  "filaAtrasados" INTEGER NOT NULL,
  "latenciaMs" DOUBLE PRECISION NOT NULL,
  CONSTRAINT "AmostraDeSaude_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AmostraDeSaude_em_idx" ON "AmostraDeSaude"("em");
