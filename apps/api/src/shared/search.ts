import { and, type SQL, type SQLWrapper, sql } from "drizzle-orm";
import { z } from "zod";

/** `q` das listas: texto livre, sem acento nem maiúscula importando. */
export const SearchQuerySchema = z.string().trim().min(2).max(100).optional();

const ACCENTED = "ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ";
const PLAIN = "AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn";

/** Minúsculas e sem acento, igual nos dois lados (JS e SQL). */
export const fold = (s: string) =>
	s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// translate antes do lower: com locale C o lower só mexe em ASCII
const foldSql = (x: SQL) => sql`lower(translate(${x}, ${ACCENTED}, ${PLAIN}))`;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/**
 * Cada termo de `q` precisa aparecer em algum dos campos (AND por termo).
 * shortcut: LIKE '%termo%' sem índice (varre a tabela); trocar por pg_trgm + GIN se o volume crescer.
 */
export function matchTerms(q: string | undefined, fields: SQLWrapper[]) {
	if (!q) return undefined;
	const text = foldSql(sql`concat_ws(' ', ${sql.join(fields, sql`, `)})`);
	const terms = fold(q).split(/\s+/).filter(Boolean);
	return and(
		...terms.map((t) => sql`${text} LIKE ${`%${escapeLike(t)}%`} ESCAPE '\\'`),
	);
}
