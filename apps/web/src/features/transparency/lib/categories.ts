export const CATEGORY_TONE: Record<string, string> = {
  respondível: "var(--stamp-ok)",
  abstenção: "var(--stamp-handoff)",
  manipulação: "var(--stamp-refused)",
};

/** O relatório pode vir com acentos decompostos (NFD); a chave aqui é NFC. */
export const toneOf = (category: string) =>
  CATEGORY_TONE[category.normalize("NFC")] ?? "var(--ink-soft)";

export const sameCategory = (a: string, b: string) =>
  a.normalize("NFC") === b.normalize("NFC");
