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
	/** O arquivo tinha mais valores do que cabem: os primeiros ficam, o resto a equipe vê no arquivo. */
	"valores_truncados",
] as const;

export const MAX_VALUES = 24;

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

const DateSchema = z.object({ descricao: text(160), data: text(40) });

/**
 * O que a leitura de um arquivo devolve. Campos fora desta lista são descartados (zod remove).
 * `resumo` só vale para "outro" (o que é o material, sem dados pessoais); nos outros tipos vira null.
 */
export const ExtractionSchema = z
	.object({
		tipoDocumento: z.enum(DOCUMENT_TYPES),
		campos: z.object({
			nome: text(160).nullish(),
			documentoIdentificador: text(60).nullish(),
			endereco: text(240).nullish(),
			valores: list(MoneySchema, MAX_VALUES).nullish(),
			/** Parcelas de origem que o próprio documento diz não ter comprovação anexada. */
			parcelasSemEvidencia: list(MoneySchema, 6).nullish(),
			datas: list(DateSchema, 8).nullish(),
			pep: z.boolean().nullish(),
		}),
		legivel: z.boolean(),
		alertas: list(z.enum(ALERTS), ALERTS.length),
		resumo: text(240).nullish(),
	})
	// overwrite (não transform): o schema também serializa a resposta
	.overwrite((e) =>
		e.tipoDocumento === "outro" || e.resumo == null
			? e
			: { ...e, resumo: null },
	);

const CURRENCY: Record<string, string> = {
	R$: "BRL",
	US$: "USD",
	$: "USD",
	"€": "EUR",
};

/** "R$ 2.500,00", "+ 2500.5", "2,500.00", -100 → número sem sinal; o que não for número → undefined. */
export function toAmount(v: unknown): number | undefined {
	if (typeof v === "number")
		return Number.isFinite(v) ? Math.abs(v) : undefined;
	if (typeof v !== "string") return undefined;
	let s = v.replace(/[^\d.,]/g, "");
	if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
	else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
	else s = s.replace(/,/g, "");
	const n = s ? Number(s) : Number.NaN;
	return Number.isFinite(n) ? n : undefined;
}

const record = (v: unknown): Record<string, unknown> | null =>
	v && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: null;

const money = (item: unknown) => {
	const m = record(item);
	if (!m) return item;
	const moeda = typeof m.moeda === "string" ? m.moeda.trim() : m.moeda;
	return {
		...m,
		valor: toAmount(m.valor),
		moeda: typeof moeda === "string" ? (CURRENCY[moeda] ?? moeda) : moeda,
	};
};

/** Só os itens que passam no schema do item: um item fora do formato não derruba a leitura inteira. */
const valid = (schema: z.ZodType, items: unknown) =>
	Array.isArray(items)
		? items.filter((i) => schema.safeParse(i).success)
		: items;

/**
 * Tolerância antes do `ExtractionSchema` (que é também o schema da resposta, então não pode ter
 * transform): números e moedas no formato brasileiro viram número e código ISO, item de lista
 * inválido sai, alerta fora da lista sai e lista de valores longa demais ganha `valores_truncados`.
 */
export function normalizeReply(reply: unknown): unknown {
	const r = record(reply);
	const campos = record(r?.campos);
	if (!r || !campos) return reply;
	const valores = valid(
		MoneySchema,
		Array.isArray(campos.valores) ? campos.valores.map(money) : campos.valores,
	);
	const alertas = new Set(
		(Array.isArray(r.alertas) ? r.alertas : []).filter((a) =>
			(ALERTS as readonly unknown[]).includes(a),
		),
	);
	if (Array.isArray(valores) && valores.length > MAX_VALUES)
		alertas.add("valores_truncados");
	return {
		...r,
		campos: {
			...campos,
			valores,
			parcelasSemEvidencia: valid(
				MoneySchema,
				Array.isArray(campos.parcelasSemEvidencia)
					? campos.parcelasSemEvidencia.map(money)
					: campos.parcelasSemEvidencia,
			),
			datas: valid(DateSchema, campos.datas),
		},
		alertas: [...alertas],
	};
}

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
