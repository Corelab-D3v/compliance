import fp from "fastify-plugin";
import type { SecurityEventType } from "@/infra/db/schema/index.js";
import type { SecurityEventInput } from "@/modules/incidents/interfaces/security-events.repository.interface.js";

const BY_STATUS: Record<number, SecurityEventType> = {
	404: "not_found",
	401: "bad_key",
	429: "rate_limited",
};
// O healthcheck do Coolify bate em /health o tempo todo; /docs é a documentação
const IGNORED = /^\/(health|ready)\/?$|^\/docs(\/|$)/;
const UPLOAD = /^\/(documents|handoffs\/[^/]+\/attachments)\/?$/;

/**
 * Grava requisições suspeitas como eventos de segurança (base das regras de incidente).
 * Fora do caminho da resposta: não espera a gravação e erros só vão para o log.
 */
export default fp(
	async (
		fastify,
		{ record }: { record: (e: SecurityEventInput) => Promise<unknown> },
	) => {
		fastify.addHook("onResponse", async (request, reply) => {
			const path = request.url.split("?")[0];
			if (IGNORED.test(path)) return;
			const status = reply.statusCode;
			const type =
				BY_STATUS[status] ??
				(status === 422 && request.method === "POST" && UPLOAD.test(path)
					? "upload_rejected"
					: undefined);
			if (!type) return;
			const event = {
				ip: request.ip,
				type,
				method: request.method.slice(0, 10),
				path: path.slice(0, 200),
				status,
			};
			Promise.resolve()
				.then(() => record(event))
				.catch((err) =>
					request.log.error(err, "falha ao gravar evento de segurança"),
				);
		});
	},
);
