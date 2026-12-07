-- Honorario sobre o beneficio previdenciario (07/12/2026, a partir do sistema
-- da Advocacia Roma): as N primeiras parcelas do beneficio concedido mais um
-- percentual dos atrasados. Colunas novas, nada do que existe muda.
ALTER TABLE "ContratoDeHonorarios" ADD COLUMN IF NOT EXISTS "parcelasDoBeneficio" INTEGER;
-- O teto e de cada escritorio (o padrao e o de uso corrente: 4 parcelas e 30%).
ALTER TABLE "Escritorio" ADD COLUMN IF NOT EXISTS "beneficioParcelasMax" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "Escritorio" ADD COLUMN IF NOT EXISTS "beneficioPercentualMaxBp" INTEGER NOT NULL DEFAULT 3000;
