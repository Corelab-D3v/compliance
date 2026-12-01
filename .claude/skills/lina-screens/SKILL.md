---
name: lina-screens
description: Padrões de layout por tipo de tela do front da Lina (painel, biblioteca de documentos, relatório de avaliação, caixa de entrada da equipe, incidentes, chat). Use ao criar ou refazer uma página em apps/web/src/features, junto com lina-design-system.
---

# Lina · padrões de tela

Toda página segue: `PageHeader` (eyebrow opcional, título serif, frase de apoio, ação principal à direita) → faixa de números (quando houver) → conteúdo. Largura máxima `max-w-[1480px]`, `px-4 sm:px-7`, `pt-6 pb-12`, blocos separados por `space-y-5`.

## Painel (Início)
Referência: GRC Trail "Compliance overview", Noticeline.
- Saudação + data das regras; título; dois botões (fila e perguntar).
- **Faixa de ação**: se houver pendência, um aviso de linha única com o que fazer ("17 perguntas esperam a equipe" → Responder).
- Faixa de números num cartão só, com divisórias, cada número com barra segmentada e legenda.
- Grade 1.55fr / 1fr: gráfico + "Precisa de atenção"; tabela + base oficial.

## Biblioteca (Documentos)
Referência: Kayan (Document Vault), GRC Trail (Policies).
- Resumo por situação (vigentes, revogados, desativados) como abas com contagem.
- Busca + tipo à esquerda; alternância **Lista / Grade** à direita.
- Lista = tabela: ícone do arquivo, nome + versão, vigência (de → até), situação, atualizado, menu.
- Grade = cartões com ícone, nome, vigência e situação.
- Detalhe do documento: leitor à esquerda, ficha (versão, vigência, histórico de versões) à direita.

## Relatório (Avaliações, Conformidade)
Referência: Noticeline, Scarlet.
- Número principal grande em serif com a variação contra a rodada anterior.
- Tabela de rodadas com barra de acerto por linha e situação.
- "Como ler" / metodologia em quadro `bg-callout` no fim, nunca no topo.
- Caderno de questões: abas por categoria + linhas expansíveis.

## Caixa de entrada (Encaminhamentos, Segurança)
Referência: GRC Trail, Help desks (Front, Intercom).
- Três colunas no desktop largo (`xl`): lista (380px, rolagem própria, altura da janela) | conversa + resposta | painel "Detalhes" (300px) com ficha e arquivos. Abaixo de `xl` o painel desce. Lembre: o zoom do app não muda as media queries, use `xl` e não `2xl`.
- Lista: abas por situação com contagem, item com protocolo/IP, título em 2 linhas, tempo relativo, ponto de situação. Item ativo com borda `border-teal` e `bg-surface`.
- Detalhe: cabeçalho com título serif, protocolo e situação; ficha em grade de 4; corpo em seções com rótulo (eyebrow); ações fixas no rodapé do cartão.
- No celular, lista e detalhe empilham; o item ativo rola até o detalhe.

## Chat
- Estado vazio: rosto da Lina, saudação serif centralizada ("Boa noite. O que você quer conferir?"), sugestões e pegadinhas.
- Coluna central de leitura (max 780px), composer fixo embaixo, fontes como cartões citáveis.
- A Lina aparece como avatar ao lado de cada resposta dela.

## Checagem visual
Capturar a página em 1440×900, 1366×768 e 390×844 e olhar: alinhamento das bordas, rótulos cortados, textos que quebram feio, rolagem horizontal.
