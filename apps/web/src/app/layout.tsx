import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { RevealObserver } from "@/components/motion/reveal-observer";
import { Translator } from "@/components/preferences/translator";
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#15171b" },
  ],
  colorScheme: "light dark",
  // Teclado virtual encolhe o layout (dvh): o campo do chat sobe junto, em vez de ficar atrás dele
  interactiveWidget: "resizes-content",
};

const PREFERENCES = `try{var d=document.documentElement,t=localStorage.getItem("lina:theme");if(t!=="dark"&&t!=="light")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.theme=t;d.style.colorScheme=t;if(localStorage.getItem("lina:lang")==="en"){d.dataset.lang="en";d.lang="en"}if(localStorage.getItem("lina:admin")==="1")d.dataset.admin=""}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={inter.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      {/* biome-ignore lint/style/noHeadElement: layout raiz do App Router */}
      <head>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: tema e idioma antes da primeira pintura
          dangerouslySetInnerHTML={{ __html: PREFERENCES }}
        />
      </head>
      <body className="min-h-dvh font-sans text-[14px] text-ink antialiased">
        {children}
        <AuthSync />
        <RevealObserver />
        <Translator />
      </body>
    </html>
  );
}
