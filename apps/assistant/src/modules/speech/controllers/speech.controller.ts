import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "@/core/errors/index.js";
import type { SpeechModel } from "@/infra/ai/nvidia.js";
import {
	SPEECH_VOICES,
	type SpeechBody,
} from "@/modules/speech/schemas/index.js";

const unavailable = () =>
	new AppError("Speech unavailable", 503, "SPEECH_UNAVAILABLE");

/** Sem service: a regra (só texto validado) fica no web, que é o único que chama esta rota. */
export class SpeechController {
	private speech: SpeechModel | null;
	private log: FastifyBaseLogger;
	constructor({
		speech,
		logger,
	}: {
		speech: SpeechModel | null;
		logger: FastifyBaseLogger;
	}) {
		this.speech = speech;
		this.log = logger;
	}

	synthesize = async (
		request: FastifyRequest<{ Body: SpeechBody }>,
		reply: FastifyReply,
	) => {
		if (!this.speech) throw unavailable();
		let audio: Buffer;
		try {
			audio = await this.speech.synthesize(
				request.body.text,
				request.body.voice && SPEECH_VOICES[request.body.voice],
			);
		} catch (error) {
			// A mensagem do AIError nunca traz o corpo nem a chave
			this.log.error(
				{ err: (error as Error).message },
				"assistant: speech failed",
			);
			throw unavailable();
		}
		return reply.type("audio/wav").send(audio);
	};
}
