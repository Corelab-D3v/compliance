// Mesma regra da API (faq-drafts/services/faq-version.ts): só para prever na tela; quem numera é a API.

/** "1.1" → "1.2". */
export const nextVersion = (version: string) => {
  const [major, minor = "0"] = version.split(".");
  return `${major}.${Number(minor) + 1}`;
};

/** Próximos `n` itens depois de `last`: "4.9", 2 → ["4.10", "4.11"]. */
export const nextItems = (last: string, n: number) => {
  const parts = last.split(".");
  const base = Number(parts.pop());
  return Array.from({ length: n }, (_, i) =>
    [...parts, base + i + 1].join("."),
  );
};
