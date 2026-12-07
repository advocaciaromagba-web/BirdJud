// O arquivo que chega de FORA do escritorio (o cliente, pelo link do pedido
// de documentos) e conferido pelo CONTEUDO, nunca pelo nome nem pelo tipo que
// o navegador declarou (07/12/2026, vindo do sistema da Advocacia Roma).
//
// Imagem e REGRAVADA: sai um JPEG novo, na posicao certa, sem os metadados da
// camera — que incluem a localizacao de onde a foto foi tirada. O que nao for
// imagem de verdade nao passa pelo decodificador e e recusado. PDF tem de
// comecar como PDF.
import sharp from "sharp";

export class ArquivoRecebidoRecusado extends Error {
  readonly status = 422;
  constructor(motivo: string) {
    super(motivo);
    this.name = "ArquivoRecebidoRecusado";
  }
}

/** Lado maior da foto guardada. Documento fotografado se le bem com isto. */
const LADO_MAXIMO = 2400;

export type ArquivoLimpo = { conteudo: Buffer; tipo: "image/jpeg" | "application/pdf"; extensao: "jpg" | "pdf" };

export function pareceePdf(conteudo: Buffer): boolean {
  // O cabecalho pode vir depois de alguns bytes de lixo; a norma tolera ate 1024.
  return conteudo.subarray(0, 1024).includes("%PDF-");
}

export async function limparArquivoRecebido(conteudo: Buffer): Promise<ArquivoLimpo> {
  if (conteudo.byteLength === 0) throw new ArquivoRecebidoRecusado("O arquivo chegou vazio. Tente de novo.");
  if (pareceePdf(conteudo)) return { conteudo, tipo: "application/pdf", extensao: "pdf" };
  try {
    const limpo = await sharp(conteudo, { failOn: "error", limitInputPixels: 60_000_000 })
      // Aplica a rotacao que a camera anotou; depois disso os metadados saem.
      .rotate()
      .resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    return { conteudo: limpo, tipo: "image/jpeg", extensao: "jpg" };
  } catch {
    throw new ArquivoRecebidoRecusado("Este arquivo não é uma foto nem um PDF que o sistema consiga abrir. Tire a foto pela câmera do celular ou envie em PDF.");
  }
}
