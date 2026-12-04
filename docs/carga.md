# Teste de carga leve (dev)

`npm run carga` (`scripts/carga/carga.mjs`) roda cenários curtos contra o **dev** (o script recusa hosts sem `-dev.`), usa [autocannon](https://github.com/mcollina/autocannon) 8.0.0 (MIT, via `npx`; k6 é AGPL e não entra) e se identifica com `User-Agent: compliance-carga`. Só faz GET público: não chama `/question`, `/question/stream`, `/speech`, `/attachment-extraction`, não grava nada e não faz upload, então não gasta cota de modelo.

> **Dispara incidente de abuso de propósito.** O cenário "limite" estoura o rate limit e abre um incidente `abuso` no painel de segurança. Resolva-o depois.

## Resultados (04/12/2026, uma rodada, 10 conexões)

| Alvo | Reqs | req/s | p50 ms | p97,5 ms | p99 ms | máx ms | 2xx | 429 | outros erros |
|---|---|---|---|---|---|---|---|---|---|
| API `/document` | 45 | 22,5 | 232 | 784 | 788 | 788 | 45 | 0 | 0 |
| API `/evaluation` | 45 | 15 | 235 | 1150 | 1151 | 1151 | 45 | 0 | 0 |
| API `/evaluation/latest` | 45 | 15 | 235 | 1417 | 1417 | 1417 | 45 | 0 | 0 |
| API `/settings/assistant` | 45 | 22,5 | 238 | 828 | 834 | 834 | 45 | 0 | 0 |
| API `/interaction/stats` | 45 | 22,5 | 235 | 825 | 849 | 849 | 45 | 0 | 0 |
| Web `/` | 30 | 7,5 | 866 | 2162 | 2162 | 2162 | 30 | 0 | 0 |
| Web `/avaliacoes` | 30 | 1,58 | 5125 | 7882 | 7882 | 7882 | 30 | 0 | 0 |

- O autocannon não dá p95; a coluna é o p97,5. Com 30 a 45 amostras, p99 e máx quase coincidem: leia como ordem de grandeza, não como medida estatística.
- **Por que só 45 requisições por rota:** o limite da API é de 50 por minuto por IP, num balde só para todas as rotas. Mais que isso mediria o 429, não a rota. O script espera 62 s entre cenários para o balde zerar. Consequência: de um único IP não dá para medir a capacidade da API, só a latência sob 10 conexões simultâneas.
- A latência de ~235 ms no p50 das rotas da API é quase toda rede e TLS até o Coolify; o p97,5 de 0,8 a 1,4 s vem da primeira rajada de conexões. `/avaliacoes` é a mais lenta (p50 5 s), pois a página renderiza no servidor e busca o relatório completo da avaliação.

## Limite de requisições

Rajada sequencial de 70 GETs em `/settings/assistant`:

| Observado | Valor |
|---|---|
| Limite anunciado (`x-ratelimit-limit`) | 50 por janela de 60 s, por IP |
| 1º 429 | na requisição **23**, não na 51 |
| Total na rajada | 33 × 200 e 37 × 429 (17 s) |
| `Retry-After` do 429 | 9 s |
| Volta ao 200 | em até 6 s depois do último 429 |

O 429 veio, a janela reabriu sozinha e o contador no Valkey segurou, mas o 1º 429 cedo mostra que **27 requisições do mesmo IP já estavam contadas** quando a rajada começou. A causa não foi isolada: pode ser tráfego de outras pessoas atrás do mesmo IP de saída (esse IP já aparece em outros incidentes) ou chamadas do site contadas com o IP repassado. Os cenários de leitura não sofreram, pois cada um tinha o balde zerado e deu 0 de 429.

## Incidentes de abuso abertos: 1

`GET /incident` passou de 116 para 117 incidentes: `b0647c6d` (regra `abuso`, 10 eventos em 1 min, IP `170.231.187.x`, aberto às 20:59 UTC). A deduplicação de 10 min por IP e regra impede mais de um por rodada. Os 37 eventos extras viram só `rate_limited` em `security_events` (7 dias de retenção). O script lia o total do campo errado (`total` em vez de `meta.total`) e imprimiu `null`; foi corrigido, e a contagem acima veio de consulta direta.

## O que isso significa

- Em dev, com a base fictícia, leitura pública responde em ~235 ms (p50) com 10 conexões e sem erro. Isso **não** é um número de produção: outra máquina, outro banco e outro tráfego mudam o resultado, e nada aqui foi medido lá.
- O teto por visitante é do rate limit, não do servidor: um IP não passa de 50 req/min (o dobro com login), e quem passa abre incidente com 10 bloqueios por minuto.
- Não foi medida a capacidade total (vários IPs) nem as rotas com modelo de IA, de propósito.
- Para repetir: `npm run carga` leva cerca de 10 min. Rode uma vez por vez; duas rodadas seguidas dentro de 10 min não abrem novo incidente (deduplicação).

## /avaliacoes: antes e depois (04/12/2026)

Medido com o build de produção local (`next build && next start`) apontando para a API de dev, `autocannon -c 10 -a 100` na mesma máquina. Os números são locais e servem para comparar. O p50 de 5 s em dev vem de uma máquina mais lenta e com rede no meio.

| Medida | Antes | Depois |
|---|---|---|
| `/avaliacoes`, p50 com 10 conexões (sem gzip / com gzip) | 544 ms / 519 ms | 21 a 50 ms |
| `/avaliacoes`, p97,5 | 1198 ms | 43 a 104 ms |
| HTML (sem gzip / com gzip) | 1036 KB / 89 KB | 528 KB / 42 KB |
| Tipo da rota no build | ◐ parcial (re-renderiza a árvore toda a cada visita) | ○ estática |
| `/avaliacoes?rodada=…` (escolha manual) | igual à linha de cima | ◐ como antes, ~670 ms |
| Build **sem** acesso à API (como hoje no Coolify) | 544 ms | 394 ms, ainda ◐ |

Tempo por chamada da API em dev, antes (`curl` sem keep-alive, então quase tudo é rede e TLS): `/evaluation` ~0,7 s, `/evaluation/latest` ~0,7 s, `/evaluation/compare` (3 ids fixos, 4 ids padrão ou sem ids) ~0,7 s com cache e ~1,0 s sem cache, `/evaluation/:id/report` ~0,7 s até o 302 e ~1,1 s seguindo o redirect (88 KB). A coluna "depois" da API só sai depois do deploy.

**A página só fica estática se o build enxergar a API.** No Coolify, `API_URL` é variável só de runtime, então o prerender não alcança a API, `/avaliacoes` sai ◐ e a página continua re-renderizando a cada visita. O ganho nesse caso fica só no corte de tamanho (544 → 394 ms local). O revalidate de 1 min não a torna estática em runtime: isso foi testado. Para valer o ganho inteiro, marque `API_URL` como variável de build no web (dev e prod). O `Dockerfile` já declara `ARG API_URL`, e é só a URL pública.

**Onde estava o tempo:** não era na API. Em dev, cada chamada (`/evaluation`, `/latest`, `/compare` com os ids fixos e sem ids, `/:id/report`) leva ~0,7 s pelo `curl`, e quase tudo é rede e TLS. O compare sem cache custa só +0,3 s, e o site já guardava as respostas em `"use cache"`. O custo estava no render. Como a página lia `searchParams`, ela ficava dinâmica: a cada visita, o Next re-renderizava a árvore inteira e mandava o payload RSC duas vezes. Com gzip, o p50 local também não mudava, então o gargalo é CPU de render, não banda.

**O que mudou:**
- `/avaliacoes` virou estática. `?rodada=…` é reescrita no `next.config` para `/avaliacoes/comparar`, a única que lê `searchParams`, e a URL no navegador não muda.
- O caderno só monta a resposta de um caso quando ele é aberto, e o relatório chega ao navegador sem os trechos citados e sem o motivo (o zod descarta o que a tela não usa).
- A calibração tem `Suspense` próprio. O relatório e o compare por ids são imutáveis e usam `cacheLife("max")`.
- Na API, o relatório enxuto (só os campos do compare) fica no Valkey por id, e o compare com ids fica por ids na ordem pedida, porque a ordem define as colunas. Os dois têm TTL de 7 dias e não dependem do grupo `cache:evaluations`. O compare padrão continua nesse grupo (30 s), que uma rodada nova invalida. Relatório ausente ou ilegível não entra no cache. Essa parte está coberta por testes e ainda não tem medida em dev: só dá para medir depois do deploy.
- O `npm run carga` não foi rodado, porque mediria o código antigo de dev e o cenário "limite" abre incidente.
