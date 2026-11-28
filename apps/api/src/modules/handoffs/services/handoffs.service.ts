import { NotFoundError } from "@/core/errors/index.js";
import type { IHandoffsRepository } from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";
import type { IHandoffsService } from "@/modules/handoffs/interfaces/handoffs.service.interface.js";
import type {
	ListHandoffsQuery,
	UpdateHandoffBody,
} from "@/modules/handoffs/schemas/index.js";

export class HandoffsService implements IHandoffsService {
	private repo: IHandoffsRepository;
	constructor({
		handoffsRepository,
	}: { handoffsRepository: IHandoffsRepository }) {
		this.repo = handoffsRepository;
	}

	async list(query: ListHandoffsQuery) {
		const page = query.page ?? 1;
		const limit = query.limit ?? 20;
		const { rows, total } = await this.repo.findAll({
			page,
			limit,
			status: query.status,
		});
		return {
			data: rows,
			meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
		};
	}

	async getById(id: string) {
		const handoff = await this.repo.findById(id);
		if (!handoff) throw new NotFoundError("Handoff", id);
		return handoff;
	}

	async update(id: string, data: UpdateHandoffBody) {
		if (!(await this.repo.update(id, data)))
			throw new NotFoundError("Handoff", id);
		return this.getById(id);
	}
}
