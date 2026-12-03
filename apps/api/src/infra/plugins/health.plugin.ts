import { sql } from "drizzle-orm";
import fp from "fastify-plugin";
import { getRedis } from "@/infra/cache/client.js";
import { getDb } from "@/infra/db/client.js";

/**
 * Endpoints de health check (públicos, fora da autenticação) e `GET /` → /docs.
 * - GET /health  -> liveness: o processo está de pé.
 * - GET /ready   -> readiness: o banco responde. Redis (Valkey) fora aparece como `degraded`, mas
 *   segue 200: rate limit e cache funcionam sem ele, então não tiramos a API do ar por isso.
 */
export default fp(async (fastify) => {
	// Quem abre a URL da API no navegador cai na documentação, não num 404
	fastify.get("/", { schema: { hide: true } }, (_request, reply) =>
		reply.redirect("/docs"),
	);

	fastify.get(
		"/health",
		{
			schema: {
				tags: ["Health"],
				summary: "Liveness probe",
			},
		},
		async () => ({ status: "ok", uptime: process.uptime() }),
	);

	fastify.get(
		"/ready",
		{
			schema: {
				tags: ["Health"],
				summary: "Readiness probe",
			},
		},
		async (_request, reply) => {
			const checks: Record<string, "up" | "down" | "disabled"> = {
				database: "down",
				redis: "disabled",
			};

			try {
				await getDb().execute(sql`SELECT 1`);
				checks.database = "up";
			} catch (err) {
				fastify.log.error(err, "Readiness: database check failed");
			}

			const redis = getRedis();
			if (redis) {
				try {
					await redis.ping();
					checks.redis = "up";
				} catch (err) {
					checks.redis = "down";
					fastify.log.error(err, "Readiness: redis check failed");
				}
			}

			const ok = checks.database === "up" && checks.redis !== "down";

			return reply
				.status(checks.database === "up" ? 200 : 503)
				.send({ status: ok ? "ok" : "degraded", checks });
		},
	);
});
