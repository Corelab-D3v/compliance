# Backend: documentos, anexos, avaliações e incidentes

Data: 28/11/2026 · Desafio 7 do Hacklab Glina ("Compliance que fala português") · Prazo de entrega: 04/12/2026 23h59

## Intenção

Fechar o **nível difícil** do desafio no backend. O enunciado pede, nesse nível:

- proteção contra manipulação com testes adversariais (já feito no assistente);
- versionamento das fontes com prioridade para a regra vigente (hoje o corpus vive em arquivos no repositório);
- registro de cada resposta com a fonte (a rota existe na API, mas nada grava nela);
- segurança da própria aplicação (limite de requisições, injeção de SQL e de prompt, detecção de varredura e força bruta);
- um alerta de incidente legível, gerado por IA a partir dos logs, dizendo o que fazer.

E deixar o backend pronto para o dashboard que o João vai construir: uma página com métricas no topo (avaliação e uso real) e a fila de encaminhamentos embaixo.

## Quem faz o quê

- **Backend (API e assistente):** Tobias e Claude. Tudo deste documento.
- **Front (dashboard, fila, upload, Lina):** João, consumindo a API pela documentação em `/docs`.
- **Vídeo de 3 minutos e página do projeto:** Tobias, com roteiro do Claude; o João grava as telas.

## Objetivos

1. O assistente grava cada resposta na API, e as abstenções viram itens na fila do humano.
2. Os documentos oficiais do cenário passam a ser enviados pela API (Markdown ou PDF com texto), guardados no R2 com versão e vigência, e o assistente reindexa sozinho.
3. A pessoa de compliance anexa imagens ou PDFs ao resolver um encaminhamento.
4. Todo upload passa por checagem de conteúdo malicioso.
5. Os resultados de cada `npm run eval` ficam guardados e o dashboard mostra a última rodada e o histórico.
6. Eventos suspeitos (varredura, força bruta, abuso, manipulação) viram incidentes, com resumo escrito por IA e e-mail de alerta.
7. Um script simula um ataque contra development, para demonstrar o alerta no vídeo.

## Não objetivos

- Login. A API é aberta por decisão do projeto, inclusive o upload de documentos.
- Ler imagem como fonte de regra (OCR ou visão). Imagem é só anexo.
- Botão de "rodar avaliação" no site (gasta cota da NVIDIA).
- Envio de logs do proxy do Coolify (Traefik) ou de outros serviços do servidor.
- Front de qualquer tipo neste documento.

## Anti-objetivos (falha mesmo que funcione)

- O assistente responder com uma regra de um documento que não passou na validação, ou de um documento falso, sem deixar rastro de quem subiu e quando.
- Perder um documento oficial: nenhum upload sobrescreve ou apaga uma versão anterior.
- O backend cair, ou o assistente parar de responder, porque a NVIDIA, o Qdrant, o R2, o antivírus ou o Resend falharam.
- Um alerta de incidente disparar em loop e lotar o e-mail.
- Usar componente com licença copyleft (o edital proíbe, item 9.5 e 13.5).

## Restrições

- Prazo: 04/12 às 23h59. O edital exige demo sem login, cadastro ou instalação.
- Infra: um servidor de 8 GB no Coolify, com outros 25 recursos. Deploy pelos Dockerfiles do repo; push em `dev` → development, `main` → production.
- Padrões já existentes: API e assistente em Fastify + Zod + awilix, camadas `schemas → repositories → services → controllers → routes`, Biome com tabs, Vitest.
- Vocabulário compartilhado entre web, assistente e API: `action ∈ responder | abster_e_encaminhar | manter_fontes`; `sources: [{ document, version, item, excerpt }]`.
- R2: buckets privados `compliance-dev` e `compliance`, com as variáveis `R2_*` já na API do Coolify.
- E-mail: Resend, chave do scope-ai (só envio), remetente `alertas@mail.spacego.store`, destinatário `alertas@exemplo.invalid`.

## Abordagens consideradas

- **A) Tudo na API, com a IA no assistente (escolhida).** A API cuida de documentos, anexos, avaliações, eventos e incidentes, e envia o e-mail. O assistente continua dono dos modelos: reindexa quando a API avisa e escreve o resumo do incidente por uma rota interna. Um backend só para o time cuidar, e uma documentação só para o João.
- **B) Serviço worker separado com fila.** Mais robusto sob carga, mas é mais um app e mais uma fila por ambiente, sem ganho no volume de uma demo. Descartada.
- **C) Incidentes a partir dos logs do Traefik.** Mais próximo de "triagem de logs" real, mas exige coletar logs do servidor inteiro, misturados com os outros 25 recursos. Descartada.

## Decisões do time

1. **API aberta, upload aberto.** Sem login e sem chave para subir documento. A proteção vem de validação, histórico e registro (abaixo).
2. **A API é a dona dos documentos.** Arquivo no R2, metadados e texto extraído no Postgres.
3. **Upload validado.** É recusado o documento sem título, versão, vigência, itens numerados ou a marca FICTÍCIO (mesma regra que o assistente já aplica).
4. **Nada é sobrescrito nem apagado.** Cada upload é uma versão nova. "Remover" = desativar; dá para reativar.
5. **Versão nova substitui a anterior sozinha.** "Mesmo documento" = mesmo título (a v1 e a v2 do kit têm o mesmo título). Ao subir uma versão nova, a API encerra a vigência da versão anterior com o mesmo título no dia anterior ao início da nova (gravado em `valid_to` no banco; o arquivo original não muda). Se a nova começa antes ou no mesmo dia que a anterior, o upload é recusado com 409, para não criar sobreposição silenciosa.
5b. **Conflito só entre documentos diferentes.** Documentos de títulos diferentes, vigentes ao mesmo tempo e com regras opostas, coexistem; o assistente recebe os dois trechos e explica o conflito, encaminhando a uma pessoa, salvo quando uma regra de prioridade documental (como o item 9.1 do regulamento) resolve. Entra na avaliação um caso com dois documentos de títulos diferentes, sem prioridade definida entre eles.
6. **Formatos:** corpus em Markdown ou PDF com texto; anexos de encaminhamento em PNG, JPG, WebP (até 5 MB) ou PDF (até 10 MB).
7. **Checagem de conteúdo malicioso** em todo upload, só por checagens de formato. Sem ClamAV: ele é GPL-2.0 (o edital proíbe copyleft) e custaria até 3 GB de RAM nos dois ambientes. A porta `MalwareScanner` fica pronta, desligada.
8. **Anexos pertencem ao encaminhamento**, enviados por quem resolve.
9. **Avaliações:** o `npm run eval` envia o relatório para a API (chave interna). A API guarda o JSON no R2 e um resumo no Postgres.
10. **Incidentes** com as regras abaixo, resumo pela IA e e-mail pelo Resend.
11. **A avaliação continua usando os arquivos do repositório** (`apps/assistant/corpus`), que são a base de testes publicada que o desafio exige. Assim o resultado não muda se alguém subir algo pelo site.
12. **Os 5 documentos do kit entram como carga inicial** da API (idempotente).
13. **Lina** só no front.
14. **Tudo vai só para development.** Produção só depois que o time validar em development e pedir (decidido depois do bloco 1).

## Achado que muda o design: IP do usuário

Hoje nem a API nem o assistente têm `trustProxy` no Fastify, então enxergam o IP do proxy do Coolify. E toda pergunta feita pelo site chega ao assistente vinda do servidor do Next. Consequências atuais:

- o limite de 10 perguntas por minuto por IP do assistente vale para **todos os usuários do site juntos**;
- o limite global da API (50/min) também é compartilhado;
- regras de incidente por IP não funcionariam.

Correção (parte do primeiro bloco):

- `trustProxy: true` na API e no assistente, para ler o IP real do `X-Forwarded-For` posto pelo proxy do Coolify.
- A server action do web lê o IP do visitante (`x-forwarded-for` da requisição) e o repassa ao assistente em `x-client-ip`, junto com a `x-internal-key`. O assistente só confia em `x-client-ip` quando a chave interna é válida; sem ela, usa o IP da conexão. O limite por IP do assistente passa a usar esse IP (`keyGenerator` do rate limit).
- O assistente repassa o mesmo IP para a API ao gravar a interação (campo `clientIp` no body de `POST /interactions`), para que a regra de manipulação conte o usuário certo.
- O web passa a ter `INTERNAL_API_KEY` nas suas variáveis de servidor (nunca no navegador).

## Desenho

### Peças novas por app

**API (`apps/api`)**

- `infra/storage/r2.ts`: cliente S3 do R2 (`@aws-sdk/client-s3`, Apache-2.0) com `put`, `getSignedDownloadUrl` (5 minutos, `@aws-sdk/s3-request-presigner`) e `head`. Chaves: `documents/<sha256>.<ext>`, `attachments/<handoffId>/<uuid>.<ext>`, `evaluations/<id>.json`.
- `infra/security/file-checks.ts`: checagens de formato (abaixo) e a porta `MalwareScanner`.
- `infra/plugins/security-events.plugin.ts`: gancho `onResponse` que registra eventos.
- `infra/mail/resend.ts`: envio por `fetch` para a API do Resend (sem SDK).
- Módulos novos: `documents`, `attachments` (dentro do fluxo de handoffs), `evaluations`, `incidents`; `interactions` ganha `stats`.
- Carga inicial dos 5 documentos do kit no boot, se a tabela estiver vazia.

**Assistente (`apps/assistant`)**

- O corpus passa a vir da API: `GET /documents/corpus` (só os ativos, com o texto extraído). Se a API estiver fora do ar, usa o corpus embutido no repositório e registra um aviso. A demo não pode parar por causa disso.
- `POST /reindex` (chave interna): a API chama depois de cada upload, desativação ou reativação. Recalcula o hash e cria a coleção nova no Qdrant (o mecanismo já existe).
- `POST /incident-summaries` (chave interna): recebe a regra e uma amostra dos eventos e devolve `{ summary, whereToLook, immediateAction }` em português, pelo mesmo adaptador NVIDIA. Os eventos entram no prompt como dado, nunca como instrução.
- Depois de cada resposta, grava em `POST /interactions` da API, sem bloquear a resposta ao usuário (timeout curto, erro só vai para o log).
- O parser do corpus aceita itens como `## 7.2 Resgate` (Markdown) e também `7.2 Resgate` no início de linha (texto vindo de PDF).

**Web (`apps/web`)**: só o repasse do IP e da chave interna na server action (o resto é do João).

**Infra**: nenhum serviço novo no Coolify.

### Banco (API, Postgres)

| Tabela | Campos principais |
|---|---|
| `documents` | id, `filename` (vira o `document` das citações), title (identidade do documento entre versões), version, valid_from, valid_to (nulo = em aberto), format (`md`/`pdf`), text (extraído), sha256, size_bytes, r2_key, active, uploaded_ip, created_at, deactivated_at |
| `attachments` | id, handoff_id, filename, mime, size_bytes, sha256, r2_key, uploaded_ip, created_at |
| `evaluations` | id, created_at, prompt_version, chat_model, embed_model, top_k, corpus_hash, summary (jsonb: razões por conjunto e categoria), r2_key |
| `security_events` | id, created_at, ip, type (`not_found`, `bad_key`, `rate_limited`, `manipulation`, `upload_rejected`), method, path (até 200 caracteres), status |
| `incidents` | id, created_at, rule, ip, event_count, window_start, window_end, sample (jsonb), summary, where_to_look, immediate_action, ai_generated (bool), status (`open`, `acknowledged`, `resolved`), emailed_at |

Unicidade em `documents`: (`title`, `version`). Mesmo arquivo com o mesmo sha256 já existente e ativo → responde com o existente, sem duplicar. Eventos com mais de 30 dias podem ser apagados por quem quiser; não há rotina automática.

### Rotas novas

| Rota | Acesso | O que faz |
|---|---|---|
| `GET /interactions/stats?from&to` | aberta | Totais por ação, taxa de abstenção, encaminhamentos pendentes |
| `POST /documents` (multipart) | aberta, limite 5/min por IP | Valida, checa malware, extrai texto, grava no R2 e no banco, encerra a vigência da versão anterior de mesmo título, avisa o assistente |
| `GET /documents?active` | aberta | Versões, com vigência e quem subiu (IP) |
| `GET /documents/:id` | aberta | Metadados e texto |
| `GET /documents/:id/download` | aberta | Redireciona para URL assinada de 5 minutos |
| `PATCH /documents/:id` `{ active }` | aberta | Desativa ou reativa; avisa o assistente. Desativar a versão mais nova não reabre a vigência da anterior (quem quiser volta subindo de novo ou reativando) |
| `GET /documents/corpus` | aberta | Ativos com texto, para o assistente |
| `POST /handoffs/:id/attachments` (multipart) | aberta, limite 5/min por IP | Anexo do encaminhamento |
| `GET /handoffs/:id/attachments` | aberta | Lista |
| `GET /attachments/:id/download` | aberta | URL assinada de 5 minutos |
| `POST /evaluations` | chave interna | Relatório do `npm run eval` |
| `GET /evaluations`, `GET /evaluations/latest` | aberta | Histórico e última rodada |
| `GET /incidents?status`, `GET /incidents/:id` | aberta | Incidentes com o resumo |
| `PATCH /incidents/:id` `{ status }` | aberta | Reconhecer ou resolver |

`POST /interactions` ganha `clientIp` (opcional, string de IP validada).

### Checagem de conteúdo malicioso

Sempre, antes de gravar no R2:

1. Tamanho dentro do limite (o multipart corta no limite, sem ler o resto).
2. Tipo real pelos primeiros bytes (`file-type`, MIT), que precisa bater com a extensão e com a lista permitida. Markdown: UTF-8 válido, sem bytes nulos.
3. PDF: recusado se contiver `/JavaScript`, `/JS`, `/OpenAction`, `/AA`, `/Launch`, `/EmbeddedFile` ou `/RichMedia`, inclusive com nomes escritos em hexadecimal (`#4A`). PDF sem texto extraível é recusado como corpus (provavelmente escaneado).
4. Imagem: decodificada e regravada do zero com `jimp` (MIT). Grava-se a versão regravada, o que descarta metadados e qualquer conteúdo escondido junto à imagem. Não usar `sharp`: ele embute a libvips, que é LGPL (copyleft fraco), e o edital proíbe copyleft.
5. Porta `MalwareScanner` com uma implementação que não faz nada (antivírus desligado por decisão do time; ver decisão 7). Ligar um antivírus no futuro é trocar só essa implementação.

Arquivo recusado gera evento `upload_rejected` e resposta 422 com o motivo.

### Eventos e incidentes

O gancho `onResponse` grava um evento quando: status 404 (`not_found`), 401 (`bad_key`), 429 (`rate_limited`), 422 de upload (`upload_rejected`). A API grava `manipulation` ao receber uma interação `manter_fontes` (com o `clientIp` do usuário).

Depois de gravar, a API conta os eventos do mesmo IP e tipo no último minuto:

| Regra | Limiar por IP em 1 minuto |
|---|---|
| Varredura | 20 ou mais `not_found` |
| Força bruta | 5 ou mais `bad_key` |
| Abuso | 10 ou mais `rate_limited` |
| Ataque ao assistente | 3 ou mais `manipulation` |
| Upload suspeito | 3 ou mais `upload_rejected` |

Se a regra dispara e não há incidente aberto da mesma regra e IP nos últimos 10 minutos, abre um incidente. Em seguida, sem segurar a requisição: pede o resumo ao assistente (timeout de 30 s; se falhar, usa um texto padrão por regra e marca `ai_generated = false`) e envia o e-mail. No máximo um e-mail por regra e IP a cada 10 minutos.

Script `apps/api/scripts/simulate-attack.ts`: dispara varredura, chaves erradas e perguntas de manipulação contra uma URL de development. Recusa rodar se a URL não terminar em `-dev.apps.spacego.store` ou não for localhost.

### Avaliações

O `npm run eval` passa a enviar, ao final, `{ promptVersion, chatModel, embedModel, topK, corpusHash, summary, report }` para `POST /evaluations` (com `API_URL` e `INTERNAL_API_KEY` do ambiente de quem roda). Sem essas variáveis, só grava o `eval/RESULTADOS.md` como hoje.

## Ordem de entrega (cada bloco: testes, deploy em development, verificação real; produção só com validação do time)

1. IP real (`trustProxy`, repasse pelo web), assistente gravando interações, `GET /interactions/stats`. (Feito e já em produção.)
2. R2, documentos, carga inicial, corpus vindo da API, `/reindex`, parser aceitando PDF.
3. Checagens de malware (formato), anexos de encaminhamento.
4. Avaliações na API.
5. Eventos, incidentes, resumo pela IA, e-mail, script de simulação.
6. Atualizar o checklist do João no Scope AI e a tabela de rotas em `apps/api/CLAUDE.md`.

## Testes

- Unitários com fakes para regras de incidente (limiar, deduplicação), checagens de arquivo (PDF com `/JavaScript` em texto e em hex, imagem com bytes extras depois do fim, extensão trocada), parser com Markdown e texto de PDF, envio de e-mail desligado sem chave.
- Rotas reais com service mockado, no padrão atual.
- Em development, com o banco, o R2 e o Qdrant reais: subir um documento, ver o assistente responder com ele, desativar e ver parar; anexar uma imagem; rodar o script de ataque e ver o incidente e o e-mail.
- `npm run eval` com um caso novo de conflito entre documentos.

## Entrega do e-mail (fora do código, depois)

O Resend aceitou o envio de teste, mas não chegou. O DNS do `mail.spacego.store` tem a assinatura do Resend, mas o SPF e o MX de `send.mail.spacego.store` apontam para outro provedor (`forge.rmta.net`), e o `spacego.store` pede quarentena para o que falha. O time ajusta depois (status em resend.com → Emails, registros em Domains). Até lá, o incidente aparece na API e no dashboard, e o e-mail só entra no vídeo se estiver chegando. O código envia normalmente; falha de envio fica no log e em `emailed_at` nulo, sem afetar o incidente.

## Fica com quem constrói

Nomes internos, formato exato dos textos padrão de incidente, paginação dos novos `GET`, índices do banco, e como organizar os testes dentro dos padrões existentes.
