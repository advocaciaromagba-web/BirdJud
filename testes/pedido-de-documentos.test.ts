// Pedido de documentos por link: o que protege o escritorio numa pagina que
// qualquer pessoa com o link abre. Regra pura, conferencia do arquivo pelo
// conteudo, e o caminho inteiro no banco com a IA trocada por resposta fixa.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let resposta = "{}";
vi.mock("../src/lib/ia", async (original) => ({
  ...(await original<typeof import("../src/lib/ia")>()),
  pedirSobreDocumentos: vi.fn(async () => ({ texto: resposta, modelo: "teste", tokensEntrada: 1000, tokensSaida: 100 })),
}));

import { itensDaAcao, mensagemDoPedido, montarItens, nomeDoArquivo, oQueFalta, pedeSenha, PESSOAIS } from "../src/lib/documentos-por-acao";
import { ArquivoRecebidoRecusado, limparArquivoRecebido } from "../src/lib/arquivo-recebido";
import { decidirCadastroDoPedido, nomeCabeNoDocumento, nomeDeCadastro } from "../src/lib/cadastro-pelo-pedido-regras";
import { categoriaDoArquivo } from "../src/lib/documentos-do-cliente";
import { comEscritorio, prismaPlataforma, semEscritorio } from "../src/lib/prisma";
import { apagarDoPedido, cancelarPedido, concluirPedido, criarPedido, MAXIMO_POR_ITEM, PedidoRecusado, pedidoDoToken, receberArquivo, tokenTemForma, visaoPublica } from "../src/lib/pedido-de-documentos";
import { cadastrarPeloPedido, resolverConferencia } from "../src/lib/cadastro-pelo-pedido";
import type { Leitura } from "../src/lib/leitura-documento";

const c = (valor: string, confianca: "ALTA" | "MEDIA" | "BAIXA" = "ALTA") => ({ valor, confianca, origem: "RG ou CNH - 1.jpg" });
const leitura = (campos: Record<string, ReturnType<typeof c>>): Leitura => ({ campos, observacoes: [] }) as unknown as Leitura;
const CPF = "529.982.247-25";

describe("a lista de documentos", () => {
  it("toda acao comeca pelos pessoais, e so identidade e residencia sao obrigatorios", () => {
    const lista = itensDaAcao("TRABALHISTA");
    expect(lista.slice(0, 3).map((i) => i.chave)).toEqual(["identidade", "cpf", "residencia"]);
    expect(lista.filter((i) => i.obrigatorio).map((i) => i.chave)).toEqual(["identidade", "residencia"]);
    expect(itensDaAcao("OUTRA")).toEqual(PESSOAIS);
  });
  it("nenhuma lista do catalogo pede senha", () => {
    for (const acao of ["TRABALHISTA", "RURAL", "PREVIDENCIARIO", "FAMILIA", "CONSUMIDOR", "CIVEL", "OUTRA"] as const) {
      for (const i of itensDaAcao(acao)) expect(pedeSenha(`${i.nome} ${i.ajuda ?? ""}`), i.nome).toBe(false);
    }
  });
  it("item escrito a mao que pede senha e recusado", () => {
    expect(montarItens([{ nome: "Senha do GOV.BR" }])).toEqual({ erro: expect.stringContaining("senha") });
    expect(montarItens([{ nome: "Extrato", ajuda: "informe o login e a senha do banco" }])).toHaveProperty("erro");
    expect(pedeSenha("Pinheiro e Associados")).toBe(false);
  });
  it("a tela nao decide o que e obrigatorio, e chave repetida ganha numero", () => {
    const r = montarItens([{ chave: "identidade", nome: "qualquer coisa" }, { nome: "Contrato social" }, { nome: "Contrato social" }, { nome: " " }]);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.itens.map((i) => [i.chave, i.obrigatorio])).toEqual([["identidade", true], ["contrato-social", false], ["contrato-social-2", false]]);
    expect(r.itens[0].nome).toBe(PESSOAIS[0].nome);
    expect(montarItens([])).toHaveProperty("erro");
  });
  it("o que falta e conferido com o que chegou", () => {
    const f = oQueFalta(itensDaAcao("OUTRA"), { identidade: 2 });
    expect(f.obrigatorios.map((i) => i.chave)).toEqual(["residencia"]);
    expect(f.outros.map((i) => i.chave)).toEqual(["cpf"]);
  });
  it("o nome do arquivo guardado e reconhecido pela leitura do cadastro", () => {
    expect(categoriaDoArquivo(nomeDoArquivo("identidade", "x", 1, "jpg"))).toBe("PESSOAL");
    expect(categoriaDoArquivo(nomeDoArquivo("residencia", "x", 1, "jpg"))).toBe("ENDERECO");
    expect(nomeDoArquivo("holerites", "Holerites (contracheques)", 2, "pdf")).toBe("Holerites - 2.pdf");
  });
  it("a mensagem do WhatsApp leva o link e diz que ele nao pede senha", () => {
    const m = mensagemDoPedido("Maria Prado", "Escritório Modelo", PESSOAIS, "https://x/enviar/abc");
    expect(m).toContain("Olá, Maria.");
    expect(m).toContain("https://x/enviar/abc");
    expect(m).toContain("não pede senha");
    expect(m).toContain("CPF (se tiver)");
  });
});

describe("o arquivo que vem de fora e conferido pelo conteudo", () => {
  it("foto e regravada em JPEG, sem os metadados da camera", async () => {
    const comGps = await sharp({ create: { width: 3200, height: 1600, channels: 3, background: "#888" } })
      .withExif({ IFD0: { Make: "Camera" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "12/1 58/1 0/1" } })
      .png()
      .toBuffer();
    expect((await sharp(comGps).metadata()).exif).toBeTruthy();
    const limpo = await limparArquivoRecebido(comGps);
    const meta = await sharp(limpo.conteudo).metadata();
    expect(limpo.tipo).toBe("image/jpeg");
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(2400);
  });
  it("PDF passa; o que nao e foto nem PDF e recusado, seja qual for o nome", async () => {
    expect((await limparArquivoRecebido(Buffer.from("%PDF-1.4\nx"))).tipo).toBe("application/pdf");
    await expect(limparArquivoRecebido(Buffer.from("<html><script>alert(1)</script></html>"))).rejects.toBeInstanceOf(ArquivoRecebidoRecusado);
    await expect(limparArquivoRecebido(Buffer.from("MZ\x90\x00executavel"))).rejects.toBeInstanceOf(ArquivoRecebidoRecusado);
    await expect(limparArquivoRecebido(Buffer.alloc(0))).rejects.toBeInstanceOf(ArquivoRecebidoRecusado);
  });
});

describe("o primeiro cadastro pelos documentos: as travas", () => {
  const base = { nomeDoPedido: "Maria Prado", clientes: [] as { id: string; nome: string; documento: string | null }[], hoje: new Date("2026-12-07T12:00:00Z") };
  it("o nome do pedido tem de caber no nome do documento", () => {
    expect(nomeCabeNoDocumento("Maria Prado", "MARIA HELENA DO PRADO")).toBe(true);
    expect(nomeCabeNoDocumento("Maria Prado", "MARIA HELENA SOUZA")).toBe(false);
    expect(nomeCabeNoDocumento("Maria", "MARIA HELENA DO PRADO")).toBe(false);
    expect(decidirCadastroDoPedido({ ...base, leitura: leitura({ nome: c("José Carlos Prado") }) }).acao).toBe("NADA");
  });
  it("sem nome lido com clareza, nada", () => {
    expect(decidirCadastroDoPedido({ ...base, leitura: leitura({}) }).acao).toBe("NADA");
    expect(decidirCadastroDoPedido({ ...base, leitura: leitura({ nome: c("Maria Helena do Prado", "BAIXA") }) }).acao).toBe("NADA");
  });
  it("pessoa nova: cria, com o nome como vai nas pecas", () => {
    expect(decidirCadastroDoPedido({ ...base, leitura: leitura({ nome: c("MARIA HELENA DO PRADO"), documento: c(CPF) }) })).toEqual({ acao: "CRIAR", nome: "Maria Helena do Prado" });
    expect(nomeDeCadastro("JOÃO  DA SILVA E SOUZA")).toBe("João da Silva e Souza");
  });
  it("CPF igual junta ao cadastro que existe", () => {
    const clientes = [{ id: "c1", nome: "Maria H. Prado", documento: "52998224725" }];
    expect(decidirCadastroDoPedido({ ...base, clientes, leitura: leitura({ nome: c("MARIA HELENA DO PRADO"), documento: c(CPF) }) })).toEqual({ acao: "COMPLETAR", clienteId: "c1" });
  });
  it("nome igual sem CPF para confirmar nao e decidido sozinho", () => {
    const semCpf = [{ id: "c2", nome: "Maria Helena do Prado", documento: null }];
    expect(decidirCadastroDoPedido({ ...base, clientes: semCpf, leitura: leitura({ nome: c("MARIA HELENA DO PRADO"), documento: c(CPF) }) }).acao).toBe("CONFERIR");
    const comOutroCpf = [{ id: "c3", nome: "Maria Helena do Prado", documento: "111.444.777-35" }];
    // CPF lido e diferente do homonimo: sao duas pessoas.
    expect(decidirCadastroDoPedido({ ...base, clientes: comOutroCpf, leitura: leitura({ nome: c("MARIA HELENA DO PRADO"), documento: c(CPF) }) }).acao).toBe("CRIAR");
    // Sem CPF lido, nao ha como saber.
    expect(decidirCadastroDoPedido({ ...base, clientes: comOutroCpf, leitura: leitura({ nome: c("MARIA HELENA DO PRADO") }) }).acao).toBe("CONFERIR");
  });
  it("empresa e menor de idade nao nascem sozinhos", () => {
    expect(decidirCadastroDoPedido({ ...base, nomeDoPedido: "Construtora Aurora", leitura: leitura({ nome: c("Construtora Aurora Ltda"), documento: c("11.222.333/0001-81") }) })).toEqual({ acao: "NADA", motivo: expect.stringContaining("empresa") });
    expect(decidirCadastroDoPedido({ ...base, leitura: leitura({ nome: c("Maria Helena do Prado"), nascimento: c("2012-05-01") }) })).toEqual({ acao: "NADA", motivo: expect.stringContaining("menor") });
    expect(decidirCadastroDoPedido({ ...base, leitura: leitura({ nome: c("Maria Helena do Prado"), nascimento: c("2008-12-06") }) }).acao).toBe("CRIAR");
  });
});

const d = process.env.DATABASE_URL ? describe : describe.skip;
d("o pedido, do link ao cadastro", () => {
  let esc = "";
  let outro = "";
  let usuario = "";
  const marca = Math.random().toString(36).slice(2);
  let jpeg: Buffer;
  const lido = (campos: Record<string, string>) => JSON.stringify({ campos: Object.fromEntries(Object.entries(campos).map(([k, valor]) => [k, { valor, confianca: "ALTA", origem: "RG ou CNH - 1.jpg" }])) });
  const novo = async (nome: string, clienteId?: string) => {
    const r = montarItens(itensDaAcao("OUTRA"));
    if ("erro" in r) throw new Error(r.erro);
    return criarPedido(esc, usuario, { nome, clienteId, telefone: "(71) 99999-0000", acao: "OUTRA", itens: r.itens });
  };

  beforeAll(async () => {
    process.env.RAIZ_ARQUIVOS = await mkdtemp(join(tmpdir(), "birdjud-pedido-"));
    jpeg = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#999" } }).jpeg().toBuffer();
    esc = (await prismaPlataforma().escritorio.create({ data: { slug: `ped-${marca}`, nome: "Banca do Pedido" } })).id;
    outro = (await prismaPlataforma().escritorio.create({ data: { slug: `ped2-${marca}`, nome: "Outra Banca" } })).id;
    await comEscritorio(esc, async (db) => {
      for (const modulo of ["NUVEM", "IA"]) await db.moduloContratado.create({ data: semEscritorio({ modulo, ativo: true, franquia: 100 }) });
      usuario = (await db.usuario.create({ data: semEscritorio({ nome: "Quem pede", email: `ped-${marca}@teste.br`, senhaHash: "x", papel: "ADMIN" }) })).id;
    });
  });
  afterAll(async () => {
    for (const id of [esc, outro]) await prismaPlataforma().escritorio.delete({ where: { id } }).catch(() => {});
    delete process.env.RAIZ_ARQUIVOS;
  });

  it("o token tem 32 bytes aleatorios, e o que nao tem a forma nem vai ao banco", async () => {
    const p = await novo("Maria Prado");
    expect(tokenTemForma(p.token)).toBe(true);
    expect(await pedidoDoToken("abc")).toBeNull();
    expect(await pedidoDoToken(`${p.token.slice(0, 42)}!`)).toBeNull();
    expect(await visaoPublica("x".repeat(43))).toBeNull();
    expect((await novo("Maria Prado")).token).not.toBe(p.token);
  });

  it("a visao publica nao traz nome de arquivo, contato nem nome completo", async () => {
    const p = await novo("Maria Helena do Prado");
    await receberArquivo(p.token, "identidade", jpeg);
    const v = JSON.stringify(await visaoPublica(p.token));
    expect(v).toContain('"primeiroNome":"Maria"');
    expect(v).not.toContain("Helena");
    expect(v).not.toContain("99999");
    expect(v).not.toContain(".jpg");
    expect(v).not.toContain(p.id);
  });

  it("recebe so o que e do pedido, respeita os tetos e guarda foto limpa", async () => {
    const p = await novo("Maria Prado");
    await expect(receberArquivo(p.token, "senha-do-banco", jpeg)).rejects.toThrow(/não faz parte/);
    await expect(receberArquivo(p.token, "identidade", Buffer.from("<html>"))).rejects.toBeInstanceOf(ArquivoRecebidoRecusado);
    for (let i = 0; i < MAXIMO_POR_ITEM; i += 1) await receberArquivo(p.token, "cpf", jpeg);
    await expect(receberArquivo(p.token, "cpf", jpeg)).rejects.toThrow(/já tem/);
    const guardados = await comEscritorio(esc, (db) => db.arquivo.findMany({ where: { pedidoId: p.id }, orderBy: { criadoEm: "asc" } }));
    expect(guardados).toHaveLength(MAXIMO_POR_ITEM);
    expect(guardados[0].nome).toBe("CPF - 1.jpg");
    expect(guardados[0].usuarioId).toBeNull();
    // O outro escritorio nao enxerga nada disto.
    expect(await comEscritorio(outro, (db) => db.arquivo.count())).toBe(0);
    expect(await comEscritorio(outro, (db) => db.pedidoDeDocumentos.count())).toBe(0);
  });

  it("apagar exige que o arquivo seja daquele pedido", async () => {
    const a = await novo("Ana Paula Souza");
    const b = await novo("Bruno Lima Costa");
    const doA = await receberArquivo(a.token, "identidade", jpeg);
    await expect(apagarDoPedido(b.token, doA.id)).rejects.toThrow(/não encontrado/);
    await apagarDoPedido(a.token, doA.id);
    expect(await comEscritorio(esc, (db) => db.arquivo.count({ where: { pedidoId: a.id } }))).toBe(0);
  });

  it("enviar tem dois passos, e sem o obrigatorio nao envia nem com ciente", async () => {
    const p = await novo("Carla Dias Rocha");
    await expect(concluirPedido(p.token, true)).rejects.toThrow(/Nenhum documento/);
    await receberArquivo(p.token, "identidade", jpeg);
    const semResidencia = await concluirPedido(p.token, true);
    expect(semResidencia).toEqual({ enviado: false, falta: { obrigatorios: [PESSOAIS[2].nome], outros: [PESSOAIS[1].nome] } });
    await receberArquivo(p.token, "residencia", jpeg);
    expect((await concluirPedido(p.token, false)).enviado).toBe(false);
    const feito = await concluirPedido(p.token, true);
    expect(feito.enviado).toBe(true);
    // Enviado: o link nao aceita mais nada.
    await expect(receberArquivo(p.token, "cpf", jpeg)).rejects.toMatchObject({ status: 410 });
    await expect(concluirPedido(p.token, true)).rejects.toBeInstanceOf(PedidoRecusado);
  });

  it("cancelado ou vencido, o link para de aceitar; o que chegou fica", async () => {
    const p = await novo("Davi Melo Pires");
    await receberArquivo(p.token, "identidade", jpeg);
    expect(await cancelarPedido(esc, p.id)).toBe(true);
    await expect(receberArquivo(p.token, "identidade", jpeg)).rejects.toMatchObject({ status: 410 });
    expect(await comEscritorio(esc, (db) => db.arquivo.count({ where: { pedidoId: p.id } }))).toBe(1);
    const v = await novo("Elisa Nunes Prado");
    await comEscritorio(esc, (db) => db.pedidoDeDocumentos.update({ where: { id: v.id }, data: { expiraEm: new Date(Date.now() - 1000) } }));
    expect((await visaoPublica(v.token))?.situacao).toBe("VENCIDO");
    await expect(receberArquivo(v.token, "identidade", jpeg)).rejects.toMatchObject({ status: 410 });
  });

  it("com a identidade, a IA cria o cadastro, marca o que leu e leva os arquivos para o cliente", async () => {
    const p = await novo("Fabio Reis");
    await receberArquivo(p.token, "identidade", jpeg);
    await receberArquivo(p.token, "residencia", jpeg);
    resposta = lido({ nome: "FABIO ANTUNES REIS", documento: CPF, rg: "11.222.333-4 SSP/BA", nascimento: "1980-03-15", telefone: "71988887777", logradouro: "Rua A", numero: "10", cidade: "Salvador", uf: "BA" });
    await cadastrarPeloPedido(esc, p.id);
    const depois = await comEscritorio(esc, (db) => db.pedidoDeDocumentos.findFirstOrThrow({ where: { id: p.id }, include: { cliente: true, arquivos: true } }));
    expect(depois.cadastro).toBe("FEITO");
    expect(depois.cliente?.nome).toBe("Fabio Antunes Reis");
    expect(depois.cliente?.documento).toBe(CPF);
    // O telefone e o que o ESCRITORIO informou no pedido, nunca o lido no papel.
    expect(depois.cliente?.telefone).toBe("(71) 99999-0000");
    expect(depois.cliente?.camposLidosPorIA).toEqual(expect.arrayContaining(["documento", "rg", "nascimento", "endereco"]));
    expect(depois.arquivos.every((a) => a.clienteId === depois.clienteId)).toBe(true);
    expect(await comEscritorio(esc, (db) => db.codigoDeAtendimento.count({ where: { clienteId: depois.clienteId! } }))).toBe(1);
    // Rodar de novo nao cria outro.
    await cadastrarPeloPedido(esc, p.id);
    expect(await comEscritorio(esc, (db) => db.cliente.count({ where: { nome: "Fabio Antunes Reis" } }))).toBe(1);
  });

  it("documento de outra pessoa nao cadastra ninguem", async () => {
    const p = await novo("Gilda Moura");
    await receberArquivo(p.token, "identidade", jpeg);
    resposta = lido({ nome: "HELIO SANTANA CRUZ", documento: "111.444.777-35" });
    await cadastrarPeloPedido(esc, p.id);
    const depois = await comEscritorio(esc, (db) => db.pedidoDeDocumentos.findFirstOrThrow({ where: { id: p.id } }));
    expect(depois.cadastro).toBe("NAO_FEITO");
    expect(depois.clienteId).toBeNull();
    expect(await comEscritorio(esc, (db) => db.cliente.count({ where: { nome: { contains: "Helio" } } }))).toBe(0);
  });

  it("nome igual a um cadastro sem CPF vai para conferencia, e um clique resolve", async () => {
    const existente = await comEscritorio(esc, (db) => db.cliente.create({ data: semEscritorio({ nome: "Ivone Castro Lima" }) }));
    const p = await novo("Ivone Lima");
    await receberArquivo(p.token, "identidade", jpeg);
    resposta = lido({ nome: "IVONE CASTRO LIMA", documento: "935.411.347-80", rg: "55 SSP/BA" });
    await cadastrarPeloPedido(esc, p.id);
    expect((await comEscritorio(esc, (db) => db.pedidoDeDocumentos.findFirstOrThrow({ where: { id: p.id } }))).cadastro).toBe("CONFERIR");
    expect(await comEscritorio(esc, (db) => db.cliente.count({ where: { nome: { contains: "Ivone" } } }))).toBe(1);
    expect(await resolverConferencia(esc, p.id, true)).toBe(true);
    const c2 = await comEscritorio(esc, (db) => db.cliente.findFirstOrThrow({ where: { id: existente.id } }));
    expect(c2.documento).toBe("935.411.347-80");
    expect(await resolverConferencia(esc, p.id, true)).toBe(false);
    expect(await comEscritorio(esc, (db) => db.cliente.count({ where: { nome: { contains: "Ivone" } } }))).toBe(1);
  });

  it("pedido de cliente cadastrado so completa, e so se o documento for dele", async () => {
    const cliente = await comEscritorio(esc, (db) => db.cliente.create({ data: semEscritorio({ nome: "Joana Braga Teles", profissao: "médica" }) }));
    const p = await novo("ignorado", cliente.id);
    expect(p.nome).toBe("Joana Braga Teles");
    await receberArquivo(p.token, "identidade", jpeg);
    const arq = await comEscritorio(esc, (db) => db.arquivo.findFirstOrThrow({ where: { pedidoId: p.id } }));
    expect(arq.clienteId).toBe(cliente.id);
    resposta = lido({ nome: "JOANA BRAGA TELES", rg: "77 SSP/BA", profissao: "advogada" });
    await cadastrarPeloPedido(esc, p.id);
    const c2 = await comEscritorio(esc, (db) => db.cliente.findFirstOrThrow({ where: { id: cliente.id } }));
    expect(c2.rg).toBe("77 SSP/BA");
    expect(c2.profissao).toBe("médica");
  });
});
