import type { FastifyBaseLogger } from "fastify";

export type MailMessage = { to: string; subject: string; text: string };

/** Envia um e-mail. Nunca lança: devolve se o provedor aceitou. */
export interface IMailer {
	send(message: MailMessage): Promise<boolean>;
}

/** Resend pela API REST (sem SDK). Sem chave, não chama a rede. Nunca loga o corpo do erro (pode ecoar a chave). */
export function resendMailer(o: {
	apiKey: string | undefined;
	from: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
}): IMailer {
	return {
		async send({ to, subject, text }) {
			if (!o.apiKey) return false;
			try {
				const res = await (o.fetchImpl ?? fetch)(
					"https://api.resend.com/emails",
					{
						method: "POST",
						headers: {
							authorization: `Bearer ${o.apiKey}`,
							"content-type": "application/json",
						},
						body: JSON.stringify({ from: o.from, to: [to], subject, text }),
						signal: AbortSignal.timeout(o.timeoutMs ?? 10_000),
					},
				);
				if (!res.ok) {
					o.logger.warn({ status: res.status }, "Resend recusou o e-mail");
					return false;
				}
				return true;
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao enviar o e-mail",
				);
				return false;
			}
		},
	};
}
