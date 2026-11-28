import { z } from "zod";

export const UuidSchema = z.uuid();

// Date vindo do Drizzle ou string ISO vinda do cache (o Redis guarda JSON); os dois saem como ISO.
export const DateTimeSchema = z.union([z.date(), z.iso.datetime()]);

export const PaginationQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function PaginatedResponse<T extends z.ZodType>(itemSchema: T) {
	return z.object({
		data: z.array(itemSchema),
		meta: z.object({
			total: z.number().int(),
			page: z.number().int(),
			limit: z.number().int(),
			totalPages: z.number().int(),
		}),
	});
}

export const ErrorResponseSchema = z.object({
	statusCode: z.number().int(),
	error: z.string(),
	message: z.string(),
	details: z.array(z.unknown()).optional(),
});
