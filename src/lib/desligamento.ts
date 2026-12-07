// Quando alguem da equipe e desativado, o trabalho em aberto dessa pessoa
// PASSA para outra (07/12/2026, a partir do sistema da Advocacia Roma).
//
// La, as tarefas e os compromissos de quem saiu sao excluidos. Aqui nao:
// este sistema serve escritorios de terceiros, e prazo excluido por um clique
// em "desativar" e prazo perdido. O que estava com a pessoa continua
// existindo, com outro responsavel — quem desativou, ou quem ele escolher —,
// que redistribui depois em Tarefas e na Agenda.
//
// O que NAO muda de mao: tarefa concluida (e historico de quem fez) e
// compromisso que ja passou.
import { comEscritorio } from "./prisma";
import { limitesDoDia } from "./duplicidade";

export type TrabalhoEmAberto = { tarefas: number; compromissos: number };

function ondeDaPessoa(usuarioId: string, agora: Date) {
  return {
    tarefas: { responsavelId: usuarioId, situacao: { not: "CONCLUIDA" } },
    // De hoje em diante: a audiencia desta tarde ainda precisa de alguem.
    compromissos: { responsavelId: usuarioId, concluido: false, inicio: { gte: limitesDoDia(agora).inicio } },
  };
}

/** Quanto trabalho em aberto esta com a pessoa: e o que a tela mostra antes de desativar. */
export async function trabalhoEmAberto(escritorioId: string, usuarioId: string, agora = new Date()): Promise<TrabalhoEmAberto> {
  const onde = ondeDaPessoa(usuarioId, agora);
  return comEscritorio(escritorioId, async (db) => ({
    tarefas: await db.tarefa.count({ where: onde.tarefas }),
    compromissos: await db.compromisso.count({ where: onde.compromissos }),
  }));
}

/**
 * Passa o trabalho em aberto de uma pessoa para outra, numa transacao so. Os
 * lembretes que ainda iam sair para quem foi desativado sao cancelados: a
 * rotina de lembretes gera os de quem assumiu na proxima rodada.
 */
export async function passarTrabalho(escritorioId: string, deId: string, paraId: string, agora = new Date()): Promise<TrabalhoEmAberto> {
  const onde = ondeDaPessoa(deId, agora);
  return comEscritorio(escritorioId, async (db) => {
    const tarefas = await db.tarefa.updateMany({ where: onde.tarefas, data: { responsavelId: paraId } });
    const compromissos = await db.compromisso.updateMany({ where: onde.compromissos, data: { responsavelId: paraId } });
    await db.aviso.updateMany({
      where: { usuarioId: deId, estado: "PENDENTE" },
      data: { estado: "CANCELADO", erro: "Cancelado: a pessoa foi desativada e o trabalho passou para outra." },
    });
    return { tarefas: tarefas.count, compromissos: compromissos.count };
  });
}
