"use client";

import Link from "next/link";
import { useState } from "react";
import { MarcaBirdJud } from "./MarcaBirdJud";
import { BotaoWhatsapp } from "./BotaoWhatsapp";

// Rotulos curtos, de uma linha so: rotulo comprido quebrava em duas e o
// cabecalho ficava com um item mais alto que o outro.
const AREAS = [
  { href: "/#recursos", rotulo: "Recursos" },
  { href: "/conheca", rotulo: "Conheça o sistema" },
  { href: "/planos", rotulo: "Planos" },
  { href: "/#quem-somos", rotulo: "Quem somos" },
  { href: "/#contato", rotulo: "Contato" },
];

/**
 * O cabecalho das paginas publicas.
 *
 * Fica em todas elas para que quem chegou pela pagina de planos ou por um
 * documento juridico tenha o mesmo caminho de volta — e para que o botao de
 * cadastro esteja sempre a um clique, sem precisar rolar ate o fim.
 *
 * E cliente por um motivo so: no celular o menu recolhe.
 */
export function CabecalhoPublico() {
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <div className="shrink-0">
            <MarcaBirdJud tamanho="pequena" />
          </div>

          {/* O menu fica no CENTRO, entre a marca e os botoes; cada item tem a
              mesma altura e nunca quebra linha. Abaixo de 1100px ele recolhe
              inteiro, em vez de espremer. */}
          <nav
            aria-label="Navegação do site"
            className="hidden flex-1 items-center justify-center gap-1 min-[1100px]:flex"
          >
            {AREAS.map((area) => (
              <Link key={area.href} href={area.href} className="item-do-menu">
                {area.rotulo}
              </Link>
            ))}
          </nav>

          <div className="ml-auto hidden shrink-0 items-center gap-2 min-[1100px]:flex">
            {/*
              Quem JA e cliente entra por aqui. Até este botão existir, o site
              público só oferecia cadastro: para entrar, a pessoa precisava
              lembrar o próprio endereço de cabeça ou procurar um e-mail antigo.
            */}
            <Link href="/entrar" className="item-do-menu font-medium text-slate-800">
              Entrar
            </Link>
            <Link href="/cadastro" className="botao-principal h-10 min-h-0 whitespace-nowrap px-4">
              Testar grátis
            </Link>
          </div>

          {/* No celular os dois atalhos ficam a vista, ao lado do menu: sem
              eles o cabecalho mostrava so a marca e o icone, e quem ja e
              cliente nao achava por onde entrar. */}
          <div className="ml-auto flex items-center gap-1 min-[1100px]:hidden">
            <Link
              href="/entrar"
              className="flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Entrar
            </Link>
            <Link
              href="/cadastro"
              className="botao-principal whitespace-nowrap px-3 text-sm max-[379px]:hidden"
            >
              Teste grátis
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setAberto((estava) => !estava)}
            aria-expanded={aberto}
            aria-label="Menu"
            className="grid h-11 w-11 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 min-[1100px]:hidden"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path
                d={aberto ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"}
              />
            </svg>
          </button>
        </div>

        {aberto ? (
          <div className="border-t border-slate-200 bg-white min-[1100px]:hidden">
            <nav aria-label="Navegação do site no celular" className="mx-auto grid max-w-6xl gap-1 px-4 py-3 sm:px-6">
              {AREAS.map((area) => (
                <Link
                  key={area.href}
                  href={area.href}
                  onClick={() => setAberto(false)}
                  className="flex min-h-11 items-center rounded-lg px-3 text-sm text-slate-700 hover:bg-slate-100"
                >
                  {area.rotulo}
                </Link>
              ))}
              <Link
                href="/entrar"
                onClick={() => setAberto(false)}
                className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-900 hover:bg-slate-100"
              >
                Entrar no meu escritório
              </Link>
              <Link
                href="/cadastro"
                onClick={() => setAberto(false)}
                className="botao-principal mt-2"
              >
                Criar o sistema do meu escritório
              </Link>
            </nav>
          </div>
        ) : null}
      </header>
      <BotaoWhatsapp />
    </>
  );
}
