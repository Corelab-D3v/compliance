/** Violação de unicidade do Postgres (23505). O Drizzle embrulha o erro do pg em `cause`. */
export function isUniqueViolation(error: unknown): boolean {
	const code = (e: unknown) => (e as { code?: unknown } | null)?.code;
	return (
		code(error) === "23505" ||
		code((error as { cause?: unknown } | null)?.cause) === "23505"
	);
}
