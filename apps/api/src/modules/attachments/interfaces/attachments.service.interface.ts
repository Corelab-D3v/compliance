import type { AttachmentRow } from "@/infra/db/schema/index.js";

export type UploadAttachmentInput = {
	handoffId: string;
	filename: string;
	buffer: Buffer;
	ip: string | null;
};

export interface IAttachmentsService {
	upload(input: UploadAttachmentInput): Promise<AttachmentRow>;
	list(handoffId: string): Promise<AttachmentRow[]>;
	downloadUrl(id: string): Promise<string>;
}
