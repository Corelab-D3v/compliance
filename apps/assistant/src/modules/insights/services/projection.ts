const ITERATIONS = 100;

const dot = (a: number[], b: number[]) => {
	let s = 0;
	for (let i = 0; i < a.length; i++) s += a[i] * b[i];
	return s;
};

/** Normaliza; vetor nulo continua nulo. */
const unit = (v: number[]) => {
	const n = Math.sqrt(dot(v, v));
	return n === 0 ? v : v.map((x) => x / n);
};

/**
 * Componente principal por iteração de potência em Xᵀ(Xv), sem montar a matriz d×d, ortogonal
 * aos `previous`. Partida fixa e sinal normalizado (a maior coordenada em módulo fica positiva):
 * mesma entrada, mesmo eixo.
 */
function component(rows: number[][], previous: number[][]) {
	const d = rows[0].length;
	const orthogonal = (v: number[]) =>
		previous.reduce((acc, p) => {
			const k = dot(acc, p);
			return acc.map((x, i) => x - k * p[i]);
		}, v);
	let v = unit(orthogonal(Array.from({ length: d }, (_, i) => 1 / (i + 1))));
	for (let it = 0; it < ITERATIONS; it++) {
		const next = new Array(d).fill(0);
		for (const row of rows) {
			const s = dot(row, v);
			for (let i = 0; i < d; i++) next[i] += s * row[i];
		}
		v = unit(orthogonal(next));
	}
	const max = v.reduce((m, x, i) => (Math.abs(x) > Math.abs(v[m]) ? i : m), 0);
	return v[max] < 0 ? v.map((x) => -x) : v;
}

/**
 * Projeção 2D por PCA (as duas direções de maior variância), escalada para [-1, 1].
 * Determinística e sem dependência: com dezenas de trechos, PCA mostra a distância global entre
 * documentos sem semente nem hiperparâmetro; UMAP/t-SNE precisam de semente e de mais pontos.
 */
export function pca2d(vectors: number[][]): { x: number; y: number }[] {
	if (vectors.length === 0) return [];
	const d = vectors[0].length;
	const mean = new Array(d).fill(0);
	for (const v of vectors) for (let i = 0; i < d; i++) mean[i] += v[i];
	const rows = vectors.map((v) =>
		v.map((x, i) => x - mean[i] / vectors.length),
	);
	const pc1 = component(rows, []);
	const pc2 = component(rows, [pc1]);
	const xs = rows.map((r) => dot(r, pc1));
	const ys = rows.map((r) => dot(r, pc2));
	const scale = (a: number[]) => Math.max(...a.map(Math.abs)) || 1;
	const [sx, sy] = [scale(xs), scale(ys)];
	// 4 casas bastam para a tela e deixam o JSON curto
	const round = (n: number) => Math.round(n * 1e4) / 1e4;
	return xs.map((x, i) => ({ x: round(x / sx), y: round(ys[i] / sy) }));
}
