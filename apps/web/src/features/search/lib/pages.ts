import type { IconName } from "@/components/ui/icon";
import { rank, score, terms } from "./match";

export type ConsolePage = {
  title: string;
  /** Onde fica (página-mãe ou "Site público"). */
  where: string;
  href: string;
  icon: IconName;
  /** Outras palavras que a equipe usa para chegar aqui. */
  keywords?: string;
};

/** Páginas e seções do console, mais as páginas públicas que a equipe consulta. Filtradas no navegador: são fixas. */
export const PAGES: ConsolePage[] = [
  {
    title: "Hoje",
    where: "Console",
    href: "/equipe",
    icon: "home",
    keywords: "início painel resumo",
  },
  {
    title: "Pede você agora",
    where: "Hoje",
    href: "/equipe#agora",
    icon: "home",
    keywords: "atenção pendências",
  },
  {
    title: "Últimas perguntas",
    where: "Hoje",
    href: "/equipe#ultimas",
    icon: "home",
  },
  {
    title: "Fila",
    where: "Console",
    href: "/equipe/fila",
    icon: "inbox",
    keywords: "encaminhamentos senhas handoff responder",
  },
  {
    title: "Pendentes",
    where: "Fila",
    href: "/equipe/fila?status=pending",
    icon: "inbox",
    keywords: "encaminhamentos esperando",
  },
  {
    title: "Em andamento",
    where: "Fila",
    href: "/equipe/fila?status=in_progress",
    icon: "inbox",
    keywords: "encaminhamentos",
  },
  {
    title: "Resolvidos",
    where: "Fila",
    href: "/equipe/fila?status=resolved",
    icon: "inbox",
    keywords: "encaminhamentos respondidos",
  },
  {
    title: "Respostas",
    where: "Console",
    href: "/equipe/respostas",
    icon: "history",
    keywords: "auditoria registradas interações",
  },
  {
    title: "Respondidas",
    where: "Respostas",
    href: "/equipe/respostas?action=responder",
    icon: "history",
    keywords: "com fonte",
  },
  {
    title: "Encaminhadas",
    where: "Respostas",
    href: "/equipe/respostas?action=abster_e_encaminhar",
    icon: "history",
    keywords: "abstenção",
  },
  {
    title: "Recusadas",
    where: "Respostas",
    href: "/equipe/respostas?action=manter_fontes",
    icon: "history",
    keywords: "manipulação instrução",
  },
  {
    title: "Segurança",
    where: "Console",
    href: "/equipe/seguranca",
    icon: "alert",
    keywords: "incidentes ocorrências ataques ip",
  },
  {
    title: "Alertas abertos",
    where: "Segurança",
    href: "/equipe/seguranca?status=open#alertas",
    icon: "alert",
    keywords: "incidentes",
  },
  {
    title: "Alertas em análise",
    where: "Segurança",
    href: "/equipe/seguranca?status=acknowledged#alertas",
    icon: "alert",
    keywords: "incidentes",
  },
  {
    title: "Alertas resolvidos",
    where: "Segurança",
    href: "/equipe/seguranca?status=resolved#alertas",
    icon: "alert",
    keywords: "incidentes",
  },
  {
    title: "Regras de detecção",
    where: "Segurança",
    href: "/equipe/seguranca#regras",
    icon: "alert",
    keywords: "varredura força bruta abuso upload",
  },
  {
    title: "Configuração",
    where: "Console",
    href: "/equipe/configuracao",
    icon: "sparkle",
    keywords:
      "modelo votação ensemble grafo graphrag como ela busca quem responde",
  },
  {
    title: "Documentos",
    where: "Site público",
    href: "/documentos",
    icon: "docs",
    keywords: "base oficial regulamento versões",
  },
  {
    title: "Avaliações",
    where: "Site público",
    href: "/avaliacoes",
    icon: "chart",
    keywords: "gabarito rodadas acerto",
  },
  {
    title: "Como a Lina busca",
    where: "Site público",
    href: "/busca",
    icon: "search",
    keywords: "grafo fusão",
  },
];

/** Atalhos mostrados com a busca vazia ou sem resultado. */
export const SHORTCUTS = PAGES.filter(
  (p) => p.where === "Console" || p.href === "/documentos",
);

export function searchPages(query: string, max = 6) {
  const ts = terms(query);
  return rank(PAGES, (p) => score(ts, p.title, p.where, p.keywords ?? ""), max)
    .hits;
}
