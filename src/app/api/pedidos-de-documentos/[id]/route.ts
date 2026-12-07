import { NextResponse } from "next/server";
import { exigirSessao, recusarSuporte } from "@/lib/sessao";
import { tratarErro } from "@/lib/respostas";
import { comEscritorio } from "@/lib/prisma";
import { cancelarPedido, entregaDoPedido } from "@/lib/pedido-de-documentos";
import { resolverConferencia } from "@/lib/cadastro-pelo-pedido";

export const dynamic = "force-dynamic";
type Parametros = { params: Promise<{ id: string }> };

/** O link, o QR e o WhatsApp de um pedido ja criado, para mostrar de novo. */
export async function GET(_req: Request, { params }: Parametros) {
  try {
    const contexto = await exigirSessao("NUVEM", "CLIENTES");
    recusarSuporte(contexto, "O link de um pedido de documentos");
    const { id } = await params;
    const pedido = await comEscritorio(contexto.escritorioId, (db) =>
      db.pedidoDeDocumentos.findFirst({ where: { id }, select: { token: true, nome: true, telefone: true, itens: true, situacao: true } }),
    );
    if (!pedido) return NextResponse.json({ erro: "Pedido não encontrado." }, { status: 404 });
    return NextResponse.json(await entregaDoPedido(contexto.escritorioId, pedido));
  } catch (erro) {
    return tratarErro(erro);
  }
}

/** Cancela: o link para de aceitar arquivo. O que ja chegou fica guardado. */
export async function DELETE(_req: Request, { params }: Parametros) {
  try {
    const { escritorioId } = await exigirSessao("NUVEM", "CLIENTES");
    const feito = await cancelarPedido(escritorioId, (await params).id);
    if (!feito) return NextResponse.json({ erro: "Este pedido não está mais aberto." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (erro) {
    return tratarErro(erro);
  }
}

/**
 * A resposta do escritorio quando o nome dos documentos bate com um cadastro
 * sem CPF: e a mesma pessoa (completa aquele cadastro) ou e outra (cria um).
 */
export async function PATCH(req: Request, { params }: Parametros) {
  try {
    const contexto = await exigirSessao("NUVEM", "CLIENTES");
    recusarSuporte(contexto, "Decidir o cadastro de um cliente");
    const corpo = (await req.json().catch(() => null)) as { mesmaPessoa?: unknown } | null;
    if (typeof corpo?.mesmaPessoa !== "boolean") return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
    const feito = await resolverConferencia(contexto.escritorioId, (await params).id, corpo.mesmaPessoa);
    if (!feito) return NextResponse.json({ erro: "Este pedido não está aguardando conferência." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (erro) {
    return tratarErro(erro);
  }
}
