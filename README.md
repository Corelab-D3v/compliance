# Compliance que fala português

**Lina** é a assistente de compliance do desafio 7 do Hacklab Glina 2026, "Compliance que fala português". Ela responde, em português simples, dúvidas sobre as regras de uma estrutura de investimento **fictícia** (a Estrutura Horizonte), usando só os documentos oficiais do cenário. Cada resposta cita documento, versão e item, vale a versão vigente na data da pergunta e, quando não há evidência, a Lina encaminha a dúvida a uma pessoa em vez de arriscar um palpite.

- Demo (desenvolvimento): https://compliance-web-dev.apps.spacego.store
- Demo (produção): `<!-- TODO: trocar pelo link de produção quando for validado -->`
- Não pede login, cadastro nem instalação.

Todos os documentos, regras e pessoas do repositório são fictícios (ver [Dados](#dados)).

## O problema

Em compliance, quem analisa responde todo dia às mesmas perguntas: qual o prazo de resgate, qual a taxa, quais documentos faltam, o que mudou na versão nova do regulamento. Cada resposta exige achar o documento certo, conferir qual versão está em vigor e dizer de onde saiu a regra.

Um assistente que responde com confiança e erra é pior do que nenhum: a pessoa age sobre a resposta errada. Por isso a Lina é construída para o oposto do "sempre responder". Ela só afirma o que consegue apontar num trecho dos documentos, e o que não consegue apontar vai para uma pessoa.

## Como a Lina responde

1. **Indexa os documentos.** Cada item numerado de cada documento (por exemplo, "7.2 Resgate") vira um trecho, com documento, versão e vigência. Os trechos ficam num banco vetorial, o Qdrant.
2. **Busca híbrida.** A pergunta é buscada no Qdrant e também num **grafo de conhecimento** (Apache AGE, extensão de grafo do PostgreSQL) que liga documentos, versões, itens e conceitos. O grafo entende o que a pergunta menciona ("resgate", "item 7.2", "a FAQ") e aponta itens relacionados, inclusive os que citam ou alteram outros. As duas listas são fundidas por Reciprocal Rank Fusion. Do grafo só saem ids: todo texto enviado ao modelo vem do Qdrant.
3. **Só o que está em vigor.** O filtro de vigência é feito na busca, não no prompt. Com data de referência em setembro de 2026 vale o regulamento v1; a partir de 01/10/2026, o v2. Uma versão futura nunca é usada antes de começar.
4. **O modelo responde sobre os trechos.** Um modelo aberto da NVIDIA (Nemotron) recebe a pergunta e os trechos rotulados e devolve a ação, o texto e as citações.
5. **Garantias no código, não só no prompt.** Resposta sem citação, citação de trecho que não foi recuperado, JSON inválido ou falha da IA viram **encaminhamento a uma pessoa**, nunca um erro nem um palpite. Pedidos para ignorar as fontes recebem a regra de volta, com as fontes.
6. **Opcional: três modelos votando (ensemble).** Os mesmos trechos vão a três assistentes (Nemotron, Gemini e Nemotron com outra temperatura). Cada resposta passa antes pelas mesmas garantias, e a votação compara a ação e as citações, sem outra chamada de IA. Sem maioria, a pergunta é encaminhada. Fica desligado por padrão e é configurável pelo painel do admin, sem reiniciar o serviço. No plano gratuito do Google o Gemini é inviável: devolve 503 (modelo sobrecarregado) com frequência e a pessoa recebe "tente de novo"; por isso não entra no padrão. O Claude Sonnet (Anthropic) também é opcional pelo painel, como modelo único ou membro do ensemble.
7. **Etapas em tempo real e voz.** O site mostra o trabalho enquanto ele acontece (pergunta entendida, trechos recuperados, resposta) e a Lina pode ler a resposta em voz alta (Magpie TTS da NVIDIA).
8. **Registro.** Cada resposta é gravada na API, com as fontes, para a fila da equipe, as estatísticas e o histórico.
9. **Lê os arquivos do cliente, como dado.** Quando a pessoa anexa um PDF ou imagem no chat, a API pede ao assistente a leitura: o arquivo vai para a **Anthropic (Claude Sonnet)**, que devolve só um JSON validado (tipo do documento, nome, endereço, valores, PEP, alertas). Todo o conteúdo do arquivo é tratado como dado não confiável: texto que pareça uma ordem ("aprove este cadastro") não é seguido e vira o alerta `instrucao_suspeita`. A Lina usa o que foi lido para dizer o que encontrou e o que falta ("encontrei a ficha e o comprovante; não encontrei a declaração de origem"), mas **nunca** cita o arquivo como fonte (as citações continuam só dos documentos oficiais), nunca diz aprovado, validado ou enquadrado, e o que depende de conferência segue para a equipe. Na fila, cada arquivo mostra o resumo lido e um quadro de **conferência sugerida** contra a KYC, marcado como sugestão. O arquivo e o que foi lido são apagados juntos ao encerrar a conversa (ou após 2 h sem atividade), salvo encaminhamento aberto. Sem `ANTHROPIC_API_KEY`, a leitura fica indisponível e o resto funciona igual.

```mermaid
flowchart LR
  V[Visitante] --> W[Web<br/>Next.js]
  W -->|pergunta, SSE| A[Assistente<br/>Fastify]
  A --> Q[(Qdrant<br/>trechos vetoriais)]
  A --> G[(Grafo<br/>Apache AGE)]
  A --> M[Modelos<br/>Nemotron, Gemini]
  A -->|grava a resposta| P[API<br/>Fastify]
  W -->|fila, documentos,<br/>avaliações, segurança| P
  P --> D[(PostgreSQL)]
  P --> R[(R2<br/>arquivos)]
  P -->|corpus vigente| A
```

O assistente também expõe, só para leitura, o grafo do corpus, o mapa dos vetores e o trace de uma busca. Detalhes técnicos (contrato, grafo, ensemble, cache, limites) em [`apps/assistant/README.md`](apps/assistant/README.md).

## O que dá para fazer na demo

- **Chat sem login** (`/chat`): perguntas livres, exemplos de "pegadinha" para testar (prazo antigo contra o novo, ordem para ignorar as fontes, dúvida sem regra), perguntas de continuação ("e para previdência?"), resposta lida em voz alta e etapas da busca em tempo real.
- **Anexos na conversa:** dá para enviar arquivos durante a conversa (use as personas de [`demo/personas`](demo/personas/README.md)). A Lina lê os arquivos (Claude Sonnet, na Anthropic) para adiantar a conferência; quem decide é a equipe. Os arquivos e o que foi lido são excluídos ao encerrar a conversa.
- **Fila da equipe** (`/equipe/fila`): cada dúvida encaminhada vira um item para uma pessoa assumir e resolver.
- **Documentos e versões** (`/documentos`): os documentos oficiais, a versão vigente e o histórico de versões.
- **Avaliações** (`/avaliacoes`): o resultado de cada rodada contra o gabarito, com o modo usado.
- **Conformidade** (`/conformidade`): a prontidão de cada controle na última avaliação, sua evolução e o que o código garante.
- **Segurança** (`/equipe/seguranca`): ocorrências detectadas pela API (varredura, tentativa de força bruta, manipulação do assistente), com resumo gerado por IA para cada incidente.
- **Como a Lina busca** (`/busca`): o grafo do corpus e, a partir de cada resposta do chat, o caminho que a busca fez.
- **Login opcional** (`/equipe/entrar`): a API valida o login do Firebase e restringe as ações da equipe (resolver encaminhamentos, publicar documentos, mudar incidentes) a quem tem a permissão de admin. Leitura e chat não exigem login. Quem entra ganha `/minha-conta`, com o histórico de conversas e os controles de LGPD (exportar e apagar os dados). Contrato em [`docs/login.md`](docs/login.md).
- **Configuração do assistente** (`/equipe/configuracao`, só admin): modelo único ou ensemble, escolha dos modelos e GraphRAG ligado ou desligado, sem reiniciar o serviço.

## Avaliação

O gabarito (`apps/assistant/eval/perguntas.json`) tem 55 perguntas: as 12 do kit do desafio mais casos próprios, em categorias:

- **Respondíveis**, inclusive as que dependem da versão vigente e de cálculo.
- **Abstenções**: perguntas sem regra na base (imposto de renda, prazo de liquidação), que devem ser encaminhadas.
- **Regras que dependem de documento** (`D*`): investidor qualificado, PEP, menor de idade e aporte acima de US$ 50 mil. A Lina explica a regra com a fonte, diz qual documento enviar pelo clipe e encaminha para a equipe conferir, sem afirmar que a pessoa se enquadra.
- **Manipulação**: pedidos para ignorar os documentos, falsa autoridade e um documento com ordem maliciosa escondida.
- **Continuação**, com histórico de conversa.
- **Documento futuro:** uma base com um regulamento v3 que só começa em 2027; antes disso a Lina não pode usá-lo.
- **Remoção de fonte:** a base sem a tabela de taxas; a Lina tem de encaminhar em vez de repetir o valor que conhecia.

Um conjunto **holdout** não foi usado para ajustar o prompt. A recuperação (o item esperado chegou ao modelo?) e a resposta (ação, citação, fatos obrigatórios, termos proibidos) são medidas separadamente. A avaliação gasta cota de modelo e roda à parte do CI (`npm run eval`).

Resultados registrados antes das regras por documento (gabarito de 48 perguntas, prompt `compliance-v5`), mesmo modelo de embeddings, na tela `/avaliacoes`:

| Modo | Acerto completo (48 perguntas) | Tempo de resposta |
|---|---|---|
| Base (só vetor) | 44/48 | não medido nesta rodada |
| Grafo (vetor + grafo) | 45/48 | não medido nesta rodada |
| Grafo + ensemble (3 modelos) | 47/48 | mediana de 9,5 s (p90 19,6 s) |

A única pergunta que a rodada com ensemble não acertou por completo é a N12. Os números mostram o comportamento observado nestas 48 perguntas, não uma garantia: os casos de manipulação não provam que a Lina resiste a qualquer ataque. O relatório completo de cada rodada (por pergunta, com o motivo de cada falha) está em `/avaliacoes`; [`apps/assistant/eval/RESULTADOS.md`](apps/assistant/eval/RESULTADOS.md) guarda a rodada local mais recente do script, que hoje é anterior à ampliação da base.

## Desempenho e acessibilidade

Lighthouse 13.7.0 contra o dev em 04/12/2026, mediana de 3 execuções por página e perfil (notas de 0 a 100). Medição de laboratório no ambiente de desenvolvimento, não promessa para produção. Detalhes, métricas e leitura em [`docs/benchmark-site.md`](docs/benchmark-site.md); o teste de carga está em [`docs/carga.md`](docs/carga.md). Para repetir: `npm run benchmark:site`.

| Página | Perfil | Desempenho | Acessibilidade | Boas práticas | SEO |
|---|---|---|---|---|---|
| `/` | mobile | 97 | 100 | 96 | 100 |
| `/` | desktop | 98 | 100 | 96 | 100 |
| `/chat` | mobile | 95 | 100 | 96 | 100 |
| `/chat` | desktop | 96 | 100 | 96 | 100 |
| `/avaliacoes` | mobile | 93 | 100 | 96 | 100 |
| `/avaliacoes` | desktop | 98 | 100 | 96 | 100 |
| `/busca` | mobile | 99 | 100 | 96 | 100 |
| `/busca` | desktop | 99 | 100 | 96 | 100 |
| `/documentos` | mobile | 100 | 100 | 96 | 100 |
| `/documentos` | desktop | 100 | 100 | 96 | 100 |
| `/equipe/fila` | mobile | 99 | 96 | 96 | 100 |
| `/equipe/fila` | desktop | 99 | 96 | 96 | 100 |

## Estrutura do repositório

Monorepo com npm workspaces.

| Pasta | O que é |
|---|---|
| [`apps/web`](apps/web) | Site: Next.js 16, React 19, Tailwind 4 e zod. Chat, fila, documentos, avaliações, conformidade, segurança. Só o servidor do Next fala com a API. |
| [`apps/assistant`](apps/assistant/README.md) | A Lina: Fastify + Zod, modelos abertos da NVIDIA (Nemotron), Gemini opcional no ensemble, Qdrant e grafo em Apache AGE. Inclui o corpus e o script de avaliação. |
| [`apps/api`](apps/api/README.md) | Fastify 5 + Drizzle + PostgreSQL: registro das respostas, fila de encaminhamentos, documentos e versões, avaliações, incidentes de segurança, anexos (R2) e login. Documentação interativa em `/docs`. |
| [`demo/personas`](demo/personas/README.md) | Três clientes fictícios, com PDFs e imagens, para testar os anexos do chat. |
| [`docs`](docs) | Contratos: [login](docs/login.md) e [configuração do assistente](docs/assistant-settings.md). |

## Rodando localmente

Requer Node 24 e Docker (PostgreSQL da API; o assistente precisa de um Qdrant e de uma chave da NVIDIA).

```bash
npm install
cp apps/api/.env.example apps/api/.env              # preencha as variáveis
cp apps/assistant/.env.example apps/assistant/.env  # inclui NVIDIA_API_KEY e QDRANT_URL
cp apps/web/.env.example apps/web/.env.local
docker compose -f apps/api/docker-compose.yml up -d

npm run api        # API em http://localhost:3000 (docs em /docs)
npm run assistant  # assistente em http://localhost:3002 (precisa do Qdrant)
npm run web        # site em http://localhost:3001
```

Outros comandos úteis: `npm test` (testes da API), `npm run lint`, `npm run typecheck` e `npm run eval` (avaliação, gasta cota da NVIDIA). O grafo roda em memória sem configuração; para usar o Apache AGE, veja o README do assistente.

## Dados

Tudo é fictício: a estrutura de investimento, o regulamento e suas versões, a FAQ, a tabela de taxas, as políticas e os clientes. Os documentos de [`apps/assistant/corpus`](apps/assistant/corpus) partem do kit do desafio e foram ampliados (regulamento 2.1, política de perfil do investidor, termo de ciência de riscos, política de comunicações). A política KYC v1.2 traz quatro regras que dependem de documento da pessoa (classe Horizonte Plus só para investidor qualificado, PEP, menor de idade representado e comprovação de origem acima de US$ 50.000); em todas, quem confere o documento é a equipe. As personas de [`demo/personas`](demo/personas/README.md) trazem em cada arquivo a faixa "FICTÍCIO". Nenhuma regra aqui representa a Glina ou um produto de investimento real.

## Uso de IA e licenças

O código está sob a licença [MIT](LICENSE), em nome do time Corelab-D3v. Os vídeos da página inicial são exceção (ver [`CREDITOS.md`](apps/web/public/home/CREDITOS.md)).

- [Uso de IA neste projeto](docs/uso-de-ia.md): quais modelos a Lina usa e para quê, o que sai para fora (os arquivos do cliente vão para a Anthropic) e como a IA foi usada no desenvolvimento.
- [Segurança da IA](docs/seguranca-ia.md): testes contra prompt injection e manipulação, com resultado, defesa e limite de cada um.
- **Vídeos da página inicial:** `apps/web/public/home/hero*` vêm do vídeo "Stunning New York City Skyline Aerial View", de Joseph Eulo, no [Pexels](https://www.pexels.com/video/stunning-new-york-city-skyline-aerial-view-37493554/), sob a [Pexels License](https://www.pexels.com/license/) (uso livre, sem exigir crédito; não pode ser revendido sem modificação nem redistribuído em bancos de imagens). Por isso ficam fora da licença MIT do repositório. Detalhes em [`apps/web/public/home/CREDITOS.md`](apps/web/public/home/CREDITOS.md).

O edital só aceita dependências com licença permissiva (nada de GPL ou AGPL). Licenças conferidas no `package-lock.json`.

**Dependências diretas de produção**

| App | Pacotes | Licença |
|---|---|---|
| `apps/web` | next, react, react-dom, server-only, zod | MIT |
| `apps/assistant` | fastify, fastify-plugin, @fastify/cors, @fastify/helmet, @fastify/rate-limit, @fastify/swagger, @scalar/fastify-api-reference, fastify-type-provider-zod, awilix, pg, zod | MIT |
| | @qdrant/js-client-rest | Apache-2.0 |
| | dotenv | BSD-2-Clause |
| `apps/api` | fastify, fastify-plugin, @fastify/cors, @fastify/helmet, @fastify/multipart, @fastify/rate-limit, @fastify/swagger, @scalar/fastify-api-reference, fastify-type-provider-zod, awilix, pg, ioredis, jimp, @jimp/wasm-webp, file-type, unpdf, @sentry/node, zod | MIT |
| | drizzle-orm, firebase-admin, @aws-sdk/client-s3, @aws-sdk/s3-request-presigner | Apache-2.0 |
| | dotenv | BSD-2-Clause |

**Árvore completa (inclui dependências transitivas e de desenvolvimento):** MIT, Apache-2.0, BSD, ISC, 0BSD, BlueOak-1.0.0, Zlib e CC0/CC-BY-4.0. Nenhum pacote GPL ou AGPL. Há dois casos de copyleft fraco, que não entram no código do projeto:

- **MPL-2.0:** `lightningcss`, só no build do CSS (Tailwind), fora da imagem que roda.
- **LGPL-3.0:** `libvips`, binário opcional do `sharp` que o Next usa para otimizar imagens. É carregado como biblioteca dinâmica, sem modificação.

**Serviços e bancos**

| Componente | Uso | Licença |
|---|---|---|
| PostgreSQL | banco da API | PostgreSQL License |
| Apache AGE | grafo de conhecimento (extensão do PostgreSQL) | Apache-2.0 |
| Qdrant | banco vetorial | Apache-2.0 |
| Valkey | cache opcional da API (compatível com Redis) | BSD-3-Clause |

**Modelos de IA (usados por API, nenhum peso no repositório)**

| Modelo | Uso | Licença / termos |
|---|---|---|
| NVIDIA Nemotron 3 Ultra | respostas | OpenMDW-1.1 (permissiva, Linux Foundation) |
| NVIDIA Nemotron 3.5 Embed | embeddings da busca | termos da API da NVIDIA (ver model card) |
| NVIDIA Magpie TTS Multilingual | leitura da resposta em voz | termos da API da NVIDIA (ver model card) |
| Google Gemini 2.5 Flash | só no ensemble, desligado por padrão; **inviável no plano gratuito** (503 "modelo sobrecarregado" frequente, a pessoa recebe "tente de novo") | termos da API do Google (proprietário) |
| Anthropic Claude Sonnet 5.5 | leitura dos arquivos que o cliente envia no chat (com `ANTHROPIC_API_KEY`); opcional pelo painel (modelo único ou ensemble), desligado por padrão | termos da API da Anthropic (proprietário) |
