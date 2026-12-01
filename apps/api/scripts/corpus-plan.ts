/** Um documento do corpus do repositório ou uma versão ativa na API. */
export type Doc = {
	id?: string;
	filename: string;
	title: string;
	version: string;
	sha256: string;
};
export type Step =
	| { kind: "deactivate"; doc: Doc }
	| { kind: "upload"; doc: Doc };

/**
 * O que levar a API ao corpus do repositório. A API não aceita texto novo na mesma
 * versão (título + versão é único, mesmo inativo) nem versão que comece no mesmo dia
 * da ativa. Então, para cada título com diferença, desativa as versões ativas dele e
 * sobe as do repositório em ordem de nome (regulamento-v1 antes da v2, para a v2
 * encerrar a v1). Título igual ao do repositório, byte a byte, fica como está.
 */
export function planCorpus(local: Doc[], active: Doc[]): Step[] {
	const steps: Step[] = [];
	for (const title of [...new Set(local.map((d) => d.title))]) {
		const mine = local
			.filter((d) => d.title === title)
			.sort((a, b) => a.filename.localeCompare(b.filename));
		const theirs = active.filter((d) => d.title === title);
		const same =
			mine.length === theirs.length &&
			mine.every((m) => theirs.some((t) => t.sha256 === m.sha256));
		if (same) continue;
		for (const doc of theirs) steps.push({ kind: "deactivate", doc });
		for (const doc of mine) steps.push({ kind: "upload", doc });
	}
	return steps;
}
