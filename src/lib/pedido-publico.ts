// O que as rotas publicas do pedido de documentos tem em comum: o teto de
// chamadas e a resposta de erro. Sem sessao, o que segura abuso e isto.
import { NextResponse } from "next/server";
import { registrarTentativa } from "./limite";
import { ipDeQuemChamou } from "./origem";
import { PedidoRecusado } from "./pedido-de-documentos";
import { ArquivoRecebidoRecusado } from "./arquivo-recebido";
import { ArquivoRecusado, EspacoEsgotado } from "./arquivos";
import { CorpoGrandeDemais } from "./multipart-limitado";

/** Por endereco: quem tenta adivinhar link ou encher o disco esbarra aqui. */
const POR_IP_POR_HORA = 400;

/** Devolve a resposta 429 quando passou do teto; null quando pode seguir. */
export async function tetoPublico(req: Request): Promise<NextResponse | null> {
  const ip = ipDeQuemChamou(req.headers) ?? "sem-ip";
  const limite = await registrarTentativa(`pedido-publico:${ip}`, POR_IP_POR_HORA, 60 * 60);
  if (limite.permitido) return null;
  return NextResponse.json({ erro: "Muitas tentativas em pouco tempo. Espere alguns minutos e continue." }, { status: 429, headers: { "Retry-After": String(limite.esperarSegundos) } });
}

/** Erro previsto vira a mensagem dele; o resto e erro interno, sem detalhe. */
export function erroPublico(erro: unknown): NextResponse {
  if (erro instanceof PedidoRecusado || erro instanceof ArquivoRecebidoRecusado || erro instanceof ArquivoRecusado) {
    return NextResponse.json({ erro: erro.message }, { status: erro.status });
  }
  if (erro instanceof CorpoGrandeDemais) return NextResponse.json({ erro: "Arquivo grande demais." }, { status: 413 });
  // Disco do escritorio cheio nao e problema de quem esta enviando.
  if (erro instanceof EspacoEsgotado) return NextResponse.json({ erro: "O escritório não está conseguindo receber arquivos agora. Avise o escritório." }, { status: 507 });
  console.error(erro);
  return NextResponse.json({ erro: "Não foi possível agora. Tente de novo." }, { status: 500 });
}
