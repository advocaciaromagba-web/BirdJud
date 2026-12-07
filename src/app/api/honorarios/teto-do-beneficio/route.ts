import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirAdmin, recusarSuporte } from "@/lib/sessao";
import { tratarErro } from "@/lib/respostas";
import { definirTetoDoBeneficio } from "@/lib/honorarios-do-escritorio";
import { erroDeDominio } from "@/lib/honorarios-respostas";

export const dynamic = "force-dynamic";

const corpo = z.object({ parcelas: z.number().int(), percentual: z.string().max(10) }).strict();

/**
 * O teto do honorario sobre beneficio previdenciario neste escritorio. So o
 * administrador muda; vale para os contratos gravados dali em diante.
 */
export async function PATCH(req: Request) {
  try {
    const contexto = await exigirAdmin();
    recusarSuporte(contexto, "Mudar o teto de honorários do escritório");
    const dados = corpo.safeParse(await req.json().catch(() => null));
    const limpo = dados.success ? dados.data.percentual.trim().replace(",", ".") : "";
    if (!dados.success || !/^\d{1,2}(\.\d{1,2})?$/.test(limpo)) return NextResponse.json({ erro: "Informe as parcelas e o percentual." }, { status: 400 });
    await definirTetoDoBeneficio(contexto.escritorioId, { parcelas: dados.data.parcelas, percentualBp: Math.round(Number(limpo) * 100) });
    return NextResponse.json({ ok: true });
  } catch (erro) {
    return erroDeDominio(erro) ?? tratarErro(erro);
  }
}
