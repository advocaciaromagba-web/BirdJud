"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ACOES, itensDaAcao, ROTULO_DA_ACAO, type Acao, type ItemDoPedido } from "@/lib/documentos-por-acao";

export type PedidoNaTela = {
  id: string;
  nome: string;
  clienteId: string | null;
  acao: string;
  situacao: "ABERTO" | "ENVIADO" | "CANCELADO" | "VENCIDO";
  criadoEmBR: string;
  enviadoEmBR: string | null;
  itens: (ItemDoPedido & { recebidos: number })[];
  arquivos: number;
  cadastro: string | null;
  cadastroRecado: string | null;
};

type Entrega = { link: string; qr: string; whatsapp: string | null; mensagem: string };
type Linha = { chave?: string; nome: string; ajuda?: string; marcado: boolean };

const SITUACAO: Record<PedidoNaTela["situacao"], { texto: string; classe: string }> = {
  ABERTO: { texto: "aguardando o cliente", classe: "etiqueta-neutra" },
  ENVIADO: { texto: "documentos recebidos", classe: "etiqueta-ok" },
  CANCELADO: { texto: "cancelado", classe: "etiqueta-neutra" },
  VENCIDO: { texto: "link vencido", classe: "etiqueta-erro" },
};

const linhasDa = (acao: Acao): Linha[] => itensDaAcao(acao).map((i) => ({ chave: i.chave, nome: i.nome, ajuda: i.ajuda, marcado: true }));

/**
 * Pedir documentos ao cliente por link e QR Code. Monta-se a lista, o sistema
 * gera o link; o cliente abre no celular, fotografa e envia. O link so serve
 * para ENVIAR: nao mostra nada de volta e nao pede senha.
 */
export function PedirDocumentos({ clientes, pedidos, comIA }: { clientes: { id: string; nome: string }[]; pedidos: PedidoNaTela[]; comIA: boolean }) {
  const router = useRouter();
  const [quem, setQuem] = useState<"CLIENTE" | "NOVO">("CLIENTE");
  const [clienteId, setClienteId] = useState("");
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [acao, setAcao] = useState<Acao>("TRABALHISTA");
  const [linhas, setLinhas] = useState<Linha[]>(linhasDa("TRABALHISTA"));
  const [novoItem, setNovoItem] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [entrega, setEntrega] = useState<(Entrega & { de: string }) | null>(null);
  const [copiado, setCopiado] = useState(false);

  function trocarAcao(nova: Acao) {
    setAcao(nova);
    setLinhas(linhasDa(nova));
  }

  function acrescentar() {
    const texto = novoItem.trim();
    if (texto.length < 2) return;
    setLinhas((l) => [...l, { nome: texto, marcado: true }]);
    setNovoItem("");
  }

  async function criar(evento: React.FormEvent) {
    evento.preventDefault();
    setOcupado("criar");
    setErro(null);
    try {
      const r = await fetch("/api/pedidos-de-documentos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(quem === "CLIENTE" ? { clienteId } : { nome, telefone }),
          acao,
          itens: linhas.filter((l) => l.marcado).map(({ chave, nome: n, ajuda }) => ({ chave, nome: n, ajuda })),
        }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.link) {
        setErro(j?.erro ?? "Não foi possível criar o pedido.");
        return;
      }
      setEntrega({ ...j, de: j.pedido?.nome ?? "" });
      setCopiado(false);
      router.refresh();
    } finally {
      setOcupado(null);
    }
  }

  async function verLink(p: PedidoNaTela) {
    setOcupado(p.id);
    setErro(null);
    const r = await fetch(`/api/pedidos-de-documentos/${p.id}`).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOcupado(null);
    if (!r?.ok || !j?.link) {
      setErro(j?.erro ?? "Não foi possível abrir o link deste pedido.");
      return;
    }
    setEntrega({ ...j, de: p.nome });
    setCopiado(false);
  }

  async function agir(p: PedidoNaTela, metodo: "DELETE" | "PATCH", corpo?: unknown) {
    if (metodo === "DELETE" && !window.confirm(`Cancelar o pedido de ${p.nome}? O link para de funcionar; o que já chegou continua guardado.`)) return;
    setOcupado(p.id);
    setErro(null);
    const r = await fetch(`/api/pedidos-de-documentos/${p.id}`, {
      method: metodo,
      headers: corpo ? { "content-type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    }).catch(() => null);
    setOcupado(null);
    if (!r?.ok) {
      const j = await r?.json().catch(() => null);
      setErro(j?.erro ?? "Não foi possível agora.");
      return;
    }
    router.refresh();
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
    } catch {
      window.prompt("Copie o link:", texto);
    }
  }

  const abertos = pedidos.filter((p) => p.situacao === "ABERTO").length;
  const aConferir = pedidos.filter((p) => p.cadastro === "CONFERIR").length;

  return (
    <details className="cartao mt-4" open={aConferir > 0}>
      <summary className="cursor-pointer text-base font-bold">
        Pedir documentos por link ou QR Code
        {abertos ? <span className="ml-2 text-sm font-normal text-slate-600">· {abertos} aguardando o cliente</span> : null}
        {aConferir ? <span className="ml-2 text-sm font-semibold text-amber-800">· {aConferir} para conferir</span> : null}
      </summary>
      <p className="ajuda mt-2">
        Monte a lista do que a ação pede e mande o link. O cliente abre no celular, fotografa cada documento e envia. O link só serve para enviar: não mostra nada de
        volta e nunca pede senha. Só os documentos pessoais são exigidos; o resto o cliente manda se tiver.
        {comIA ? " Com a identidade e o comprovante de endereço em mãos, a IA faz o primeiro cadastro (ou completa o que existe), para você conferir." : ""}
      </p>

      <form onSubmit={criar} className="mt-3 grid gap-3">
        <fieldset className="flex flex-wrap gap-4 text-sm">
          <legend className="sr-only">Quem vai enviar</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="quem" checked={quem === "CLIENTE"} onChange={() => setQuem("CLIENTE")} /> Cliente já cadastrado
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="quem" checked={quem === "NOVO"} onChange={() => setQuem("NOVO")} /> Quem ainda não é cliente
          </label>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-3">
          {quem === "CLIENTE" ? (
            <label className="grid gap-1 text-sm sm:col-span-2">
              Cliente
              <select className="campo" value={clienteId} onChange={(e) => setClienteId(e.target.value)} required>
                <option value="">Escolha…</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label className="grid gap-1 text-sm">
                Nome completo
                <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={160} placeholder="Como está no documento" />
              </label>
              <label className="grid gap-1 text-sm">
                Celular (WhatsApp)
                <input className="campo" value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" maxLength={30} placeholder="(71) 99999-0000" />
              </label>
            </>
          )}
          <label className="grid gap-1 text-sm">
            Ação
            <select className="campo" value={acao} onChange={(e) => trocarAcao(e.target.value as Acao)}>
              {ACOES.map((a) => (
                <option key={a} value={a}>
                  {ROTULO_DA_ACAO[a]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">Documentos pedidos</legend>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {linhas.map((l, i) => (
              <li key={`${l.chave ?? "novo"}-${i}`}>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={l.marcado} onChange={(e) => setLinhas((atual) => atual.map((x, n) => (n === i ? { ...x, marcado: e.target.checked } : x)))} />
                  <span className="esquerda">{l.nome}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="novo-documento">
              Acrescentar outro documento
            </label>
            <input
              id="novo-documento"
              className="campo min-w-0 max-w-md flex-1"
              value={novoItem}
              onChange={(e) => setNovoItem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  acrescentar();
                }
              }}
              maxLength={160}
              placeholder="Acrescentar outro documento"
            />
            <button type="button" className="botao-discreto" onClick={acrescentar}>
              Acrescentar
            </button>
          </div>
        </fieldset>

        <div>
          <button type="submit" className="botao-principal" disabled={ocupado !== null || !linhas.some((l) => l.marcado)}>
            {ocupado === "criar" ? "Gerando…" : "Gerar link e QR Code"}
          </button>
        </div>
      </form>

      {erro ? (
        <p role="alert" className="aviso-erro mt-3">
          {erro}
        </p>
      ) : null}

      {entrega ? (
        <section className="mt-4 grid gap-4 rounded border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[auto,1fr]" aria-label="Link do pedido">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={entrega.qr} alt={`QR Code do pedido de documentos de ${entrega.de}`} width={200} height={200} className="h-[200px] w-[200px] rounded bg-white" />
          <div className="min-w-0">
            <h3 className="text-base font-semibold">Pedido de {entrega.de}</h3>
            <p className="esquerda mt-1 text-sm text-slate-600">Mostre o QR Code para a pessoa apontar a câmera, ou mande o link. Vale por 30 dias, ou até ela enviar.</p>
            <p className="mt-2 break-all rounded bg-white p-2 font-mono text-xs">{entrega.link}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="botao-secundario" onClick={() => copiar(entrega.link)}>
                {copiado ? "Link copiado ✓" : "Copiar o link"}
              </button>
              {entrega.whatsapp ? (
                <a className="botao-secundario" href={entrega.whatsapp} target="_blank" rel="noopener noreferrer">
                  Abrir o WhatsApp com a lista e o link
                </a>
              ) : (
                <button type="button" className="botao-secundario" onClick={() => copiar(entrega.mensagem)}>
                  Copiar a mensagem com a lista
                </button>
              )}
              <button type="button" className="botao-discreto" onClick={() => setEntrega(null)}>
                Fechar
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {pedidos.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr>
                <th>Quem</th>
                <th>Pedido</th>
                <th>Situação</th>
                <th>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => {
                const chegaram = p.itens.filter((i) => i.recebidos > 0).length;
                return (
                  <tr key={p.id}>
                    <td className="font-medium">
                      {p.clienteId ? (
                        <Link href={`/clientes/${p.clienteId}`} className="hover:underline">
                          {p.nome}
                        </Link>
                      ) : (
                        p.nome
                      )}
                      <span className="block text-xs font-normal text-slate-500">pedido em {p.criadoEmBR}</span>
                    </td>
                    <td className="text-sm text-slate-600">
                      {ROTULO_DA_ACAO[p.acao as Acao] ?? p.acao}
                      <span className="block text-xs">
                        {chegaram} de {p.itens.length} documento(s) · {p.arquivos} arquivo(s)
                      </span>
                      {p.situacao === "ENVIADO" && chegaram < p.itens.length ? (
                        <span className="block text-xs text-amber-800 esquerda">
                          Não enviou: {p.itens.filter((i) => i.recebidos === 0).map((i) => i.nome).join("; ")}
                        </span>
                      ) : null}
                    </td>
                    <td className="text-sm">
                      <span className={SITUACAO[p.situacao].classe}>{SITUACAO[p.situacao].texto}</span>
                      {p.enviadoEmBR ? <span className="block text-xs text-slate-500">em {p.enviadoEmBR}</span> : null}
                      {p.cadastroRecado ? <p className={`esquerda mt-1 text-xs ${p.cadastro === "CONFERIR" ? "font-semibold text-amber-900" : "text-slate-600"}`}>{p.cadastroRecado}</p> : null}
                      {p.cadastro === "CONFERIR" ? (
                        <span className="mt-1 flex flex-wrap gap-2">
                          <button type="button" className="botao-secundario" disabled={ocupado !== null} onClick={() => agir(p, "PATCH", { mesmaPessoa: true })}>
                            É a mesma pessoa
                          </button>
                          <button type="button" className="botao-discreto" disabled={ocupado !== null} onClick={() => agir(p, "PATCH", { mesmaPessoa: false })}>
                            É outra: cadastrar
                          </button>
                        </span>
                      ) : null}
                    </td>
                    <td className="text-sm">
                      {p.situacao === "ABERTO" ? (
                        <span className="flex flex-wrap gap-3">
                          <button type="button" className="text-sky-800 underline" disabled={ocupado !== null} onClick={() => verLink(p)}>
                            ver link e QR
                          </button>
                          <button type="button" className="text-red-700 underline" disabled={ocupado !== null} onClick={() => agir(p, "DELETE")}>
                            cancelar
                          </button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}
