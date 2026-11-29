import type {
	AttachmentRow,
	NewAttachmentRow,
} from "@/infra/db/schema/index.js";

export interface IAttachmentsRepository {
	create(row: NewAttachmentRow): Promise<AttachmentRow>;
	/** Mais antigos primeiro. */
	findByHandoff(handoffId: string): Promise<AttachmentRow[]>;
	findById(id: string): Promise<AttachmentRow | null>;
}
