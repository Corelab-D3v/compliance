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
