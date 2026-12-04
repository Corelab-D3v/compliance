const SPLIT = "; a Lina respondeu: ";
const PREFIX = "Você perguntou: ";

/** "Você perguntou: …; a Lina respondeu: …" em duas partes; formato desconhecido → null (fica inteiro). */
export function splitMemory(text: string) {
  const at = text.indexOf(SPLIT);
  if (!text.startsWith(PREFIX) || at < 0) return null;
  return {
    asked: text.slice(PREFIX.length, at),
    answered: text.slice(at + SPLIT.length),
  };
}
