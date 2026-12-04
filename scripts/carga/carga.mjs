#!/usr/bin/env node
// Teste de carga leve contra o DEV (nunca produção). Só leitura pública: não chama /question,
// /speech, /attachment-extraction nem nada que gaste modelo ou grave dado.
//
// ATENÇÃO: o cenário "limite" dispara de propósito o limite de requisições da API. Isso grava
// eventos `rate_limited` e ABRE UM INCIDENTE DE ABUSO ("regra abuso", 10 eventos/min por IP) no painel
// de segurança. É o comportamento esperado; o lead resolve o incidente depois.
//
// Uso: node scripts/carga/carga.mjs   (autocannon, MIT, vem por npx)
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const API = process.env.CARGA_API ?? "https://compliance-api-dev.apps.spacego.store";
const WEB = process.env.CARGA_WEB ?? "https://compliance-web-dev.apps.spacego.store";
const UA = "compliance-carga";
const LIMITE_PADRAO = 50; // RATE_LIMIT_MAX da API; o script confere pelo header x-ratelimit-limit
const CONEXOES = 10;
const AUTOCANNON = "autocannon@8.0.0";

// Trava: este script só vale para o ambiente de desenvolvimento
for (const u of [API, WEB]) {
	if (!new URL(u).hostname.includes("-dev.")) {
		console.error(`Recusado: ${u} não parece o ambiente de dev.`);
		process.exit(1);
	}
}

console.log(`
=====================================================================
 compliance-carga: teste de carga LEVE contra o DEV
 API ${API}
 WEB ${WEB}
 Só GETs públicos. O cenário "limite" estoura o rate limit DE PROPÓSITO
 e abre um incidente de abuso no painel de segurança (esperado).
=====================================================================
`);

const get = (path, base = API) => fetch(base + path, { headers: { "user-agent": UA } });

async function incidentes() {
	const r = await get("/incident?limit=1");
	return (await r.json()).meta?.total ?? null;
}

// O limite é por IP, num balde só para todas as rotas, com janela de 60 s: espera o balde zerar
// para que um cenário não herde as requisições do anterior.
const esperarJanela = () => sleep(62_000);

function autocannon(url, amount) {
	const out = execFileSync(
		"npx",
		["--yes", AUTOCANNON, "-j", "-c", String(CONEXOES), "-a", String(amount), "-H", `user-agent=${UA}`, url],
		{ encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
	);
	const r = JSON.parse(out);
	return {
		alvo: url.replace(/^https:\/\/[^/]+/, ""),
		reqs: r.requests.total,
		reqPorSeg: r.requests.average,
		p50: r.latency.p50,
		p95: r.latency.p97_5, // autocannon não expõe p95; usamos o percentil mais próximo (97,5)
		p99: r.latency.p99,
		max: r.latency.max,
		ok: r["2xx"],
		limitadas: r.statuses?.["429"] ?? 0,
		outrosErros: r.non2xx - (r.statuses?.["429"] ?? 0) + r.errors + r.timeouts,
	};
}

const antes = await incidentes();
const resultados = [];

// Leitura: até 45 requisições por rota (abaixo do limite de 50/min) com 10 conexões simultâneas.
// Mais que isso só mediria o 429, não a rota.
const rotas = [
	[API, "/document", 45],
	[API, "/evaluation", 45],
	[API, "/evaluation/latest", 45],
	[API, "/settings/assistant", 45],
	[API, "/interaction/stats", 45],
	[WEB, "/", 30],
	[WEB, "/avaliacoes", 30],
];
for (const [base, rota, n] of rotas) {
	console.log(`leitura ${base}${rota} (${n} reqs, ${CONEXOES} conexões)…`);
	const r = autocannon(base + rota, n);
	console.log(r);
	resultados.push(r);
	await esperarJanela();
}

// Limite: rajada sequencial num endpoint público barato, até o 429 e a volta ao 200
console.log("limite: rajada em /settings/assistant…");
const t0 = Date.now();
const status = [];
let limiteHeader = null;
let primeiro429 = null;
let retryAfter = null;
for (let i = 1; i <= LIMITE_PADRAO + 20; i++) {
	const r = await get("/settings/assistant");
	limiteHeader ??= r.headers.get("x-ratelimit-limit");
	status.push(r.status);
	if (r.status === 429 && primeiro429 === null) {
		primeiro429 = i;
		retryAfter = r.headers.get("retry-after");
	}
}
const rajadaMs = Date.now() - t0;
const ate429 = status.filter((s) => s === 200).length;
const total429 = status.filter((s) => s === 429).length;
// Volta: consulta a cada 5 s até responder 200 de novo
const t429 = Date.now();
let voltouEm = null;
while (Date.now() - t429 < 120_000) {
	await sleep(5_000);
	if ((await get("/settings/assistant")).status === 200) {
		voltouEm = Math.round((Date.now() - t429) / 1000);
		break;
	}
}
const limite = { limiteHeader, ate429, primeiro429, total429, rajadaMs, retryAfter, voltouEmSeg: voltouEm };
console.log(limite);

await sleep(5_000); // dá tempo de o incidente ser gravado (a gravação é em segundo plano)
const depois = await incidentes();
console.log(`incidentes antes=${antes} depois=${depois} abertos=${depois - antes}`);

console.log("\n| Alvo | Reqs | req/s | p50 ms | p97,5 ms | p99 ms | máx ms | 2xx | 429 | outros erros |\n|---|---|---|---|---|---|---|---|---|---|");
for (const r of resultados)
	console.log(`| ${r.alvo} | ${r.reqs} | ${r.reqPorSeg} | ${r.p50} | ${r.p95} | ${r.p99} | ${r.max} | ${r.ok} | ${r.limitadas} | ${r.outrosErros} |`);
