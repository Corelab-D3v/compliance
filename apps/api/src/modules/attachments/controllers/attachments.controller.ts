import type { FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "@/core/errors/index.js";
import { uidOf } from "@/infra/plugins/auth.plugin.js";
import { clientIp, hasInternalKey } from "@/infra/plugins/internal-key.js";
import type { IAttachmentsService } from "@/modules/attachments/interfaces/attachments.service.interface.js";
import type { AttachmentParams } from "@/modules/attachments/schemas/index.js";

export class AttachmentsController {
	private service: IAttachmentsService;
	constructor({
		attachmentsService,
	}: { attachmentsService: IAttachmentsService }) {
		this.service = attachmentsService;
	}

	private async readFile(request: FastifyRequest) {
		const file = await request.file();
		if (!file)
			throw new AppError(
				"Envie o arquivo no campo 'file'.",
				400,
				"FILE_REQUIRED",
			);
		return {
			filename: file.filename,
			buffer: await file.toBuffer(),
			ip: clientIp(request),
		};
	}

	upload = async (
		request: FastifyRequest<{ Params: AttachmentParams }>,
		reply: FastifyReply,
	) => {
		const attachment = await this.service.upload({
			handoffId: request.params.id,
			...(await this.readFile(request)),
			by: uidOf(request),
		});
		return reply.status(201).send(attachment);
	};

	uploadToConversation = async (
		request: FastifyRequest<{ Params: AttachmentParams }>,
		reply: FastifyReply,
	) => {
		const attachment = await this.service.uploadToConversation({
			conversationId: request.params.id,
			...(await this.readFile(request)),
		});
		return reply.status(201).send(attachment);
	};

	endConversation = async (
		request: FastifyRequest<{ Params: AttachmentParams }>,
		reply: FastifyReply,
	) => reply.send(await this.service.endConversation(request.params.id));

	list = async (
		request: FastifyRequest<{ Params: AttachmentParams }>,
		reply: FastifyReply,
	) =>
		reply.send({
			data: await this.service.list(request.params.id, {
				visitorFiles: hasInternalKey(request),
			}),
		});

	download = async (
		request: FastifyRequest<{ Params: AttachmentParams }>,
		reply: FastifyReply,
	) =>
		reply.redirect(
			await this.service.downloadUrl(request.params.id, {
				visitorFiles: hasInternalKey(request),
			}),
			302,
		);
}
