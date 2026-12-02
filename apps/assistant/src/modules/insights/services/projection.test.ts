import { describe, expect, it } from "vitest";
import { pca2d } from "./projection.js";

describe("pca2d", () => {
	const vectors = [
		[1, 0, 0, 0.1],
		[0.9, 0.1, 0, 0],
		[0, 0, 1, 0.2],
		[0, 0.1, 0.9, 0],
		[0.5, 0.5, 0.5, 0.5],
	];

	it("um ponto por vetor, em [-1, 1], e a mesma entrada dá as mesmas coordenadas", () => {
		const a = pca2d(vectors);
		expect(a).toHaveLength(vectors.length);
		for (const p of a) {
			expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
			expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
		}
		expect(pca2d(vectors.map((v) => [...v]))).toEqual(a);
	});

	it("separa os dois grupos no primeiro eixo", () => {
		const [a, b, c, d] = pca2d(vectors);
		expect(Math.sign(a.x)).toBe(Math.sign(b.x));
		expect(Math.sign(c.x)).toBe(Math.sign(d.x));
		expect(Math.sign(a.x)).not.toBe(Math.sign(c.x));
	});

	it("vazio e ponto único", () => {
		expect(pca2d([])).toEqual([]);
		expect(pca2d([[1, 2, 3]])).toEqual([{ x: 0, y: 0 }]);
	});
});
