-- ---------------------------------------------------------------------------
-- BirdJud — Trava 2: Row Level Security no PostgreSQL.
--
-- Rodar com o usuario DONO das tabelas (DATABASE_URL_MIGRACAO), depois de
-- cada "prisma migrate". A aplicacao conecta com um usuario SEM privilegio
-- (birdjud_app), que nao e dono das tabelas nem superusuario.
--
-- FORCE ROW LEVEL SECURITY garante que nem o dono escapa da politica.
-- current_setting('app.escritorio_id', true) e definido por transacao em
-- src/lib/prisma.ts — tem de estar na MESMA transacao da consulta por causa
-- do pool de conexoes.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  t text;
  tabelas text[] := ARRAY[
    'ModuloContratado',
    'Integracao',
    'ConsumoMensal',
    'Usuario',
    'Cliente',
    'Processo',
    'Compromisso',
    'Lancamento',
    'DespesaFixa',
    'AnaliseIA',
    'Cobranca',
    'Arquivo',
    'NotaFiscal',
    'Fiscal',
    'Aviso',
    'OabMonitorada',
    'Publicacao',
    'Assinatura',
    'Fatura',
    'AceiteDeTermos',
    'RedefinicaoDeSenha',
    'AcessoSuporte',
    'Prazo',
    'DiaSemExpediente',
    'ItemDeChecklist',
    'PedidoDeDocumentos',
    'Representante',
    'EntradaDeExtrato',
    'ContratoDeHonorarios',
    'ModeloDeDocumento',
    'Meta',
    'ParticipanteDeCompromisso',
    'PermissaoDeArea',
    'EnvioParaAssinatura',
    'BloqueioDeWhatsapp',
    'TriagemDePublicacao',
    'Entrevista',
    'Tarefa',
    'CompromissoExcluido',
    'PastaNaNuvem',
    'ImportacaoDeClientes',
    'NotaDaPlataforma',
    'Mensalidade',
    'BaixaDeCobranca',
    'FechamentoDeCaixa',
    'AgendaNoNetlead',
    'CodigoDeAtendimento',
    'EntregaDeCodigo'
  ];
BEGIN
  FOREACH t IN ARRAY tabelas LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', 'isolamento_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING ("escritorioId" = current_setting(''app.escritorio_id'', true)) '
      'WITH CHECK ("escritorioId" = current_setting(''app.escritorio_id'', true))',
      'isolamento_' || t, t
    );
  END LOOP;
END
$$;

-- Trabalho tem escritorioId NULO nos trabalhos da plataforma. A politica
-- compara com o escritorio da sessao, entao a aplicacao ve so os seus e nunca
-- os da plataforma (NULL = ... nao e verdadeiro). O trabalhador roda com
-- birdjud_plataforma e enxerga todos.
ALTER TABLE "Trabalho" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Trabalho" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "isolamento_Trabalho" ON "Trabalho";
CREATE POLICY "isolamento_Trabalho" ON "Trabalho"
  USING ("escritorioId" = current_setting('app.escritorio_id', true))
  WITH CHECK ("escritorioId" = current_setting('app.escritorio_id', true));

-- RespostaDeWhatsapp tem escritorioId NULO quando a mensagem que chegou nao
-- pode ser atribuida: numero desconhecido, ou numero que recebeu lembrete de
-- DOIS escritorios na mesma janela. Mesma politica do Trabalho — NULL nao e
-- visivel para escritorio nenhum. Contar a um escritorio que aquela pessoa
-- tambem e cliente de outro seria vazamento, e nao se desfaz.
ALTER TABLE "RespostaDeWhatsapp" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RespostaDeWhatsapp" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "isolamento_RespostaDeWhatsapp" ON "RespostaDeWhatsapp";
CREATE POLICY "isolamento_RespostaDeWhatsapp" ON "RespostaDeWhatsapp"
  USING ("escritorioId" = current_setting('app.escritorio_id', true))
  WITH CHECK ("escritorioId" = current_setting('app.escritorio_id', true));

-- FiscalDaPlataforma: dado da Blackbird, nao de escritorio. RLS ligado e
-- nenhuma politica: a aplicacao (birdjud_app) nao ve; so o plano de
-- controle (birdjud_plataforma, BYPASSRLS).
ALTER TABLE "FiscalDaPlataforma" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FiscalDaPlataforma" FORCE ROW LEVEL SECURITY;

-- ConfiguracaoComercial: tabela de precos da plataforma. Mesma regra do
-- FiscalDaPlataforma: so o plano de controle le e escreve; a vitrine le pelo
-- plano de controle (src/lib/tabela-de-precos.ts).
ALTER TABLE "ConfiguracaoComercial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConfiguracaoComercial" FORCE ROW LEVEL SECURITY;

-- Cupom: cupom de desconto da plataforma. So o plano de controle le e
-- escreve; o cadastro confere o cupom pelo plano de controle.
ALTER TABLE "Cupom" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Cupom" FORCE ROW LEVEL SECURITY;

-- AvisoDeCobranca: avisos de cobranca da plataforma ao escritorio. So o plano
-- de controle le e escreve (regua e console).
ALTER TABLE "AvisoDeCobranca" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AvisoDeCobranca" FORCE ROW LEVEL SECURITY;

-- RedefinicaoDoOperador: link de troca da senha da conta que enxerga todos os
-- escritorios. Mesma regra: a aplicacao nao ve, so o plano de controle.
ALTER TABLE "RedefinicaoDoOperador" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RedefinicaoDoOperador" FORCE ROW LEVEL SECURITY;

-- AmostraDeSaude: retrato da plataforma (banco, fila, conexoes). So o plano
-- de controle le e escreve; nenhum escritorio ve.
ALTER TABLE "AmostraDeSaude" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AmostraDeSaude" FORCE ROW LEVEL SECURITY;

-- Escritorio: a propria linha do escritorio tambem so e visivel para ele.
ALTER TABLE "Escritorio" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Escritorio" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "isolamento_Escritorio" ON "Escritorio";
CREATE POLICY "isolamento_Escritorio" ON "Escritorio"
  USING ("id" = current_setting('app.escritorio_id', true))
  WITH CHECK ("id" = current_setting('app.escritorio_id', true));

-- Permissoes.
--   birdjud_app        — aplicacao, sujeita ao RLS, sem DDL.
--   birdjud_plataforma — plano de controle (BYPASSRLS): cadastro de escritorio,
--                        painel do operador e rotinas que percorrem escritorios.
GRANT USAGE ON SCHEMA public TO birdjud_app, birdjud_plataforma;
-- CREATE no schema e necessario para birdjud_plataforma poder ser DONA da view
-- EscritorioPublico (ver o bloco no fim deste arquivo). Nenhum dos dois papeis
-- roda DDL em tempo de execucao — migracoes sao sempre de birdjud_owner.
GRANT CREATE ON SCHEMA public TO birdjud_plataforma;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
  TO birdjud_app, birdjud_plataforma;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO birdjud_app, birdjud_plataforma;

-- ---------------------------------------------------------------------------
-- Resolucao de subdominio e marca ANTES de existir sessao.
--
-- Com RLS estrito em "Escritorio", nem a tela de login conseguiria descobrir
-- qual escritorio atende <slug>.birdjud.com.br. Em vez de afrouxar a politica,
-- expomos uma VIEW so com as colunas de marca.
--
-- A view precisa PERTENCER a birdjud_plataforma: uma view roda com os
-- privilegios do dono (security_invoker = false, o padrao), e birdjud_owner
-- tambem esta sob FORCE ROW LEVEL SECURITY — se a view fosse dele, devolveria
-- zero linhas e a tela de login ficaria sem marca.
--
-- Como ela atravessa o RLS, NAO acrescentar nenhuma coluna de dado de negocio
-- aqui. So marca.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW "EscritorioPublico" AS
  SELECT "id", "slug", "nome", "status", "logoUrl", "corPrimaria", "corSecundaria",
         "telefoneAtendimento", "cidade"
  FROM "Escritorio";

ALTER VIEW "EscritorioPublico" OWNER TO birdjud_plataforma;
GRANT SELECT ON "EscritorioPublico" TO birdjud_app;
