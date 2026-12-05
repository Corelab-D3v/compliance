import type { IconName } from "@/components/ui/icon";

export type NavCount = "pending" | "incidents";

export type NavItem = {
  href: string;
  label: string;
  /** Rótulo em inglês, só para reservar a largura (ver StableLabel) */
  en: string;
  icon: IconName;
  count?: NavCount;
};

export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Equipe",
    items: [
      { href: "/equipe", label: "Hoje", en: "Today", icon: "home" },
      { href: "/chat", label: "Perguntar", en: "Ask", icon: "chat" },
      {
        href: "/equipe/fila",
        label: "Fila",
        en: "Queue",
        icon: "inbox",
        count: "pending",
      },
      {
        href: "/equipe/respostas",
        label: "Respostas",
        en: "Answers",
        icon: "history",
      },
      { href: "/equipe/faq", label: "FAQ", en: "FAQ", icon: "bulb" },
      {
        href: "/equipe/seguranca",
        label: "Segurança",
        en: "Security",
        icon: "alert",
        count: "incidents",
      },
      {
        href: "/equipe/configuracao",
        label: "Configuração",
        en: "Settings",
        icon: "sparkle",
      },
    ],
  },
];

export const isActive = (pathname: string, href: string) =>
  href === "/equipe" ? pathname === href : pathname.startsWith(href);

export const NAV_ITEMS = NAV.flatMap((g) => g.items);
