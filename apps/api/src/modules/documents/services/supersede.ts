type Period = { validFrom: string; validTo: string | null };

const dayBefore = (iso: string) =>
	new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000)
		.toISOString()
		.slice(0, 10);

/**
 * Versão nova de um documento (mesmo título) encerra a anterior no dia antes de começar.
 * Começar no mesmo dia ou antes da vigente criaria sobreposição: é conflito.
 */
export function supersede(
	previous: Period | null,
	newFrom: string,
): { conflict: true } | { previousValidTo: string | null } {
	if (!previous) return { previousValidTo: null };
	if (newFrom <= previous.validFrom) return { conflict: true };
	const end = dayBefore(newFrom);
	return {
		previousValidTo:
			previous.validTo && previous.validTo < end ? previous.validTo : end,
	};
}
