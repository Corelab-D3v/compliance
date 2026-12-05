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
    label: "Equipe",
    items: [
      { href: "/equipe", label: "Hoje", icon: "home" },
      { href: "/chat", label: "Perguntar", icon: "chat" },
      {
        href: "/equipe/fila",
        label: "Fila",
        icon: "inbox",
        count: "pending",
      },
      { href: "/equipe/respostas", label: "Respostas", icon: "history" },
      { href: "/equipe/faq", label: "FAQ", icon: "bulb" },
      {
        href: "/equipe/seguranca",
        label: "Segurança",
        icon: "alert",
        count: "incidents",
      },
      {
        href: "/equipe/configuracao",
        label: "Configuração",
        icon: "sparkle",
      },
    ],
  },
];

export const isActive = (pathname: string, href: string) =>
  href === "/equipe" ? pathname === href : pathname.startsWith(href);

export const NAV_ITEMS = NAV.flatMap((g) => g.items);
