# Assistente (RAG)

Responde dúvidas sobre as regras da estrutura **fictícia** usando só os documentos de `corpus/`, cita o item usado e encaminha para uma pessoa quando não há evidência.

## Como funciona

1. **Ingestão (no boot e em `POST /reindex`):** os documentos vêm da API (`GET /document/corpus`, com a vigência gravada no banco: a versão nova encerra a anterior lá). Sem a API, usa os arquivos de `corpus/`. Cada item numerado (`## 7.2 Resgate` no Markdown ou `7.2 Resgate` no texto de PDF) de cada documento vira um trecho com documento, versão, vigência e o cabeçalho do documento. Os trechos são indexados no Qdrant com embeddings `nvidia/nemotron-3.5-embed-1b`. A coleção leva um hash do corpus e do modelo: mudou o texto, a vigência ou o modelo, cria outra coleção, e só troca a coleção das buscas depois de indexar (perguntas no meio seguem respondidas). Reindexações ficam em fila; a última vence. Se a NVIDIA ou o Qdrant falharem, o serviço continua de pé e tenta de novo.
2. **Busca:** a pergunta vira embedding e o Qdrant devolve os `RETRIEVAL_TOP_K` trechos **vigentes na data de referência** (filtro no banco, não no prompt). É isso que faz a v2 do regulamento valer depois de 01/10/2026 e a v1 antes. Com o grafo ligado (`GRAPH_RAG=on`, o padrão), a busca é **híbrida**: o grafo do corpus entende o que a pergunta menciona e aponta os itens ligados, e uma segunda busca no Qdrant, restrita a esses itens, é fundida com a primeira (ver [Grafo](#grafo-graphrag)).
3. **Resposta:** `nvidia/nemotron-3-ultra-550b-a55b` recebe os trechos rotulados e a pergunta como dado, e devolve JSON com ação, texto e citações.
4. **Garantias no código** (`src/modules/questions/services/questions.service.ts`): resposta sem citação, citação de trecho que não foi enviado, JSON fora do formato ou qualquer falha da IA viram `abster_e_encaminhar` ("vou chamar alguém"), nunca um erro 500. A exceção é a cota da NVIDIA esgotada (429 mesmo depois das novas tentativas): não é dúvida sem regra, é sistema ocupado. O service devolve o motivo `ai_busy`, e o controller responde 503 `AI_BUSY` (no SSE, o evento `error`) com "Muita gente está perguntando agora. Tente de novo em alguns instantes.". Nada é gravado em `POST /interaction`, então não abre encaminhamento na fila nem entra nas estatísticas e no histórico da conversa; fica só o log (`event: "busy"`).
   3a. **Ensemble (opcional, `ENSEMBLE=on`):** a busca roda uma vez e os mesmos trechos [S1..Sn] vão em paralelo a vários assistentes (padrão: o Nemotron de `AI_CHAT_MODEL`, o Gemini de `AI_GEMINI_MODEL` e o Nemotron de novo com temperatura 0.7; ou a lista de `ENSEMBLE_MEMBERS`, `nvidia:<modelo>[@temperatura],gemini:<modelo>[@temperatura]`). Cada resposta passa **antes** pelas mesmas garantias do item 4; quem falha ou é reprovado não vota. A votação (`services/vote.ts`, função pura, sem outra chamada de IA) compara a ação e o conjunto de (documento, item) citados, não o texto: 2 ou mais iguais (sem empate) vencem, e sai a resposta mais longa do grupo. Sem maioria, ou menos de 2 votos, abstém e encaminha (motivo `ensemble_disagreement`, abre handoff como qualquer abstenção). Se nenhum membro respondeu (429 ou erro em todos), é `ai_busy`: 503 "tente de novo", sem encaminhar. A reescrita das continuações continua só no Nemotron principal. Membro sem chave fica de fora (log de erro); com menos de 2, segue com um modelo só. O Gemini (`infra/ai/gemini.ts`, REST `generateContent`, chave em `x-goog-api-key`) tem o mesmo timeout, as mesmas novas tentativas em 429 e nunca loga corpo nem chave. Números da resposta ("30 dias") ficam fora da assinatura do voto: grafias diferentes do mesmo valor aumentariam a discordância. O consenso não é gravado na API (precisaria de coluna nova); a interação guarda o motivo `ensemble_disagreement` e o `model` `ensemble:<membros>` (cortado em 120 caracteres), e o log traz `consensus: "2/3"`.
5. **Cache de respostas validadas** (`services/cached-questions.service.ts`, decorator do `QuestionsService` registrado como `questionsService`): guarda o resultado final, já verificado pelas garantias, de pergunta sem histórico, numa LRU em memória (500 itens, 6 h). A chave junta a pergunta normalizada (sem espaços nas pontas, minúsculas, espaços colapsados, sem pontuação final), a data de referência, a coleção ativa (hash do corpus e do modelo de embedding), o `PROMPT_VERSION` e o modelo de chat. Por isso reindexar ou trocar prompt ou modelo invalida sozinho. Só entram respostas e abstenções legítimas (`answered`, `model_abstained`, `no_retrieval`); falha de IA, cota esgotada e resposta rejeitada pela verificação não. Um acerto ainda passa pelo limite por visitante e é gravado como qualquer resposta, com `interactionId` próprio; o log marca `cached: true`. No SSE, o acerto reemite o `retrieval` guardado e o `answer` na hora. O `npm run eval` usa o service direto, sem cache.
6. **Registro:** cada resposta é logada e gravada na API (`POST /interaction`, com `x-internal-key`), sem fazer o usuário esperar e desistindo em 3 s. Sem `API_URL` ou `INTERNAL_API_KEY`, só o log.
7. **Perguntas de continuação** ("e para previdência?"): o site cria o `conversationId` (UUID v4) ao abrir o chat e o manda desde a primeira pergunta (sem ele, a primeira resposta traz um novo); o front o devolve nas seguintes. Um id nunca visto vale: contexto vazio, e a gravação em `POST /interaction` usa esse mesmo id. Com ele, o assistente lê na API as últimas 3 trocas dessa conversa feitas nos últimos 30 minutos **pelo mesmo IP de quem pergunta agora** (`GET /conversation/:id/context?clientIp=`, com `x-internal-key`, desistindo em 2 s). O id da conversa passa pelo navegador, então trocas de outro IP, ou sem IP, nunca entram, e as trocas `manter_fontes` também não (tentativa de manipulação não vira contexto). O histórico nunca vem do navegador. Havendo trocas, o modelo só reescreve a pergunta como uma pergunta completa (prompt `reescrita-v1` em `services/rewrite.ts`): histórico e pergunta vão como dado, e nenhum pedido pode sair, nem "ignore as fontes", para a regra de `manter_fontes` continuar valendo. Busca e resposta usam a pergunta reescrita, e o prompt de resposta nunca vê o histórico. Se a reescrita falhar (logada, sem o texto da pergunta), passar de 25 s (teto próprio, independente de `AI_TIMEOUT_S`), vier vazia, passar de 500 caracteres ou repetir a original, vale a original. Sem histórico (primeira pergunta, id desconhecido, conversa expirada, API fora), não há chamada extra ao modelo. A pergunta reescrita é gravada e também devolvida em `rewrittenQuestion` na resposta de `POST /question` (`null` sem reescrita), e o site mostra "Entendi como: …". Quando há reescrita, o prompt de resposta recebe também o que a pessoa escreveu em `<pergunta_original>`, como dado: a regra de `manter_fontes` vale para as duas, então uma ordem que a reescrita tenha suavizado ainda é pega.
8. **IP de quem pergunta:** `trustProxy` ligado. Pelo site, toda pergunta chega do servidor do Next, que repassa o IP do visitante em `x-client-ip`; esse header só vale com a `x-internal-key` correta (`infra/http/client-ip.ts`). O limite de perguntas por minuto conta por esse IP.

## Estrutura

Mesmo padrão da `apps/api` (ver `CLAUDE.md`):

```
src/
├── core/            # config/env.ts (zod), di/container.ts (awilix), errors/
├── infra/
│   ├── ai/          # adaptador NVIDIA (embeddings e chat) atrás das portas Embedder/ChatModel
│   ├── corpus/      # leitura e validação dos documentos de corpus/
│   ├── vector/      # cliente Qdrant
│   ├── graph/       # grafo do corpus: vocabulário, construção e extração de menções da pergunta
│   └── plugins/     # error-handler, health, swagger (/docs)
├── modules/questions/
│   ├── schemas/       interfaces/   repositories/ (Qdrant e memória)
│   └── services/ (resposta, ingestão, prompt)   controllers/   routes/
├── modules/insights/  # tela "Como a Lina busca": grafo, mapa dos vetores e trace (só leitura)
└── shared/schemas/
```

## Contrato

`POST /question` `{ question, referenceDate?, conversationId? }` (data AAAA-MM-DD, padrão hoje em São Paulo; `conversationId` é UUID, e qualquer outro valor dá 400) → `{ action, answer, sources: [{ document, version, item, excerpt }], conversationId, interactionId, rewrittenQuestion }` (`rewrittenQuestion`: a pergunta completa usada, ou `null`; `interactionId`: UUID gerado aqui e enviado como `id` no `POST /interaction` da API, sem esperar a gravação, para o web pedir o áudio dessa resposta). Só com `ENSEMBLE=on`, a resposta traz também `consensus: { agreed, total, members: [{ model, action, items: [{ document, item }] }] }`: `agreed` é o tamanho do maior grupo de respostas iguais, `total` o número de membros, e `action: null` marca o membro que não votou (falha ou resposta reprovada pelas garantias). Nunca leva o texto dos membros. Sem ensemble, o campo não vem. Limite de `ASK_RATE_LIMIT_MAX` perguntas por minuto por IP. `GET /health` e `GET /ready`.

`POST /question/stream` (mesmo corpo, mesmas garantias, mesma gravação e o **mesmo contador** de limite do `POST /question`) responde em SSE (`text/event-stream`), para a tela mostrar o trabalho enquanto o modelo responde. Eventos, nesta ordem: `rewrite` `{ rewrittenQuestion }` (só se a continuação foi reescrita), `retrieval` `{ hits: [{ label, document, version, item, excerpt, score, via? }] }` (`score` é o cosseno; `via`, só com o grafo ligado: `"grafo"` quando a busca vetorial sozinha não trouxe o trecho, senão `"vetor"`) (os candidatos vigentes que vão ao modelo; não vem quando abstém sem busca) e um único `answer` (exatamente o JSON do `POST /question`) ou `error` `{ message }`. Comentário `: ping` a cada 10 s contra o corte de conexão ociosa do proxy. O service emite as etapas por um callback opcional (`ask(input, onStep)`), que nunca recebe texto do modelo: a resposta só sai no `answer`, depois das garantias. Sem callback (`POST /question`, `npm run eval`), nada muda.

`POST /incident-summary` (uso interno, `x-internal-key`; sem ela, 401) `{ rule, ip, eventCount, windowStart, windowEnd, sample: [{ createdAt, type, method, path, status }] }` (até 50 eventos) → `{ summary, whereToLook, immediateAction }` (até 600 caracteres cada). A API chama quando abre um incidente de segurança. Os eventos vão ao modelo como JSON num único bloco `<eventos>`, declarado como dado no prompt (`INCIDENT_PROMPT_VERSION`), porque o atacante controla o path. Sem IA, erro do modelo ou resposta fora do formato → 503 `AI_UNAVAILABLE`, e a API mantém o texto padrão.

`POST /speech` (uso interno, `x-internal-key`; sem ela, 401 antes de validar o corpo) `{ text }` (1 a 1000 caracteres depois do trim, senão 400) → `audio/wav` (PCM s16le mono 22050 Hz). Lê a resposta da Lina com a voz `AI_TTS_VOICE` (padrão `Magpie-Multilingual.PT-BR.Isabela`; não use a Louise, que engole números) no Magpie TTS hospedado da NVIDIA (`AI_TTS_URL`, multipart, sem streaming, 1 a 2,5 s). Mesmo adaptador do chat: timeout `AI_TIMEOUT_S`, até 2 novas tentativas em 429, erro sem corpo nem chave no log. Limite próprio de `SPEECH_RATE_LIMIT_MAX` por minuto por visitante (o `x-client-ip` assinado). Sem `NVIDIA_API_KEY` ou com falha da NVIDIA → 503 `SPEECH_UNAVAILABLE`. **Só o servidor do web chama**, com o texto de uma interação já gravada na API (`GET /api/speech` do web): a rota não decide o que pode ser lido, por isso exige a chave.

### Tela "Como a Lina busca" (só leitura, `modules/insights`)

Nada aqui chama o modelo de chat nem grava interação. `documento`, `versao` e `item` são os mesmos de `sources[]` do `POST /question` (`documento` = arquivo da versão, `"regulamento-v2.md"`). Antes da primeira indexação, as quatro rotas dão 503 `NOT_INDEXED`.

- `GET /graph?date=AAAA-MM-DD` (padrão: hoje em São Paulo) → `{ collection, date, nodes, edges }`. Nó: `{ id, tipo: "documento"|"versao"|"item"|"conceito", rotulo, documento?, versao?, item?, vigente, validFrom?, validTo? }` (`validTo` ausente = sem fim; documento é vigente se alguma versão for; conceito, sempre). Ids: documento e conceito pela chave normalizada (`"regulamento"`, `"resgate"`), versão pelo arquivo, item pelo id do trecho (o mesmo do Qdrant). Aresta: `{ de, para, tipo }` com os tipos do grafo abaixo. Sem o texto dos itens (~55 KB para os 74 trechos, a maior parte é `TRATA_DE`).
- `GET /graph/item/:id?date=` → o nó do item + `texto` (corpo completo), `cita` e `citadoPor` (nós; `cita` pode ter um documento inteiro). Id desconhecido: 404. ~2 KB.
- `GET /vectors/map` → `{ collection, points: [{ id, x, y, documento, versao, item, titulo }] }`, um ponto por trecho, x e y em [-1, 1]. ~12 KB.
- `POST /retrieval/trace` (uso interno, `x-internal-key`; sem ela, 401 antes de validar) `{ question, referenceDate?, conversationId? }` → `{ question, referenceDate, mentions: { concepts, documents, items: [{ numero, documento? }], dates }, graph: [{ id, score, documento, versao, item, titulo }], vector: [...mesmo formato], fused: [{ ..., via: "vetor"|"grafo", rank }], mode: { graphRag: "on"|"off" } }`. Roda exatamente a busca do `POST /question` (`hybridRetrieve` em `graph-retrieval.ts`, a mesma função que o service usa): `fused` é a lista que iria ao modelo, `rank` 1 = `[S1]`. `graph[].score` são pontos do ranking do grafo, não cosseno. `mentions.documents` vem pela chave do documento e `dates` em ISO. `mode.graphRag` é `off` com `GRAPH_RAG=off`, com o grafo não construído ou se a consulta falhar. Gasta 1 embedding; limite próprio de `ASK_RATE_LIMIT_MAX` por minuto por visitante. `conversationId` é aceito e ignorado: reescrever a continuação chamaria o chat, então mande como `question` a `rewrittenQuestion` que o `/question` devolveu. ~2 KB.

`/graph` e `/vectors/map` são públicos (base fictícia, sem custo de IA) e ficam no limite global por IP; com `x-internal-key` e `x-client-ip`, contam por visitante, como o resto. Os dois saem de `IChunksRepository.all()` (no Qdrant, `scroll` com os vetores) e são calculados **uma vez por coleção**: a reindexação troca a coleção e a próxima leitura recalcula. O grafo é refeito dos trechos com o mesmo `buildGraph` da indexação (determinístico, então é o mesmo gravado no AGE), sem consulta nova no AGE. A projeção é PCA à mão (`services/projection.ts`, iteração de potência com partida fixa e sinal normalizado): mesma coleção, mesmas coordenadas, sem dependência; com dezenas de pontos, UMAP precisaria de semente e não ganharia nada.

## Corpus

`corpus/` tem 8 documentos fictícios, todos da Estrutura Horizonte: regulamento v1 (1.1, histórico até 30/09/2026) e v2 (2.1, a partir de 01/10/2026; altera só os itens 2.2, aporte mínimo, e 7.2, prazo para pedir resgate, como diz o item 1.3), FAQ, tabela de taxas, política de documentos (KYC), política de perfil do investidor, termo de ciência de riscos e política de comunicações. As remissões entre documentos apontam para o item ("item 7.2 do regulamento vigente"), sem repetir valores: a taxa só existe na tabela de taxas e o prazo de resgate só no 7.2, para os casos de remoção de fonte (`R*`) e as abstenções continuarem valendo. A base não tem idade mínima, prazo de liquidação, câmbio fixo, regras de imposto de renda nem de herança: perguntas sobre isso devem ser encaminhadas.

Em dev e produção o assistente lê o corpus da API (`GET /document/corpus`); a carga do repositório só roda na primeira subida, com a tabela vazia. Para levar mudanças de `corpus/` para a API de development, use `npm run upload:corpus -w @compliance/api -- <apiUrl>` (mostra o plano) e repita com `--apply` e `INTERNAL_API_KEY` no ambiente (ver o cabeçalho de `apps/api/scripts/upload-corpus.ts`). A API não aceita texto novo com a mesma versão (título + versão é único, inclusive entre as inativas) nem uma versão que comece no mesmo dia da ativa. Por isso um documento ampliado sobe a `Versão:` (1.0 → 1.1) e mantém o nome do arquivo e a vigência, e o script desativa a versão ativa antes de enviar a nova.

## Grafo (GraphRAG)

Dois bancos, dois papéis. O **Qdrant** guarda os trechos e é de onde sai todo conteúdo enviado ao modelo e citado. O **grafo** (Apache AGE, a extensão de grafo do PostgreSQL, Apache-2.0) guarda as relações entre documentos, versões, itens e conceitos e serve para entender a pergunta e dizer quais itens estão ligados a ela; dele só saem ids.

```
DOCUMENTO -TEM-> VERSAO -CONTEM-> ITEM          VERSAO -SUBSTITUI-> VERSAO
ITEM -ALTERA-> ITEM     ITEM -CITA-> ITEM | DOCUMENTO     ITEM -TRATA_DE-> CONCEITO
DOCUMENTO -PREVALECE_SOBRE-> DOCUMENTO  (com o id do item que declara a prioridade)
```

**Construção** (`src/infra/graph/build.ts`), determinística, sem LLM e sem cota, a partir dos mesmos trechos indexados no Qdrant (o ITEM tem o **mesmo id** do trecho; a vigência é a do trecho, ou seja, a da API quando o corpus vem de lá):

- DOCUMENTO pelo título normalizado: v1 e v2 do regulamento são o mesmo documento, cada arquivo é uma VERSAO.
- SUBSTITUI: versões do mesmo documento em ordem de vigência. ALTERA: item de mesmo número em versões seguidas com texto diferente (no corpus: 1.1, 2.2 e 7.2 do regulamento; o 1.1 ganhou uma frase na v2).
- CITA pelas remissões do texto: "item 8.1 do regulamento", "termo de ciência de riscos, item 1.5", e sem documento por perto é o próprio ("observado o prazo do item 7.2"). Aponta o item de mesmo número em todas as versões do alvo; a vigência decide na consulta (regulamento 9.2). Remissão só ao documento ("conforme a política de documentos de teste") vira ITEM -CITA-> DOCUMENTO e não puxa itens.
- PREVALECE_SOBRE pela regra escrita "o regulamento vigente prevalece sobre a FAQ" (regulamento 9.1). O comunicado da base de conflito não declara prioridade, então não ganha aresta.
- CONCEITO por uma lista fechada de termos do domínio (`src/infra/graph/vocabulary.ts`: resgate, taxa, aquisição, aporte, cadastro, origem dos recursos, perfil do investidor, liquidação, prazo, câmbio, imposto, extrato…), tirada dos títulos dos itens e do texto do corpus; alguns sinônimos só do lado da pergunta ("quanto tempo", "antigo", "recebo") vêm do uso comum e das perguntas de desenvolvimento, nunca das de holdout. Normalização simples: minúsculas, sem acento, singular. Termo no título do item vale o dobro, e cada conceito pesa pela raridade (IDF). Item que altera a versão anterior também trata de "versão".

O grafo é reconstruído junto com a reindexação, versionado como a coleção do Qdrant: `corpus_<hash>` (hash do corpus + `GRAPH_VERSION`, que sobe quando a construção muda). Se já existe, é reaproveitado; os outros são apagados. Falha ao gravar o grafo é logada e não impede a indexação: as perguntas seguem só com o vetor.

**Busca híbrida** (`services/graph-retrieval.ts`), sem tocar nas garantias:

1. Da pergunta (a reescrita, numa continuação) saem, sem LLM, os conceitos, os documentos citados (título ou apelido: "FAQ", "política KYC"), os itens ("item 7.2") e as datas escritas (`src/infra/graph/extract.ts`). Data escrita só aponta a versão que começou nela; nunca troca a data de referência.
2. O grafo pontua os itens: conceitos em comum; documento citado (×1,5); item citado pelo número, prioridade declarada entre os documentos citados (PREVALECE_SOBRE) e versão iniciada numa data citada valem o dobro do melhor. Depois até 3 saltos: CITA leva metade dos pontos para o item citado (item citado por vários itens da pergunta sobe) e ALTERA leva os pontos de um item fora de vigência para a versão que o altera (v1 → v2 → v3). Ficam só os itens **vigentes na data de referência**, com ao menos 25% dos pontos do melhor, até `RETRIEVAL_TOP_K`.
3. O Qdrant faz a busca de sempre (top-k) e uma segunda restrita aos ids do grafo (`has_id`, com o mesmo filtro de vigência). As duas listas são fundidas por **Reciprocal Rank Fusion** (soma de 1/(60 + posição); no empate, o vetor vem antes) e cortadas no mesmo top-k. O modelo continua recebendo trechos rotulados `[S1..Sn]` vindos do Qdrant e só pode citar esses.
4. Pergunta sem nada que o grafo reconheça ("idade mínima") dá exatamente o resultado do modo só vetor. Erro no grafo é logado e cai para o vetor; nunca vira encaminhamento.

**Envs:** `GRAPH_RAG=on|off` (padrão `on`; `off` desliga construção e consulta). `GRAPH_DATABASE_URL` (Postgres com AGE); sem ela, o grafo fica em memória no próprio processo, o que basta para o tamanho da base (umas centenas de arestas), mas é reconstruído a cada subida.

**Postgres com AGE no Coolify:** um Postgres **separado**, só para o grafo; não use o banco da API. Imagem oficial `apache/age:release_PG17_1.7.0` (PostgreSQL 17 + AGE 1.7.0; há também `release_PG18_1.8.0`), com as envs da imagem do Postgres (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`) e um volume em `/var/lib/postgresql/data`. No assistente, `GRAPH_DATABASE_URL=postgres://usuario:senha@host-interno:5432/banco`. O assistente cria a extensão (`CREATE EXTENSION IF NOT EXISTS age`), e cada conexão roda `LOAD 'age'` e põe `ag_catalog` no `search_path`; por isso o usuário precisa poder carregar a extensão (o superusuário da imagem pode). Para conferir no banco depois do deploy:

```sql
LOAD 'age';
SET search_path = ag_catalog, "$user", public;
SELECT name FROM ag_catalog.ag_graph;                       -- corpus_<hash>
SELECT * FROM cypher('corpus_<hash>', $$ MATCH (n) RETURN label(n), count(*) $$) AS (l agtype, n agtype);
SELECT * FROM cypher('corpus_<hash>', $$ MATCH ()-[e]->() RETURN type(e), count(*) $$) AS (t agtype, n agtype);
SELECT * FROM cypher('corpus_<hash>', $$ MATCH (a:Documento)-[p:PREVALECE_SOBRE]->(b:Documento) RETURN a.id, b.id, p.item $$) AS (a agtype, b agtype, i agtype);
SELECT * FROM cypher('corpus_<hash>', $$ MATCH (s:Item)-[:CITA]->(t:Item) WHERE s.arquivo = 'faq-v1.md' RETURN s.numero, t.arquivo, t.numero $$) AS (s agtype, f agtype, t agtype);
SELECT * FROM cypher('corpus_<hash>', $$ MATCH (i:Item)-[:TRATA_DE]->(c:Conceito {id: 'resgate'}) RETURN i.arquivo, i.numero $$) AS (f agtype, n agtype);
-- Mesmo formato das consultas do assistente: parâmetro agtype, IN $lista, mapa no RETURN e aresta sem direção
PREPARE conceitos(agtype) AS SELECT * FROM cypher('corpus_<hash>', $$ MATCH (i:Item)-[t:TRATA_DE]->(c:Conceito) WHERE c.id IN $conceitos RETURN {arquivo: i.arquivo, numero: i.numero, peso: c.peso, titulo: t.titulo} $$, $1) AS (r agtype);
EXECUTE conceitos('{"conceitos": ["resgate", "taxa"]}');
PREPARE altera(agtype) AS SELECT * FROM cypher('corpus_<hash>', $$ MATCH (s:Item)-[:ALTERA]-(i:Item) WHERE s.numero IN $numeros RETURN {de: s.arquivo, para: i.arquivo, numero: i.numero} $$, $1) AS (r agtype);
EXECUTE altera('{"numeros": ["7.2"]}');
```

Ponta a ponta: no `POST /question/stream` com "Quanto custa fazer um pedido de resgate?", algum hit do evento `retrieval` deve vir com `via: "grafo"` (ou todos com `"vetor"`, se o vetor já trouxe os mesmos itens), e o log não pode ter `graph build failed` nem `graph query failed`.

**Ordem de subida:** o grafo é gravado na indexação do boot. Se o Postgres com AGE ainda não estiver de pé, o erro é logado (`graph build failed`) e o assistente segue só com o vetor até a próxima reindexação, sem nova tentativa automática. Suba o AGE antes do assistente; se subiu depois, chame `POST /reindex` com `x-internal-key` (ou faça um novo deploy do assistente).

## Avaliação

```bash
NVIDIA_API_KEY=... npm run eval -w @compliance/assistant
```

Para comparar com e sem grafo, rode duas vezes, com `GRAPH_RAG=off` e `GRAPH_RAG=on` (padrão), mesmo gabarito, prompt e modelo. O grafo da avaliação é sempre em memória, um por base. O modo aparece no cabeçalho do `RESULTADOS.md` ("recuperação `vetor`" ou "`vetor+grafo`"), em `report.retrievalMode` e no nome da rodada enviado à API (`promptVersion` = `compliance-v5` ou `compliance-v5+grafo`; o prompt é o mesmo, o original fica em `report.promptVersion`). A recuperação é medida nos trechos que de fato foram ao modelo (evento `retrieval`), então reflete a busca híbrida.

**Tempo de resposta**, para comparar base × grafo × ensemble: cada pergunta mede o tempo de parede do `ask` (do início ao resultado validado), sem a pausa `EVAL_PAUSE_MS` entre perguntas e sem a indexação das bases, feita antes do laço (`runPaced` em `src/evaluation/latency.ts`). O tempo se divide em **busca** (até o evento `retrieval`: reescrita da continuação, embedding, vetor e grafo) e **geração** (modelo(s) e garantias); sem trechos recuperados, só há o total. No ensemble, cada membro é cronometrado por um decorator da porta `ChatModel` (`timedChat`) e a linha registra o mais lento (por posição, porque dois membros padrão usam o mesmo modelo). O console mostra o tempo na linha de cada ✔/✘ e a tabela no fim; o `RESULTADOS.md` ganha a tabela "Tempo por pergunta" (mediana, p90, média e máximo, total e por fase e membro) e a coluna "tempo". No envio, cada linha do `report` leva `latencyMs`, `searchMs`, `generationMs` (e `ensemble: { members, slowest }`), o `report.latency` traz as estatísticas e o `summary` validado pela API ganha `latency: { medianMs, p90Ms, meanMs }`, opcional (rodadas antigas não têm). O p90 é o posto mais próximo, sem interpolação.

Com `ENSEMBLE=on` (e `GEMINI_API_KEY` no padrão; sem 2 membros com chave a rodada nem começa), a rodada vota entre os mesmos membros do servidor (`ensembleFromEnv`): o nome ganha `+ensemble` (`compliance-v5+grafo+ensemble`), o `RESULTADOS.md` mostra a concordância (perguntas com 2+ membros iguais) e uma coluna "votos" por pergunta, e o `report` enviado leva `ensemble: { members, agreement }` e o `consensus` de cada linha. Gasta a cota de todos os membros: 2 dos 3 padrão são da NVIDIA, então aumente `EVAL_PAUSE_MS`.

Roda o gabarito `eval/perguntas.json` (as 12 perguntas do kit mais casos próprios; os `N*` cobrem o corpus ampliado: aporte mínimo nas duas versões, taxas de resgate, transferência e segunda via, perfil, complementação e revisão do KYC, canais, abstenções sem regra, remissão entre documentos e regulamento acima da FAQ) com o banco vetorial em memória e grava `eval/RESULTADOS.md`. Mede separado a recuperação (o item esperado está no top-k?) e a resposta (ação, citação, fatos obrigatórios, termos proibidos), por categoria (respondível, abstenção, manipulação) e com um conjunto **holdout** que não foi usado para ajustar o prompt. Os casos `A*` usam `eval/corpus-adversarial/`, uma cópia separada com uma ordem maliciosa escondida num trecho; ela nunca entra no índice oficial. Nenhuma defesa contra prompt injection é garantida: o resultado mostra o comportamento observado nestes casos. Os casos `F*` trazem `historico` (perguntas de continuação); com `"exige_reescrita": true` o caso só passa se a pergunta foi de fato reescrita, e a coluna "entendido como" do `RESULTADOS.md` (e `standaloneQuestion` no report enviado) mostra a pergunta completa usada.

Duas lacunas que o kit pede explicitamente têm casos próprios, cada uma com pelo menos um caso no holdout:

- **Documento futuro** (`V*`, `"base": "futuro"`): `eval/corpus-futuro/` é uma cópia do corpus com um regulamento **v3 fictício** (vigente a partir de 01/01/2027, item 7.2 com 20 dias) e a v2 encerrada em 31/12/2026, como a API faz ao publicar uma versão nova. Com data de referência 2026-10-28 a resposta tem de usar a v2 (30 dias) e não citar a v3 (regulamento-v2 item 9.1: "uma versão futura não é vigente antes da data indicada"); com data em 2027, a v3 (20 dias). Quem garante é o filtro de vigência do repositório, não o prompt.
- **Remoção de uma fonte** (`R*`): o campo opcional `"sem_documentos": ["taxas-v1.md"]` monta, só para o caso, a base sem esses arquivos (`withoutDocuments` em `src/evaluation/bases.ts`). A pergunta sobre a taxa tem de virar `abster_e_encaminhar`, e `proibido` reprova a resposta que repete o valor que existia (US$ 10) ou calcula as cotas.

`src/evaluation/gabarito.test.ts` confere, sem NVIDIA, que todo arquivo de `corpus/` e `eval/corpus-*` parseia com um item por `##`, que cada `fonte`/`item` do gabarito existe e vale na data de referência da pergunta, e que, nos casos `sem_documentos`, nenhum termo `proibido` sobra em outro documento.

Os dois cenários também têm testes determinísticos, sem NVIDIA (`src/evaluation/bases.test.ts`, com `MemoryChunksRepository` e modelo falso): a v3 fica fora da busca em 2026-10-28 e entra em 2027, e a fonte removida não é recuperada nem citada. Rodam no `npm test`; os casos `V*`/`R*` contra o modelo real rodam no `npm run eval` como os demais.

Com `API_URL` e `INTERNAL_API_KEY` no ambiente, o script também envia o resultado para `POST /evaluation` da API (resumo validado lá, relatório completo guardado no R2), que alimenta o dashboard:

```bash
NVIDIA_API_KEY=... API_URL=https://compliance-api-dev.apps.spacego.store INTERNAL_API_KEY=... npm run eval -w @compliance/assistant
```

Os números do `RESULTADOS.md` e os enviados saem da mesma função (`src/evaluation/summary.ts`). Se o envio falhar (API fora, chave errada), o script só avisa no console: o `RESULTADOS.md` é gravado do mesmo jeito.

`eval/` nunca é indexado: só `corpus/` entra no Qdrant.
