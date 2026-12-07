import { linkDoWhatsapp } from "@/lib/codigo-de-atendimento";
import Link from "next/link";
import { MenorDeIdade } from "@/componentes/MenorDeIdade";
import { MenoresDoCliente } from "@/componentes/MenoresDoCliente";
import { porQuem, regimeEmTexto } from "@/lib/menor";
import { EnvioDoCliente } from "@/componentes/EnvioDoCliente";
import { notFound } from "next/navigation";
import { comEscritorio } from "@/lib/prisma";
import { contextoDaPagina } from "@/lib/pagina";
import { modulosAtivos } from "@/lib/modulos";
import { nuvemConectada } from "@/lib/nuvem-do-escritorio";
import { NUVENS } from "@/lib/nuvem";
import { dataBR } from "@/lib/datas";
import { tamanhoLegivel } from "@/lib/arquivos";
import { formatarNumeroProcesso } from "@/lib/leitura-publicacao";
import { pendenciasDoCliente } from "@/lib/clientes";
import { LidosPorIA } from "@/componentes/LidosPorIA";
import {
  ehPessoaJuridica,
  qualificacao,
  type Endereco,
} from "@/lib/representantes";
import {
  ROTULO_DO_GRUPO,
  emTexto,
  type GrupoDoChecklist,
} from "@/lib/checklist";
import { Estrutura } from "@/componentes/Estrutura";
import { FichaDoCliente } from "@/componentes/FichaDoCliente";
import {
  ChecklistDoCliente,
  type ItemNaTela,
} from "@/componentes/ChecklistDoCliente";
import {
  RepresentantesDoCliente,
  type RepresentanteNaTela,
} from "@/componentes/RepresentantesDoCliente";
import { enviosDoCliente } from "@/lib/assinatura-do-escritorio";
import { PecasDoCliente } from "@/componentes/PecasDoCliente";
import { PainelHonorarios } from "@/componentes/PainelHonorarios";
import { tetoDoBeneficio } from "@/lib/honorarios-do-escritorio";
import { contratosDoCliente } from "@/lib/honorarios-na-tela";

const COR = {
  IMPEDE: "border-l-red-500 bg-red-50 text-red-900",
  LIMITA: "border-l-amber-500 bg-amber-50 text-amber-900",
  AVISO: "border-l-slate-300 bg-slate-50 text-slate-700",
} as const;

export default async function FichaCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const contexto = await contextoDaPagina();
  const { id } = await params;

  const modulos = await modulosAtivos(contexto.escritorioId);
  // Codigo de atendimento (contra o falso advogado): so para quem tem a area
  // de Codigos, e nunca para o suporte. O link do WhatsApp usa o telefone do
  // cadastro e e montado aqui, no servidor.
  const codigoDoCliente =
    contexto.acesso.CODIGOS === true && !contexto.suporte
      ? await comEscritorio(contexto.escritorioId, async (db) => {
          const c = await db.cliente.findFirst({
            where: { id },
            select: { nome: true, telefone: true, documento: true, codigoDeAtendimento: { select: { codigo: true } } },
          });
          const codigo = c?.codigoDeAtendimento?.codigo;
          return c && codigo ? { codigo, whatsapp: linkDoWhatsapp(c, codigo, contexto.marca.nome) } : null;
        })
      : null;
  // So o nome da nuvem ligada: a pasta em si e criada quando alguem clica.
  const ligada = modulos.includes("NUVEM")
    ? await nuvemConectada(contexto.escritorioId)
    : null;
  const nuvem = ligada && ligada.status !== "ERRO" ? NUVENS[ligada.provedor] : null;

  // Quem assina peca no escritorio. So importa quando ha mais de um: em banca
  // de um advogado a escolha nao existe, e a tela nem mostra.
  const advogados = await comEscritorio(contexto.escritorioId, (db) =>
    db.usuario.findMany({
      where: { ativo: true, papel: "ADVOGADO", assinaPecas: true },
      orderBy: { criadoEm: "asc" },
      select: { id: true, nome: true, oab: true },
    }),
  );
  // A assinatura eletronica so aparece quando o escritorio contratou o modulo
  // E ligou o Autentique. Mostrar um botao que vai dar erro e pior que nao
  // mostrar: quem clica acha que o sistema falhou.
  const assinaturaLigada =
    modulos.includes("ASSINATURA") &&
    (await comEscritorio(contexto.escritorioId, (db) =>
      db.integracao.count({ where: { tipo: "AUTENTIQUE", status: { not: "ERRO" } } }),
    )) > 0;

  const cliente = await comEscritorio(contexto.escritorioId, (db) =>
    db.cliente.findFirst({
      where: { id },
      include: {
        arquivos: { orderBy: { criadoEm: "desc" }, take: 50 },
        processos: {
          orderBy: { criadoEm: "desc" },
          take: 50,
          select: { id: true, numero: true, tribunal: true, vara: true, situacao: true },
        },
        _count: { select: { cobrancas: true, compromissos: true } },
        itensDeChecklist: {
          orderBy: { ordem: "asc" },
          include: { arquivo: { select: { nome: true } } },
        },
        representantes: { orderBy: { ordem: "asc" } },
        menores: { orderBy: { nome: "asc" }, select: { id: true, nome: true, nascimento: true } },
        responsavelCliente: { select: { id: true, nome: true } },
      },
    }),
  );
  // Cliente de outro escritorio nao e "proibido", e inexistente: a extensao
  // ja filtrou. Dizer "proibido" contaria que aquele id existe em algum lugar.
  if (!cliente) notFound();

  const envios = assinaturaLigada
    ? await enviosDoCliente(contexto.escritorioId, cliente.id)
    : [];

  // Honorarios: o contrato e cadastrado aqui (a aba lateral saiu). Aparece com
  // cobrancas ou financeiro; sem nenhum dos dois nao ha o que fazer com ele.
  const temCobrancas = modulos.includes("COBRANCAS");
  const temFinanceiro = modulos.includes("FINANCEIRO");
  const mostraHonorarios = temCobrancas || temFinanceiro;
  const [contratos, contaDeCobranca] = mostraHonorarios
    ? await Promise.all([
        contratosDoCliente(contexto.escritorioId, cliente.id),
        comEscritorio(contexto.escritorioId, (db) =>
          db.integracao.count({ where: { tipo: { in: ["ASAAS", "INFINITEPAY"] } } }),
        ),
      ])
    : [[], 0];

  const pendencias = pendenciasDoCliente(cliente, modulos, {
    arquivos: cliente.arquivos.length,
    essenciaisPendentes: cliente.itensDeChecklist.filter(
      (i) => i.essencial && i.entregueEm === null,
    ).length,
  });

  const enderecoDaEmpresa = (cliente.endereco ?? null) as Endereco | null;
  // Empresa e qualificada pelo representante: RG, estado civil e profissao
  // sao da pessoa que assina por ela, e ficam na secao de representantes.
  const pessoaJuridica = ehPessoaJuridica(cliente.documento);
  const bruto = (cliente.endereco ?? {}) as Record<string, string | null | undefined>;
  const enderecoNaFicha: Record<string, string | null | undefined> = {
    ...bruto,
    logradouro: bruto.logradouro ?? bruto.rua ?? null,
  };
  const representantes: RepresentanteNaTela[] = cliente.representantes.map(
    (r) => ({
      nome: r.nome,
      cpf: r.cpf,
      rg: r.rg ?? "",
      nacionalidade: r.nacionalidade ?? "",
      estadoCivil: r.estadoCivil ?? "",
      profissao: r.profissao ?? "",
      email: r.email ?? "",
      telefone: r.telefone ?? "",
      mesmoEnderecoDaEmpresa: r.mesmoEnderecoDaEmpresa,
      parentesco: r.parentesco ?? undefined,
      // A qualificacao e montada no servidor, pelo mesmo codigo que a peca vai
      // usar: mostrar na tela um texto diferente do que sai na peca seria pior
      // que nao mostrar nada.
      qualificacao: qualificacao(
        {
          nome: r.nome,
          cpf: r.cpf,
          rg: r.rg,
          nacionalidade: r.nacionalidade,
          estadoCivil: r.estadoCivil,
          profissao: r.profissao,
          endereco: (r.endereco ?? null) as Endereco | null,
          mesmoEnderecoDaEmpresa: r.mesmoEnderecoDaEmpresa,
        },
        enderecoDaEmpresa,
        cliente.menor ? porQuem(r.parentesco).feminino : false,
      ),
    }),
  );

  const itensDoChecklist: ItemNaTela[] = cliente.itensDeChecklist.map((i) => ({
    id: i.id,
    grupo: i.grupo,
    rotuloDoGrupo:
      ROTULO_DO_GRUPO[i.grupo as GrupoDoChecklist] ?? i.grupo,
    documento: i.documento,
    paraQue: i.paraQue,
    essencial: i.essencial,
    entregue: i.entregueEm !== null,
    arquivoNome: i.arquivo?.nome ?? null,
  }));

  // O texto sai do MESMO dado que a tela mostra, e nao de uma segunda consulta:
  // mandar ao cliente uma lista diferente da que o escritorio esta vendo seria
  // o pior desfecho possivel aqui.
  const textoParaCliente =
    cliente.itensDeChecklist.length > 0
      ? emTexto(
          {
            tipoAcao: cliente.itensDeChecklist[0]?.tipoAcao ?? "",
            itens: cliente.itensDeChecklist.map((i) => ({
              documento: i.documento,
              paraQue: i.paraQue,
              essencial: i.essencial,
              grupo: i.grupo as GrupoDoChecklist,
            })),
            observacoes: [],
          },
          cliente.nome,
          contexto.marca.nome,
        )
      : null;

  return (
    <Estrutura
      nomeEscritorio={contexto.marca.nome}
      logoUrl={contexto.marca.logoUrl}
      papel={contexto.papel}
      nomeUsuario={contexto.nomeUsuario}
      acesso={contexto.acesso}
      modulos={modulos}
      titulo={cliente.nome}
      chamada={`${cliente.processos.length} processo(s) · ${cliente.arquivos.length} documento(s) · ${cliente._count.cobrancas} cobrança(s)`}
    >
      <Link href="/clientes" className="text-sm text-slate-500">
        ← todos os clientes
      </Link>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="cartao">
          <h2 className="font-semibold">Cadastro</h2>
          <p className="mt-1 text-sm text-slate-600">
            Só o nome é obrigatório. O que for preenchido entra na qualificação
            da procuração e do contrato; o que ficar vazio simplesmente não
            aparece no papel.
          </p>
          <div className="mt-4">
            <FichaDoCliente
              id={cliente.id}
              campos={[
                { nome: "nome", rotulo: "Nome / razão social", valor: cliente.nome, obrigatorio: true, largo: true },
                {
                  nome: "documento",
                  rotulo: "CPF / CNPJ",
                  valor: cliente.documento ?? "",
                  ajuda: "Conferido pelo dígito verificador ao salvar a ficha.",
                },
                ...(pessoaJuridica
                  ? []
                  : [
                      { nome: "rg", rotulo: "RG", valor: cliente.rg ?? "" },
                      {
                        nome: "nascimento",
                        rotulo: "Data de nascimento",
                        valor: cliente.nascimento ? cliente.nascimento.toISOString().slice(0, 10) : "",
                        tipo: "date",
                      },
                    ]),
                { nome: "telefone", rotulo: "Telefone", valor: cliente.telefone ?? "", grupo: "Contato" },
                { nome: "email", rotulo: "E-mail", valor: cliente.email ?? "", tipo: "email" },
                ...(pessoaJuridica
                  ? []
                  : [
                      {
                        nome: "nacionalidade",
                        rotulo: "Nacionalidade",
                        valor: cliente.nacionalidade ?? "",
                        placeholder: "brasileira",
                        grupo: "Qualificação (vai na procuração e no contrato)",
                        ajuda: "Escreva como a pessoa é: brasileira, brasileiro. É isso que põe a peça no feminino.",
                      },
                      { nome: "estadoCivil", rotulo: "Estado civil", valor: cliente.estadoCivil ?? "", placeholder: "casada" },
                      { nome: "profissao", rotulo: "Profissão", valor: cliente.profissao ?? "", placeholder: "professora", largo: true },
                    ]),
                {
                  nome: "endereco.cep",
                  rotulo: "CEP",
                  valor: enderecoNaFicha.cep ? enderecoNaFicha.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2") : "",
                  placeholder: "Comece pelo CEP: o resto vem sozinho",
                  grupo: pessoaJuridica ? "Endereço da empresa" : "Endereço",
                },
                { nome: "endereco.logradouro", rotulo: "Rua / avenida", valor: enderecoNaFicha.logradouro ?? "" },
                { nome: "endereco.numero", rotulo: "Número", valor: enderecoNaFicha.numero ?? "" },
                { nome: "endereco.complemento", rotulo: "Complemento", valor: enderecoNaFicha.complemento ?? "" },
                { nome: "endereco.bairro", rotulo: "Bairro", valor: enderecoNaFicha.bairro ?? "" },
                { nome: "endereco.cidade", rotulo: "Cidade", valor: enderecoNaFicha.cidade ?? "" },
                { nome: "endereco.uf", rotulo: "UF", valor: enderecoNaFicha.uf ?? "", placeholder: "SP" },
                {
                  nome: "observacoes",
                  rotulo: "Observações",
                  valor: cliente.observacoes ?? "",
                  tipo: "textarea",
                  grupo: "Observações",
                },
              ]}
            />
            {pessoaJuridica ? null : (
              <MenorDeIdade
                clienteId={cliente.id}
                menor={cliente.menor}
                regime={regimeEmTexto(cliente.nascimento, new Date())}
                doCadastroDe={cliente.responsavelCliente}
              />
            )}
          </div>
        </section>

        <aside className="grid gap-6">
          {codigoDoCliente ? (
            <section className="cartao border-l-4 border-[color:var(--marca-secundaria,#D4AF7C)]">
              <h2 className="font-semibold">Código de atendimento</h2>
              <p className="mt-2">
                <span className="rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-lg font-semibold tracking-wide text-white">{codigoDoCliente.codigo}</span>
              </p>
              <p className="ajuda mt-2">Diga este código ao cliente no começo de toda conversa. Nunca peça o código a ele: quem pede é o golpista.</p>
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                {codigoDoCliente.whatsapp ? (
                  <a href={codigoDoCliente.whatsapp} target="_blank" rel="noopener noreferrer" className="botao-discreto">
                    Abrir WhatsApp com o código
                  </a>
                ) : null}
                <Link href="/codigos" className="botao-discreto">
                  Códigos
                </Link>
              </div>
            </section>
          ) : null}
          <EnvioDoCliente
            clienteId={cliente.id}
            notificarWhatsapp={cliente.notificarWhatsapp}
            notificarEmail={cliente.notificarEmail}
            alteradoEm={cliente.envioAlteradoEm?.toISOString() ?? null}
            alteradoPor={cliente.envioAlteradoPor}
            podeMexer={contexto.papel === "ADMIN"}
          />
          <LidosPorIA clienteId={cliente.id} campos={cliente.camposLidosPorIA} />
          <section className="cartao">
            <h2 className="font-semibold">Pendências do cadastro</h2>
            {pendencias.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">
                Cadastro completo para o que este escritório usa.
              </p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {pendencias.map((p) => (
                  <li
                    key={p.tipo}
                    className={`rounded-[var(--raio)] border-l-4 px-3 py-2 text-sm ${COR[p.gravidade]}`}
                  >
                    {p.texto}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {cliente.processos.length > 0 ? (
            <section className="cartao">
              <h2 className="font-semibold">Processos</h2>
              <ul className="mt-3 grid gap-2 text-sm">
                {cliente.processos.map((p) => (
                  <li key={p.id} className="text-slate-700">
                    {formatarNumeroProcesso(p.numero)}
                    <span className="block text-xs text-slate-500">
                      {[p.tribunal, p.vara, p.situacao].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>

      {/*
        Só para pessoa jurídica: pedir representante legal de pessoa física e
        pedir que alguém invente um dado.
      */}
      {ehPessoaJuridica(cliente.documento) || cliente.menor ? (
        <div className="mt-6">
          <RepresentantesDoCliente
            clienteId={cliente.id}
            iniciais={representantes}
            paraMenor={cliente.menor && !pessoaJuridica ? regimeEmTexto(cliente.nascimento, new Date()) : null}
          />
        </div>
      ) : null}

      {/* O menor nasce do cadastro de quem o representa (menores-do-escritorio.ts). */}
      {!pessoaJuridica && !cliente.menor ? (
        <div className="mt-6">
          <MenoresDoCliente
            clienteId={cliente.id}
            nomeDoCliente={cliente.nome}
            menores={cliente.menores.map((m) => ({ id: m.id, nome: m.nome, regime: regimeEmTexto(m.nascimento, new Date()) }))}
          />
        </div>
      ) : null}

      <div className="mt-6">
        <ChecklistDoCliente
          clienteId={cliente.id}
          tipoAcao={cliente.itensDeChecklist[0]?.tipoAcao ?? null}
          itens={itensDoChecklist}
          temIA={modulos.includes("IA")}
          textoParaCliente={textoParaCliente}
        />
      </div>

      {mostraHonorarios ? (
        <section className="cartao mt-6">
          <PainelHonorarios
            contratos={contratos}
            cliente={{ id: cliente.id, nome: cliente.nome }}
            temConta={contaDeCobranca > 0}
            temCobrancas={temCobrancas}
            temFinanceiro={temFinanceiro}
            temNotaFiscal={modulos.includes("NFSE")}
            tetoDoBeneficio={await tetoDoBeneficio(contexto.escritorioId)}
            ehAdmin={contexto.papel === "ADMIN"}
          />
        </section>
      ) : null}

      <PecasDoCliente
        clienteId={cliente.id}
        advogados={advogados}
        escolhidosNoCliente={cliente.advogadosIds}
        voceId={contexto.usuarioId}
        assinaturaLigada={assinaturaLigada}
        whatsappLigado={modulos.includes("WHATSAPP")}
        telefoneDoCliente={cliente.telefone}
        emailLigado={modulos.includes("EMAIL")}
        emailDoCliente={cliente.email}
        notaFiscalLigada={modulos.includes("NFSE")}
        acoesContratadas={cliente.acoesContratadas}
        envios={envios.map((e) => ({
          id: e.id,
          especie: e.especie,
          situacao: e.situacao,
          criadoEm: e.criadoEm.toISOString(),
          signatarios: e.signatarios.map((s) => ({
            nome: s.nome,
            email: s.email,
            link: s.link ?? null,
            assinadoEm: s.assinadoEm ?? null,
            recusadoEm: s.recusadoEm ?? null,
          })),
        }))}
      />

      <section className="cartao mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Documentos deste cliente</h2>
          {nuvem ? (
            <a
              href={`/api/clientes/${cliente.id}/nuvem`}
              target="_blank"
              rel="noreferrer"
              className="botao-secundario"
            >
              Abrir pasta no {nuvem.rotulo}
            </a>
          ) : null}
        </div>
        {cliente.arquivos.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            Nenhum documento anexado. Para anexar, use a aba Arquivos e escolha
            este cliente no vínculo.
          </p>
        ) : (
          <ul className="lista mt-3">
            {cliente.arquivos.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <span>
                  {/*
                    O download sai sempre como anexo, com nosniff: um .html ou
                    .svg aberto no nosso dominio rodaria script com a sessao do
                    escritorio.
                  */}
                  <a
                    href={`/api/arquivos/${a.id}`}
                    className="font-medium text-[color:var(--marca-primaria)] hover:underline"
                  >
                    {a.nome}
                  </a>
                  <span className="block text-xs text-slate-500">
                    {a.descricao ? `${a.descricao} · ` : ""}
                    {tamanhoLegivel(a.tamanhoBytes)} ·{" "}
                    {dataBR.format(a.criadoEm)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Estrutura>
  );
}
