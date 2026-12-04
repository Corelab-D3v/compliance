import {
	ConflictError,
	NotFoundError,
	UnprocessableError,
} from "@/core/errors/index.js";
import type { FaqDraftRow } from "@/infra/db/schema/index.js";
import type { IDocumentsService } from "@/modules/documents/interfaces/documents.service.interface.js";
import type { IFaqDraftsRepository } from "@/modules/faq-drafts/interfaces/faq-drafts.repository.interface.js";
import type { IFaqDraftsService } from "@/modules/faq-drafts/interfaces/faq-drafts.service.interface.js";
import type {
	CreateFaqDraftBody,
	FaqDraft,
	UpdateFaqDraftBody,
} from "@/modules/faq-drafts/schemas/index.js";
import { buildFaqVersion } from "./faq-version.js";
import { findPersonalData } from "./personal-data.js";

const FAQ_TITLE = /perguntas frequentes|\bfaq\b/i;
// shortcut: lista inteira sem paginação; paginar se passar de centenas de rascunhos
const LIST_LIMIT = 200;

const todayInSaoPaulo = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
		new Date(),
	);

const toDto = ({
	createdBy: _,
	updatedBy: __,
	...row
}: FaqDraftRow): FaqDraft => ({
	...row,
	personalData: findPersonalData(row.question, row.answer),
});

export class FaqDraftsService implements IFaqDraftsService {
	private repo: IFaqDraftsRepository;
	private documents: IDocumentsService;

	constructor({
		faqDraftsRepository,
		documentsService,
	}: {
		faqDraftsRepository: IFaqDraftsRepository;
		documentsService: IDocumentsService;
	}) {
		this.repo = faqDraftsRepository;
		this.documents = documentsService;
	}

	async list() {
		return (await this.repo.findAll(LIST_LIMIT)).map(toDto);
	}

	async create(body: CreateFaqDraftBody, by: string) {
		return toDto(await this.repo.create({ ...body, by }));
	}

	async update(id: string, body: UpdateFaqDraftBody, by: string) {
		const row = await this.repo.update(id, body, by);
		if (row) return toDto(row);
		if (!(await this.repo.findById(id)))
			throw new NotFoundError("FaqDraft", id);
		throw new ConflictError(
			"Este rascunho já foi aprovado ou descartado e não muda mais.",
		);
	}

	async publish(ids: string[], by: string, ip: string | null) {
		const unique = [...new Set(ids)];
		const drafts = (await this.repo.findByIds(unique)).sort(
			(a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
		);
		if (drafts.length !== unique.length)
			throw new NotFoundError(
				"FaqDraft",
				unique.find((id) => !drafts.some((d) => d.id === id)) ?? "",
			);
		// Conferido de novo aqui: o que a tela mostrou pode ter mudado
		const decided = drafts.find((d) => d.status !== "rascunho");
		if (decided)
			throw new ConflictError(
				`"${decided.question}" já foi ${decided.status}. Recarregue a página.`,
			);
		const flagged = drafts.find(
			(d) => findPersonalData(d.question, d.answer).length > 0,
		);
		if (flagged)
			throw new UnprocessableError(
				`Tire os dados pessoais de "${flagged.question}" antes de aprovar.`,
			);

		const faq = (await this.documents.corpus())
			.filter((d) => FAQ_TITLE.test(d.title))
			.sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
		if (!faq)
			throw new UnprocessableError(
				"Não achei o FAQ oficial ativo para acrescentar os itens.",
			);
		const today = todayInSaoPaulo();
		// Versão nova precisa começar depois da atual; data futura atrasaria a resposta na hora
		if (faq.validFrom >= today)
			throw new ConflictError(
				`O FAQ já ganhou uma versão hoje (v${faq.version}). Publique estes rascunhos amanhã.`,
			);

		let next: ReturnType<typeof buildFaqVersion>;
		try {
			next = buildFaqVersion(faq, drafts, today);
		} catch (error) {
			throw new UnprocessableError(
				`Não deu para montar o FAQ: ${(error as Error).message}.`,
			);
		}
		const { document } = await this.documents.upload({
			filename: next.filename,
			buffer: Buffer.from(next.text, "utf8"),
			ip,
			by,
		});
		// shortcut: upload e marcação não são uma transação só; se a marcação falhar, a versão fica publicada e os rascunhos voltam a aparecer como pendentes (reaprovar duplicaria os itens)
		const approved = await this.repo.markApproved(
			drafts.map((d, i) => ({ id: d.id, item: next.items[i] })),
			document.id,
			by,
		);
		return { document, drafts: approved.map(toDto) };
	}
}
