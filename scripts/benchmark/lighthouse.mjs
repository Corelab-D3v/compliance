#!/usr/bin/env node
// Benchmark do site com Lighthouse (Apache-2.0, via npx) contra o DEV. Nunca produção.
// Cada página × perfil (mobile = padrão do Lighthouse, desktop = --preset=desktop) roda RODADAS vezes
// e guarda a MEDIANA de cada nota e métrica. Os relatórios completos ficam num diretório temporário;
// no repo vai só o JSON resumido em docs/benchmark/lighthouse-AAAA-MM-DD.json.
//
// As páginas chamam a API no servidor do Next. Cada rodada gera poucas chamadas, e o script espera
// PAUSA_S entre rodadas para ficar longe do limite de 50 req/min por IP da API.
//
// Uso: npm run benchmark:site   (BENCH_WEB só aceita hosts com "-dev.")
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const WEB = process.env.BENCH_WEB ?? "https://compliance-web-dev.apps.spacego.store";
const LIGHTHOUSE = "lighthouse@13.7.0";
const PAGINAS = ["/", "/chat", "/avaliacoes", "/busca", "/documentos", "/equipe/fila"];
const PERFIS = ["mobile", "desktop"];
const RODADAS = 3;
const PAUSA_S = 20;
const CATEGORIAS = ["performance", "accessibility", "best-practices", "seo"];
const METRICAS = {
	lcp: "largest-contentful-paint",
	cls: "cumulative-layout-shift",
	tbt: "total-blocking-time",
	fcp: "first-contentful-paint",
};

if (!new URL(WEB).hostname.includes("-dev.")) {
	console.error(`Recusado: ${WEB} não parece o ambiente de dev.`);
	process.exit(1);
}

const mediana = (xs) => {
	const s = [...xs].sort((a, b) => a - b);
	return s.length % 2 ? s[s.length / 2 - 0.5] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

const dir = mkdtempSync(join(tmpdir(), "lighthouse-"));

function rodar(pagina, perfil) {
	const saida = join(dir, "run.json");
	const args = [
		"--yes",
		LIGHTHOUSE,
		WEB + pagina,
		"--output=json",
		`--output-path=${saida}`,
		"--chrome-flags=--headless=new --no-sandbox",
		"--quiet",
		`--only-categories=${CATEGORIAS.join(",")}`,
	];
	if (perfil === "desktop") args.push("--preset=desktop");
	execFileSync("npx", args, { stdio: ["ignore", "inherit", "inherit"] });
	return JSON.parse(readFileSync(saida, "utf8"));
}

// Auditorias que não passaram, nas categorias de acessibilidade e desempenho (para a leitura do relatório)
function reprovadas(lhr) {
	const ids = new Set(
		["accessibility", "performance"].flatMap((c) =>
			lhr.categories[c].auditRefs.filter((r) => r.weight > 0 || r.group?.startsWith("a11y")).map((r) => r.id),
		),
	);
	return [...ids]
		.map((id) => lhr.audits[id])
		.filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== "informative")
		.map((a) => ({ id: a.id, titulo: a.title, nota: a.score, valor: a.displayValue ?? null }));
}

const resultados = [];
let versao = "";
let primeira = true;
for (const pagina of PAGINAS) {
	for (const perfil of PERFIS) {
		const rodadas = [];
		for (let i = 0; i < RODADAS; i++) {
			if (!primeira) await sleep(PAUSA_S * 1000);
			primeira = false;
			const lhr = rodar(pagina, perfil);
			versao = lhr.lighthouseVersion;
			if (lhr.runtimeError) throw new Error(`${pagina} ${perfil}: ${lhr.runtimeError.message}`);
			rodadas.push(lhr);
			console.log(`${perfil} ${pagina} #${i + 1}: perf ${Math.round(lhr.categories.performance.score * 100)}`);
		}
		const notas = Object.fromEntries(
			CATEGORIAS.map((c) => [c, Math.round(mediana(rodadas.map((r) => r.categories[c].score)) * 100)]),
		);
		const metricas = Object.fromEntries(
			Object.entries(METRICAS).map(([k, id]) => [k, mediana(rodadas.map((r) => r.audits[id].numericValue))]),
		);
		// auditorias reprovadas da rodada com desempenho mais próximo da mediana
		const alvo = notas.performance / 100;
		const tipica = rodadas.reduce((a, b) =>
			Math.abs(b.categories.performance.score - alvo) < Math.abs(a.categories.performance.score - alvo) ? b : a,
		);
		resultados.push({ pagina, perfil, rodadas: RODADAS, notas, metricas, reprovadas: reprovadas(tipica) });
	}
}

const data = new Date().toISOString().slice(0, 10);
const arquivo = `docs/benchmark/lighthouse-${data}.json`;
writeFileSync(
	arquivo,
	`${JSON.stringify({ data, ambiente: WEB, lighthouse: versao, rodadas: RODADAS, pausaSegundos: PAUSA_S, resultados }, null, 2)}\n`,
);
console.log(`Gravado em ${arquivo}`);
