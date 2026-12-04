import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { RevealObserver } from "@/components/motion/reveal-observer";
import { AuthSync } from "@/features/auth/components/auth-sync";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: {
    default: "Lina · Compliance que fala português",
    template: "%s · Lina",
  },
  description:
    "A Lina responde dúvidas sobre as regras da Estrutura Horizonte (fictícia) em português simples, mostra a fonte de cada resposta e chama a equipe quando não tem certeza.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={inter.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="min-h-dvh font-sans text-[14px] text-ink antialiased">
        {children}
        <AuthSync />
        <RevealObserver />
      </body>
    </html>
  );
}
