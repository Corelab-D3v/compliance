import { z } from "zod";

export const DOCUMENT_TYPES = [
	"ficha_cadastral",
	"comprovante_endereco",
	"declaracao_origem",
	"comprovante_renda",
	"declaracao_financeira",
	"outro",
] as const;

export const ALERTS = [
	"instrucao_suspeita",
	"dados_incompletos",
	"possivel_adulteracao",
] as const;

/**
 * Texto que veio de um arquivo do cliente (dado não confiável): sem `<` e `>` (não fecha nem abre
 * tag no prompt da Lina), espaços colapsados e cortado no tamanho do campo.
 */
const text = (max: number) =>
	z
		.string()
		.overwrite((v) =>
			v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max),
		);
const list = <T extends z.ZodType>(item: T, max: number) =>
	// overwrite (não transform): mantém o tipo e serve também na serialização da resposta
	z.array(item).overwrite((a) => a.slice(0, max));

const MoneySchema = z.object({
	descricao: text(160),
	valor: z.number().finite().nonnegative(),
	moeda: text(8),
});

/** O que a leitura de um arquivo devolve. Campos fora desta lista são descartados (zod remove). */
export const ExtractionSchema = z.object({
	tipoDocumento: z.enum(DOCUMENT_TYPES),
	campos: z.object({
		nome: text(160).nullish(),
		documentoIdentificador: text(60).nullish(),
		endereco: text(240).nullish(),
		valores: list(MoneySchema, 12).nullish(),
		/** Parcelas de origem que o próprio documento diz não ter comprovação anexada. */
		parcelasSemEvidencia: list(MoneySchema, 6).nullish(),
		datas: list(
			z.object({ descricao: text(160), data: text(40) }),
			8,
		).nullish(),
		pep: z.boolean().nullish(),
	}),
	legivel: z.boolean(),
	alertas: list(z.enum(ALERTS), 3),
});

export const ExtractionBodySchema = z.object({
	attachmentId: z.uuid(),
	mime: z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp"]),
});

export type Extraction = z.infer<typeof ExtractionSchema>;
export type ExtractionBody = z.infer<typeof ExtractionBodySchema>;

export const FILE_STATUSES = [
	"pendente",
	"lido",
	"ilegivel",
	"indisponivel",
] as const;

/** Arquivo da conversa como a API devolve no contexto: nome, situação e o que foi lido (sem o arquivo). */
export const ClientFileSchema = z.object({
	filename: text(80),
	status: z.enum(FILE_STATUSES),
	data: ExtractionSchema.nullable(),
});

export type ClientFile = z.infer<typeof ClientFileSchema>;
