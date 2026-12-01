import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { seedDocuments } from "./seed.js";

const dir = path.resolve(__dirname, "../../../../../assistant/corpus");
const logger = { info: vi.fn(), warn: vi.fn() };

describe("seedDocuments", () => {
	it("sobe o kit só com a tabela vazia, em ordem de nome", async () => {
		const upload = vi.fn().mockResolvedValue({ created: true });
		const n = await seedDocuments({
			dir,
			service: { upload },
			repo: { findAll: vi.fn().mockResolvedValue({ rows: [], total: 0 }) },
			logger,
		});
		expect(n).toBe(8);
		expect(upload.mock.calls.map((c) => c[0].filename)).toEqual([
			"comunicacoes-v1.md",
			"faq-v1.md",
			"kyc-v1.md",
			"perfil-investidor-v1.md",
			"regulamento-v1.md",
			"regulamento-v2.md",
			"taxas-v1.md",
			"termo-riscos-v1.md",
		]);
		expect(upload.mock.calls[0][0].ip).toBeNull();
	});

	it("não faz nada se já houver documentos", async () => {
		const upload = vi.fn();
		const n = await seedDocuments({
			dir,
			service: { upload },
			repo: { findAll: vi.fn().mockResolvedValue({ rows: [{}], total: 1 }) },
			logger,
		});
		expect(n).toBe(0);
		expect(upload).not.toHaveBeenCalled();
	});
});
