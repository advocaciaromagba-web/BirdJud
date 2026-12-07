"use client";

import { useState } from "react";
import type { VisaoPublica } from "@/lib/pedido-de-documentos";

type Item = VisaoPublica["itens"][number];

/** Lado maior da foto que sobe. Reduzir no celular faz o envio caber em conexao fraca. */
const LADO = 2000;

/**
 * Reduz a foto no proprio celular antes de subir. Conexao de roca cai, e uma
 * foto de 8 MB que nao sobe faz a pessoa desistir. Se o navegador nao
 * conseguir abrir a imagem, sobe o arquivo como esta: o servidor confere.
 */
async function reduzir(arquivo: File): Promise<Blob> {
  if (!arquivo.type.startsWith("image/")) return arquivo;
  try {
    const imagem = await createImageBitmap(arquivo);
    const escala = Math.min(1, LADO / Math.max(imagem.width, imagem.height));
    const tela = document.createElement("canvas");
    tela.width = Math.round(imagem.width * escala);
    tela.height = Math.round(imagem.height * escala);
    tela.getContext("2d")?.drawImage(imagem, 0, 0, tela.width, tela.height);
    const pronto = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", 0.85));
    return pronto ?? arquivo;
  } catch {
    return arquivo;
  }
}

export function EnviarDocumentos({ token, inicial, logoUrl }: { token: string; inicial: VisaoPublica; logoUrl: string | null }) {
  const [itens, setItens] = useState<Item[]>(inicial.itens);
  const [subindo, setSubindo] = useState<Record<string, number>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [falta, setFalta] = useState<{ obrigatorios: string[]; outros: string[] } | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [concluindo, setConcluindo] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const base = `/api/publico/pedidos/${token}`;
  const total = itens.reduce((s, i) => s + i.recebidos.length, 0);
  const ocupado = Object.values(subindo).some((n) => n > 0);

  async function mandar(item: Item, arquivos: FileList | null) {
    if (!arquivos?.length) return;
    setFalta(null);
    setRecado(null);
    setErros((e) => ({ ...e, [item.chave]: "" }));
    // Uma por vez, na ordem: perder a decima nao perde as nove.
    for (const arquivo of Array.from(arquivos)) {
      setSubindo((s) => ({ ...s, [item.chave]: (s[item.chave] ?? 0) + 1 }));
      try {
        const dados = new FormData();
        dados.set("item", item.chave);
        dados.set("arquivo", await reduzir(arquivo), arquivo.name || "foto.jpg");
        const r = await fetch(`${base}/arquivo`, { method: "POST", body: dados });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.id) throw new Error(j?.erro ?? "A conexão caiu. Tente esta foto de novo.");
        setItens((atuais) => atuais.map((i) => (i.chave === item.chave ? { ...i, recebidos: [...i.recebidos, j.id as string] } : i)));
      } catch (falha) {
        setErros((e) => ({ ...e, [item.chave]: (falha as Error).message }));
      } finally {
        setSubindo((s) => ({ ...s, [item.chave]: Math.max(0, (s[item.chave] ?? 1) - 1) }));
      }
    }
  }

  async function apagar(item: Item, id: string) {
    setErros((e) => ({ ...e, [item.chave]: "" }));
    const r = await fetch(`${base}/arquivo?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) {
      const j = await r?.json().catch(() => null);
      setErros((e) => ({ ...e, [item.chave]: j?.erro ?? "Não foi possível apagar. Tente de novo." }));
      return;
    }
    setItens((atuais) => atuais.map((i) => (i.chave === item.chave ? { ...i, recebidos: i.recebidos.filter((x) => x !== id) } : i)));
  }

  async function concluir(ciente: boolean) {
    setConcluindo(true);
    setRecado(null);
    try {
      const r = await fetch(`${base}/concluir`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ciente }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) {
        setRecado(j?.erro ?? "A conexão caiu. Seus documentos estão guardados: toque em enviar de novo.");
        return;
      }
      if (j.enviado) setEnviado(true);
      else setFalta(j.falta);
    } finally {
      setConcluindo(false);
    }
  }

  if (enviado) {
    return (
      <main className="grid min-h-dvh place-items-center px-4">
        <div className="cartao w-full max-w-md text-center">
          <h1 className="text-xl">Documentos enviados</h1>
          <p className="esquerda mt-2 text-center text-slate-700">
            {inicial.escritorio} recebeu {total} arquivo(s). Se precisar de mais alguma coisa, o escritório fala com você.
          </p>
          <p className="esquerda mt-3 text-center text-sm text-slate-500">Pode fechar esta página.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-4 py-6">
      <header className="flex items-center gap-3">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="h-10 w-auto max-w-[9rem] object-contain" />
        ) : null}
        <div className="min-w-0">
          <p className="esquerda text-sm text-slate-500">{inicial.escritorio}</p>
          <h1 className="text-xl">{inicial.primeiroNome ? `${inicial.primeiroNome}, envie` : "Envie"} seus documentos</h1>
        </div>
      </header>

      <p className="esquerda mt-3 text-slate-700">Toque em cada documento, tire a foto (ou escolha o arquivo) e, no fim, toque em enviar. Mande o que você tiver.</p>
      <p className="esquerda mt-2 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        Esta página só serve para <strong>enviar</strong> documentos ao escritório. Ela nunca pede senha, código nem pagamento. Se alguém pedir isso por um link, não é o escritório.
      </p>

      <ol className="mt-4 grid gap-3">
        {itens.map((item) => {
          const enviando = (subindo[item.chave] ?? 0) > 0;
          return (
            <li key={item.chave} className="cartao">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold">{item.nome}</h2>
                  {item.ajuda ? <p className="esquerda text-sm text-slate-600">{item.ajuda}</p> : null}
                </div>
                <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${item.recebidos.length ? "bg-emerald-100 text-emerald-800" : item.obrigatorio ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                  {item.recebidos.length ? `${item.recebidos.length} enviado(s)` : item.obrigatorio ? "necessário" : "se tiver"}
                </span>
              </div>
              {item.recebidos.length ? (
                <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                  {item.recebidos.map((id, n) => (
                    <li key={id} className="flex items-center gap-2 rounded border border-slate-200 px-2 py-1">
                      <span>Arquivo {n + 1}</span>
                      <button type="button" className="text-xs text-red-700 underline" onClick={() => apagar(item, id)} aria-label={`Apagar o arquivo ${n + 1} de ${item.nome}`}>
                        apagar
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <label className={`botao-secundario mt-3 w-full cursor-pointer ${enviando ? "opacity-60" : ""}`}>
                {enviando ? "Enviando…" : item.recebidos.length ? "Mandar mais uma foto" : "Tirar foto ou escolher arquivo"}
                <input
                  type="file"
                  className="sr-only"
                  accept="image/*,application/pdf"
                  multiple
                  disabled={enviando}
                  onChange={(e) => {
                    void mandar(item, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
              {erros[item.chave] ? (
                <p role="alert" className="esquerda mt-2 text-sm text-red-700">
                  {erros[item.chave]}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>

      {falta ? (
        <div role="alert" className="mt-4 rounded border border-amber-300 bg-amber-50 p-4 text-sm">
          {falta.obrigatorios.length ? (
            <>
              <p className="esquerda font-semibold text-amber-900">Ainda falta o que é necessário para começar:</p>
              <ul className="mt-1 list-disc pl-5">
                {falta.obrigatorios.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <p className="esquerda mt-2">Envie esses para concluir. Se não tiver agora, pode voltar a este link depois: o que você já mandou fica guardado.</p>
            </>
          ) : (
            <>
              <p className="esquerda font-semibold text-amber-900">Você não enviou:</p>
              <ul className="mt-1 list-disc pl-5">
                {falta.outros.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <p className="esquerda mt-2">Se não tiver esses documentos, pode enviar assim mesmo.</p>
              <button type="button" className="botao-principal mt-3 w-full" disabled={concluindo || ocupado} onClick={() => concluir(true)}>
                {concluindo ? "Enviando…" : "Enviar assim mesmo"}
              </button>
            </>
          )}
        </div>
      ) : null}

      {recado ? (
        <p role="alert" className="esquerda mt-3 text-sm text-red-700">
          {recado}
        </p>
      ) : null}

      <button type="button" className="botao-principal mt-5 w-full" disabled={concluindo || ocupado || total === 0} onClick={() => concluir(false)}>
        {concluindo ? "Enviando…" : ocupado ? "Aguarde as fotos subirem…" : `Enviar ${total} arquivo(s) ao escritório`}
      </button>
      <p className="esquerda mt-2 text-center text-xs text-slate-500">Depois de enviar, este link deixa de funcionar.</p>
    </main>
  );
}
