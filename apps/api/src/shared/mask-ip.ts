import { isIPv4, isIPv6 } from "node:net";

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
