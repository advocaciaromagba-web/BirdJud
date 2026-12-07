# Acompanhar o sistema da Advocacia Roma

O BirdJud e o sistema da Advocacia Roma sao DOIS sistemas, independentes. Nao
ha comunicacao entre eles: nenhuma chamada, nenhuma tabela compartilhada,
nenhum dado copiado. O que passa de um para o outro e so a IDEIA de cada
atualizacao: a funcionalidade que o escritorio pediu, provou no dia a dia, e
que serve a qualquer escritorio.

Este roteiro diz como conferir, de tempos em tempos, o que a Roma ganhou de
novo e como trazer isso para ca do jeito certo.

## Ponto da ultima revisao

| O que | Valor |
|---|---|
| Repositorio da Roma | `advocaciaromagba-web/sistema-advocacia-roma`, ramo `main` |
| Ultimo commit revisado | `b84bb7aed799a48fc4e165642582e17a4e09b951` (07/12/2026, honorario sobre beneficio do INSS) |
| Revisado em | 07/12/2026 |
| Ainda por revisar | nada: tudo ate o commit acima foi trazido ou esta em "Nao trazido, de proposito" |

Ao terminar uma rodada, troque o hash e a data desta tabela no mesmo commit em
que a ultima funcionalidade entrou. Sem isso a proxima rodada revisa tudo de
novo.

## Como listar o que e novo

Com um clone local da Roma (o caminho e so o da sua maquina; nada do clone
entra neste repositorio):

```sh
scripts/novidades-da-roma.sh /caminho/do/clone/da/roma
```

O script le o hash desta pagina e lista os commits da Roma depois dele, com
os arquivos tocados. Sem argumento, procura o clone em `../sistema-advocacia-roma`.

## O que fazer com cada novidade

Para cada commit da lista, decidir uma de tres coisas:

1. **Ja existe no BirdJud.** Conferir se o comportamento e o mesmo (inclusive
   os casos de borda que o commit da Roma corrigiu) e seguir.
2. **Existe em parte.** Completar aqui, no padrao deste sistema.
3. **Nao existe.** Reescrever aqui. Nunca copiar o arquivo.

"Reescrever" quer dizer, sempre:

- **Multi-escritorio.** Tudo passa por `comEscritorio` e pelo RLS; nenhuma
  consulta sem `escritorioId`. Tela que na Roma e do "administrador" aqui e
  do papel ADMIN do escritorio, e o que e fechado por senha de administracao
  continua fechado.
- **Por modulo.** Funcionalidade que depende de Financeiro, Cobrancas,
  WhatsApp etc. so aparece com o modulo contratado, e nunca vem vazia.
- **Sem dados, sem nomes, sem credenciais.** Nenhum cliente, processo,
  telefone, chave, URL interna ou nome da banca da Roma entra aqui. Teste
  usa dado inventado (CPF de teste `52998224725`, nomes genericos).
- **Script de producao vira tela ou rotina.** O que na Roma e um script que
  a equipe roda contra o banco, aqui e uma pagina, uma API ou uma rotina do
  trabalhador: o escritorio nao tem terminal.
- **Com teste.** Cada regra ganha o teste que a protege, em `testes/`, com a
  nota de "o que protege o escritorio" no cabecalho.
- **Portugues correto na tela, codigo sem acento.** Regra 18 do README.
- **Documentar aqui.** Anotar na tabela abaixo o que entrou e onde.

## O que ja foi trazido

| Novidade da Roma | Onde esta no BirdJud |
|---|---|
| Editar dados da equipe (nome, e-mail, papel, OAB, telefone, ativo) | `src/lib/equipe.ts` `editarPessoa`, `PATCH /api/usuarios/[id]`, `EditarUsuario.tsx` |
| Anexar documentos na tarefa, inclusive na criacao; mesmo nome nao sobrescreve | `Arquivo.tarefaId` (migracao 66), `src/lib/arquivos.ts`, `PainelTarefas.tsx` |
| Documento lido vira varias providencias de uma vez; sem prazo, pede a data | `src/lib/leitura-documento.ts` `outras`, `PainelTarefas.tsx` |
| Uma mensagem por pessoa, nao uma por tarefa | `src/lib/avisos.ts` `gerarLembretesDeTarefas` |
| Media mensal e projecao do ano | `src/lib/metas-do-escritorio.ts`, `PainelDoAno.tsx` |
| Recebimentos no painel do administrador | `src/lib/painel.ts` `recebidoNoMes`, `src/app/page.tsx` |
| Link direto nos avisos (agenda, tarefas, publicacoes, financeiro, cobrancas) | `textos-aviso.ts`, `resumo-do-dia.ts`, `contas-do-escritorio.ts` `rota` |
| Conciliacao contratos x financeiro | `src/lib/conciliacao-de-contratos.ts`, `/financeiro/contratos` |
| Publicacoes agendam com o seletor de participantes da Agenda | `ListaPublicacoes.tsx` usa `ParticipantesDoCompromisso` |
| Enviar documentos ao cliente por WhatsApp ou e-mail, canal escolhido na hora | `src/lib/documento-por-email.ts`, `POST /api/modelos/[especie]/mandar`, `PecasDoCliente.tsx` |
| Entrevista sem cliente, PDF na pasta do cliente | `Entrevista.clienteId` opcional e `nome` (ja existia; ver `docs/ENTREVISTAS.md`) |
| Alerta sonoro 1h e 15min antes | `src/lib/alerta-da-agenda.ts`, `AlertaDaAgenda.tsx`, `Usuario.alertaSonoro` |
| Parcela de contrato no financeiro, com baixa na mesma linha | `src/lib/honorarios-do-escritorio.ts` (ja existia) |
| Estagiario(a) como papel: apoio, sem nada privativo de advogado (faixa, peticao inicial, DJEN por OAB) | `src/lib/papeis.ts` `ESTAGIARIO`, `rotuloDoPapel`; `contaComoAdvogado` em `equipe.ts` |
| Envio automatico por canal, por cliente, com o motivo na tela e a fila cancelada | `Cliente.notificarWhatsapp`/`notificarEmail` (migracao 72), `src/lib/consentimento-de-envio.ts`, `src/lib/envio-do-cliente.ts`, `/administracao/envios`, ficha do cliente |
| Administrador liga e desliga os avisos de cada pessoa da equipe | `EditarUsuario.tsx` + `PATCH /api/usuarios/[id]` (`recebeResumo`, `recebeLembretes`, `recebeWhatsapp`) |
| Entrevista sem cliente; peticao inicial exige cliente cadastrado | ja existia (`entrevista-do-escritorio.ts` `gerarMinuta`) |
| Restaurador do backup e plano de continuidade | ja existia (`scripts/restaurar-copia.mjs`, `scripts/restaurar-escritorio.ts`, `docs/BACKUP.md`, `docs/RAILWAY.md`) |
| Modelo da Meta para documento fora da janela de 24 h | ja existia (`src/lib/documento-no-whatsapp.ts`) |
| Mapa das variaveis para o cofre | ja existia (`docs/RAILWAY.md`, secao 3; valores no Bitwarden) |
| Cliente menor: documento no nome dele, representado (ate 16) ou assistido (16 a 18) por quem exerce o poder familiar; assina quem representa | `Cliente.menor`, `Representante.parentesco` (migracao 73), `src/lib/menor.ts`, `qualificacaoDoCliente` em `modelos-do-escritorio.ts`, `assinatura-do-escritorio.ts`, `MenorDeIdade.tsx` |
| Solucao da tarefa: o que foi feito, com autor e data; "Concluir" abre o campo; apagar o texto apaga a assinatura | `Tarefa.solucao`/`solucaoEm`/`solucaoPorId` (migracao 74), `registrarSolucao` em `tarefas-do-escritorio.ts`, `PATCH /api/tarefas/[id]`, `PainelTarefas.tsx` |
| Campo de cliente com busca no lugar do `<select>` que cortava os nomes (busca sem acento e por CPF/CNPJ, botao de limpar) | `SeletorDeCliente.tsx`, `src/lib/busca-de-cliente.ts`; Agenda, Tarefas, Publicacoes, Entrevistas, Notas, Arquivos, Cobrancas |
| CPF/CNPJ do cliente informado na propria tela de cobranca, gravado no cadastro com as conferencias (digito, duplicado, representante de PJ); exige a area Clientes | `completarDocumentoDoCliente` em `cobrancas.ts`, `POST /api/cobrancas` (`documentoDoCliente`), `FormularioCriar` (`seClienteSemDocumento`) |
| Cliente removido no painel do Asaas: o vinculo e conferido e recuperado (duplicado ativo, restaurar, ou criar) | `clienteNoAsaas` e `situacaoDoClienteNoAsaas` em `cobrancas.ts` |
| Campo de valor em real ("1.500,00") | ja existia (`paraCentavos` em `dinheiro.ts`; nenhum campo de dinheiro usa `type="number"`) |
| Assinatura concluida nao vira aviso de tarefa | nao se aplica: o BirdJud nao cria aviso de tarefa ao assinar |
| Reenviar para assinatura o que falta: uma mensagem por pessoa, por e-mail ou WhatsApp (so ao proprio cliente), conferindo antes no Autentique; resultado na linha de quem foi clicado; motivo de cada documento de fora | `src/lib/reenvio-de-assinatura.ts`, `POST /api/assinaturas/reenviar`, `PecasDoCliente.tsx` |
| Gravar quem ja assinou mesmo com o documento pendente, com data na tela, e conferir sozinho de hora em hora | `conferirPendentes` em `assinatura-do-escritorio.ts`, trabalho `CONFERIR_ASSINATURAS` (cron-horario) |
| Uma procuracao para cada acao contratada; acoes no cadastro; a acao entra no nome do arquivo e no titulo; trava de envio repetido compara pelo documento | `Cliente.acoesContratadas` (migracao 75), `DadosDaPeca.acao`, `nomeDoArquivoDaPeca`/`tituloDaPeca` em `modelos-do-escritorio.ts`, `PecasDoCliente.tsx` |
| Mensalidade (assinatura do Asaas): criar, mudar valor (vale para o boleto pendente), suspender, reativar, encerrar; cada boleto gerado pelo Asaas vira linha aqui; o que o Asaas apagou vira cancelada | `Mensalidade` (migracao 76), `src/lib/mensalidades.ts`, `/api/mensalidades`, `PainelMensalidades.tsx`, sincronizacao no `SINCRONIZAR_COBRANCAS` |
| Ciclos semanal e quinzenal (e bimestral a anual); ciclo desconhecido do Asaas e recusado, nunca vira "todo mes" | `CICLOS` e `cicloDoAsaas` em `mensalidades.ts` |
| Trazer as assinaturas que ja existem no painel do Asaas, reconhecendo o cliente pela conta ou pelo CPF/CNPJ; criar mensalidade recusa quando ja ha uma ativa la | `assinaturasDeFora`, `trazerDoAsaas`, `criarMensalidade` |
| Historico trazido ja pago nao gera receita no Financeiro (contaria duas vezes) | `Cobranca.semBaixa` (migracao 76), `espelharCobrancaDaMensalidade` |
| Fatura parcelada: N cobrancas ligadas no Asaas, valor como total ou por parcela, uma linha por parcela | `parcelas`/`valorRefereA` e `espelharParcelas` em `cobrancas.ts`, `Cobranca.parcelamentoId` |
| Baixa manual parcial e retroativa, com historico (quem, quando, observacao) e desfazer; quitada por aqui, o Asaas da como recebido em dinheiro; parcial + boleto pago depois nao conta o parcial duas vezes | `BaixaDeCobranca` (migracao 77), `src/lib/baixas-de-cobranca.ts`, `/api/cobrancas/[id]/baixa`, `sincronizarCobrancas` (status PARCIAL) |
| Reemitir boleto sem avisar o cliente: vencimento (e valor) novo, link e linha digitavel na tela | `reemitirBoleto`, `/api/cobrancas/[id]/reemitir` |
| Cobrancas remodelada: abas A receber / A pagar, resumo (em aberto, vencido, recebido em 30 dias), busca, filtros, agrupada por cliente com atrasado em cima, "parcela 2 de 3" | `PainelCobrancas.tsx`, `src/app/cobrancas/page.tsx`; A pagar so com o Financeiro destrancado (segunda senha) |
| Relatorios em PDF por periodo, com graficos: clientes, cobrancas (atraso de cada uma, faixas, inadimplencia em dinheiro), financeiro, caixa e previsoes; permissao por relatorio, os de dinheiro com a segunda senha | `src/lib/relatorios/dados.ts` (blocos neutros), `src/lib/relatorios/pdf.ts` (pdf-lib, A4 deitado), `GET /api/relatorios`, `/relatorios` |
| Painel de escalabilidade no administrador | ja existia (`/plataforma/escalabilidade`, 29/10/2026). O tempo de resposta por rota da Roma depende do server.js proprio dela; o BirdJud roda `next start` e nao tem esse ponto de medida |
| Baixa manual com forma de pagamento e quem RECEBEU (nao quem lancou; comeca vazio); falha do Asaas na quitacao nao desfaz a baixa, a tela avisa do boleto aberto | `BaixaDeCobranca.forma`/`recebidoPor` (migracao 78), `registrarBaixaManual`, `PainelCobrancas.tsx` |
| Percentual dos contratos de exito no Financeiro e no painel do administrador; exito sem percentual e apontado | `contratosDeExito` em `honorarios-do-escritorio.ts`, `ContratosDeExito.tsx` |
| Parcelas acertadas quando o contrato muda; com cobranca emitida, a parcela nao muda sozinha | `preverRecebimentos` ja acompanhava o contrato; agora pula a parcela com cobranca. No BirdJud o contrato nao e editado (encerra e grava outro) |
| Conferencia das cobrancas do Asaas contra o sistema: o que esta la e nao aqui (trazer marcando uma a uma; o pago entra quitado, com receita opcional), o que diverge (so aponta), pagador sem cadastro e recebido x previsto por cliente; varredura diaria que so conta, para a tela avisar | `src/lib/conferencia-do-asaas.ts`, `/api/cobrancas/conferencia`, `PainelConferenciaAsaas.tsx`, `Escritorio.asaasForaDoSistema` (migracao 79), no `SINCRONIZAR_COBRANCAS` |
| Fechamento de caixa mensal: foto com totais por forma e por quem recebeu; fecha sozinho todo mes completo que ficou sem foto; o mes nao trava, a tela mostra a diferenca e refazer guarda quem, quando e quantas vezes | `FechamentoDeCaixa` (migracao 79), `src/lib/fechamento-de-caixa.ts`, `/api/fechamento-de-caixa`, `PainelFechamento.tsx` no Financeiro, no `GERAR_CONTAS_A_PAGAR` |
| Cobrancas por ato: emitir, dar baixa e desfazer como liberacoes separadas (nascem abertas, so valem com Cobrancas aberta); a tela esconde o que nao pode | `COBRANCAS_EMITIR`/`COBRANCAS_BAIXA`/`COBRANCAS_DESFAZER` e `dependeDe` em `areas.ts`; rotas de cobranca, baixa, mensalidade, conferencia e honorarios |
| Testar o WhatsApp em Configuracoes: vai ao celular de quem clicou e so diz "funcionando" quando a Meta confirma a entrega (aceito nao basta); sem retorno em 5 minutos, avisa | `src/lib/teste-whatsapp.ts` (aviso de tipo `TESTE_WHATSAPP`, que o webhook ja atualiza e a entrega deixa fora de reenvio e alerta), `/api/whatsapp/teste`, `TesteDoWhatsapp.tsx` |
| Menor cadastrado a partir de quem o representa, sem herdar RG e CPF | `Cliente.responsavelClienteId`, `src/lib/menores-do-escritorio.ts`, `POST /api/clientes/[id]/menores`, `MenoresDoCliente.tsx`; nascimento na leitura por IA ja existia (instrucao reforcada) |
| Audiencia e pericia com responsavel que nao e advogado: aviso, nao bloqueio | `atoSemAdvogado` em `src/lib/agenda-tela.ts`, `PainelAgenda.tsx` |
| Cobrancas sem a segunda senha; Financeiro com ela | ja era assim (so lancamentos, despesas e metas pedem a senha) |
| Cobranca de todo contrato parcelado, pela forma do contrato | ja existia (`honorarios.ts` `planoDoContrato`; emissao automatica so com o escritorio ligando) |
| Responsavel de qualquer papel e agenda visivel para o escritorio | ja era assim (toda a equipe ve a agenda do escritorio) |
| Prazo pela lei e aviso antes do fatal; um aviso por vez | `src/lib/prazos*.ts`, `avisos.ts` (ja existia) |
| Processo e cliente cadastrados a partir da publicacao | `CadastrarProcesso.tsx`, `triagem-do-escritorio.ts` (ja existia) |
| Tela sem corte no celular (barra que nao quebra linha, tabela sem rolagem propria) | varredura de todas as telas a 360px; so Notas fiscais estourava (filho de grid); tabelas ganharam `overflow-x-auto` |
| Valor em real nos campos que ainda eram numero solto | desconto do escritorio e cupom no console, por `paraCentavos` |
| `railway.json` depreciado pela Railway | removido: os deploys daqui ja nao o liam. Config no painel do servico, registro em `scripts/railway-esperado.json` (docs/RAILWAY.md). Nao adotado o arquivo unico de infraestrutura, que apaga o que nao estiver listado |
| Aviso de tarefa em duas entregas por dia (12h e 18h); urgente para hoje e prazo antes da janela furam a fila; mudar prioridade ou entrega remarca | `Aviso.liberarEm` (migracao 80), `src/lib/janela-de-avisos.ts`, `avisarTarefaDesignada`/`remarcarAvisoDaTarefa`; sai na rodada de hora em hora |
| Relacao de despesas com filtros e totais; ler varias contas de uma vez (uma chamada por arquivo, tres por vez, varias contas por arquivo); lancar a mao com "repetir todo mes"; aviso de vencimento na tela inicial respeitando a segunda senha; categoria PERICIA | `/financeiro/despesas`, `src/lib/despesas.ts`, `src/lib/contas-em-lote.ts`, `LeituraDeContasEmLote.tsx` (tambem na aba A pagar de Cobrancas). A lista de categorias aqui ja era uma so |
| Financeiro em abas, grudadas no topo e com a aba no endereco; previsao de arrecadacao mes a mes lendo o Asaas, com as cobrancas so daqui e as mensalidades projetadas, e as pendencias que explicam a diferenca | `AbasNaPagina.tsx`, `src/lib/previsao-conta.ts` (a conta), `src/lib/previsao-de-arrecadacao.ts` (a leitura, cache de 5 min), `/api/financeiro/previsao`, `PainelPrevisao.tsx` |
| Bloqueio dos horarios da agenda no NetLead: so horario e tipo generico saem; chave por pessoa, cifrada; foto completa; 401 pausa ate trocar a chave; desligar libera | `AgendaNoNetlead` (migracao 81, tabela propria), `src/lib/netlead.ts`, `/api/conta/netlead`, `AgendaNoNetlead.tsx` em Minha conta; trabalho `NETLEAD` apos salvar compromisso e rodada no `LEMBRAR`. `NETLEAD_URL` opcional (padrao https://netlead.com.br) |
| Codigo de atendimento por cliente contra o golpe do falso advogado ("GIRASSOL 27"): quem DIZ o codigo e o escritorio, o cliente nunca informa; nao existe funcao que confira codigo digitado; codigo esquecido so volta pessoalmente ou no e-mail do cadastro (rota sem campo de destino); troca quando vaza; historico de entregas | `CodigoDeAtendimento` e `EntregaDeCodigo` (migracao 82; tabela propria, para o codigo nunca vir junto com o cliente), `src/lib/codigo-de-atendimento.ts` (regra, pura), `src/lib/codigos-do-escritorio.ts`, area `CODIGOS`, `/codigos`, `/api/codigos/*`. Unico POR ESCRITORIO; sorteio com `randomInt`. O suporte da plataforma nao ve os codigos |
| Codigo no contrato: clausula e folha propria com o codigo em letra grande | campo `{{cliente.codigo_atendimento}}`, clausula 10 no modelo padrao, e a folha acrescentada pelo sistema ao fim de TODO contrato (modelo do sistema ou do escritorio), igual no .docx e no PDF (`folhaDoCodigo`, `acrescentarAoCorpo`, folha nova e letra grande em `pdf.ts`) |
| Botao de WhatsApp com o codigo ja escrito (wa.me, numero sempre do cadastro) e arquivo de contatos com o codigo no nome | `linkDoWhatsapp` (montado no servidor), na tela Codigos e na ficha do cliente; `montarVcard`, `/api/codigos/contatos` (so administrador) |
| Campanha de 5 avisos, um por semana; so o primeiro leva o codigo; lote de 10; nunca duas vezes pelo mesmo canal; teste em um cliente; e-mail separado do WhatsApp; modelos da Meta com o corpo fixo sem a palavra "codigo" | `enviarPrimeiroAviso`, `continuarCampanha` (no `LEMBRAR`, 9h as 18h de Brasilia), `CampanhaDoCodigo.tsx`, modelos `birdjud_aviso_de_seguranca` e `birdjud_lembrete_de_seguranca` (docs/WHATSAPP.md), travados por `WHATSAPP_MODELOS_DE_SEGURANCA=1`. Diferencas daqui: o telefone e o de atendimento de cada escritorio (sem ele o aviso nao sai); a regra do dinheiro fala da "taxa para liberar dinheiro de processo", porque o proprio sistema manda link de boleto e Pix do escritorio; a submissao a Meta e manual (o numero e da plataforma) |
| Revisao do contrato de honorarios (`7a00491`): exito proporcional em faixas, Lei 15.472/2026 (§§ 5o e 6o do art. 24 do Estatuto), sucumbencia, juntada do contrato aos autos, aviso de audiencia | `src/lib/modelos-padrao.ts` (clausulas 1.2 a 1.7 e 4.1 a 4.2), testes em `testes/modelos.test.ts`. So o modelo do sistema: modelo proprio do escritorio nao e tocado |
| Link da sala de audiencia que nao abria (`42af8d1`): o que e colado (convite inteiro, link quebrado em linhas, sem https) vira um endereco que abre, ou texto sem link | `src/lib/link-da-sala.ts`, usado na Agenda, na tela inicial e nas rotas de compromisso |
| Conta do escritorio sem a segunda senha (`1caa4b9`): quem paga as contas lanca, da baixa e mantem as despesas fixas; receita e livro-caixa continuam atras da senha | area `DESPESAS` (desligada por padrao, o administrador libera por pessoa), `exigirDespesas`, `src/lib/porta-do-lancamento.ts` (a porta sai do tipo GRAVADO), menu "Contas a pagar" para quem nao e administrador. O aviso de vencimento da conta a pagar vai tambem para quem tem a area |
| Boleto guardado junto da conta, linha digitavel e "Para pagar hoje" (`f51b8dd`) | migracao 83 (`Lancamento.linhaDigitavel`, `comprovanteId`; `arquivoId` passa a ser o boleto), `src/lib/boleto-da-conta.ts` (47 ou 48 digitos, linha pela metade e recusada), `/api/lancamentos/[id]/anexo` (pela porta da conta, nao pela do modulo Arquivos), `ListaFinanceira` com `anexos`. Diferenca daqui: uma copia do arquivo por conta (a leitura em lote sobe o arquivo depois de criar cada lancamento), e boleto e comprovante ficam fora da lista geral de Arquivos e da busca (`FORA_OS_ANEXOS_DE_CONTA`) |
| Completar o cadastro pelos documentos do cliente, por IA (`0aba5e0`, `0888294`): so campo vazio, conferencia de que o documento e do cliente, advogados ignorados, leitura com duvida fora; o que entrou fica marcado ate alguem conferir | migracao 84 (`Cliente.camposLidosPorIA`), `src/lib/cadastro-pelos-documentos.ts` (as travas, puras), `src/lib/documentos-do-cliente.ts` (quais arquivos, pelo nome), `src/lib/completar-cadastro.ts`, `/api/clientes/[id]/completar-pelos-documentos`, `CadastrosIncompletos.tsx` em Clientes, `LidosPorIA.tsx` na ficha. Diferenca daqui: le os arquivos guardados no proprio sistema (modulo Arquivos), nao a pasta do OneDrive; teto de 5 arquivos e 12 MB, o mesmo da leitura de documento; pede os modulos IA e Arquivos |
| Tarefa e compromisso nao nascem em duplicidade (`503f5d3`) | `src/lib/duplicidade.ts` (a regra, pura), `src/lib/duplicidade-do-escritorio.ts`; conferido em `/api/tarefas`, `/api/compromissos` e no aceite da triagem (`aceitarTriagem`, com LIGAR / CRIAR). Diferenca daqui: audiencia em outra data so avisa e manda alterar a existente na Agenda; nao ha "remarcar" automatico |
| Busca de processos por numero ou parte (`bb76d03`, a parte da busca) | `src/lib/busca-de-processos.ts`, campo de busca em `/processos` (GET `q`); a busca do topo passou a achar processo pelo nome do cliente |
| Publicacao de processo cadastrado com as partes do cadastro (`3d89d77`) | `src/lib/publicacao-no-cadastro.ts`, linha "Cliente / Parte contraria" e filtro em `ListaPublicacoes`. NAO veio: o aviso so para quem cuida do processo, porque o Processo daqui nao tem advogado responsavel (decisao do dono pendente) |
| Pedir documentos ao cliente por link e QR Code (`80313fb`) | migracao 85 (`PedidoDeDocumentos`, `Arquivo.pedidoId`/`itemDoPedido`), `src/lib/documentos-por-acao.ts` (catalogo, puro), `src/lib/pedido-de-documentos.ts`, `src/lib/arquivo-recebido.ts` (conferencia pelo conteudo), rotas `/api/pedidos-de-documentos/*` e publicas `/api/publico/pedidos/[token]/*`, pagina `/enviar/[token]`, `PedirDocumentos.tsx` em Clientes. Diferencas daqui: os arquivos vao para o modulo Arquivos (nao OneDrive), o link vale so no subdominio do escritorio que o criou, e o catalogo tem as acoes de qualquer escritorio (trabalhista, rural, previdenciario, familia, consumidor, civel, outra). Pede o modulo Arquivos |
| Cadastro automatico pelos documentos pessoais do pedido (`8d80b21`) | `src/lib/cadastro-pelo-pedido-regras.ts` (as travas, puras), `src/lib/cadastro-pelo-pedido.ts`, trabalho `CADASTRO_DO_PEDIDO` (modulo IA), conferencia a um clique (`PATCH /api/pedidos-de-documentos/[id]`) |
| Historico de saude da plataforma (`1959a51`, `93e4a0e`) | migracao 86 (`AmostraDeSaude`, so plano de controle), `src/lib/saude-historico.ts` (puro), `src/lib/saude-amostra.ts`, amostra a cada 15 min no `scripts/trabalhador.ts`, secao "Historico de saude" em `/plataforma/escalabilidade`. O limite do disco aqui ja vinha das variaveis `LIMITE_DO_VOLUME_*`; a correcao do "corte de 100s" nao se aplica (o painel daqui nao tem esse cartao) |
| Desligar alguem da equipe sem deixar trabalho orfao (`c044ad9`) | `src/lib/desligamento.ts`, `editarPessoa` com `passarPara`, confirmacao em `EditarUsuario.tsx`. Diferenca daqui, por decisao do dono em 07/12/2026: as tarefas em aberto e os compromissos de hoje em diante sao PASSADOS para quem assume, nao excluidos; o concluido e o passado ficam como estao |
| Procuracao do INSS no formulario do instituto (`2bc0a7c`) | especie `PROCURACAO_INSS`, texto do Anexo XXII da IN PRES/INSS 128/2022 com o Termo de Responsabilidade em folha propria (`src/lib/modelos-padrao.ts`), campos `outorgante.*` e `procurador.*`, trava de campo em branco em `gerarPeca` dizendo de onde tirar o dado; assinatura do cliente e do advogado. Veio junto a tela que faltava para a qualificacao do advogado (CPF, RG, nacionalidade, estado civil) em Equipe. So a finalidade "requerer beneficios, revisao e interpor recursos" sai marcada |
| Honorario sobre beneficio do INSS (`b84bb7a`) | migracao 87 (`ContratoDeHonorarios.parcelasDoBeneficio`, teto por escritorio em `Escritorio.beneficioParcelasMax`/`beneficioPercentualMaxBp`), tipo `BENEFICIO` em `src/lib/honorarios.ts`, `/api/honorarios/teto-do-beneficio`, campo `{{honorarios.beneficio}}`, `contratoSobreBeneficio()` (muda so 1.1 e 1.3). Diferenca daqui: o teto e de cada escritorio (padrao 4 parcelas e 30%), editado pelo administrador |

Ainda nao trazido, por ser maior e pedir decisao do produto:

- Conciliacao dos contratos guardados na pasta do cliente (leitura por IA
  do PDF) com o cadastro de honorarios.

## Nao trazido, de proposito

| Novidade da Roma | Por que |
|---|---|
| Processos de quem foi desligado passam ao dono do escritorio (`0c8414d`) | O Processo daqui nao tem advogado responsavel; nao ha o que passar. Volta a pauta se o dono decidir criar o responsavel |
| Avisos da Asaas ao cliente sem contato: painel e atualizacao do contato antes de cada cobranca (`77ff06b`) | Decisao do dono em 07/12/2026: nao trazer por ora. Hoje o contato vai ao Asaas so na criacao do cliente la |
| Codigo de atendimento omitido de todas as consultas do cliente (`bb76d03`, a parte do vazamento) | Aqui o codigo ja nasceu em tabela propria (`CodigoDeAtendimento`) e nunca vem junto com o cliente |
| Ligar a entrevista sem cadastro ao cliente depois (`6b859ab`) | Ja existe: seletor "Ligar ao cliente" em `PainelEntrevistas.tsx` |
| Revisao de cadastros: excluir em lote a parte contraria cadastrada como cliente (`9a42b12`) | O problema nasceu, na Roma, de um script que cadastrou em massa como cliente quem a IA leu como "nossa parte" nas publicacoes. No BirdJud cliente so nasce por gesto de alguem (cadastro, importacao de planilha, "cliente da parte" no processo); nao ha o que limpar |
| "Quem nao atende mais no escritorio" e documentos so em nome de quem atende (`9a42b12`, `08aa92b`) | Na Roma o usuario precisava continuar ativo para as publicacoes dele seguirem sendo capturadas. Aqui a OAB monitorada e cadastro proprio, separado do usuario: desativa-se a pessoa e a OAB continua. E `advogadosDaPeca` ja cai em "todos os que assinam" quando o advogado escolhido no cliente foi desligado |
| OneDrive: seguir a mao o redirecionamento do download e nao renovar o token a cada chamada (`0ad6d3e`) | O BirdJud so ENVIA para a nuvem do escritorio (espelho) e lista pastas; nao baixa arquivo nem converte para PDF pelo Graph, que e onde o 401 aparecia. A renovacao acontece uma vez por rodada do espelho, em serie. Se um dia houver download pela nuvem, trazer as duas etapas explicitas |
| Rota externa que devolve o codigo do cliente a outro sistema (CRM de atendimento), por token | No BirdJud o codigo fica dentro do escritorio: a tela Codigos, a ficha do cliente, o botao de WhatsApp e o arquivo de contatos cobrem quem atende. Abrir uma rota que entrega as chaves de todos os clientes a um sistema de fora e superficie de ataque nova, a decidir caso a caso. |
| Atendimento virtual: avisar que o Meet nao sera gerado e gerar a sala depois (25/10/2026) | No BirdJud a sala virtual e colada a mao no compromisso (Teams, Zoom, Webex ou Meet); nao ha geracao automatica pelo Google Agenda, entao o problema que a Roma corrigiu nao existe aqui. Gerar o Meet sozinho seria funcionalidade nova (conectar a agenda Google de cada advogado), a decidir. |
