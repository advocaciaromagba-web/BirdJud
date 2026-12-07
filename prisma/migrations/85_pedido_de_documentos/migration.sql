-- Pedido de documentos ao cliente por link e QR Code (07/12/2026, vindo do
-- sistema da Advocacia Roma). Tabela nova e duas colunas nulas em Arquivo:
-- nada do que existe muda.
CREATE TABLE IF NOT EXISTS "PedidoDeDocumentos" (
  "id" TEXT NOT NULL,
  "escritorioId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "clienteId" TEXT,
  "nome" TEXT NOT NULL,
  "telefone" TEXT,
  "email" TEXT,
  "acao" TEXT NOT NULL,
  "itens" JSONB NOT NULL,
  "situacao" TEXT NOT NULL DEFAULT 'ABERTO',
  "expiraEm" TIMESTAMP(3) NOT NULL,
  "enviadoEm" TIMESTAMP(3),
  "cadastro" TEXT,
  "cadastroRecado" TEXT,
  "cadastroDados" JSONB,
  "criadoPorId" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PedidoDeDocumentos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PedidoDeDocumentos_token_key" ON "PedidoDeDocumentos"("token");
CREATE INDEX IF NOT EXISTS "PedidoDeDocumentos_escritorioId_criadoEm_idx" ON "PedidoDeDocumentos"("escritorioId", "criadoEm");
CREATE INDEX IF NOT EXISTS "PedidoDeDocumentos_escritorioId_clienteId_idx" ON "PedidoDeDocumentos"("escritorioId", "clienteId");
DO $$ BEGIN
  ALTER TABLE "PedidoDeDocumentos" ADD CONSTRAINT "PedidoDeDocumentos_escritorioId_fkey" FOREIGN KEY ("escritorioId") REFERENCES "Escritorio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "PedidoDeDocumentos" ADD CONSTRAINT "PedidoDeDocumentos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "PedidoDeDocumentos" ADD CONSTRAINT "PedidoDeDocumentos_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Arquivo" ADD COLUMN IF NOT EXISTS "pedidoId" TEXT;
ALTER TABLE "Arquivo" ADD COLUMN IF NOT EXISTS "itemDoPedido" TEXT;
CREATE INDEX IF NOT EXISTS "Arquivo_pedidoId_idx" ON "Arquivo"("pedidoId");
DO $$ BEGIN
  ALTER TABLE "Arquivo" ADD CONSTRAINT "Arquivo_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "PedidoDeDocumentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
