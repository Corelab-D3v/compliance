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
	return { service, attachments };
};

describe("HandoffsService.update", () => {
	it("resolver apaga os arquivos da conversa que já podem sair", async () => {
		const { service, attachments } = setup("resolved");
		await service.update("h1", { status: "resolved", resolution: "ok" });
		expect(attachments.purgeConversation).toHaveBeenCalledWith(CONV);
	});

	it("em andamento ou sem conversa não apaga nada", async () => {
		const a = setup("in_progress");
		await a.service.update("h1", { status: "in_progress" });
		expect(a.attachments.purgeConversation).not.toHaveBeenCalled();
		const b = setup("resolved", null);
		await b.service.update("h1", { status: "resolved", resolution: "ok" });
		expect(b.attachments.purgeConversation).not.toHaveBeenCalled();
	});
});
