import type { Metadata } from "next";
import { escritorioDoEndereco } from "@/lib/sessao";
import { pedidoDoToken, visaoPublica } from "@/lib/pedido-de-documentos";
import { EnviarDocumentos } from "@/componentes/EnviarDocumentos";

export const dynamic = "force-dynamic";
// Pagina de um link pessoal: fora de buscador e sem repassar o endereco adiante.
export const metadata: Metadata = { title: "Enviar documentos", robots: { index: false, follow: false }, referrer: "no-referrer" };

function Recado({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="cartao w-full max-w-md text-center">
        <h1 className="text-xl">{titulo}</h1>
        <p className="chamada esquerda mt-2 text-center">{texto}</p>
      </div>
    </main>
  );
}

/**
 * A pagina em que o cliente envia os documentos pedidos pelo escritorio. E
 * publica: quem tem o link entra. Por isso ela so RECEBE — nao mostra arquivo
 * de volta, nao lista nome de arquivo e nao pede senha de nada.
 */
export default async function PaginaEnviar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [marca, pedido] = await Promise.all([escritorioDoEndereco(), pedidoDoToken(token)]);
  // O link vale no endereco do escritorio que o criou, e em nenhum outro.
  if (!pedido || !marca?.id || marca.id !== pedido.escritorioId) {
    return <Recado titulo="Link não encontrado" texto="Confira o link recebido ou peça um novo ao escritório." />;
  }
  const visao = await visaoPublica(token);
  if (!visao) return <Recado titulo="Link não encontrado" texto="Confira o link recebido ou peça um novo ao escritório." />;
  if (visao.situacao === "ENVIADO") {
    return <Recado titulo="Documentos já enviados" texto={`${visao.escritorio} já recebeu os seus documentos. Se faltou algum, peça um novo link ao escritório.`} />;
  }
  if (visao.situacao !== "ABERTO") {
    return <Recado titulo="Este link não vale mais" texto={`Peça um novo link a ${visao.escritorio}.`} />;
  }
  return <EnviarDocumentos token={token} inicial={visao} logoUrl={marca.logoUrl ?? null} />;
}
