import Link from "next/link";
import { comEscritorio } from "@/lib/prisma";
import { contextoDaPagina } from "@/lib/pagina";
import { modulosAtivos } from "@/lib/modulos";
import { Estrutura } from "@/componentes/Estrutura";
import { FormularioCriar } from "@/componentes/FormularioCriar";
import { formatarNumeroProcesso } from "@/lib/leitura-publicacao";
import { dataBR } from "@/lib/datas";
import { PartesDoProcesso } from "@/componentes/PartesDoProcesso";
import { nomesDasPartes, partesQueCasaram, processoCasa, semRepetir } from "@/lib/busca-de-processos";

export default async function PaginaProcessos({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string; q?: string }>;
}) {
  const contexto = await contextoDaPagina(undefined, "PROCESSOS");

  const modulos = await modulosAtivos(contexto.escritorioId);
  const { filtro, q } = await searchParams;
  const semCliente = filtro === "sem-cliente";
  const busca = (q ?? "").trim().slice(0, 120);
  const { processos: carregados, clientes, total, totalSemCliente, partesDasPublicacoes } = await comEscritorio(
    contexto.escritorioId,
    async (db) => ({
      // Mais recente movimentacao primeiro: e o processo que pede atencao.
      processos: await db.processo.findMany({
        where: semCliente ? { clienteId: null } : undefined,
        orderBy: [{ ultimoAndamentoEm: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
        // Com busca, a comparacao e feita aqui (sem acento, por digitos, nas
        // partes das publicacoes): carrega o escritorio inteiro para procurar.
        take: busca ? 5000 : 500,
        include: { cliente: { select: { id: true, nome: true } } },
      }),
      // A parte contraria muitas vezes so aparece na publicacao.
      partesDasPublicacoes: busca
        ? await db.publicacao.findMany({
            where: { processoId: { not: null } },
            select: { processoId: true, partes: true },
            orderBy: { dataDisponibilizacao: "desc" },
            take: 20000,
          })
        : [],
      total: await db.processo.count(),
      totalSemCliente: await db.processo.count({ where: { clienteId: null } }),
      clientes: await db.cliente.findMany({
        orderBy: { nome: "asc" },
        take: 500,
      }),
    }),
  );

  const dasPublicacoes = new Map<string, string[]>();
  for (const pub of partesDasPublicacoes) {
    if (!pub.processoId) continue;
    dasPublicacoes.set(pub.processoId, [...(dasPublicacoes.get(pub.processoId) ?? []), ...nomesDasPartes(pub.partes)]);
  }
  const buscavel = (processo: (typeof carregados)[number]) => ({
    numero: processo.numero,
    cliente: processo.cliente?.nome ?? null,
    partes: semRepetir([...nomesDasPartes(processo.partes), ...(dasPublicacoes.get(processo.id) ?? [])]),
    vara: processo.vara,
    tribunal: processo.tribunal,
  });
  const achados = busca ? carregados.filter((processo) => processoCasa(buscavel(processo), busca)) : carregados;
  const processos = achados.slice(0, 500);

  return (
    <Estrutura
      nomeEscritorio={contexto.marca.nome}
      logoUrl={contexto.marca.logoUrl}
      papel={contexto.papel}
      nomeUsuario={contexto.nomeUsuario}
      acesso={contexto.acesso}
      modulos={modulos}
      titulo="Processos"
      chamada={`${total} cadastrado(s)${totalSemCliente ? ` · ${totalSemCliente} sem cliente` : ""}. Os processos das OABs do escritório entram sozinhos pelo DJEN.`}
    >
      <nav className="mt-3 flex flex-wrap gap-2 text-sm" aria-label="Filtro">
        <Link
          href="/processos"
          className={`rounded-lg px-3 py-1.5 ${!semCliente ? "bg-slate-900 font-semibold text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          Todos ({total})
        </Link>
        <Link
          href="/processos?filtro=sem-cliente"
          className={`rounded-lg px-3 py-1.5 ${semCliente ? "bg-slate-900 font-semibold text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          Sem cliente ({totalSemCliente})
        </Link>
      </nav>
      <form method="get" className="mt-3 flex flex-wrap items-center gap-2" role="search">
        {semCliente ? <input type="hidden" name="filtro" value="sem-cliente" /> : null}
        <label className="sr-only" htmlFor="busca-de-processos">
          Buscar processo pelo número ou pelo nome da parte
        </label>
        <input
          id="busca-de-processos"
          name="q"
          type="search"
          defaultValue={busca}
          placeholder="Número do processo ou nome da parte"
          className="campo min-w-0 max-w-md flex-1"
        />
        <button type="submit" className="botao-secundario">
          Buscar
        </button>
        {busca ? (
          <Link href={semCliente ? "/processos?filtro=sem-cliente" : "/processos"} className="botao-discreto">
            Limpar
          </Link>
        ) : null}
      </form>
      {busca ? (
        <p className="ajuda mt-2" role="status">
          {achados.length} processo(s) para “{busca}”{achados.length > processos.length ? `, mostrando os ${processos.length} primeiros` : ""}. A busca olha o número, o
          cliente e as partes do processo e das publicações dele.
        </p>
      ) : null}
      <FormularioCriar
        rota="/api/processos"
        recolhivel
        textoAbrir="Novo processo"
        textoBotao="Cadastrar processo"
        leitura={modulos.includes("IA") ? "PROCESSO" : undefined}
        campos={[
          {
            nome: "numero",
            rotulo: "Número do processo",
            obrigatorio: true,
            ajuda: "Número único do CNJ, com ou sem máscara.",
          },
          {
            nome: "clienteId",
            rotulo: "Cliente",
            tipo: "select",
            opcoes: clientes.map((c) => ({ valor: c.id, rotulo: c.nome })),
          },
          { nome: "tribunal", rotulo: "Tribunal" },
          { nome: "vara", rotulo: "Vara" },
          { nome: "area", rotulo: "Área" },
        ]}
      />

      {processos.length === 0 ? (
        <p className="vazio mt-6">
          {busca
            ? "Nenhum processo com esse número ou essa parte. Confira a grafia, ou busque por um pedaço menor do nome."
            : "Nenhum processo cadastrado ainda. Cadastre o primeiro para que as publicações capturadas encontrem onde se prender."}
        </p>
      ) : (
        <div className="cartao mt-6 overflow-x-auto p-0">
          <table className="tabela">
            <thead>
              <tr>
                <th>Número</th>
                <th>Cliente</th>
                <th>Partes</th>
                <th>Último andamento</th>
                <th>Tribunal / vara</th>
              </tr>
            </thead>
            <tbody>
              {processos.map((processo) => (
                <tr key={processo.id}>
                  <td className="font-medium">
                    <Link
                      href={`/processos/${processo.id}`}
                      className="hover:underline"
                    >
                      {formatarNumeroProcesso(processo.numero)}
                    </Link>
                    {processo.classe ? <div className="text-xs font-normal text-slate-500">{processo.classe}</div> : null}
                    {busca
                      ? partesQueCasaram(buscavel(processo), busca)
                          .slice(0, 3)
                          .map((nome) => (
                            <div key={nome} className="text-xs font-normal text-sky-800">
                              parte: {nome}
                            </div>
                          ))
                      : null}
                    {processo.situacao !== "ATIVO" ? (
                      <div className="text-xs font-normal text-slate-500">{processo.situacao.toLowerCase()}</div>
                    ) : null}
                  </td>
                  <td className="text-slate-600">
                    {processo.cliente ? (
                      <Link href={`/clientes/${processo.cliente.id}`} className="hover:underline">
                        {processo.cliente.nome}
                      </Link>
                    ) : (
                      <span className="text-xs text-amber-700">sem cliente</span>
                    )}
                  </td>
                  <td className="min-w-[12rem]">
                    <PartesDoProcesso
                      processoId={processo.id}
                      partes={Array.isArray(processo.partes) ? (processo.partes as { nome: string; polo: string | null }[]) : []}
                      temCliente={processo.clienteId !== null}
                    />
                  </td>
                  <td className="min-w-[14rem] text-xs text-slate-600">
                    {processo.ultimoAndamentoEm ? (
                      <>
                        <span className="font-semibold text-slate-800">{dataBR.format(processo.ultimoAndamentoEm)}</span>
                        {processo.ultimoAndamentoTipo ? ` · ${processo.ultimoAndamentoTipo}` : ""}
                        {processo.ultimoAndamentoTexto ? (
                          <span className="mt-0.5 block line-clamp-2">{processo.ultimoAndamentoTexto}</span>
                        ) : null}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-slate-600">
                    {[processo.tribunal, processo.vara]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Estrutura>
  );
}
