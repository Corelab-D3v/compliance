import { describe, expect, it, vi } from "vitest";
import type { IClientMemory } from "@/infra/assistant/client-memory.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IMeRepository } from "@/modules/me/interfaces/me.repository.interface.js";
import { MeService } from "./me.service.js";

const files = [
	{ id: "f1", r2Key: "conversations/c/1.png" },
	{ id: "f2", r2Key: "attachments/h/2.pdf" },
];
const setup = (storage: Partial<IStorage> | null, consent = false) => {
	const repo = {
		exportData: vi
			.fn()
			.mockResolvedValue({ interactions: [], handoffs: [], files: [] }),
		filesOf: vi.fn().mockResolvedValue(files),
		deleteAll: vi.fn().mockResolvedValue({ interactions: 3 }),
		memoryEnabled: vi.fn().mockResolvedValue(consent),
		setMemoryEnabled: vi.fn().mockResolvedValue(undefined),
	};
	const memory = {
		list: vi.fn().mockResolvedValue([]),
		deleteAll: vi.fn().mockResolvedValue(2),
		deleteOne: vi.fn().mockResolvedValue(1),
	};
	const service = new MeService({
		meRepository: repo as unknown as IMeRepository,
		storage: storage as IStorage | null,
		clientMemory: memory as IClientMemory,
	});
	return { service, repo, memory };
};
const down = () =>
	Object.assign(new Error("assistente fora"), { statusCode: 503 });

describe("MeService.deleteAll", () => {
	it("apaga no R2 primeiro e depois as linhas do uid", async () => {
		const storage = { delete: vi.fn().mockResolvedValue(undefined) };
		const { service, repo } = setup(storage);
		expect(await service.deleteAll("user-1")).toEqual({
			interactions: 3,
			files: 2,
			memories: 0,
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
			memories: 0,
		});
	});

	it("com a memória ligada apaga as memórias no assistente antes de tudo", async () => {
		const storage = { delete: vi.fn().mockResolvedValue(undefined) };
		const { service, repo, memory } = setup(storage, true);
		expect(await service.deleteAll("user-1")).toMatchObject({ memories: 2 });
		expect(memory.deleteAll).toHaveBeenCalledWith("user-1");
		memory.deleteAll.mockRejectedValue(down());
		repo.deleteAll.mockClear();
		storage.delete.mockClear();
		await expect(service.deleteAll("user-1")).rejects.toMatchObject({
			statusCode: 503,
		});
		expect(storage.delete).not.toHaveBeenCalled();
		expect(repo.deleteAll).not.toHaveBeenCalled();
	});

	it("sem consentimento não chama o assistente", async () => {
		const { service, memory } = setup(null);
		service.deleteAll("user-1").catch(() => {});
		await service.memory("user-1");
		expect(memory.deleteAll).not.toHaveBeenCalled();
		expect(memory.list).not.toHaveBeenCalled();
	});
});

describe("MeService memória", () => {
	it("desligada: estado false e lista vazia sem consultar o assistente", async () => {
		const { service, memory } = setup(null);
		expect(await service.memory("user-1")).toEqual({
			enabled: false,
			items: [],
		});
		expect(memory.list).not.toHaveBeenCalled();
	});

	it("ligada: lista do assistente pelo uid; o export inclui as memórias", async () => {
		const { service, memory } = setup(null, true);
		const item = {
			id: "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
			text: "Você perguntou: x; a Lina respondeu: y",
			createdAt: new Date(),
			conversationId: null,
		};
		memory.list.mockResolvedValue([item]);
		expect(await service.memory("user-1")).toEqual({
			enabled: true,
			items: [item],
		});
		expect(memory.list).toHaveBeenCalledWith("user-1");
		expect(await service.exportData("user-1")).toMatchObject({
			uid: "user-1",
			memoryEnabled: true,
			memories: [item],
		});
	});

	it("desligar apaga tudo antes; assistente fora → 503 e continua ligada", async () => {
		const { service, repo, memory } = setup(null, true);
		expect(await service.setMemory("user-1", false)).toEqual({
			enabled: false,
		});
		expect(memory.deleteAll).toHaveBeenCalledWith("user-1");
		expect(repo.setMemoryEnabled).toHaveBeenCalledWith("user-1", false);
		repo.setMemoryEnabled.mockClear();
		memory.deleteAll.mockRejectedValue(down());
		await expect(service.setMemory("user-1", false)).rejects.toMatchObject({
			statusCode: 503,
		});
		expect(repo.setMemoryEnabled).not.toHaveBeenCalled();
	});

	it("ligar não apaga nada", async () => {
		const { service, repo, memory } = setup(null);
		await service.setMemory("user-1", true);
		expect(memory.deleteAll).not.toHaveBeenCalled();
		expect(repo.setMemoryEnabled).toHaveBeenCalledWith("user-1", true);
	});

	it("apagar uma passa o uid junto (o assistente filtra pelos dois)", async () => {
		const { service, memory } = setup(null, true);
		expect(await service.deleteMemory("user-1", "m1")).toEqual({ deleted: 1 });
		expect(memory.deleteOne).toHaveBeenCalledWith("user-1", "m1");
	});
});
