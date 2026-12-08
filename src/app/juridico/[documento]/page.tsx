import { CabecalhoPublico } from "@/componentes/CabecalhoPublico";
import { RodapePublico } from "@/componentes/RodapePublico";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { DOCUMENTOS, VERSAO_DOS_DOCUMENTOS } from "@/lib/juridico";

/** Documentos publicos, servidos do repositorio — a fonte e uma so. */
const PUBLICOS = new Map<string, string>([
  ...DOCUMENTOS.map((d) => [d.caminho, d.rotulo] as [string, string]),
  ["SLA", "Nível de serviço (SLA)"],
  ["POLITICA-DE-PRIVACIDADE", "Política de privacidade"],
]);

export function generateStaticParams() {
  return [...PUBLICOS.keys()].map((documento) => ({ documento }));
}

export default async function PaginaDocumento({
  params,
}: {
  params: Promise<{ documento: string }>;
}) {
  const { documento } = await params;
  const rotulo = PUBLICOS.get(documento);
  if (!rotulo) notFound();

  let texto: string;
  try {
    texto = await readFile(
      join(process.cwd(), "docs", "juridico", `${documento}.md`),
      "utf8",
    );
  } catch {
    notFound();
  }

  // Markdown simples, sem biblioteca: estes documentos usam so titulo,
  // paragrafo, lista e tabela, e uma dependencia a mais aqui nao se paga.
  const linhas = texto.split("\n");

  return (
    <div className="flex min-h-screen flex-col">
    <CabecalhoPublico />
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-14 sm:px-6">
      <p className="sobretitulo">Documentos jurídicos</p>
      <p className="mt-1 text-xs text-slate-500">
        Versão {VERSAO_DOS_DOCUMENTOS}
      </p>
      <article className="mt-6 space-y-3 text-[15px] leading-relaxed">
        {linhas.map((linha, indice) => {
          const chave = `${indice}`;
          if (linha.startsWith("# ")) {
            return (
              <h1 key={chave} className="text-2xl font-bold">
                {linha.slice(2)}
              </h1>
            );
          }
          if (linha.startsWith("## ")) {
            return (
              <h2 key={chave} className="pt-3 text-lg font-bold">
                {linha.slice(3)}
              </h2>
            );
          }
          if (linha.startsWith("> ")) {
            return (
              <p
                key={chave}
                className="border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-sm"
              >
                {linha.slice(2)}
              </p>
            );
          }
          if (linha.startsWith("- ")) {
            return (
              <p key={chave} className="pl-5 text-slate-800">
                • {comNegrito(linha.slice(2))}
              </p>
            );
          }
          if (linha.startsWith("|")) {
            return (
              <p key={chave} className="font-mono text-xs text-slate-700">
                {linha}
              </p>
            );
          }
          if (!linha.trim()) return null;
          return (
            <p key={chave} className="text-slate-800">
              {comNegrito(linha)}
            </p>
          );
        })}
      </article>
    </main>
    <RodapePublico />
    </div>
  );
}

/** O **negrito** do markdown vira negrito; antes os asteriscos saiam na tela. */
function comNegrito(linha: string) {
  return linha.split(/\*\*(.+?)\*\*/g).map((parte, i) => (i % 2 === 1 ? <strong key={i}>{parte}</strong> : parte));
}
