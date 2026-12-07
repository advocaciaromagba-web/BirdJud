import { NextResponse } from "next/server";
import { concluirPedido } from "@/lib/pedido-de-documentos";
import { erroPublico, tetoPublico } from "@/lib/pedido-publico";
import { depoisDeEnviado } from "@/lib/cadastro-pelo-pedido";

export const dynamic = "force-dynamic";

/**
 * Confirma o envio. Sem `ciente`, devolve o que falta e nao envia nada; o
 * escritorio so e avisado na confirmacao.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const barrado = await tetoPublico(req);
    if (barrado) return barrado;
    const corpo = (await req.json().catch(() => null)) as { ciente?: unknown } | null;
    const r = await concluirPedido((await params).token, corpo?.ciente === true);
    if (!r.enviado) return NextResponse.json({ enviado: false, falta: r.falta });
    // Avisar o escritorio e ler os documentos pessoais nao pode derrubar o
    // envio: os arquivos ja estao guardados.
    await depoisDeEnviado(r).catch((falha) => console.error(`pedido ${r.pedidoId}: ${(falha as Error).message}`));
    return NextResponse.json({ enviado: true });
  } catch (erro) {
    return erroPublico(erro);
  }
}
