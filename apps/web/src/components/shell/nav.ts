import type { IconName } from "@/components/ui/icon";

export type NavCount = "pending" | "incidents";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  count?: NavCount;
};

export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Assistente",
    items: [
      { href: "/", label: "Início", icon: "home" },
      { href: "/chat", label: "Perguntar à Lina", icon: "chat" },
    ],
  },
  {
    label: "Base oficial",
    items: [{ href: "/documentos", label: "Documentos", icon: "docs" }],
  },
  {
    label: "Qualidade",
    items: [
      { href: "/avaliacoes", label: "Avaliações", icon: "trend" },
      { href: "/conformidade", label: "Conformidade", icon: "shield" },
    ],
  },
  {
    label: "Equipe",
    items: [
      {
        href: "/equipe/fila",
        label: "Encaminhamentos",
        icon: "inbox",
        count: "pending",
      },
      {
        href: "/equipe/seguranca",
        label: "Segurança",
        icon: "alert",
        count: "incidents",
      },
    ],
  },
];

export const NAV_ITEMS = NAV.flatMap((g) => g.items);
