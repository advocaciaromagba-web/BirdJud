import Link from "next/link";
import { MarcaBirdJud } from "./MarcaBirdJud";
import { WHATSAPP_DA_PLATAFORMA_EM_TEXTO, enderecoDoWhatsapp } from "./BotaoWhatsapp";

const COLUNAS: { titulo: string; itens: { href: string; rotulo: string }[] }[] = [
  {
    titulo: "Produto",
    itens: [
      { href: "/#recursos", rotulo: "Recursos" },
      { href: "/conheca", rotulo: "Conheça o sistema" },
      { href: "/planos", rotulo: "Planos" },
      { href: "/manual", rotulo: "Manual de uso" },
    ],
  },
  {
    titulo: "Acesso",
    itens: [
      { href: "/cadastro", rotulo: "Testar grátis" },
      { href: "/entrar", rotulo: "Entrar no meu escritório" },
      { href: "/#quem-somos", rotulo: "Quem somos" },
      { href: "/#contato", rotulo: "Contato" },
    ],
  },
  {
    titulo: "Jurídico",
    itens: [
      { href: "/juridico/TERMOS-DE-USO", rotulo: "Termos de uso" },
      { href: "/juridico/CONTRATO-SAAS", rotulo: "Contrato" },
      { href: "/juridico/ACORDO-LGPD", rotulo: "Acordo de LGPD" },
    ],
  },
];

/**
 * O rodape das paginas publicas, um so para todas.
 *
 * Antes so a capa tinha rodape; planos, cadastro e entrar terminavam no ar, e
 * cada pagina parecia de um site diferente. Os dados da empresa (razao social,
 * CNPJ, endereco, canal de reclamacao) ficam aqui porque a lei pede que
 * estejam a vista em toda pagina de venda.
 */
export function RodapePublico() {
  return (
    <footer className="faixa-escura sitio mt-auto">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.3fr_2fr]">
        <div>
          <MarcaBirdJud fundo="escuro" largura={104} comLink={false} />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-400">
            Gestão jurídica com inteligência artificial, feita por advogados que entendem a dor dos advogados.
          </p>
        </div>

        <nav aria-label="Rodapé" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {COLUNAS.map((coluna) => (
            <div key={coluna.titulo}>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] destaque">{coluna.titulo}</p>
              <ul className="mt-4 grid gap-2.5 text-sm">
                {coluna.itens.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="text-slate-300 transition hover:text-white">
                      {item.rotulo}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="border-t border-white/10">
        <address className="mx-auto grid max-w-6xl gap-2 px-4 py-6 text-xs not-italic leading-relaxed text-slate-400 sm:px-6 lg:grid-cols-[1fr_auto] lg:items-center">
          <span>
            Blackbird Soluções Estratégicas Ltda. <span className="destaque">·</span> CNPJ 30.044.017/0001-01{" "}
            <span className="destaque">·</span> R. Rui Barbosa, 1249, Jardim Progresso, Guariba/SP, CEP 14842-042
            <br />
            Contato, reclamações e devoluções pelo WhatsApp ou pelo e-mail.
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 lg:justify-end">
            <a href="mailto:contato@blackbirdsolucoes.com.br" className="hover:text-white">
              contato@blackbirdsolucoes.com.br
            </a>
            <a href={enderecoDoWhatsapp()} target="_blank" rel="noopener noreferrer" className="hover:text-white">
              WhatsApp {WHATSAPP_DA_PLATAFORMA_EM_TEXTO}
            </a>
          </span>
        </address>
      </div>
    </footer>
  );
}
