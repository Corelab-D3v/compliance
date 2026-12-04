import { and, desc, eq, inArray } from "drizzle-orm";
import { NotFoundError } from "@/core/errors/index.js";
import type { Db } from "@/infra/db/client.js";
import { faqDrafts } from "@/infra/db/schema/index.js";
import type {
	FaqDraftPatch,
	IFaqDraftsRepository,
	NewFaqDraft,
} from "@/modules/faq-drafts/interfaces/faq-drafts.repository.interface.js";

const isForeignKeyViolation = (e: unknown) =>
	[e, (e as { cause?: unknown } | null)?.cause].some(
		(x) => (x as { code?: unknown } | null)?.code === "23503",
	);

export class FaqDraftsRepository implements IFaqDraftsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	findAll(limit: number) {
		return this.db
			.select()
			.from(faqDrafts)
			.orderBy(desc(faqDrafts.createdAt))
			.limit(limit);
	}

	async findById(id: string) {
		const [row] = await this.db
			.select()
			.from(faqDrafts)
			.where(eq(faqDrafts.id, id));
		return row ?? null;
	}

	findByIds(ids: string[]) {
		return this.db.select().from(faqDrafts).where(inArray(faqDrafts.id, ids));
	}

	async create({ by, ...draft }: NewFaqDraft) {
		try {
			const [row] = await this.db
				.insert(faqDrafts)
				.values({ ...draft, createdBy: by, updatedBy: by })
				.returning();
			return row;
		} catch (error) {
			if (isForeignKeyViolation(error))
				throw new NotFoundError("Handoff", draft.handoffId ?? "");
			throw error;
		}
	}

	async update(id: string, patch: FaqDraftPatch, by: string) {
		const [row] = await this.db
			.update(faqDrafts)
			.set({ ...patch, updatedBy: by, updatedAt: new Date() })
			.where(and(eq(faqDrafts.id, id), eq(faqDrafts.status, "rascunho")))
			.returning();
		return row ?? null;
	}

	markApproved(
		items: { id: string; item: string }[],
		documentId: string,
		by: string,
	) {
		return this.db.transaction(async (tx) => {
			const rows = [];
			for (const { id, item } of items) {
				const [row] = await tx
					.update(faqDrafts)
					.set({
						status: "aprovado",
						item,
						documentId,
						updatedBy: by,
						updatedAt: new Date(),
					})
					.where(eq(faqDrafts.id, id))
					.returning();
				rows.push(row);
			}
			return rows;
		});
	}
}
