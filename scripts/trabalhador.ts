// Trabalhador da fila. Processo separado da aplicacao web.
//
//   npm run trabalhador
//
// Pode haver mais de um: a reclamacao usa FOR UPDATE SKIP LOCKED, e a regra de
// um trabalho por escritorio vale entre todos eles.
import { tirarAmostra } from "../src/lib/saude-amostra";
import { INTERVALO_DA_AMOSTRA } from "../src/lib/saude-historico";
import { concluir, destravar, falhar, reclamar } from "../src/lib/fila";
import { EXECUTORES } from "../src/lib/trabalhos";
import { ligarGuarda } from "../src/lib/guarda-do-site";
import { conferirViaAplicacao } from "../src/lib/armazenamento";

const ESPERA_VAZIA = 5_000;
const INTERVALO_DESTRAVE = 60_000;

let rodando = true;

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.on(sinal, () => {
    console.log(`\n${sinal}: encerrando depois do trabalho atual.`);
    rodando = false;
  });
}

async function main(): Promise<void> {
  console.log("Trabalhador no ar.");
  // O disco de arquivos mora na aplicacao (armazenamento.ts): diz logo na
  // partida se o caminho ate la esta aberto, em vez de descobrir na purga.
  const arquivos = await conferirViaAplicacao();
  if (arquivos) console.log(arquivos);

  // A guarda do site mora aqui porque este processo e outro servico: quando a
  // aplicacao cai, ele continua de pe. Nao depende do banco nem da fila — e
  // um relogio proprio, e uma rodada lenta nao atrasa trabalho nenhum.
  // Devolve null quando a volta automatica nao esta configurada, que e um
  // estado valido: o trabalhador segue igual.
  const desligarGuarda = ligarGuarda();
  let ultimoDestrave = 0;
  let ultimaAmostra = 0;

  while (rodando) {
    if (Date.now() - ultimoDestrave > INTERVALO_DESTRAVE) {
      const soltos = await destravar();
      if (soltos > 0) console.log(`${soltos} trabalho(s) preso(s) devolvido(s) a fila.`);
      ultimoDestrave = Date.now();
    }

    // O retrato de saude da plataforma, para o painel de escalabilidade ter
    // historico. Falhar aqui nao para a fila.
    if (Date.now() - ultimaAmostra > INTERVALO_DA_AMOSTRA) {
      ultimaAmostra = Date.now();
      await tirarAmostra().catch((erro) => console.error(`amostra de saude: ${(erro as Error).message}`));
    }

    const trabalho = await reclamar();
    if (!trabalho) {
      await new Promise((r) => setTimeout(r, ESPERA_VAZIA));
      continue;
    }

    const onde = trabalho.escritorioId ?? "plataforma";
    try {
      const executor = EXECUTORES[trabalho.tipo];
      if (!executor) throw new Error(`Tipo de trabalho desconhecido: ${trabalho.tipo}`);
      await executor({ escritorioId: trabalho.escritorioId, dados: trabalho.dados });
      await concluir(trabalho.id);
      console.log(`ok   ${trabalho.tipo} ${onde}`);
    } catch (erro) {
      // Falha de um escritorio nao derruba o trabalhador nem atrasa os outros.
      await falhar(trabalho, erro);
      console.error(`erro ${trabalho.tipo} ${onde}: ${(erro as Error).message}`);
    }
  }

  desligarGuarda?.();
  console.log("Trabalhador encerrado.");
}

main().then(
  () => process.exit(0),
  (erro) => {
    console.error("Trabalhador caiu:", erro);
    process.exit(1);
  }
);
