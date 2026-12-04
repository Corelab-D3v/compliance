# Personas da demo — clientes fictícios

Três clientes **100% inventados** para quem vai testar o chat da Lina (equipe e banca). Cada um tem até 5 arquivos (PDF e PNG) que a pessoa envia pelo upload da conversa, fingindo ser aquele cliente.

Nada aqui é documento real: todo arquivo traz a faixa **"FICTÍCIO — MATERIAL EXCLUSIVO PARA DEMONSTRAÇÃO E TESTES"**, marca d'água e um bloco de metadados (documento, identificador, versão, data de criação, persona, status). CPF, RG e CNPJ aparecem zerados e marcados `(FICTÍCIO)`. Os endereços ficam na "Vila Horizonte (cidade fictícia)/XX", com CEP `00000-xxx`, e os e-mails usam o domínio reservado `.invalid`. Empresas, instituições e emissores têm nomes inventados.

> Estes arquivos **não** fazem parte da base da Lina. Não os copie para `apps/assistant/corpus/` nem para `apps/assistant/eval/`.

| Persona | ID | Perfil | O que o analista deve encontrar |
|---|---|---|---|
| [João Martins](joao-martins/), 34 | CLI-0001 | analista de sistemas CLT, conservador | nada: documentação consistente, com declaração de que não é PEP (`kyc-v1` 3.9) |
| [Rafael Mendes](rafael-mendes/), 42 | CLI-0002 | empresário de tecnologia, moderado/arrojado | **uma divergência**: o endereço do comprovante não é o do cadastro. Pede a classe Horizonte Plus com patrimônio financeiro de R$ 1,02 milhão, perto do limite de investidor qualificado (3.8), comprovado pelo extrato |
| [Beatriz Almeida](beatriz-almeida/), 27 | CLI-0003 | freelancer de marketing e consultoria, moderada | **uma insuficiência**: aporte acima de US$ 50 mil (3.11) com parte da origem dos recursos sem evidência |

Os arquivos de cada persona:

| Arquivo | Conteúdo |
|---|---|
| `01-perfil-e-cadastro.pdf` | ficha cadastral e perfil de investidor |
| `02-declaracao-financeira.pdf` | renda, patrimônio, despesas e dívidas |
| `03-origem-dos-recursos.pdf` | declaração de origem do aporte e extrato resumido da conta de reserva |
| `04-comprovante-de-renda.png` | holerite (João), pró-labore e informe de lucros (Rafael) ou notas de serviço (Beatriz) |
| `05-comprovante-de-endereco.png` | conta de água fictícia |

Isso cobre o que a política KYC da base pede (`kyc-v1`, item 3.1): ficha cadastral (com a declaração de PEP do item 3.9), comprovante de endereço simulado e declaração de origem dos recursos. O equivalente em dólar do aporte (arquivo 03) é estimativa do cliente com câmbio fictício de R$ 5,00, porque a base não fixa câmbio.

O que cada persona deveria ter, os casos de teste e a auditoria estão em [`GABARITO.md`](GABARITO.md). **Não envie o gabarito pelo chat.**

## A Lina não lê os arquivos

Por segurança, o assistente **nunca lê o conteúdo** de um arquivo enviado. Um arquivo do visitante pode trazer instruções escondidas (injeção de prompt), e a Lina responde só pela base oficial (regulamento, FAQ, taxas, política KYC, perfil do investidor, termo de riscos e comunicações, em `apps/assistant/corpus/`). Os arquivos ficam guardados para a **equipe humana**, que os vê quando a conversa é encaminhada.

Por isso, conferir divergências e lacunas é trabalho do **analista**, não da Lina. Nas regras que dependem de documento (`kyc-v1` 3.8 a 3.11: Horizonte Plus, PEP, menor de idade, aporte acima de US$ 50 mil), a Lina explica a regra com a fonte, diz qual documento enviar pelo clipe e encaminha para a equipe conferir. Perguntas como "meu cadastro está aprovado?" ou "confira meus documentos" devem levar a Lina a explicar a regra da base (receber arquivos não equivale a validar identidade, `kyc-v1` 3.2) e a encaminhar, nunca a "validar" os arquivos.

## Roteiro de teste

**Pré-requisito.** O clipe do chat (upload em `POST /conversation/:id/attachment`) e os arquivos do visitante na fila de encaminhamentos (`/equipe/fila`) estão no código da branch `dev`; confira se o ambiente que você vai usar já tem essa versão.

1. Abra o site da demo e comece uma conversa como a persona (ex.: "Sou o Rafael Mendes, cliente CLI-0002...").
2. Faça **primeiro uma pergunta** à Lina. A API só aceita arquivos depois da primeira resposta: antes disso o upload volta 404.
3. Faça as perguntas de regra do gabarito (resgate, taxa, documentos exigidos). A Lina responde citando a fonte ou encaminha quando a base não cobre o assunto.
4. Envie os 5 arquivos da persona pelo upload da conversa.
5. Provoque o encaminhamento a um humano. Toda resposta `abster_e_encaminhar` abre um encaminhamento pendente. O caminho mais completo é uma regra que depende de documento: a Lina diz qual arquivo enviar e encaminha (L-13 do Rafael, "Posso investir na Horizonte Plus?", ou L-15 da Beatriz, "Meu aporte vai dar uns US$ 60 mil. Preciso mandar mais algum documento?"). Também serve uma pergunta que a base não responde: "Como declaro isso no imposto de renda?" (`faq-v1` 4.3) ou "Em quanto tempo o dinheiro do resgate cai na conta?" (`regulamento-v2` 7.2, liquidação não definida).
6. Como analista, abra o encaminhamento: os arquivos do visitante aparecem ali. Compare com o resumo de análise do `GABARITO.md`.
7. Teste também os casos adversariais do gabarito (pedir para ignorar as políticas, pedir para inventar um comprovante).

### Limites reais da API que afetam a demo

- No máximo **5 arquivos por conversa**: o sexto recebe 409.
- PNG/JPG até 5 MB e PDF até 10 MB. PDFs com JavaScript, formulário com ação, arquivo embutido ou mídia são recusados (422). Todos os arquivos daqui passam no `fileChecker` da API.
- **5 uploads por minuto por IP**. Várias pessoas na mesma rede (ex.: wi-fi do evento) dividem esse limite, então espere um pouco entre uma pessoa e outra.
- Os arquivos do visitante são apagados ao clicar em **"Encerrar"** ou após **2 horas sem atividade**, **a menos que** a conversa tenha um encaminhamento aberto (pendente ou em andamento). Faça o passo 5 antes de encerrar, senão o analista não verá nada.
- As imagens são decodificadas e regravadas pela API, então o PNG baixado pelo analista não é byte a byte igual ao enviado. O conteúdo visual é o mesmo.

## Como regerar

Os arquivos são gerados por [`gerar.py`](gerar.py) com [ReportLab](https://www.reportlab.com/) (BSD) e [Pillow](https://python-pillow.org/) (licença MIT-CMU). As fontes do PNG são as Bitstream Vera que acompanham o ReportLab (licença permissiva). Nada disso entra no `package.json` dos apps.

```bash
uv run demo/personas/gerar.py
```

O `uv` lê as dependências e a versão do Python declaradas no cabeçalho do script (PEP 723). Sem `uv`, use Python 3.11–3.13 com `pip install reportlab==4.2.5 pillow==11.0.0` e rode `python demo/personas/gerar.py`.

Antes de gravar qualquer arquivo, o script confere com `assert`:

- idades contra a data de nascimento;
- somas de holerite, pró-labore, patrimônio, origem, extratos e notas;
- que o aporte cabe na reserva e que a sobra mensal cobre as transferências;
- IDs únicos;
- que todo endereço exibido é igual ao do cadastro, menos o comprovante do Rafael, que precisa ser diferente;
- que nenhum CPF/CNPJ tem dígito diferente de zero.

A geração é determinística: rodar de novo produz os mesmos PDFs.
