import { NextResponse } from "next/server";
import { visaoPublica } from "@/lib/pedido-de-documentos";
import { erroPublico, tetoPublico } from "@/lib/pedido-publico";

export const dynamic = "force-dynamic";

/** O que a pagina de envio mostra: a lista pedida e QUANTOS arquivos de cada item ja chegaram. Nada mais. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const barrado = await tetoPublico(req);
    if (barrado) return barrado;
    const visao = await visaoPublica((await params).token);
    if (!visao) return NextResponse.json({ erro: "Este link não existe ou não vale mais." }, { status: 404 });
    return NextResponse.json(visao, { headers: { "Cache-Control": "no-store" } });
  } catch (erro) {
    return erroPublico(erro);
  }
}
