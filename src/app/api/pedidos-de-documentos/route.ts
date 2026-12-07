import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirSessao, recusarSuporte } from "@/lib/sessao";
import { tratarErro } from "@/lib/respostas";
import { ehAcao, montarItens } from "@/lib/documentos-por-acao";
import { criarPedido, entregaDoPedido, PedidoRecusado, pedidosDoEscritorio } from "@/lib/pedido-de-documentos";

export const dynamic = "force-dynamic";

const corpo = z
  .object({
    clienteId: z.string().min(1).nullish(),
    nome: z.string().trim().max(160).nullish(),
    telefone: z.string().trim().max(30).nullish(),
    acao: z.string(),
    itens: z.array(z.object({ chave: z.string().max(60).optional(), nome: z.string().max(200), ajuda: z.string().max(300).optional() })).max(60),
  })
  .strict();

export async function GET() {
  try {
    const { escritorioId } = await exigirSessao("NUVEM", "CLIENTES");
    return NextResponse.json({ pedidos: await pedidosDoEscritorio(escritorioId) });
  } catch (erro) {
    return tratarErro(erro);
  }
}

export async function POST(req: Request) {
  try {
    const contexto = await exigirSessao("NUVEM", "CLIENTES");
    // O link deixa alguem de fora mandar arquivo ao escritorio: quem o cria e o escritorio.
    recusarSuporte(contexto, "Pedir documentos a um cliente");
    const dados = corpo.safeParse(await req.json().catch(() => null));
    if (!dados.success || !ehAcao(dados.data.acao)) return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
    const montados = montarItens(dados.data.itens);
    if ("erro" in montados) return NextResponse.json({ erro: montados.erro }, { status: 400 });
    const pedido = await criarPedido(contexto.escritorioId, contexto.usuarioId, { ...dados.data, itens: montados.itens });
    return NextResponse.json({ pedido: { id: pedido.id, nome: pedido.nome }, ...(await entregaDoPedido(contexto.escritorioId, pedido)) }, { status: 201 });
  } catch (erro) {
    if (erro instanceof PedidoRecusado) return NextResponse.json({ erro: erro.message }, { status: erro.status });
    return tratarErro(erro);
  }
}
