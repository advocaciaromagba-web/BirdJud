import { NextResponse } from "next/server";
import { ehArquivoEnviado } from "@/lib/formulario";
import { formularioLimitado } from "@/lib/multipart-limitado";
import { apagarDoPedido, MAXIMO_POR_ARQUIVO_MB, receberArquivo } from "@/lib/pedido-de-documentos";
import { erroPublico, tetoPublico } from "@/lib/pedido-publico";

export const dynamic = "force-dynamic";
type Parametros = { params: Promise<{ token: string }> };

/** Um arquivo por chamada: a foto sobe na hora em que e tirada, e perder a decima nao perde as nove. */
export async function POST(req: Request, { params }: Parametros) {
  try {
    const barrado = await tetoPublico(req);
    if (barrado) return barrado;
    const formulario = await formularioLimitado(req, (MAXIMO_POR_ARQUIVO_MB + 1) * 1024 * 1024);
    const enviado = formulario.get("arquivo");
    const item = formulario.get("item");
    if (!ehArquivoEnviado(enviado) || typeof item !== "string") return NextResponse.json({ erro: "Envie a foto ou o PDF do documento." }, { status: 400 });
    const guardado = await receberArquivo((await params).token, item, Buffer.from(await enviado.arrayBuffer()));
    return NextResponse.json({ id: guardado.id }, { status: 201 });
  } catch (erro) {
    return erroPublico(erro);
  }
}

/** Apaga uma foto que acabou de ser mandada (saiu torta). So do proprio pedido. */
export async function DELETE(req: Request, { params }: Parametros) {
  try {
    const barrado = await tetoPublico(req);
    if (barrado) return barrado;
    const id = new URL(req.url).searchParams.get("id") ?? "";
    await apagarDoPedido((await params).token, id);
    return NextResponse.json({ ok: true });
  } catch (erro) {
    return erroPublico(erro);
  }
}
