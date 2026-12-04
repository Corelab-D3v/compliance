import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Imagem Docker enxuta; a raiz do tracing é a do monorepo (node_modules fica lá)
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  cacheComponents: true,
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  partialPrefetching: true,
  // /avaliacoes fica estática (ler searchParams re-renderiza a página inteira a cada visita);
  // só a escolha de rodadas (?rodada=…) vai para a versão dinâmica, com a mesma URL
  rewrites: async () => ({
    beforeFiles: [
      {
        source: "/avaliacoes",
        has: [{ type: "query", key: "rodada" }],
        destination: "/avaliacoes/comparar",
      },
    ],
    afterFiles: [],
    fallback: [],
  }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
