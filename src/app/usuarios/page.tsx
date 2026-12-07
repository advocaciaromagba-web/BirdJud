import { comEscritorio } from "@/lib/prisma";
import { exigirAdmin, SemSessao } from "@/lib/sessao";
import { SemPermissao } from "@/lib/papeis";
import { redirect } from "next/navigation";
import { modulosAtivos } from "@/lib/modulos";
import { usoDaFaixa } from "@/lib/faixas";
import { Estrutura } from "@/componentes/Estrutura";
import { AreasDoUsuario } from "@/componentes/AreasDoUsuario";
import { areasDistribuiveis } from "@/lib/areas";
import { acessoDeTodos } from "@/lib/areas-do-escritorio";
import { temRemetenteDaPlataforma } from "@/lib/email-plataforma";
import { FormularioCriar } from "@/componentes/FormularioCriar";
import { EditarUsuario } from "@/componentes/EditarUsuario";
import { trabalhoEmAberto } from "@/lib/desligamento";
import { OPCOES_DE_PAPEL, rotuloDoPapel } from "@/lib/papeis";

const PAPEIS = OPCOES_DE_PAPEL;

export default async function PaginaUsuarios() {
  // Com remetente configurado, o caminho normal e o convite por e-mail.
  const temConvite = temRemetenteDaPlataforma();
  let contexto;
  try {
    contexto = await exigirAdmin();
  } catch (erro) {
    if (erro instanceof SemSessao) redirect("/login");
    if (erro instanceof SemPermissao) {
      return (
        <main className="mx-auto max-w-2xl p-10">
          <h1 className="text-2xl font-bold">Área restrita</h1>
          <p className="mt-3 text-slate-600">
            Só administradores do escritório cadastram usuários.
          </p>
        </main>
      );
    }
    throw erro;
  }

  const modulos = await modulosAtivos(contexto.escritorioId);
  const uso = await usoDaFaixa(contexto.escritorioId);
  const acessos = await acessoDeTodos(contexto.escritorioId);
  const distribuiveis = areasDistribuiveis(modulos);
  const usuarios = await comEscritorio(contexto.escritorioId, (db) =>
    db.usuario.findMany({
      orderBy: { nome: "asc" },
      select: {
        id: true,
        nome: true,
        email: true,
        papel: true,
        oab: true,
        telefone: true,
        ativo: true,
        doisFatores: true,
        ultimoAcesso: true,
        recebeWhatsapp: true,
        recebeResumo: true,
        recebeLembretes: true,
        cpf: true,
        rg: true,
        nacionalidade: true,
        estadoCivil: true,
      },
    }),
  );
  // O que muda de mao se a pessoa for desativada: a tela diz antes do clique.
  const emAberto = new Map(
    await Promise.all(usuarios.filter((u) => u.ativo).map(async (u) => [u.id, await trabalhoEmAberto(contexto.escritorioId, u.id)] as const)),
  );
  const ativos = usuarios.filter((u) => u.ativo).map((u) => ({ id: u.id, nome: u.nome }));

  return (
    <Estrutura
      nomeEscritorio={contexto.marca.nome}
      logoUrl={contexto.marca.logoUrl}
      papel={contexto.papel}
      nomeUsuario={contexto.nomeUsuario}
      acesso={contexto.acesso}
      modulos={modulos}
      titulo="Usuários"
    >
      <p className="chamada esquerda">
        {temConvite
          ? "O usuário novo recebe um convite por e-mail e escolhe a própria senha. Ninguém precisa passar senha por WhatsApp nem no papel."
          : "Sem remetente de e-mail configurado na plataforma, defina uma senha provisória aqui e passe para a pessoa; ela troca em Minha conta."}
      </p>

      {/* A faixa limita pessoas; quem esta inativo nao ocupa lugar. */}
      <div className="cartao-aperto mt-4 text-sm">
        <p className="font-semibold">Faixa {uso.rotulo}</p>
        <p className="mt-1 text-slate-600">
          Advogados: {uso.advogados.usados} de {uso.advogados.limite} · Apoio:{" "}
          {uso.apoio.usados} de {uso.apoio.limite}
        </p>
      </div>

      <FormularioCriar
        rota="/api/usuarios"
        campos={[
          { nome: "nome", rotulo: "Nome", obrigatorio: true },
          { nome: "email", rotulo: "E-mail", tipo: "email", obrigatorio: true },
          {
            nome: "senha",
            rotulo: temConvite
              ? "Senha provisória (opcional)"
              : "Senha provisória (mínimo 10 caracteres)",
            tipo: "password",
            obrigatorio: !temConvite,
            ajuda: temConvite
              ? "Deixe em branco para o sistema enviar um convite por e-mail."
              : "Mínimo de 10 caracteres.",
          },
          {
            nome: "papel",
            rotulo: "Papel",
            tipo: "select",
            opcoes: PAPEIS,
            obrigatorio: true,
          },
          { nome: "oab", rotulo: "OAB (advogados)" },
        ]}
        textoBotao="Cadastrar"
      />

      <p className="mt-6 text-sm">
        <a href="/api/exportacao" className="text-marca underline">
          Baixar todos os dados do escritório (JSON)
        </a>
        <span className="block text-xs text-slate-500">
          Inclui clientes, processos, agenda, financeiro e faturas. Não inclui
          senhas nem credenciais de integração.
        </span>
      </p>

      <ul className="lista mt-6">
        {usuarios.map((usuario) => (
          <li key={usuario.id} className="py-3">
            <p className="font-semibold">
              {usuario.nome}{" "}
              {usuario.id === contexto.usuarioId ? (
                <span className="text-xs text-slate-500">(você)</span>
              ) : null}
            </p>
            <p className="text-sm text-slate-500">
              {usuario.email} · {rotuloDoPapel(usuario.papel)}
              {!usuario.recebeResumo && !usuario.recebeLembretes ? (
                <span className="text-red-700"> · não recebe avisos</span>
              ) : null}
              {usuario.oab ? ` · OAB ${usuario.oab}` : ""}
              {usuario.doisFatores ? " · 2FA ativo" : ""}
              {usuario.ativo ? "" : " · inativo"}
            </p>
            {contexto.papel === "ADMIN" ? (
              <EditarUsuario
                pessoa={{ ...usuario, emAberto: emAberto.get(usuario.id) }}
                ehVoce={usuario.id === contexto.usuarioId}
                equipe={ativos}
                voceId={contexto.usuarioId}
              />
            ) : null}
            {contexto.papel === "ADMIN" ? (
              <AreasDoUsuario
                usuarioId={usuario.id}
                nome={usuario.nome}
                ehAdmin={usuario.papel === "ADMIN"}
                ehVoce={usuario.id === contexto.usuarioId}
                areas={distribuiveis.map((a) => ({
                  chave: a.chave,
                  nome: a.nome,
                  permitido: acessos.get(usuario.id)?.[a.chave] === true,
                }))}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Estrutura>
  );
}
