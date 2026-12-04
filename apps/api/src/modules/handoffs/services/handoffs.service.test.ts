import { describe, expect, it, vi } from "vitest";
import type { IAttachmentsService } from "@/modules/attachments/interfaces/attachments.service.interface.js";
import type { IHandoffsRepository } from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";
import { HandoffsService } from "./handoffs.service.js";

const CONV = "2d8e5c74-8c5f-4a3e-9f2a-4a5c3e9d1a33";

const setup = (status: string, conversationId: string | null = CONV) => {
	const repo = {
		update: vi.fn().mockResolvedValue(true),
		findById: vi
			.fn()
			.mockResolvedValue({ id: "h1", status, interaction: { conversationId } }),
	};
	const attachments = {
		purgeConversation: vi.fn().mockResolvedValue(undefined),
	};
	const service = new HandoffsService({
		handoffsRepository: repo as unknown as IHandoffsRepository,
		attachmentsService: attachments as unknown as IAttachmentsService,
	});
	return { service, attachments, repo };
};

describe("HandoffsService.update", () => {
	it("resolver apaga os arquivos da conversa que já podem sair", async () => {
		const { service, attachments } = setup("resolved");
		await service.update(
			"h1",
			{ status: "resolved", resolution: "ok" },
			"admin-1",
		);
		expect(attachments.purgeConversation).toHaveBeenCalledWith(CONV);
	});

	it("repassa o uid do admin ao repositório (resolvedBy)", async () => {
		const { service, repo } = setup("resolved");
		await service.update(
			"h1",
			{ status: "resolved", resolution: "ok" },
			"admin-1",
		);
		expect(repo.update).toHaveBeenCalledWith(
			"h1",
			{ status: "resolved", resolution: "ok" },
			"admin-1",
		);
	});

	it("em andamento ou sem conversa não apaga nada", async () => {
		const a = setup("in_progress");
		await a.service.update("h1", { status: "in_progress" }, "admin-1");
		expect(a.attachments.purgeConversation).not.toHaveBeenCalled();
		const b = setup("resolved", null);
		await b.service.update(
			"h1",
			{ status: "resolved", resolution: "ok" },
			"admin-1",
		);
		expect(b.attachments.purgeConversation).not.toHaveBeenCalled();
	});
});

describe("HandoffsService.list", () => {
	it("repassa o período ao repositório junto dos outros filtros", async () => {
		const findAll = vi.fn().mockResolvedValue({ rows: [], total: 0 });
		const service = new HandoffsService({
			handoffsRepository: { findAll } as unknown as IHandoffsRepository,
			attachmentsService: {} as IAttachmentsService,
		});
		await service.list({
			page: 1,
			limit: 1,
			status: "pending",
			from: "2026-11-01",
			to: "2026-11-30",
		});
		expect(findAll).toHaveBeenCalledWith({
			page: 1,
			limit: 1,
			status: "pending",
			q: undefined,
			from: "2026-11-01",
			to: "2026-11-30",
		});
	});
});
