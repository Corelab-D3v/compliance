---
name: lina-design-system
description: Sistema visual do front da Lina (apps/web): tokens, tipografia, casca com barra lateral recolhível, botões, cartões, etiquetas, tabelas e quando usar a Lina na tela. Use antes de criar ou mudar qualquer tela, componente ou estilo em apps/web.
---

# Lina · sistema visual

Painel de compliance para uma estrutura de investimento fictícia. Quem usa: o visitante que pergunta e a equipe que confere. O tom é **sóbrio e confiável**, de produto B2B de conformidade: superfícies brancas sobre fundo neutro claro, verde-petróleo como marca, laranja só para atenção. O calor vem da Lina, não do fundo.

Referências (Dribbble/Behance, 2026-11-30): GRC Trail (barra lateral agrupada, agente na busca do topo), Compliance Watchtower, Validation Queue, Kayan AI Policy (coleções em cartões, seleção escura), Atrium (assistente responde com cartões de ação), AI Customer Support/Fin (caixa de entrada em 3 colunas com painel de detalhes), Syngri (base de conhecimento em tabela).

## Tokens (só eles; nunca cor crua do Tailwind)

Definidos em `apps/web/src/app/globals.css`. Tema claro apenas.

| Papel | Token |
|---|---|
| Fundo da página (neutro #f4f3ef) / cartão (branco) / cartão interno | `bg-bg` / `bg-surface` / `bg-surface-2`, `bg-surface-3` |
| Linhas | `border-border` (padrão), `border-border-strong` (campos, botões de contorno) |
| Texto | `text-ink` (principal), `text-ink-soft` (apoio), `text-ink-faint` (metadado) |
| Marca | `bg-sidebar` / `bg-teal-strong` (ação principal), `text-teal`, `bg-teal-soft` |
| Atenção | `text-orange`, `bg-orange-soft`, `bg-callout` (quadro de leitura) |
| Situação | `Pill` com tons `green`, `orange`, `blue`, `gray`, `purple` (sempre com texto) |
| Séries de gráfico | `--series-1..4` (ordem fixa; ver skill `dataviz`) |
| Erro / ok | `text-danger`, `text-success` |

## Tipografia

- Títulos de página: `serif` (Fraunces) 28–32px, `text-ink`, sem negrito extra.
- Título de cartão: Inter 15px `font-medium`.
- Corpo: Inter 14px; metadado 12–12.5px `text-ink-faint`.
- Rótulo de seção (eyebrow): 11px, `uppercase tracking-[0.12em] text-ink-faint`.
- Números: `tabular-nums`; números grandes em `serif` 30–34px.

## Casca

- `components/shell/app-shell.tsx`: barra lateral verde-petróleo com grupos (**Assistente**, **Base oficial**, **Qualidade**, **Equipe**). Item ativo = pílula `bg-surface` com texto `text-ink`. Contagens (pendentes, incidentes) à direita do item.
- **Recolhível**: 248px aberta, 76px fechada (só ícones com dica). Estado em `localStorage["lina:sidebar"]` e no atributo `data-sidebar` do `<html>` (script inline no layout evita o pulo). Atalho `Ctrl/⌘ + B`. A largura vem da variável CSS `--sidebar-w`; o conteúdo usa `lg:pl-[var(--sidebar-w)]`.
- Barra do topo (`components/shell/top-bar.tsx`): trilha da página à esquerda, "Pergunte à Lina" no centro (vai para `/chat?q=`), sino e avatar à direita. Páginas **não** desenham outra barra de busca.
- No celular: topo verde com menu que abre a gaveta.

## Peças

- Cartão: `.card` (raio 16, borda + sombra bem leve). Cabeçalho de cartão: título à esquerda, link "Ver tudo →" `text-ink-soft` à direita, `px-5 pt-4`.
- Botões: `solidButton` (verde, ação principal, um por área) e `outlineButton` de `components/ui/page-header.tsx`. Pressionar = `active:scale-[0.97]`.
- Abas de filtro: pílulas `h-8` com contagem; ativa `bg-teal-strong text-on-accent`.
- Tabela: cabeçalho 12px `text-ink-faint`, linhas `border-t border-border`, hover `bg-surface-2/60`, linha inteira clicável quando abre detalhe.
- Estado vazio: ícone em quadrado `bg-surface-2`, uma frase do que acontece e a ação seguinte. Nunca "Nenhum dado".
- Movimento: só `ease-out` (`--ease-out`), 150–250ms, sem mola/quique. Entradas com `animate-rise`.

## A Lina na tela

Use a Lina (`components/ui/lina.tsx` / avatar) **só onde ela age ou fala**:
- ela respondeu algo (bolha "O que a Lina respondeu");
- ela sugere uma próxima ação (quadro "A Lina sugere…" com base em dados reais);
- ponto de entrada para perguntar (topo, rodapé da barra lateral, estado vazio do chat);
- no painel da home, "Separei o que precisa de você": cartões de ação gerados dos dados (fila, última prova, incidentes).
Não usar como enfeite em cabeçalho, nem em telas da equipe sem fala dela.

## Antes de entregar

- Rodar `pages.mjs`/Playwright em 1440, 1366 (zoom do app) e 390; olhar cada captura.
- `npx tsc --noEmit` e `npx biome check <arquivos mexidos>` (nunca `--write` em `src` inteiro).
- Só dados fictícios; textos em português simples, voz ativa.
