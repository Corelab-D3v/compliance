import type { IconName } from "@/components/ui/icon";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  team?: boolean;
};

export const NAV: NavItem[] = [
  { href: "/", label: "Início", icon: "home" },
  { href: "/chat", label: "Chat", icon: "chat" },
  { href: "/documentos", label: "Documentos", icon: "docs" },
  { href: "/avaliacoes", label: "Avaliações", icon: "trend" },
  { href: "/conformidade", label: "Conformidade", icon: "shield" },
  { href: "/equipe/fila", label: "Encaminhamentos", icon: "inbox", team: true },
  { href: "/equipe/seguranca", label: "Segurança", icon: "alert", team: true },
];
