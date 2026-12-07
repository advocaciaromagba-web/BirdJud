import { acharCompromissoIgual } from "@/lib/duplicidade-do-escritorio";
import { linkParaGravar } from "@/lib/link-da-sala";
import { avisarMudancaNaAgenda } from "@/lib/netlead";
import { NextResponse } from "next/server";
import { z } from "zod";
import { comEscritorio, semEscritorio } from "@/lib/prisma";
import { exigirSessao } from "@/lib/sessao";
import { faltaParaGravar } from "@/lib/compromissos";
import { TIPOS_DA_AGENDA, recusaDaAgenda } from "@/lib/natureza";
import { formatarDocumento } from "@/lib/documentos";
import { tratarErro } from "@/lib/respostas";
import { avisarAgendamento, avisarDesignacao } from "@/lib/avisos";
import { enfileirar } from "@/lib/fila";

const novoCompromisso = z.object({
  titulo: z.string().min(2).max(200),
  // So o que e de estar presente: tarefa e prazo moram em Tarefas.
  tipo: z.enum(TIPOS_DA_AGENDA, {
    errorMap: () => ({ message: "Na agenda vai audiência, perícia ou atendimento. Tarefa e prazo vão em Tarefas." }),
  }).default("COMPROMISSO"),
  inicio: z.string().datetime({ offset: true }).or(z.string().min(10)),
  local: z.string().max(200).optional(),
  link: z.string().max(500).optional(),
  processoId: z.string().optional(),
  clienteId: z.string().optional(),
  // Cliente novo cadastrado na propria tela: a reuniao costuma ser o primeiro
  // contato, e obrigar a sair para cadastrar antes e o jeito certo de a
  // pessoa nao cadastrar.
  clienteNovo: z
    .object({
      nome: z.string().min(2).max(120),
      documento: z.string().max(20).optional(),
      email: z.string().email().max(200).optional().or(z.literal("")),
      telefone: z.string().max(30).optional(),
    })
    .optional(),
  observacoes: z.string().max(2000).optional(),
  /** Quem no escritorio fica com isto. Vazio = e de todos, como sempre foi. */
  responsavelId: z.string().min(1).optional().or(z.literal("")),
  /** A pessoa viu o aviso de que ja existe um igual e quer criar assim mesmo. */
  mesmoAssim: z.boolean().optional(),
});

export async function GET() {
  try {
    const { escritorioId } = await exigirSessao();
    const compromissos = await comEscritorio(escritorioId, (db) =>
      db.compromisso.findMany({
        where: { inicio: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
        orderBy: { inicio: "asc" },
        take: 200,
        include: { cliente: { select: { id: true, nome: true } } },
      }),
    );
    return NextResponse.json({ compromissos });
  } catch (erro) {
    return tratarErro(erro);
  }
}

export async function POST(req: Request) {
  try {
    const { escritorioId, usuarioId } = await exigirSessao();
    const corpo = novoCompromisso.safeParse(await req.json());
    if (!corpo.success) {
      return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 });
    }

    const inicio = new Date(corpo.data.inicio);
    if (Number.isNaN(inicio.getTime())) {
      return NextResponse.json({ erro: "Data inválida." }, { status: 400 });
    }

    // Agenda e de estar presente; peca e prazo vao em Tarefas (natureza.ts).
    const recusa = recusaDaAgenda(corpo.data.tipo, corpo.data.titulo);
    if (recusa) return NextResponse.json({ erro: recusa }, { status: 400 });
    const falta = faltaParaGravar(corpo.data);
    if (falta) return NextResponse.json({ erro: falta }, { status: 400 });

    const { clienteNovo, responsavelId, mesmoAssim, ...brutos } = corpo.data;
    // O link da sala e colado a mao: grava ja limpo (link-da-sala.ts).
    const campos = { ...brutos, ...(brutos.link !== undefined ? { link: linkParaGravar(brutos.link) } : {}) };

    // Antes de gravar (e de cadastrar cliente novo): ja esta na agenda?
    if (!mesmoAssim) {
      const igual = await acharCompromissoIgual(escritorioId, {
        titulo: campos.titulo,
        tipo: campos.tipo,
        inicio,
        processoId: campos.processoId || null,
        clienteId: campos.clienteId || null,
      });
      if (igual) return NextResponse.json(igual.corpo(), { status: igual.status });
    }

    const resultado = await comEscritorio(escritorioId, async (db) => {
      if (campos.processoId) {
        const processo = await db.processo.findFirst({
          where: { id: campos.processoId },
        });
        if (!processo) return { erro: "Processo não encontrado." };
      }
      if (campos.clienteId) {
        const cliente = await db.cliente.findFirst({
          where: { id: campos.clienteId },
        });
        if (!cliente) return { erro: "Cliente não encontrado." };
      }
      if (responsavelId) {
        // Usuario de outro escritorio nao vira responsavel: a extensao ja
        // filtra, mas o aviso iria para alguem de fora.
        const pessoa = await db.usuario.findFirst({
          where: { id: responsavelId, ativo: true },
        });
        if (!pessoa) return { erro: "Responsável não encontrado." };
      }

      let clienteId = campos.clienteId;
      if (clienteNovo) {
        const criado = await db.cliente.create({
          data: semEscritorio({
            nome: clienteNovo.nome,
            documento: clienteNovo.documento
              ? formatarDocumento(clienteNovo.documento)
              : null,
            email: clienteNovo.email || null,
            telefone: clienteNovo.telefone || null,
          }),
        });
        clienteId = criado.id;
      }

      const compromisso = await db.compromisso.create({
        data: semEscritorio({
          ...campos,
          clienteId,
          inicio,
          responsavelId: responsavelId || null,
        }),
        include: { cliente: { select: { id: true, nome: true } } },
      });
      return { compromisso };
    });

    if ("erro" in resultado) {
      return NextResponse.json({ erro: resultado.erro }, { status: 400 });
    }

    // Os avisos DO MOMENTO: quem ficou com a tarefa, e quem vai comparecer.
    // Gravados aqui e entregues pelo trabalhador em segundos — e por isso o
    // LEMBRAR vai para a fila logo atras. Falha em avisar nao desfaz o
    // compromisso: ele esta gravado, e o aviso pendente sai na proxima rodada.
    try {
      const avisos =
        (await avisarDesignacao(escritorioId, resultado.compromisso.id, usuarioId)) +
        (await avisarAgendamento(escritorioId, resultado.compromisso.id, usuarioId));
      if (avisos > 0) await enfileirar("LEMBRAR", escritorioId);
    } catch (falha) {
      console.log(
        `compromisso ${resultado.compromisso.id}: aviso não gerado ${
          falha instanceof Error ? falha.message : ""
        }`.slice(0, 300),
      );
    }

    await avisarMudancaNaAgenda(escritorioId, [resultado.compromisso.responsavelId]);
    return NextResponse.json(resultado, { status: 201 });
  } catch (erro) {
    return tratarErro(erro);
  }
}
