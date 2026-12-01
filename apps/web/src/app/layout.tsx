import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import { AppShell } from "@/components/shell/app-shell";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  axes: ["SOFT", "opsz"],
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
  themeColor: "#17443e",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} ${fraunces.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: estado do menu antes da pintura
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("lina:sidebar")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh font-sans text-[14px] text-ink antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
