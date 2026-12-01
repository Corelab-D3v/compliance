import type { DocumentRow } from "@/infra/db/schema/index.js";
import type {
	CorpusDocument,
	ListDocumentsQuery,
} from "@/modules/documents/schemas/index.js";

export type UploadInput = {
	filename: string;
	buffer: Buffer;
	ip: string | null;
	/** uid do admin; ausente na carga inicial do kit. */
	by?: string;
};

export interface IDocumentsService {
	upload(
		input: UploadInput,
	): Promise<{ document: DocumentRow; created: boolean }>;
	list(query: ListDocumentsQuery): Promise<{
		data: DocumentRow[];
		meta: { total: number; page: number; limit: number; totalPages: number };
	}>;
	getById(id: string): Promise<DocumentRow>;
	corpus(): Promise<CorpusDocument[]>;
	downloadUrl(id: string): Promise<string>;
	setActive(id: string, active: boolean, by: string): Promise<DocumentRow>;
}
