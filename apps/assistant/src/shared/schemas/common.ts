import { z } from "zod";

export const ErrorResponseSchema = z.object({
	statusCode: z.number().int(),
	error: z.string(),
	message: z.string(),
	details: z.array(z.unknown()).optional(),
});
