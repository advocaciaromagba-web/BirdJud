import Link from "next/link";
import { CabecalhoPublico } from "./CabecalhoPublico";
import { RodapePublico } from "./RodapePublico";
import { enderecoDoWhatsapp } from "./BotaoWhatsapp";
import { Tela } from "./Tela";
import { Icone, type NomeDeIcone } from "./Icone";
import { contaDoPlano, PLANO, PLANOS } from "@/lib/planos";
import { TABELA_PADRAO, type TabelaDePrecos } from "@/lib/precos";
import { FAIXAS_PUBLICADAS, rotuloDoTamanho } from "@/lib/catalogo";
import { emReais } from "@/lib/dinheiro";

type Demonstracao = {
  arquivo: string;
  endereco: string;
  sobretitulo: string;
  titulo: string;
  texto: string;
  pontos: string[];
};

const DEMONSTRACOES: Demonstracao[] = [
  {
    arquivo: "leitura-ia",
    endereco: "seu-escritorio.birdjud.com.br/clientes",
    sobretitulo: "Cadastro por leitura",
    titulo: "A IA lê o documento e preenche o cadastro",
    texto:
      "Envie o documento de identificação, a CNH, o cartão CNPJ, o contrato social ou a procuração. A inteligência artificial devolve cada campo com a confiança que teve na leitura e diz onde achou aquilo no papel. Nada entra no sistema antes de alguém conferir e aprovar, campo a campo.",
    pontos: [
      "CPF e CNPJ conferidos pelo dígito verificador, do nosso lado",
      "Número de processo validado no padrão do CNJ",
      "O que a IA leu mal chega marcado, não chega escondido",
    ],
  },
  {
    arquivo: "publicacoes",
    endereco: "seu-escritorio.birdjud.com.br/publicacoes",
    sobretitulo: "Publicações",
    titulo: "O DJEN chega lido, e já preso ao processo",
    texto:
      "As OABs do escritório são consultadas todo dia. A publicação chega com o prazo que o texto indica em destaque, presa ao processo que já existe no sistema, e a IA resume o que aconteceu, o que fazer e o que merece atenção — em quatro linhas, não em quatro páginas.",
    pontos: [
      "Prazo detectado no texto e marcado como alerta, para conferir nos autos",
      "O que é urgente sobe para o topo da lista",
      "Da publicação para a minuta da manifestação, no mesmo lugar",
    ],
  },
  {
    arquivo: "agenda",
    endereco: "seu-escritorio.birdjud.com.br/agenda",
    sobretitulo: "Agenda e tarefas",
    titulo: "Audiência na agenda, peça em tarefas, nada misturado",
    texto:
      "A agenda guarda onde alguém precisa estar: audiência, perícia, atendimento. Tarefas guardam o que precisa ser escrito, com data de entrega e prazo fatal. Uma não aceita o que é da outra, e o que vence nas próximas 48 horas aparece no painel antes de qualquer outra coisa.",
    pontos: [
      "Aviso por e-mail e por WhatsApp de audiência e de prazo fatal",
      "Tarefa atribuída a quem vai fazer, com o processo junto",
      "Horário sempre em Brasília, venha de onde vier",
    ],
  },
  {
    arquivo: "notas",
    endereco: "seu-escritorio.birdjud.com.br/notas",
    sobretitulo: "Nota fiscal",
    titulo: "NFS-e pelo padrão nacional, com o certificado do escritório",
    texto:
      "A nota é assinada com o certificado A1 do próprio escritório e enviada ao padrão nacional da NFS-e. O número é reservado antes do envio, o retorno da prefeitura fica guardado, e o cancelamento só acontece depois que a prefeitura aceita.",
    pontos: [
      "Nota nasce da cobrança, sem redigitar valor nem cliente",
      "Chave de acesso e PDF guardados junto do cliente",
      "O que falhou diz por que falhou, em português",
    ],
  },
  {
    arquivo: "cobrancas",
    endereco: "seu-escritorio.birdjud.com.br/cobrancas",
    sobretitulo: "Cobranças e financeiro",
    titulo: "Boleto e Pix na conta do próprio escritório",
    texto:
      "A cobrança sai na conta do escritório, não na nossa: o dinheiro não passa pela plataforma em momento algum. Quando o cliente paga, a baixa entra sozinha e vira receita no financeiro, uma vez só.",
    pontos: [
      "Boleto, Pix e cartão, com o link indo para o cliente",
      "Vencida aparece no painel enquanto não for resolvida",
      "Cada escritório com as próprias credenciais, guardadas cifradas",
    ],
  },
];

const RECURSOS: { icone: NomeDeIcone; titulo: string; texto: string }[] = [
  {
    icone: "ia",
    titulo: "Inteligência artificial onde dá trabalho",
    texto:
      "Leitura de documento para cadastro, resumo de publicação e rascunho de manifestação. O que a IA escreve é sempre rascunho: quem assina e quem responde pela peça.",
  },
  {
    icone: "publicacoes",
    titulo: "Publicações do DJEN",
    texto:
      "Captura diária por OAB, com o prazo em destaque e o vínculo automático ao processo. Sem OAB cadastrada o sistema avisa, em vez de ficar em silêncio.",
  },
  {
    icone: "processos",
    titulo: "Clientes, processos e prazos",
    texto:
      "A ficha do processo junta publicações, agenda, arquivos e cobranças em uma tela só. A busca acha pelo número com ou sem máscara.",
  },
  {
    icone: "cobrancas",
    titulo: "Cobrança, nota fiscal e caixa",
    texto:
      "Boleto e Pix na conta do escritório, NFS-e pelo padrão nacional e o financeiro fechando junto, sem lançar duas vezes.",
  },
  {
    icone: "arquivos",
    titulo: "Arquivos do escritório",
    texto:
      "Documento guardado junto do cliente e do processo, com franquia por plano, tipo conferido e nome limpo antes de gravar.",
  },
  {
    icone: "conta",
    titulo: "Seu endereço, sua marca",
    texto:
      "Cada escritório atende em seu próprio subdomínio, com a logo e as cores dele. Os dados de um escritório não alcançam os de outro — isso não depende de plano.",
  },
];

export function CapaDaPlataforma({
  dias,
  contato,
  tabela = TABELA_PADRAO,
}: {
  dias: number;
  contato?: string;
  /** A tabela vigente: a vitrine mostra o mesmo preco que a fatura cobra. */
  tabela?: TabelaDePrecos;
}) {
  const faixaVitrine = FAIXAS_PUBLICADAS[0];

  const aPartirDe = emReais(contaDoPlano("ESSENCIAL", faixaVitrine, tabela).totalCentavos);

  return (
    <div className="sitio flex min-h-screen flex-col">
      <CabecalhoPublico />

      <main>
        <section className="faixa-escura relative overflow-hidden">
          {/* Um brilho discreto atras da capa: da profundidade sem virar enfeite. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full opacity-25 blur-3xl"
            style={{ background: "radial-gradient(circle, var(--marca-secundaria), transparent 65%)" }}
          />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_minmax(0,32rem)] lg:items-center lg:py-28">
            <div>
              <a
                href="#falso-advogado"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 text-sm text-[color:var(--marca-contraste)] transition hover:bg-white/10"
              >
                <span className="destaque">
                  <Icone nome="escudo" className="h-4 w-4" />
                </span>
                Com proteção contra o golpe do falso advogado
              </a>
              <h1
                className="mt-6 max-w-xl text-[color:var(--marca-contraste)]"
                style={{ fontSize: "clamp(2.25rem, 1.4rem + 3.4vw, 3.75rem)", lineHeight: 1.05 }}
              >
                Mais tempo para o que <span className="destaque">realmente importa</span>.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-300">
                O BirdJud cuida do que consome o dia do escritório — publicação, prazo, cadastro, cobrança e
                nota — para que a advocacia volte a ser o trabalho principal.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link
                  href="/cadastro"
                  className="botao h-12 px-6 text-base font-semibold"
                  style={{ backgroundColor: "var(--marca-secundaria)", color: "var(--marca-primaria)" }}
                >
                  Testar grátis por {dias} dias
                </Link>
                <Link
                  href="/planos"
                  className="botao h-12 border border-white/25 px-6 text-base font-semibold text-[color:var(--marca-contraste)] hover:bg-white/10"
                >
                  Ver os planos
                </Link>
              </div>
              <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
                {["Sem cartão de crédito", `A partir de ${aPartirDe} por mês`, "Feito por advogados"].map((frase) => (
                  <li key={frase} className="flex items-center gap-2">
                    <span className="destaque">✓</span>
                    {frase}
                  </li>
                ))}
              </ul>
            </div>

            {/* A primeira tela do sistema ja na capa: quem chega ve o produto
                antes de ler sobre ele. */}
            <div className="hidden lg:block">
              <Tela
                arquivo="painel"
                alt="O painel do dia no BirdJud, com agenda, publicações e cobranças"
                endereco="seu-escritorio.birdjud.com.br"
                prioridade
              />
            </div>
          </div>
        </section>

        <section id="recursos" className="bg-white">
          <div className="secao">
            <div className="abertura">
              <p className="sobretitulo">Recursos</p>
              <h2>Tudo que o escritório usa no dia, em um lugar só</h2>
              <p>Seu escritório, sua marca, seus dados isolados — do cadastro do cliente à nota fiscal.</p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {RECURSOS.map((recurso) => (
                <article key={recurso.titulo} className="cartao p-6">
                  <span className="selo-do-icone">
                    <Icone nome={recurso.icone} className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4">{recurso.titulo}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{recurso.texto}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Contra o golpe do falso advogado: o codigo de atendimento. Tudo o
            que esta escrito aqui existe no sistema (src/lib/codigo-de-atendimento.ts). */}
        <section id="falso-advogado" className="border-y border-slate-200">
          <div className="secao">
            <div className="abertura">
              <p className="sobretitulo">Contra o golpe do falso advogado</p>
              <h2>O sistema de gestão que protege o seu cliente do falso advogado</h2>
            </div>

            <div className="mt-12 grid gap-8 lg:grid-cols-[1fr_minmax(0,24rem)] lg:items-center">
              <div className="grid gap-4 text-base leading-relaxed text-slate-700">
                <p>
                  O golpista liga com o nome do cliente, o número do processo e o nome do advogado — tudo copiado do
                  andamento público. Só não tem uma coisa: o <strong>código de atendimento</strong> que o BirdJud cria
                  para cada cliente e que só o escritório conhece.
                </p>
                <p>
                  O escritório <strong>diz o código</strong> no começo de toda conversa. Quem liga em nome do escritório
                  e não sabe o código não é o escritório. E o cliente nunca informa o código a ninguém: quem pede é o
                  golpista.
                </p>
              </div>
              <div
                className="ao-centro rounded-2xl px-6 py-8 text-center shadow-lg"
                style={{ backgroundColor: "var(--marca-primaria)" }}
                aria-label="Exemplo de código de atendimento"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: "var(--marca-secundaria)" }}>
                  Código de atendimento
                </p>
                <p className="mt-3 font-mono text-4xl font-bold tracking-wide text-white">GIRASSOL 27</p>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  Uma palavra simples e dois números. Fácil de falar ao telefone, de anotar à mão e de lembrar.
                </p>
              </div>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ["Um código por cliente", "Criado sozinho no cadastro, único no escritório. Vazou? O administrador troca e o antigo deixa de valer na hora."],
                ["No contrato, em folha própria", "Uma cláusula explica a regra, e o código sai em letra grande numa folha destacada — para achar em segundos no dia da ligação estranha."],
                ["À mão em todo atendimento", "Um botão abre o WhatsApp do cliente com o código já escrito. O número vem sempre do cadastro, nunca digitado na hora."],
                ["O cliente aprende a regra", "Cinco avisos, um por semana, por e-mail e WhatsApp. Só o primeiro leva o código; os outros repetem as regras."],
                ["Código esquecido não volta por mensagem", "Só pessoalmente, ou no e-mail que já estava no cadastro. O sistema não tem campo para outro destino — é ali que o golpe começaria."],
                ["Contra o golpe da taxa", "O cliente é avisado, por escrito, de que o escritório nunca pede Pix, depósito ou taxa para liberar dinheiro de processo."],
              ].map(([titulo, texto]) => (
                <article key={titulo} className="cartao p-6">
                  <span className="selo-do-icone">
                    <Icone nome="escudo" className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4">{titulo}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{texto}</p>
                </article>
              ))}
            </div>

            <div className="ao-centro mx-auto mt-12 max-w-2xl text-center">
              <p className="text-lg leading-relaxed text-slate-700">
                A proteção vem dentro da gestão, em todos os planos. Procuramos e não encontramos outro sistema de
                gestão da advocacia que faça isso.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link href="/cadastro" className="botao-principal">
                  Proteger os clientes do meu escritório
                </Link>
                <Link href="/manual#codigos" className="botao-secundario">
                  Ver como funciona
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section id="sistema" className="bg-white">
          <div className="secao">
            <div className="abertura">
              <p className="sobretitulo">O sistema por dentro</p>
              <h2>Estas são telas do BirdJud, não desenhos</h2>
              <p>
                Capturas do sistema rodando, em um escritório de demonstração com dados inventados. Quando a tela
                muda, a imagem muda junto.
              </p>
            </div>

            <div className="mt-16 grid gap-20">
              {DEMONSTRACOES.map((demonstracao, indice) => (
                <article key={demonstracao.arquivo} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
                  <div className={indice % 2 === 1 ? "lg:order-2" : ""}>
                    <p className="sobretitulo">{demonstracao.sobretitulo}</p>
                    <h3 className="mt-3 text-2xl font-bold leading-tight tracking-tight">{demonstracao.titulo}</h3>
                    <p className="mt-4 leading-relaxed text-slate-600">{demonstracao.texto}</p>
                    <ul className="mt-5 grid gap-2.5 text-sm text-slate-700">
                      {demonstracao.pontos.map((ponto) => (
                        <li key={ponto} className="flex gap-2.5">
                          <span className="destaque font-bold">✓</span>
                          <span>{ponto}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Tela arquivo={demonstracao.arquivo} alt={demonstracao.titulo} endereco={demonstracao.endereco} />
                </article>
              ))}
            </div>

            <div className="mt-16 flex justify-center">
              <Link href="/conheca" className="botao-secundario">
                Conhecer o sistema inteiro
              </Link>
            </div>
          </div>
        </section>

        <section id="planos" className="border-t border-slate-200">
          <div className="secao">
            <div className="abertura">
              <p className="sobretitulo">Planos</p>
              <h2>Começa em {rotuloDoTamanho(faixaVitrine)} e cresce com o escritório</h2>
              <p>
                Quatro planos prontos, do mais simples ao mais completo, ou monte o seu, módulo a módulo. Acima de 25
                advogados o preço sai de uma proposta.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PLANOS.map((plano) => {
                const conta = contaDoPlano(plano, faixaVitrine, tabela);
                const top = plano === "COMPLETO";
                return (
                  <Link
                    key={plano}
                    href="/planos"
                    className="cartao-clicavel relative flex flex-col p-6"
                    style={top ? { boxShadow: "0 0 0 2px var(--marca-secundaria), var(--sombra-media)" } : undefined}
                  >
                    {top ? (
                      <span
                        className="absolute -top-3 left-6 rounded-full px-3 py-0.5 text-xs font-semibold"
                        style={{ backgroundColor: "var(--marca-secundaria)", color: "var(--marca-primaria)" }}
                      >
                        Mais completo
                      </span>
                    ) : null}
                    <h3>{PLANO[plano].rotulo}</h3>
                    <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums">
                      {emReais(conta.totalCentavos)}
                      <span className="text-sm font-normal text-slate-500"> /mês</span>
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">{PLANO[plano].chamada}</p>
                  </Link>
                );
              })}
            </div>

            <div className="mt-10 flex justify-center">
              <Link href="/planos" className="botao-principal">
                Comparar os planos e montar o seu
              </Link>
            </div>
          </div>
        </section>

        <section id="quem-somos" className="border-t border-slate-200 bg-white">
          <div className="secao">
            <div className="abertura">
              <p className="sobretitulo">Quem somos</p>
              <h2>BirdJud, by Blackbird</h2>
              <p>Uma plataforma feita por advogados que entendem a dor dos advogados.</p>
            </div>

            <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
              <div className="grid gap-4 leading-relaxed text-slate-600">
                <p>
                  O BirdJud nasceu dentro de um escritório de advocacia, da rotina de quem perde a manhã conferindo
                  publicação, redigitando documento e correndo atrás de prazo. Cada função do sistema existe porque
                  alguém, em algum dia de trabalho, precisou dela — e não porque ficava bem na lista de recursos.
                </p>
                <p>
                  A Blackbird é a casa de tecnologia que constrói e mantém o sistema. Nosso compromisso é simples de
                  enunciar e difícil de cumprir, e por isso está escrito: os dados de um escritório não alcançam os de
                  outro, o dinheiro do cliente não passa pela plataforma, e o que a inteligência artificial escreve é
                  rascunho para conferência humana — nunca peça pronta para protocolo.
                </p>
                <p>
                  O isolamento entre escritórios não depende de plano contratado nem de configuração: é a base do
                  sistema, verificada a cada mudança por uma bateria de testes que precisa passar antes de qualquer
                  publicação.
                </p>
              </div>

              <aside className="cartao p-6">
                <dl className="grid gap-5 text-sm">
                  {[
                    ["Onde os dados ficam", "Servidores na União Europeia, com backup diário e retenção declarada no acordo de LGPD."],
                    ["Quem lê o quê", "Cada escritório vê apenas os próprios dados. Acesso de suporte fica registrado."],
                    ["Se você sair", "Exportação completa dos seus dados, e purga depois do prazo de retenção."],
                  ].map(([termo, texto]) => (
                    <div key={termo} className="filete-destaque pl-4">
                      <dt className="font-semibold text-slate-900">{termo}</dt>
                      <dd className="mt-1 leading-relaxed text-slate-600">{texto}</dd>
                    </div>
                  ))}
                </dl>
              </aside>
            </div>
          </div>
        </section>

        <section id="contato" className="scroll-mt-20 px-4 py-20 sm:px-6">
          <div className="faixa-escura ao-centro mx-auto max-w-6xl rounded-3xl px-6 py-16 text-center sm:px-12">
            <p className="sobretitulo">Contato</p>
            <h2
              className="mx-auto mt-3 max-w-2xl font-bold text-[color:var(--marca-contraste)]"
              style={{ fontSize: "clamp(1.625rem, 1.2rem + 1.6vw, 2.375rem)", lineHeight: 1.15 }}
            >
              Fale com quem construiu
            </h2>
            <p className="mx-auto mt-4 max-w-xl leading-relaxed text-slate-300">
              Dúvida sobre plano, migração do sistema atual ou escritório acima de 25 advogados: escreva. Quem
              responde conhece o produto por dentro.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/cadastro"
                className="botao h-12 px-6 text-base font-semibold"
                style={{ backgroundColor: "var(--marca-secundaria)", color: "var(--marca-primaria)" }}
              >
                Começar o teste de {dias} dias
              </Link>
              <a
                href={enderecoDoWhatsapp()}
                target="_blank"
                rel="noopener noreferrer"
                className="botao h-12 border border-white/25 px-6 text-base font-semibold text-[color:var(--marca-contraste)] hover:bg-white/10"
              >
                Falar pelo WhatsApp
              </a>
              {contato ? (
                <a
                  href={`mailto:${contato}`}
                  className="botao h-12 px-4 text-base text-slate-300 underline-offset-4 hover:text-white hover:underline"
                >
                  {contato}
                </a>
              ) : null}
            </div>
          </div>
        </section>
      </main>

      <RodapePublico />
    </div>
  );
}
