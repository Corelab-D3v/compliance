# Benchmark do site (Lighthouse, dev)

`npm run benchmark:site` (`scripts/benchmark/lighthouse.mjs`) roda o [Lighthouse](https://github.com/GoogleChrome/lighthouse) 13.7.0 (Apache-2.0, via `npx`, Chrome headless) contra o **dev** (o script recusa hosts sem `-dev.`), com o User-Agent normal do Lighthouse. Cada página roda 3 vezes em cada perfil e a tabela traz a **mediana** de cada nota e métrica. O resumo está em [`docs/benchmark/lighthouse-2026-12-04.json`](benchmark/lighthouse-2026-12-04.json); os relatórios HTML completos não vão para o repositório.

- **Data:** 04/12/2026.
- **Ambiente:** dev (`https://compliance-web-dev.apps.spacego.store`), servidor da VPS, medido de um notebook em rede doméstica. Não é produção.
- **Perfis:** mobile (padrão do Lighthouse: celular, 4G e CPU simulados) e desktop (`--preset=desktop`).
- **Pausa de 20 s entre execuções**, para não encostar no limite de 50 requisições por minuto por IP da API (as páginas chamam a API no servidor). Nenhum incidente de abuso foi aberto por este benchmark.
- **TBT no lugar do INP:** a navegação sem interação do Lighthouse não mede INP; o TBT é o proxy de laboratório.

## Resultados (mediana de 3 execuções)

| Página | Perfil | Desempenho | Acessib. | Boas práticas | SEO | LCP | CLS | TBT | FCP |
|---|---|---|---|---|---|---|---|---|---|
| `/` | mobile | 97 | 100 | 96 | 100 | 1,6 s | 0,070 | 118 ms | 1,3 s |
| `/` | desktop | 98 | 100 | 96 | 100 | 0,7 s | 0,046 | 0 ms | 0,5 s |
| `/chat` | mobile | 95 | 100 | 96 | 100 | 2,5 s | 0,002 | 121 ms | 1,2 s |
| `/chat` | desktop | 96 | 100 | 96 | 100 | 0,8 s | 0,001 | 0 ms | 0,5 s |
| `/avaliacoes` | mobile | 93 | 100 | 96 | 100 | 2,0 s | 0,001 | 84 ms | 1,6 s |
| `/avaliacoes` | desktop | 98 | 100 | 96 | 100 | 0,6 s | 0,000 | 0 ms | 0,6 s |
| `/busca` | mobile | 99 | 100 | 96 | 100 | 1,5 s | 0,001 | 55 ms | 1,5 s |
| `/busca` | desktop | 99 | 100 | 96 | 100 | 0,6 s | 0,000 | 0 ms | 0,6 s |
| `/documentos` | mobile | 100 | 100 | 96 | 100 | 1,2 s | 0,001 | 59 ms | 1,2 s |
| `/documentos` | desktop | 100 | 100 | 96 | 100 | 0,5 s | 0,000 | 0 ms | 0,5 s |
| `/equipe/fila` | mobile | 99 | 96 | 96 | 100 | 1,6 s | 0,003 | 102 ms | 1,3 s |
| `/equipe/fila` | desktop | 99 | 96 | 96 | 100 | 0,5 s | 0,002 | 0 ms | 0,5 s |

LCP, TBT e FCP em segundos ou milissegundos; CLS sem unidade. Notas de 0 a 100.

## Leitura

- **Bom:** acessibilidade 100 em cinco das seis páginas, SEO 100 em todas, CLS praticamente zero e TBT de 0 ms no desktop. Desempenho de 93 a 100 em todas as combinações; nenhuma ficou abaixo de 90 em acessibilidade nem com desempenho baixo.
- **O que puxa para baixo:**
  - `/avaliacoes` no mobile (desempenho 93, LCP 2,0 s, com 3,0 s numa das execuções): a página renderiza no servidor e busca o relatório completo da avaliação, a mesma rota que já era a mais lenta no [teste de carga](carga.md).
  - `/chat` no mobile tem o maior LCP (2,5 s) e `/` tem o maior CLS (0,07 mobile, 0,046 desktop), ainda dentro do "bom" (< 0,1).
  - `/equipe/fila` tem acessibilidade 96 por **contraste de cores** insuficiente (auditoria `color-contrast`), nos dois perfis.
  - Boas práticas fica em 96 em todas as páginas por uma única auditoria, `errors-in-console` ("erros do navegador foram registrados no console").
- **Limites desta medição:** uma rodada de um dia, uma máquina, três execuções por célula; o mobile é simulado. O dev compartilha a VPS com os outros serviços, então os tempos de servidor variam. `/equipe/fila` foi medida sem login, como visitante. Estes números **não** prometem o desempenho da produção.

## Motivos apontados pelo Lighthouse

Nenhuma página ficou com acessibilidade < 90 ou desempenho muito baixo. Os itens abaixo são os únicos que não passaram por completo e não foram corrigidos neste passo:

1. **Contraste de cores** (`/equipe/fila`, acessibilidade 96).
2. **Erros no console** (todas as páginas, boas práticas 96).
3. **LCP/Speed Index do `/avaliacoes` no mobile** (renderização no servidor do relatório completo).
