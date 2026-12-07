// A conferencia de duplicidade contra o banco. A regra mora em
// duplicidade.ts; aqui e a busca das candidatas e o texto que a tela mostra.
// Chamada por TODO caminho em que uma pessoa cria tarefa ou compromisso
// (telas, leitura de documento, sugestao da publicacao).
import { comEscritorio } from "./prisma";
import {
  limitesDoDia,
  mesmaTarefa,
  relacaoEntreCompromissos,
  type CompromissoComparavel,
  type TarefaComparavel,
} from "./duplicidade";

const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });

export type Duplicada = {
  especie: "TAREFA" | "COMPROMISSO";
  /** MESMO: ja existe. OUTRA_DATA: a mesma audiencia ou pericia, em outro dia. */
  relacao: "MESMO" | "OUTRA_DATA";
  id: string;
  titulo: string;
  /** Para a tela dizer com o que a publicacao ficou ligada. */
  descricao: string;
};

/** Ja existe: a rota responde 409 com isto, e a tela pergunta antes de insistir. */
export class JaExiste extends Error {
  readonly status = 409;
  constructor(readonly duplicada: Duplicada, mensagem: string) {
    super(mensagem);
    this.name = "JaExiste";
  }
  /** O corpo da resposta 409, igual em todas as rotas. */
  corpo() {
    return { erro: this.message, duplicada: this.duplicada };
  }
}

export async function acharTarefaIgual(escritorioId: string, nova: TarefaComparavel): Promise<JaExiste | null> {
  const { inicio, fim } = limitesDoDia(nova.vencimento);
  const candidatas = await comEscritorio(escritorioId, (db) =>
    db.tarefa.findMany({
      // Meta da equipe nao e providencia de processo: nao entra na comparacao.
      where: { situacao: { not: "CONCLUIDA" }, meta: false, vencimento: { gte: inicio, lt: fim } },
      select: { id: true, titulo: true, vencimento: true, processoId: true, numeroProcesso: true, responsavelId: true, responsavel: { select: { nome: true } } },
      take: 300,
    }),
  );
  const igual = candidatas.find((c) => mesmaTarefa(nova, c));
  if (!igual) return null;
  const descricao = `"${igual.titulo}", com entrega em ${dia.format(igual.vencimento)}, com ${igual.responsavel.nome}`;
  return new JaExiste(
    { especie: "TAREFA", relacao: "MESMO", id: igual.id, titulo: igual.titulo, descricao },
    `Já existe esta tarefa: ${descricao}.`,
  );
}

const ROTULO: Record<string, string> = { AUDIENCIA: "audiência", PERICIA: "perícia", COMPROMISSO: "compromisso" };

export async function acharCompromissoIgual(escritorioId: string, novo: CompromissoComparavel): Promise<JaExiste | null> {
  const { inicio, fim } = limitesDoDia(novo.inicio);
  const candidatos = await comEscritorio(escritorioId, (db) =>
    db.compromisso.findMany({
      where: novo.processoId
        ? { processoId: novo.processoId, tipo: novo.tipo, concluido: false }
        : { processoId: null, tipo: novo.tipo, inicio: { gte: inicio, lt: fim } },
      select: { id: true, titulo: true, tipo: true, inicio: true, processoId: true, clienteId: true },
      orderBy: { inicio: "asc" },
      take: 100,
    }),
  );
  // O mesmo dia ganha da "outra data": se a audiencia ja esta na agenda neste
  // dia, e ela que importa, nao a anterior do mesmo processo.
  for (const relacao of ["MESMO", "OUTRA_DATA"] as const) {
    const achado = candidatos.find((c) => relacaoEntreCompromissos(novo, c) === relacao);
    if (!achado) continue;
    const oQue = ROTULO[achado.tipo] ?? "compromisso";
    const descricao = `"${achado.titulo}", em ${quando.format(achado.inicio)}`;
    return new JaExiste(
      { especie: "COMPROMISSO", relacao, id: achado.id, titulo: achado.titulo, descricao },
      relacao === "MESMO"
        ? `Já está na agenda: ${descricao}.`
        : `Este processo já tem ${oQue} na agenda em outra data: ${descricao}. Se foi remarcada, altere a data daquela na Agenda em vez de criar outra.`,
    );
  }
  return null;
}
