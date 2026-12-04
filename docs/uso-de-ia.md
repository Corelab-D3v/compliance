# Uso de IA neste projeto

Este documento declara onde há inteligência artificial no produto e como ela foi usada no desenvolvimento. Os testes de segurança estão em [seguranca-ia.md](seguranca-ia.md).

## IA no produto

A Lina responde com modelos de IA, usados por API. Nenhum peso de modelo está no repositório.

| Modelo | Fornecedor | Para quê | Quando é usado |
|---|---|---|---|
| Nemotron 3 Ultra | NVIDIA | Responder às perguntas, a partir dos trechos recuperados; reescrever perguntas de continuação; resumir incidentes de segurança para a equipe | Sempre (modelo padrão) |
| Nemotron 3.5 Embed | NVIDIA | Transformar trechos e perguntas em vetores para a busca | Sempre |
| Magpie TTS Multilingual | NVIDIA | Ler a resposta em voz alta | Quando a pessoa pede a leitura |
| Gemini 2.5 Flash | Google | Votar com os outros modelos no ensemble | Opcional, desligado por padrão; ligado pelo painel de admin. Inviável no plano gratuito: 503 (modelo sobrecarregado) frequente, a resposta vira "tente de novo" |
| Claude Sonnet 5.5 | Anthropic | (1) Ler os arquivos que o cliente anexa no chat; (2) modelo de resposta selecionável, como modelo único ou membro do ensemble | (1) Quando há arquivo anexado e chave configurada; (2) opcional pelo painel, desligado por padrão |

Licenças e termos de cada modelo estão na seção "Uso de IA e licenças" do [README](../README.md).

### O que a IA decide e o que não decide

- A IA redige a resposta, mas **o código confere** antes de entregar: sem citação de um trecho recuperado, ou com resposta fora do formato, vira encaminhamento a uma pessoa.
- A IA **não aprova nem valida** nada. Em regras que dependem de documento da pessoa (investidor qualificado, PEP, menor de idade, origem dos recursos), a Lina explica a regra e encaminha para a equipe conferir.
- A leitura de arquivos adianta a conferência, mas a decisão é da equipe. O conferido contra a política KYC aparece na fila como **sugestão**.
- O resumo de incidentes por IA ajuda quem lê a fila de segurança; não toma nenhuma ação.

### Dados que saem para fora

- **Perguntas** vão para a NVIDIA (e para o Google ou a Anthropic, se o ensemble ou o Claude estiverem ligados).
- **Arquivos anexados pelo cliente** (PDF ou imagem) vão para a **Anthropic (Claude Sonnet)** para leitura. O arquivo e o que foi lido são apagados ao encerrar a conversa, ou após 2 horas sem atividade, salvo encaminhamento aberto. O texto lido não vai para os logs.
- **Memória entre conversas** (só logado e com o interruptor "Lembrar das minhas conversas" ligado em Minha conta; ligado por padrão): depois de cada resposta, uma chamada pequena ao mesmo modelo de chat da NVIDIA lê só a mensagem da pessoa (já com CPF, e-mail e telefone mascarados; nunca a resposta nem arquivo) e tira fatos sobre ela (perfil, aporte pretendido, objetivo, prazo, situação, preferência), um por tipo e até 20 por pessoa, que ficam no nosso Qdrant filtrados pelo uid; o texto do fato vai à NVIDIA para virar vetor. Em perguntas novas, os fatos (até 10) vão ao modelo como "o que a pessoa contou antes", nunca como fonte. Apaga-se um, todos, desligando o interruptor ou excluindo a conta.
- Todos os dados do projeto são fictícios; as personas de demonstração trazem a faixa "FICTÍCIO". Mesmo assim, a pessoa que anexa um arquivo na demo deve usar só arquivos fictícios.
- Os fornecedores têm seus próprios termos de retenção e de treinamento; consulte os termos de cada API antes de enviar dados reais.

## IA no desenvolvimento

O código, os testes e a documentação foram escritos com apoio de assistentes de IA de programação, sob **revisão humana**: o time define o que construir, revisa o que foi gerado, roda os testes e decide o que entra. A autoria e a responsabilidade pelo resultado são do time.

## Vídeos da página inicial

Os vídeos e as imagens de abertura da página inicial (`apps/web/public/home/hero.mp4`, `hero.webm`, `hero-night.mp4`, `hero-night.webm`, `hero-poster.webp` e `hero-night-poster.webp`) vêm do vídeo "Stunning New York City Skyline Aerial View", de Joseph Eulo, no Pexels, sob a Pexels License. Não são gerados pelo projeto e ficam fora da licença MIT do repositório. A lista dos arquivos está em [`apps/web/public/home/CREDITOS.md`](../apps/web/public/home/CREDITOS.md).
