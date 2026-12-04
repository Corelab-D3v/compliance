import { isIPv4, isIPv6 } from "node:net";
import { type SQLWrapper, sql } from "drizzle-orm";

/** IP sem a parte que identifica a pessoa (LGPD): IPv4 → `a.b.c.x`, IPv6 → os 4 primeiros grupos + `::/64`. */
export function maskIp(ip: string): string {
	const v4 = ip.replace(/^::ffff:/i, "");
	if (isIPv4(v4)) return v4.replace(/\.\d+$/, ".x");
	if (!isIPv6(ip)) return "oculto";
	const [head, tail] = ip.split("::");
	const groups = head ? head.split(":") : [];
	// "::" comprime grupos de zero: só os do começo importam, então completa até 4
	if (tail !== undefined) while (groups.length < 4) groups.push("0");
	return `${groups
		.slice(0, 4)
		.map((g) => g.toLowerCase().replace(/^0+(?=.)/, ""))
		.join(":")}::/64`;
}

/** Resposta pública de uma interação: IP mascarado. O banco guarda o completo para as regras de incidente. */
export const withMaskedClientIp = <T extends { clientIp: string | null }>(
	i: T,
): T => ({ ...i, clientIp: i.clientIp && maskIp(i.clientIp) });

/**
 * Interação nas rotas de leitura sem login (/interaction, /handoff): IP mascarado e, para quem não é
 * admin, sem conversationId — com ele qualquer um abriria a conversa da pessoa no chat (?c=).
 */
export const toPublicInteraction = <
	T extends { clientIp: string | null; conversationId: string | null },
>(
	i: T,
	admin: boolean,
): T => ({
	...withMaskedClientIp(i),
	conversationId: admin ? i.conversationId : null,
});

/**
 * `maskIp` em SQL, para buscar no IP sem que o texto completo responda à busca (achar ou não o
 * último octeto entregaria o IP). IPv6: os 4 primeiros grupos como estão gravados + `::/64`.
 */
export const maskIpSql = (ip: SQLWrapper) =>
	sql`CASE WHEN ${ip} ~* ${"^(::ffff:)?\\d+\\.\\d+\\.\\d+\\.\\d+$"}
		THEN regexp_replace(regexp_replace(${ip}, ${"^::ffff:"}, '', 'i'), ${"\\.\\d+$"}, '.x')
		ELSE lower(array_to_string((string_to_array(split_part(${ip}, '::', 1), ':'))[1:4], ':')) || '::/64' END`;
