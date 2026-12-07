// Os modelos que ja vem no sistema.
//
// O texto base veio de contratos, procuracoes e declaracoes REAIS de
// escritorio — a estrutura, as clausulas e a redacao de uso corrente. NENHUM
// DADO VEIO JUNTO: nome de cliente, CPF, CNPJ, OAB, valor e objeto da acao
// sairam todos, e no lugar deles ficaram os campos que o sistema preenche com
// os dados de CADA escritorio.
//
// NAO SAO A PECA PRONTA DE NINGUEM. Sao o ponto de partida, para um escritorio
// novo conseguir emitir no primeiro dia. Antes de usar como esta, o advogado
// responsavel le e adapta: a redacao e a responsabilidade sao do escritorio.
import type { Linha } from "./docx";
import { NOME_DA_ESPECIE, type Especie } from "./modelos";

const T = (texto: string): Linha => ({ texto, espacoDepois: true });
const TITULO = (texto: string): Linha => ({
  texto,
  negrito: true,
  centro: true,
  espacoDepois: true,
});
const SUB = (texto: string): Linha => ({ texto, negrito: true, espacoDepois: true });
const BRANCO: Linha = { texto: "", espacoDepois: true };
const CENTRO = (texto: string): Linha => ({ texto, centro: true });

const ASSINA_CLIENTE: Linha[] = [
  BRANCO,
  CENTRO("_______________________________"),
  CENTRO("{{cliente.nome}}"),
];

// ---------------------------------------------------------------------------

const PROCURACAO: Linha[] = [
  TITULO("INSTRUMENTO PARTICULAR DE PROCURAÇÃO"),
  T(
    "{{cliente.qualificacao}}, pelo presente instrumento de Procuração, nomeia e " +
      "constitui seu bastante procurador {{escritorio.qualificacao}}, representado " +
      "por {{advogados.qualificacao}}, a quem confere amplos poderes para " +
      "representação em geral, em qualquer órgão, juízo, instância ou tribunal, " +
      "podendo pelo outorgante assinar, firmar acordos e compromissos, receber e dar " +
      "quitação até final decisão, usando os meios e poderes legais que este " +
      "instrumento lhe confere, agindo em conjunto ou separadamente, podendo " +
      "substabelecer esta em outra, com ou sem reservas de iguais poderes, e em " +
      "especial para atuar em {{honorarios.descricao}}, ratificando todos os atos " +
      "necessários para o bom e cabal desempenho.",
  ),
  BRANCO,
  CENTRO("{{data.cidade_e_data}}"),
  ...ASSINA_CLIENTE,
];

// A procuracao do INSS segue o formulario do instituto: Anexo XXII da
// Instrucao Normativa PRES/INSS nº 128, de 28/03/2022, com o Termo de
// Responsabilidade assinado pelo procurador. O texto e o do formulario; os
// campos sao preenchidos pelo cadastro. A agencia pede o modelo dela, e a
// procuracao "ad judicia" do escritorio nao supre.
//
// Vai marcada a finalidade de uso corrente do advogado ("requerer beneficios,
// revisao e interpor recursos"). Receber o beneficio pelo cliente e outra
// marcacao, com motivo proprio, e fica para o escritorio que precisar ajustar
// no proprio modelo.
const CAMPO = (texto: string): Linha => ({ texto });
const PROCURACAO_INSS: Linha[] = [
  { texto: "ANEXO XXII", negrito: true, centro: true },
  { texto: "INSTRUÇÃO NORMATIVA PRES/INSS Nº 128, DE 28 DE MARÇO DE 2022", negrito: true, centro: true, espacoDepois: true },
  TITULO("PROCURAÇÃO"),

  { texto: "Dados do outorgante (segurado/dependente)", negrito: true },
  CAMPO("Nome: {{cliente.nome}}"),
  CAMPO("Nacionalidade: {{cliente.nacionalidade}}     Estado civil: {{cliente.estado_civil}}"),
  CAMPO("Identidade: {{outorgante.identidade}}     CPF: {{cliente.documento}}     Profissão: {{outorgante.profissao}}"),
  { texto: "Endereço: {{cliente.endereco}}", espacoDepois: true },

  { texto: "Dados do outorgado (procurador)", negrito: true },
  CAMPO("Nome: {{procurador.nome}}"),
  CAMPO("Nacionalidade: {{procurador.nacionalidade}}     Estado civil: {{procurador.estado_civil}}"),
  CAMPO("Identidade: {{procurador.identidade}}     CPF: {{procurador.cpf}}     Profissão: advogado(a)"),
  { texto: "Endereço: {{procurador.endereco}}", espacoDepois: true },

  T(
    "O(A) outorgante nomeia e constitui o(a) outorgado(a) seu bastante procurador a quem " +
      "confere poderes especiais para representá-lo perante o INSS, bem como usar de todos " +
      "os meios legais para o fiel cumprimento do presente mandato com os fins específicos de:",
  ),
  CAMPO("(   ) cadastro de senha para informações previdenciárias pela internet."),
  CAMPO("(   ) comprovação de vida junto à rede bancária."),
  CAMPO("(   ) receber mensalidades de benefícios, receber quantias atrasadas e firmar os respectivos recibos, devido à:"),
  CAMPO("        (   ) incapacidade do outorgante em se locomover ou ser portador de moléstia contagiosa."),
  CAMPO("        (   ) ausência (viagem dentro do país ou exterior) pelo período de: ______________."),
  CAMPO("        (   ) residência no exterior (qual país? ______________)."),
  CAMPO("( X ) requerer benefícios, revisão e interpor recursos."),
  { texto: "(   ) requerer: ____________________________________________.", espacoDepois: true },

  CENTRO("{{data.cidade_e_data}}"),
  BRANCO,
  CENTRO("_______________________________"),
  CENTRO("{{outorgante.assinatura}}"),
  CENTRO("(Assinatura do outorgante)"),

  { texto: "TERMO DE RESPONSABILIDADE", negrito: true, centro: true, espacoDepois: true, novaPagina: true },
  T(
    "Pelo presente Termo de Responsabilidade, comprometo-me a comunicar ao INSS qualquer " +
      "evento que possa anular a presente procuração, no prazo de 30 (trinta) dias, a contar " +
      "da data em que o evento ocorra. Os eventos a comunicar são: óbito do titular/dependente " +
      "do benefício ou cessação da representação legal.",
  ),
  T(
    "Estou ciente de que o descumprimento do compromisso ora assumido, além da obrigação à " +
      "devolução de importâncias recebidas indevidamente, quando for o caso, estarei sujeito " +
      "às penalidades previstas nos artigos 171 e 299 do Código Penal.",
  ),
  T(
    "Art. 171 - Obter, para si ou para outrem, vantagem ilícita, em prejuízo alheio, induzindo " +
      "ou mantendo alguém em erro, mediante artifício, ardil, ou qualquer outro meio fraudulento.",
  ),
  T(
    "Art. 299 – Omitir, em documento público ou particular, declaração que devia constar, ou " +
      "nele inserir ou fazer inserir declaração falsa ou diversa da que devia ser escrita, com o " +
      "fim de prejudicar direito, criar, obrigação ou alterar a verdade sobre fato juridicamente " +
      "relevante.",
  ),
  T(
    "Pena - reclusão, de um a cinco anos, e multa, se o documento é público, e reclusão de um " +
      "a três anos, e multa, se o documento é particular.",
  ),
  CENTRO("{{data.cidade_e_data}}"),
  BRANCO,
  CENTRO("_______________________________"),
  CENTRO("{{procurador.nome}}"),
  CENTRO("(Assinatura do procurador)"),
];

const DECLARACAO: Linha[] = [
  TITULO("DECLARAÇÃO DE HIPOSSUFICIÊNCIA"),
  T(
    "{{cliente.qualificacao}}, DECLARO, para os devidos fins de direito, " +
      "especialmente para instruir ação judicial, que sou pobre na acepção jurídica " +
      "do termo, não tendo condições de pagar as custas e as despesas do processo sem " +
      "sacrifício do próprio sustento e do de minha família, nos termos do artigo 98 " +
      "do Código de Processo Civil e do artigo 5º, inciso LXXIV, da Constituição " +
      "Federal.",
  ),
  T("Por ser a expressão da verdade, assino a presente declaração."),
  BRANCO,
  CENTRO("{{data.cidade_e_data}}"),
  ...ASSINA_CLIENTE,
];

const CONTRATO: Linha[] = [
  TITULO("CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS"),

  SUB("CONTRATADO:"),
  T(
    "{{escritorio.qualificacao}}, representado por {{advogados.qualificacao}}, " +
      "doravante denominado simplesmente ADVOGADO.",
  ),

  SUB("CONTRATANTE:"),
  T("{{cliente.qualificacao}}, doravante denominado simplesmente CLIENTE."),

  SUB("I — PREÂMBULO"),
  T(
    "A duração da presente ação ou processo administrativo não tem prazo determinado, " +
      "tendo em vista que o seu término se condiciona aos recursos porventura " +
      "interpostos pelas partes, ao andamento do processo nos juízos e tribunais e a " +
      "demais fatores que impedem a fixação de duração da ação.",
  ),
  T("Este contrato se refere a atuação em {{honorarios.descricao}}."),
  T(
    "O ADVOGADO, face ao mandato judicial e extrajudicial que lhe foi outorgado, " +
      "obriga-se a prestar seus serviços profissionais na defesa dos direitos do " +
      "CLIENTE, em qualquer juízo, instância ou tribunal, desempenhando com zelo a " +
      "atividade do seu cargo.",
  ),

  SUB("II — CLÁUSULAS CONTRATUAIS"),

  SUB("CLÁUSULA 1ª — DOS HONORÁRIOS ADVOCATÍCIOS"),
  T(
    "1.1. Os honorários do presente contrato ficam fixados em {{honorarios.valor}} " +
      "({{honorarios.valor_por_extenso}}), contratados {{honorarios.contratacao}}, " +
      "com o primeiro vencimento em {{honorarios.primeiro_vencimento}} e os demais no " +
      "mesmo dia dos meses seguintes, pagos por {{honorarios.forma}}.",
  ),
  // Honorario PROPORCIONAL ao trabalho, em faixas, e nao multa fixa sobre o
  // total: multa alta e desligada do andamento convida a reducao judicial
  // (CC 413) e contraria a logica dos §§ 5º e 6º do art. 24 do Estatuto
  // (revisao de 15/11/2026, vinda da Advocacia Roma).
  T(
    "1.2. Em caso de revogação do mandato pelo CLIENTE, de desistência da ação ou de " +
      "substabelecimento por ele determinado, serão devidos ao ADVOGADO os honorários " +
      "proporcionais ao trabalho efetivamente realizado até então, calculados sobre o " +
      "valor total deste contrato, corrigidos e acrescidos de juros legais, na seguinte " +
      "proporção:",
  ),
  T("1.2.1. 20% (vinte por cento), antes do ajuizamento da ação ou do protocolo do requerimento administrativo;"),
  T("1.2.2. 50% (cinquenta por cento), ajuizada a ação, até o encerramento da instrução;"),
  T("1.2.3. 70% (setenta por cento), encerrada a instrução, até a sentença;"),
  T("1.2.4. 100% (cem por cento), após a sentença de primeira instância."),
  T(
    "1.2.5. O distrato e a rescisão deste contrato não importam renúncia do ADVOGADO " +
      "aos honorários pactuados nem aos de sucumbência proporcionais ao trabalho " +
      "realizado, nos termos dos §§ 5º e 6º do artigo 24 da Lei nº 8.906/94.",
  ),
  T(
    "1.3. Havendo êxito, será devido ao ADVOGADO o percentual de " +
      "{{honorarios.percentual}} sobre o proveito econômico obtido, suprimindo-se esta " +
      "cláusula quando a contratação for apenas por valor fixo.",
  ),
  T(
    "1.4. Ao ADVOGADO reserva-se o direito de aplicar, na cobrança dos honorários, a " +
      "tabela fixada pela Ordem dos Advogados do Brasil caso o CLIENTE transija com a " +
      "parte contrária em valores manifestamente inferiores aos que tinha direito em " +
      "virtude da ação. Nesse caso, o valor total dos honorários será fixado de acordo " +
      "com a quantidade de atos processuais praticados, acrescidos de juros legais e " +
      "correção monetária.",
  ),
  T(
    "1.5. Os honorários devidos nos termos dos itens anteriores, na proporção do item " +
      "1.2 quando for o caso e independentemente de qual parte tenha dado causa, " +
      "poderão ser exigidos imediatamente se houver " +
      "composição, substabelecimento ou desistência por qualquer das partes " +
      "litigantes, dentro ou fora do processo, por quaisquer circunstâncias não " +
      "determinadas pelo ADVOGADO, inclusive caso fortuito ou força maior, ou ainda se " +
      "lhe for cassado o mandato sem culpa sua.",
  ),
  // Numerado, e nao "paragrafo unico": num documento que e titulo executivo,
  // poder apontar "clausula 1.6" importa.
  T(
    "1.6. No caso de improcedência da ação, o CLIENTE ficará responsável pelo " +
      "pagamento das despesas processuais, das custas e dos honorários de sucumbência " +
      "devidos à parte contrária.",
  ),
  T(
    "1.6.1. Deferida ao CLIENTE a gratuidade da justiça, as obrigações decorrentes de " +
      "sua sucumbência ficam sob condição suspensiva de exigibilidade, nos termos do " +
      "§ 3º do artigo 98 do Código de Processo Civil.",
  ),
  T(
    "1.7. O CLIENTE autoriza a juntada deste contrato aos autos, antes da expedição do " +
      "mandado de levantamento ou do precatório, para que os honorários contratados " +
      "sejam pagos diretamente ao ADVOGADO, por dedução da quantia a ser recebida pelo " +
      "CLIENTE, nos termos do § 4º do artigo 22 da Lei nº 8.906/94.",
  ),

  // A Lei nº 15.472, de 21 de julho de 2026, alterou os artigos 22 e 24 do
  // Estatuto da Advocacia (Lei nº 8.906/94) para dizer na letra da lei o que
  // antes se discutia caso a caso: honorario de advogado — contratado, fixado,
  // arbitrado ou de sucumbencia — e verba ALIMENTAR, com os mesmos privilegios
  // do credito trabalhista, e o contrato escrito que o estipula e titulo
  // executivo e credito PRIVILEGIADO no concurso de credores.
  //
  // Por que a clausula existe, se a lei vale de todo jeito: porque na cobranca
  // e na execucao quem discute a classificacao do credito discute com o que
  // esta escrito no titulo. Uma clausula que ja cita o dispositivo poupa a
  // discussao — e deixa o CLIENTE ciente, desde a assinatura, do regime em que
  // esta entrando.
  SUB("CLÁUSULA 2ª — DA NATUREZA ALIMENTAR DOS HONORÁRIOS"),
  T(
    "2.1. Os honorários ajustados neste instrumento, assim como os fixados ou " +
      "arbitrados judicialmente e os de sucumbência, têm natureza alimentar e gozam " +
      "dos mesmos privilégios dos créditos decorrentes da legislação do trabalho, nos " +
      "termos do artigo 22, § 9º, da Lei nº 8.906/94, com a redação dada pela Lei nº " +
      "15.472, de 21 de julho de 2026, e do artigo 85, § 14, do Código de Processo " +
      "Civil.",
  ),
  T(
    "2.2. Nos termos do artigo 24 da Lei nº 8.906/94, com a redação dada pela Lei nº " +
      "15.472/2026, o contrato escrito que estipula honorários é título executivo e " +
      "constitui crédito privilegiado na falência, na recuperação judicial e " +
      "extrajudicial, no concurso de credores, na insolvência civil e na liquidação " +
      "extrajudicial.",
  ),
  T(
    "2.3. Em caso de inadimplemento, a cobrança e a execução dos honorários observarão " +
      "a preferência legal de que trata esta cláusula, sem prejuízo da multa, dos " +
      "juros e da correção monetária previstos neste contrato.",
  ),
  T(
    "2.4. O CLIENTE declara ciência da natureza alimentar da verba aqui contratada e " +
      "do tratamento privilegiado que a lei lhe confere.",
  ),

  SUB("CLÁUSULA 3ª — DA ATUALIZAÇÃO DE ENDEREÇO E DOS DOCUMENTOS"),
  T(
    "3.1. É de inteira responsabilidade do CLIENTE manter seu endereço e seus contatos " +
      "atualizados junto ao escritório contratado.",
  ),
  T(
    "3.2. As atualizações devem ser feitas junto ao escritório, no horário de " +
      "funcionamento, e só serão aceitas mediante requerimento do CLIENTE devidamente " +
      "assinado.",
  ),
  T(
    "3.3. Qualquer prejuízo advindo do descumprimento dos itens anteriores desobriga o " +
      "ADVOGADO de eventual indenização ao CLIENTE.",
  ),
  T(
    "3.4. O CLIENTE deverá fornecer ao ADVOGADO todos os documentos e informações " +
      "necessários ao bom e rápido andamento da ação, ou para satisfazer exigências " +
      "processuais e extrajudiciais, dentro dos prazos legais.",
  ),

  SUB("CLÁUSULA 4ª — DO COMPARECIMENTO ÀS AUDIÊNCIAS"),
  // A 4.1 prometia 72 horas sempre, e ha intimacao que chega com menos; e a 4.2
  // isentava o advogado ate quando ele nao tivesse avisado. Agora a isencao
  // depende de a comunicacao ter sido feita.
  T(
    "4.1. O ADVOGADO comunicará ao CLIENTE a data e o horário das audiências " +
      "designadas tão logo tome ciência da intimação, com antecedência mínima de 72 " +
      "(setenta e duas) horas sempre que a intimação ocorrer em tempo que o permita; " +
      "quando a intimação se der em prazo inferior, a comunicação será feita " +
      "imediatamente.",
  ),
  T(
    "4.1.1. As comunicações serão feitas por telefone, correio eletrônico, aplicativo " +
      "de mensagens (WhatsApp) ou via postal, nos contatos constantes do cadastro do " +
      "CLIENTE, cuja atualização é de sua responsabilidade, conforme a Cláusula 3ª.",
  ),
  T(
    "4.2. Feita a comunicação na forma do item 4.1, o não comparecimento do CLIENTE à " +
      "audiência e os prejuízos processuais dele decorrentes não obrigam o ADVOGADO a " +
      "ressarcir qualquer valor a título de indenização.",
  ),
  T(
    "4.3. Em caso de força maior que impossibilite o comparecimento, o fato deverá ser " +
      "comunicado com a devida antecedência e mediante comprovante; o descumprimento " +
      "deste item sujeita o CLIENTE ao previsto no item 4.2.",
  ),
  T("4.4. A locomoção do CLIENTE até o local das audiências não é responsabilidade do ADVOGADO."),

  SUB("CLÁUSULA 5ª — DO SUBSTABELECIMENTO"),
  T(
    "5.1. Em caso de urgência ou força maior, pode o ADVOGADO substabelecer, com " +
      "reservas de iguais poderes, a presente ação, quando necessária a prática de ato " +
      "específico.",
  ),
  T(
    "5.2. No caso de substabelecimento definitivo, sem reservas de poderes, o ADVOGADO " +
      "deverá comunicar o CLIENTE em 10 (dez) dias, por escrito. Os honorários " +
      "contratados, independentemente de qual parte tenha tido a iniciativa, serão " +
      "cobrados conforme o previsto na Cláusula 1ª.",
  ),

  SUB("CLÁUSULA 6ª — DOS GASTOS E DESPESAS COMPLEMENTARES"),
  T(
    "6.1. Todos os gastos com perícias, laudos, honorários de contador, extração de " +
      "carta de sentença e congêneres, quando contratados com a aprovação do CLIENTE, " +
      "são de responsabilidade dele, contra a apresentação de comprovantes.",
  ),
  T(
    "6.2. Eventual multa por litigância de má-fé decorrente de documentos ou " +
      "informações prestadas pelo CLIENTE desobriga o ADVOGADO de qualquer espécie de " +
      "ressarcimento.",
  ),

  SUB("CLÁUSULA 7ª — DOS HONORÁRIOS SUCUMBENCIAIS"),
  T(
    "7.1. Os honorários advindos da sucumbência pertencem ao ADVOGADO, nos termos do " +
      "artigo 23 da Lei nº 8.906/94.",
  ),
  T(
    "7.2. Os honorários sucumbenciais não excluem o direito do ADVOGADO de receber os " +
      "honorários contratados previstos na Cláusula 1ª.",
  ),

  SUB("CLÁUSULA 8ª — DO ADITAMENTO"),
  T("8.1. As partes, de comum acordo, podem promover o aditamento do presente contrato."),

  SUB("CLÁUSULA 9ª — DA RESCISÃO E DA ELEIÇÃO DE FORO"),
  T(
    // ATENCAO: o artigo e o 784, III, do CPC de 2015 — "documento particular
    // assinado pelo devedor e por 2 (duas) testemunhas". O artigo 585, II, que
    // aparece em modelos antigos, e do CPC de 1973, REVOGADO. E por isso que
    // este contrato pede DUAS testemunhas.
    //
    // O artigo 24 do Estatuto da Advocacia da forca executiva ao contrato
    // escrito de honorarios INDEPENDENTEMENTE de testemunha. Mesmo assim as
    // duas continuam no pe do contrato: os dois fundamentos somados valem mais
    // que um, e tirar as testemunhas so para encurtar o papel seria jogar fora
    // o caminho do CPC em troca de nada.
    "9.1. O presente contrato constitui título executivo extrajudicial, nos termos do " +
      "artigo 784, inciso III, do Código de Processo Civil, por ser documento " +
      "particular assinado pelo devedor e por duas testemunhas, e também por força do " +
      "artigo 24 da Lei nº 8.906/94, com a redação dada pela Lei nº 15.472/2026, que " +
      "atribui força executiva ao contrato escrito de honorários.",
  ),
  T(
    "9.2. O descumprimento das obrigações assumidas neste contrato importa em rescisão " +
      "extrajudicial do mesmo.",
  ),
  T("9.3. Fica eleito o foro da comarca de {{escritorio.cidade}} para dirimir as questões oriundas deste contrato."),

  // Contra o golpe do falso advogado (src/lib/codigo-de-atendimento.ts). Quem
  // DIZ o codigo e o escritorio; o cliente nunca o informa. A folha com o
  // codigo em destaque e acrescentada pelo sistema ao fim de todo contrato.
  SUB("CLÁUSULA 10ª — DO CÓDIGO DE ATENDIMENTO E DA PREVENÇÃO A FRAUDES"),
  T(
    "10.1. Para proteger o CLIENTE do golpe conhecido como \"falso advogado\", fica " +
      "atribuído a ele o código de atendimento {{cliente.codigo_atendimento}}, pessoal e " +
      "intransferível, reproduzido em folha própria ao final deste contrato.",
  ),
  T(
    "10.2. O ADVOGADO informará o código ao CLIENTE no início de cada atendimento por " +
      "telefone ou por mensagem. Contato em nome do ADVOGADO feito por quem não souber " +
      "o código não deve ser considerado autêntico.",
  ),
  T(
    "10.3. O CLIENTE não deve informar o código a quem o solicitar. O ADVOGADO nunca " +
      "pede o código ao CLIENTE, nem solicita Pix, depósito ou pagamento de taxa para " +
      "liberação de valores de processo.",
  ),
  T(
    "10.4. Em caso de esquecimento ou de suspeita de que o código foi revelado a " +
      "terceiro, o CLIENTE deve procurar o ADVOGADO pelo telefone {{escritorio.telefone}}. " +
      "O código só é fornecido novamente em atendimento presencial ou pelo e-mail que " +
      "já conste do cadastro do CLIENTE, e pode ser substituído a qualquer tempo.",
  ),

  T(
    "E, por estarem assim justas e contratadas, as partes firmam o presente " +
      "instrumento em 02 (duas) vias de igual teor, na presença de duas testemunhas.",
  ),

  BRANCO,
  CENTRO("{{data.cidade_e_data}}"),
  BRANCO,
  CENTRO("_______________________________"),
  CENTRO("{{cliente.nome}} — CONTRATANTE"),
  { texto: "", espacoDepois: true },
  CENTRO("{{advogados.assinaturas}}"),
  { texto: "", espacoDepois: true },
  { texto: "TESTEMUNHAS:", espacoDepois: true },
  { texto: "1) _____________________________  Nome:                        CPF:", espacoDepois: true },
  { texto: "2) _____________________________  Nome:                        CPF:" },
];

const RECIBO: Linha[] = [
  TITULO("RECIBO DE PAGAMENTO DE HONORÁRIOS"),
  T("Valor: {{recibo.valor}} ({{recibo.valor_por_extenso}})"),
  T(
    "Recebi de {{cliente.qualificacao}} a quantia acima, referente a " +
      "{{recibo.referente_a}}, paga por {{recibo.forma}} em {{recibo.data}}.",
  ),
  T(
    "Para clareza, firmo o presente recibo, dando plena e geral quitação do valor ora " +
      "recebido, e somente dele.",
  ),
  BRANCO,
  CENTRO("{{data.cidade_e_data}}"),
  BRANCO,
  CENTRO("{{advogados.assinaturas}}"),
];

/**
 * O contrato do sistema quando o honorario e sobre o BENEFICIO previdenciario
 * (parcelas do beneficio concedido mais percentual dos atrasados). So mudam
 * os itens 1.1 e 1.3: o resto do contrato e o mesmo, para a numeracao das
 * clausulas continuar igual nos dois.
 */
export function contratoSobreBeneficio(): Linha[] {
  return CONTRATO.map((linha) => {
    if (linha.texto.startsWith("1.1. ")) {
      return T("1.1. Os honorários do presente contrato ficam fixados em: {{honorarios.beneficio}}.");
    }
    if (linha.texto.startsWith("1.3. ")) {
      return T(
        "1.3. Os honorários do item 1.1 dependem da concessão ou do restabelecimento do benefício: " +
          "não havendo um nem outro, nada será devido a esse título, sem prejuízo do disposto no item 1.2.",
      );
    }
    return linha;
  });
}

export const MODELO_PADRAO: Record<Especie, Linha[]> = {
  CONTRATO,
  PROCURACAO,
  PROCURACAO_INSS,
  DECLARACAO,
  RECIBO,
};

export function nomeDoArquivoPadrao(especie: Especie): string {
  return `modelo-${NOME_DA_ESPECIE[especie].toLowerCase().replace(/\s+/g, "-")}.docx`;
}
