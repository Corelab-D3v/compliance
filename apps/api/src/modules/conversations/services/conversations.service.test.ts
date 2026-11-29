import { describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/core/errors/index.js";
import type { IConversationsRepository } from "@/modules/conversations/interfaces/conversations.repository.interface.js";
import { ConversationsService } from "./conversations.service.js";

const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const build = (
	repo: Partial<Record<keyof IConversationsRepository, unknown>>,
) =>
	new ConversationsService({
		conversationsRepository: repo as unknown as IConversationsRepository,
	});

describe("ConversationsService", () => {
	it("context pede 3 trocas em 30 min e corta a resposta em 500 caracteres", async () => {
		const recentContext = vi
			.fn()
			.mockResolvedValue([
				{ question: "q", answer: "a".repeat(800), action: "responder" },
			]);
		const { turns } = await build({ recentContext }).context(id, "200.1.2.3");
		expect(recentContext).toHaveBeenCalledWith(id, "200.1.2.3", {
			limit: 3,
			minutes: 30,
		});
		expect(turns[0].answer).toHaveLength(500);
	});

	it("context sem IP de quem pergunta é vazio, sem consultar o banco", async () => {
		const recentContext = vi.fn();
		expect(await build({ recentContext }).context(id, undefined)).toEqual({
			turns: [],
		});
		expect(recentContext).not.toHaveBeenCalled();
	});

	it("getById sem trocas é NotFound; com trocas traz início e fim", async () => {
		await expect(
			build({ getTurns: vi.fn().mockResolvedValue([]) }).getById(id),
		).rejects.toBeInstanceOf(NotFoundError);

		const a = { createdAt: new Date("2026-11-28T12:00:00Z") };
		const b = { createdAt: new Date("2026-11-28T12:05:00Z") };
		const conv = await build({
			getTurns: vi.fn().mockResolvedValue([a, b]),
		}).getById(id);
		expect(conv).toMatchObject({
			id,
			startedAt: a.createdAt,
			lastAt: b.createdAt,
		});
		expect(conv.turns).toEqual([a, b]);
	});

	it("list monta o meta da paginação", async () => {
		const list = vi.fn().mockResolvedValue({ rows: [], total: 21 });
		const res = await build({ list }).list({ page: 2, limit: 10 });
		expect(list).toHaveBeenCalledWith({ page: 2, limit: 10 });
		expect(res.meta).toEqual({ total: 21, page: 2, limit: 10, totalPages: 3 });
	});
});
