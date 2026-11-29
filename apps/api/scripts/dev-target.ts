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

/** Recusa de redirect: o script encerra em vez de contar como resposta. */
export class RedirectRefused extends Error {}

/** fetch que não segue redirect: um 3xx de development para produção faria o script bater em produção. */
export async function devFetch(url: URL, init?: RequestInit) {
	const res = await fetch(url, { ...init, redirect: "manual" });
	if (res.status >= 300 && res.status < 400)
		throw new RedirectRefused(
			`Recusado: ${url.origin} respondeu ${res.status} (redirect para ${res.headers.get("location") ?? "?"}); o script não segue redirects.`,
		);
	return res;
}
