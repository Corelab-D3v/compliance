import { describe, expect, it, vi } from "vitest";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IMeRepository } from "@/modules/me/interfaces/me.repository.interface.js";
import { MeService } from "./me.service.js";

const files = [
	{ id: "f1", r2Key: "conversations/c/1.png" },
	{ id: "f2", r2Key: "attachments/h/2.pdf" },
];
const setup = (storage: Partial<IStorage> | null) => {
	const repo = {
		exportData: vi.fn(),
		filesOf: vi.fn().mockResolvedValue(files),
		deleteAll: vi.fn().mockResolvedValue({ interactions: 3 }),
	};
	const service = new MeService({
		meRepository: repo as unknown as IMeRepository,
		storage: storage as IStorage | null,
	});
	return { service, repo };
};

describe("MeService.deleteAll", () => {
	it("apaga no R2 primeiro e depois as linhas do uid", async () => {
		const storage = { delete: vi.fn().mockResolvedValue(undefined) };
		const { service, repo } = setup(storage);
		expect(await service.deleteAll("user-1")).toEqual({
			interactions: 3,
			files: 2,
		});
		expect(repo.filesOf).toHaveBeenCalledWith("user-1");
		expect(storage.delete.mock.calls.map(([k]) => k)).toEqual(
			files.map((f) => f.r2Key),
		);
		expect(repo.deleteAll).toHaveBeenCalledWith("user-1", ["f1", "f2"]);
	});

	it("R2 falhou ou não configurado: 503 sem tocar no banco", async () => {
		for (const storage of [
			{ delete: vi.fn().mockRejectedValue(new Error("down")) },
			null,
		]) {
			const { service, repo } = setup(storage);
			await expect(service.deleteAll("user-1")).rejects.toMatchObject({
				statusCode: 503,
			});
			expect(repo.deleteAll).not.toHaveBeenCalled();
		}
	});

	it("sem arquivos não precisa do R2", async () => {
		const { service, repo } = setup(null);
		repo.filesOf.mockResolvedValue([]);
		expect(await service.deleteAll("user-1")).toEqual({
			interactions: 3,
			files: 0,
		});
	});
});
