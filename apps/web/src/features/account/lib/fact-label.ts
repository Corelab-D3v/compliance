const LABELS: Record<string, string> = {
  perfil_investidor: "Perfil de investidor",
  aporte_pretendido: "Aporte pretendido",
  objetivo: "Objetivo",
  prazo: "Prazo",
  preferencia_tom: "Preferência de tom",
  idioma: "Idioma",
};

/** Rótulo do tipo do fato ("perfil_investidor" → "Perfil de investidor"); `situacao_*` → "Situação". */
export function factLabel(key: string) {
  if (key.startsWith("situacao_")) return "Situação";
  return LABELS[key] ?? key.replaceAll("_", " ");
}
