import { z } from "zod";

/** Respostas da Lina ficam bem abaixo disso (o gabarito não passa de ~200 caracteres). */
export const SPEECH_MAX_CHARS = 1000;

export const SpeechBodySchema = z.object({
	text: z.string().trim().min(1).max(SPEECH_MAX_CHARS),
});

export type SpeechBody = z.infer<typeof SpeechBodySchema>;
