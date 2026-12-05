import { z } from "zod";

/** Respostas da Lina ficam bem abaixo disso (o gabarito não passa de ~200 caracteres). */
export const SPEECH_MAX_CHARS = 1000;

/** Allowlist: o cliente escolhe a chave, nunca o id do Magpie. A Louise fica de fora (engole números). */
export const SPEECH_VOICES = {
	isabela: "Magpie-Multilingual.PT-BR.Isabela",
	diego: "Magpie-Multilingual.PT-BR.Diego",
} as const;

export const SpeechBodySchema = z.object({
	text: z.string().trim().min(1).max(SPEECH_MAX_CHARS),
	voice: z.enum(["isabela", "diego"]).optional(),
});

export type SpeechBody = z.infer<typeof SpeechBodySchema>;
