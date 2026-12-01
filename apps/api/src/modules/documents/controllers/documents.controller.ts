import type { FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "@/core/errors/index.js";
import { uidOf } from "@/infra/plugins/auth.plugin.js";
import { clientIp } from "@/infra/plugins/internal-key.js";
import type { IDocumentsService } from "@/modules/documents/interfaces/documents.service.interface.js";
import type {
	DocumentParams,
	ListDocumentsQuery,
	UpdateDocumentBody,
} from "@/modules/documents/schemas/index.js";

export class DocumentsController {
	private service: IDocumentsService;
	constructor({ documentsService }: { documentsService: IDocumentsService }) {
		this.service = documentsService;
	}

	upload = async (request: FastifyRequest, reply: FastifyReply) => {
		const file = await request.file();
		if (!file)
			throw new AppError(
				"Envie o arquivo no campo 'file'.",
				400,
				"FILE_REQUIRED",
			);
		const buffer = await file.toBuffer();
		const { document, created } = await this.service.upload({
			filename: file.filename,
			buffer,
			ip: clientIp(request),
			by: uidOf(request),
		});
		return reply.status(created ? 201 : 200).send(document);
	};

	list = async (
		request: FastifyRequest<{ Querystring: ListDocumentsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.list(request.query));

	getById = async (
		request: FastifyRequest<{ Params: DocumentParams }>,
		reply: FastifyReply,
	) => reply.send(await this.service.getById(request.params.id));

	corpus = async (_request: FastifyRequest, reply: FastifyReply) =>
		reply.send({ data: await this.service.corpus() });

	download = async (
		request: FastifyRequest<{ Params: DocumentParams }>,
		reply: FastifyReply,
	) => reply.redirect(await this.service.downloadUrl(request.params.id), 302);

	setActive = async (
		request: FastifyRequest<{
			Params: DocumentParams;
			Body: UpdateDocumentBody;
		}>,
		reply: FastifyReply,
	) =>
		reply.send(
			await this.service.setActive(
				request.params.id,
				request.body.active,
				uidOf(request),
			),
		);
}
