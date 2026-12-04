import { z } from "zod";
import { DocumentSchema } from "@/modules/documents/schemas/index.js";
import { DateTimeSchema, UuidSchema } from "@/shared/schemas/common.js";

export const FaqDraftStatusSchema = z.enum([
	"rascunho",
	"aprovado",
	"descartado",
]);

export const PersonalDataSchema = z.object({
	kind: z.enum(["cpf", "e-mail", "telefone", "nome"]),
	match: z.string(),
});

export const FaqDraftSchema = z.object({
	id: UuidSchema,
	handoffId: UuidSchema.nullable(),
	question: z.string(),
	answer: z.string(),
	status: FaqDraftStatusSchema,
	/** Número do item na versão do FAQ em que entrou; null enquanto não aprovado. */
	item: z.string().nullable(),
	documentId: UuidSchema.nullable(),
	/** Dado pessoal óbvio achado no texto: precisa sair antes de aprovar. */
	personalData: z.array(PersonalDataSchema),
	createdAt: DateTimeSchema,
	updatedAt: DateTimeSchema,
});

const Question = z.string().trim().min(3).max(300);
const Answer = z.string().trim().min(3).max(5000);

export const CreateFaqDraftBodySchema = z.object({
	handoffId: UuidSchema.optional(),
	question: Question,
	answer: Answer,
});

export const UpdateFaqDraftBodySchema = z
	.object({
		question: Question.optional(),
		answer: Answer.optional(),
		/** Só dá para descartar; aprovar é pela publicação. */
		status: z.literal("descartado").optional(),
	})
	.refine((b) => b.question || b.answer || b.status, {
		message: "Mande a pergunta, a resposta ou o status.",
	});

export const PublishFaqDraftsBodySchema = z.object({
	ids: z.array(UuidSchema).min(1).max(50),
});

export const FaqDraftParamsSchema = z.object({ id: UuidSchema });

export const FaqDraftListSchema = z.object({ data: z.array(FaqDraftSchema) });

export const PublishResultSchema = z.object({
	document: DocumentSchema,
	drafts: z.array(FaqDraftSchema),
});

export type FaqDraftStatus = z.infer<typeof FaqDraftStatusSchema>;
export type PersonalData = z.infer<typeof PersonalDataSchema>;
export type FaqDraft = z.infer<typeof FaqDraftSchema>;
export type CreateFaqDraftBody = z.infer<typeof CreateFaqDraftBodySchema>;
export type UpdateFaqDraftBody = z.infer<typeof UpdateFaqDraftBodySchema>;
export type PublishFaqDraftsBody = z.infer<typeof PublishFaqDraftsBodySchema>;
export type FaqDraftParams = z.infer<typeof FaqDraftParamsSchema>;
