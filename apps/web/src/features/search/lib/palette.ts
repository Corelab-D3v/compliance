/** Próxima opção ativa ao apertar ↑/↓: dá a volta nas pontas; sem opção, nenhuma ativa. */
export function moveActive(current: number, delta: 1 | -1, count: number) {
  if (count === 0) return -1;
  if (current < 0) return delta === 1 ? 0 : count - 1;
  return (current + delta + count) % count;
}

/** Frase do leitor de tela para o resultado da busca. */
export function resultsMessage(count: number, loading: boolean) {
  if (loading) return "Buscando…";
  if (count === 0) return "Nenhum resultado.";
  return count === 1 ? "1 resultado." : `${count} resultados.`;
}
