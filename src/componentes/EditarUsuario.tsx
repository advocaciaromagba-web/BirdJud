"use client";

import { OPCOES_DE_PAPEL } from "@/lib/papeis";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Pessoa = {
  id: string;
  nome: string;
  email: string;
  papel: string;
  oab: string | null;
  telefone: string | null;
  ativo: boolean;
  recebeWhatsapp?: boolean;
  recebeResumo?: boolean;
  recebeLembretes?: boolean;
  cpf?: string | null;
  rg?: string | null;
  nacionalidade?: string | null;
  estadoCivil?: string | null;
  /** Tarefas e compromissos em aberto com a pessoa: e o que muda de mao ao desativar. */
  emAberto?: { tarefas: number; compromissos: number };
};

const PAPEIS = OPCOES_DE_PAPEL;

/**
 * Edita uma pessoa da equipe, ali mesmo na lista. Senha e segundo fator
 * ficam de fora: são da própria pessoa. As regras (ninguém se desativa, o
 * último administrador fica, vaga da faixa) são do servidor; aqui só se
 * mostra o que ele respondeu.
 */
export function EditarUsuario({
  pessoa,
  ehVoce,
  equipe = [],
  voceId = "",
}: {
  pessoa: Pessoa;
  ehVoce: boolean;
  /** Quem pode assumir o trabalho de quem for desativado: as pessoas ativas. */
  equipe?: { id: string; nome: string }[];
  voceId?: string;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro: boolean } | null>(null);
  const [desativando, setDesativando] = useState(false);
  const [passarPara, setPassarPara] = useState(voceId);
  const [dados, setDados] = useState({
    nome: pessoa.nome,
    email: pessoa.email,
    papel: pessoa.papel,
    oab: pessoa.oab ?? "",
    telefone: pessoa.telefone ?? "",
    recebeWhatsapp: pessoa.recebeWhatsapp ?? false,
    recebeResumo: pessoa.recebeResumo ?? true,
    recebeLembretes: pessoa.recebeLembretes ?? true,
    cpf: pessoa.cpf ?? "",
    rg: pessoa.rg ?? "",
    nacionalidade: pessoa.nacionalidade ?? "",
    estadoCivil: pessoa.estadoCivil ?? "",
  });

  async function enviar(corpo: Record<string, unknown>) {
    setOcupado(true);
    setRecado(null);
    const r = await fetch(`/api/usuarios/${pessoa.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    const json = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) {
      setRecado({ texto: json.erro ?? "Não foi possível salvar.", erro: true });
      return false;
    }
    router.refresh();
    return (json.usuario ?? true) as { passou?: { tarefas: number; compromissos: number; para: string } | null } | true;
  }

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ok = await enviar({
      nome: dados.nome,
      email: dados.email,
      papel: dados.papel,
      oab: dados.oab || null,
      telefone: dados.telefone || null,
      recebeWhatsapp: dados.recebeWhatsapp,
      recebeResumo: dados.recebeResumo,
      recebeLembretes: dados.recebeLembretes,
      cpf: dados.cpf || null,
      rg: dados.rg || null,
      nacionalidade: dados.nacionalidade || null,
      estadoCivil: dados.estadoCivil || null,
    });
    if (ok) {
      setRecado({ texto: "Dados salvos.", erro: false });
      setAberto(false);
    }
  }

  const emAberto = pessoa.emAberto ?? { tarefas: 0, compromissos: 0 };
  const temTrabalho = emAberto.tarefas + emAberto.compromissos > 0;
  const outros = equipe.filter((p) => p.id !== pessoa.id);

  async function reativar() {
    const ok = await enviar({ ativo: true });
    if (ok) setRecado({ texto: "Pessoa reativada.", erro: false });
  }

  async function desativar() {
    const r = await enviar({ ativo: false, passarPara: passarPara || null });
    if (!r) return;
    setDesativando(false);
    const passou = r === true ? null : r.passou;
    setRecado({
      texto:
        passou && passou.tarefas + passou.compromissos > 0
          ? `Pessoa desativada. ${passou.tarefas} tarefa(s) e ${passou.compromissos} compromisso(s) em aberto passaram para ${passou.para}.`
          : "Pessoa desativada. Não havia tarefa nem compromisso em aberto com ela.",
      erro: false,
    });
  }

  return (
    <div className="mt-2 text-sm">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="botao-discreto" onClick={() => setAberto((v) => !v)}>
          {aberto ? "Fechar" : "Editar"}
        </button>
        {ehVoce ? null : (
          <button type="button" className="botao-discreto" onClick={() => (pessoa.ativo ? setDesativando((v) => !v) : reativar())} disabled={ocupado}>
            {pessoa.ativo ? "Desativar" : "Reativar"}
          </button>
        )}
      </div>
      {desativando ? (
        <div className="cartao-aperto mt-2 grid gap-2" role="group" aria-label={`Desativar ${pessoa.nome}`}>
          <p className="esquerda">
            <strong>Desativar {pessoa.nome}?</strong> A pessoa perde o acesso na hora e libera a vaga da faixa. Dá para reativar depois.
          </p>
          <p className="esquerda text-slate-700">
            {temTrabalho
              ? `Ela tem ${emAberto.tarefas} tarefa(s) e ${emAberto.compromissos} compromisso(s) em aberto. Nada é excluído: tudo passa para quem você escolher, que redistribui depois em Tarefas e na Agenda.`
              : "Ela não tem tarefa nem compromisso em aberto."}
          </p>
          {temTrabalho ? (
            <label className="grid gap-1 sm:max-w-sm">
              Quem assume
              <select value={passarPara} onChange={(e) => setPassarPara(e.target.value)} className="rounded border border-slate-300 px-3 py-2">
                {outros.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                    {p.id === voceId ? " (você)" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="botao-principal" onClick={desativar} disabled={ocupado}>
              {ocupado ? "Desativando…" : "Desativar"}
            </button>
            <button type="button" className="botao-discreto" onClick={() => setDesativando(false)} disabled={ocupado}>
              Cancelar
            </button>
          </div>
        </div>
      ) : null}
      {aberto ? (
        <form onSubmit={salvar} className="cartao-aperto mt-2 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            Nome
            <input value={dados.nome} onChange={(e) => setDados({ ...dados, nome: e.target.value })} required minLength={2} className="rounded border border-slate-300 px-3 py-2" />
          </label>
          <label className="grid gap-1">
            E-mail
            <input type="email" value={dados.email} onChange={(e) => setDados({ ...dados, email: e.target.value })} required className="rounded border border-slate-300 px-3 py-2" />
          </label>
          <label className="grid gap-1">
            Papel
            <select value={dados.papel} onChange={(e) => setDados({ ...dados, papel: e.target.value })} disabled={ehVoce} className="rounded border border-slate-300 px-3 py-2">
              {PAPEIS.map((p) => (
                <option key={p.valor} value={p.valor}>{p.rotulo}</option>
              ))}
            </select>
            {ehVoce ? <span className="text-xs text-slate-500">Seu próprio papel só outro administrador muda.</span> : null}
          </label>
          <label className="grid gap-1">
            OAB (advogados)
            <input value={dados.oab} onChange={(e) => setDados({ ...dados, oab: e.target.value })} placeholder="123456/SP" className="rounded border border-slate-300 px-3 py-2" />
          </label>
          <label className="grid gap-1">
            Telefone (WhatsApp)
            <input value={dados.telefone} onChange={(e) => setDados({ ...dados, telefone: e.target.value })} placeholder="(16) 99999-8888" className="rounded border border-slate-300 px-3 py-2" />
          </label>
          <fieldset className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="mb-1 font-medium">Qualificação do advogado (vai na procuração, no contrato e na procuração do INSS)</legend>
            <label className="grid gap-1">
              CPF
              <input value={dados.cpf} onChange={(e) => setDados({ ...dados, cpf: e.target.value })} inputMode="numeric" placeholder="000.000.000-00" className="rounded border border-slate-300 px-3 py-2" />
            </label>
            <label className="grid gap-1">
              RG
              <input value={dados.rg} onChange={(e) => setDados({ ...dados, rg: e.target.value })} placeholder="00.000.000-0 SSP/UF" className="rounded border border-slate-300 px-3 py-2" />
            </label>
            <label className="grid gap-1">
              Nacionalidade
              <input value={dados.nacionalidade} onChange={(e) => setDados({ ...dados, nacionalidade: e.target.value })} placeholder="brasileira" className="rounded border border-slate-300 px-3 py-2" />
            </label>
            <label className="grid gap-1">
              Estado civil
              <input value={dados.estadoCivil} onChange={(e) => setDados({ ...dados, estadoCivil: e.target.value })} placeholder="casada" className="rounded border border-slate-300 px-3 py-2" />
            </label>
          </fieldset>
          <fieldset className="grid gap-1 sm:col-span-2">
            <legend className="mb-1 font-medium">Avisos que esta pessoa recebe</legend>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={dados.recebeResumo} onChange={(e) => setDados({ ...dados, recebeResumo: e.target.checked })} />
              Resumo do dia por e-mail
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={dados.recebeLembretes} onChange={(e) => setDados({ ...dados, recebeLembretes: e.target.checked })} />
              Lembretes de compromissos e tarefas
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={dados.recebeWhatsapp && Boolean(dados.telefone)}
                disabled={!dados.telefone}
                onChange={(e) => setDados({ ...dados, recebeWhatsapp: e.target.checked })}
              />
              Avisos também pelo WhatsApp{dados.telefone ? "" : " (precisa de telefone)"}
            </label>
          </fieldset>
          <div className="flex items-end gap-2">
            <button type="submit" className="botao-principal" disabled={ocupado}>
              {ocupado ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      ) : null}
      {recado ? <p className={`mt-2 ${recado.erro ? "text-red-700" : "text-green-700"}`}>{recado.texto}</p> : null}
    </div>
  );
}
