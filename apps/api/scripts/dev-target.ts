/** Só development e a máquina local: o script de ataque nunca pode bater em produção. Compara o hostname, não a string. */
export function assertDevTarget(raw: string): URL {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new Error(`URL inválida: ${raw}`);
	}
	const host = url.hostname;
	const ok =
		host === "localhost" ||
		host === "127.0.0.1" ||
		/^[a-z0-9-]+-dev\.apps\.spacego\.store$/.test(host);
	if (!ok)
		throw new Error(
			`Recusado: ${host} não é development (*-dev.apps.spacego.store) nem localhost.`,
		);
	return url;
}
