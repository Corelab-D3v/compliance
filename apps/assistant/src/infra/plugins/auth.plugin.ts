import fp from "fastify-plugin";
import type { AuthUser, TokenVerifier } from "@/infra/auth/token-verifier.js";

declare module "fastify" {
	interface FastifyRequest {
		/** Dono do ID token válido; null = anônimo (o chat não exige login). */
		user: AuthUser | null;
	}
}

/**
 * Lê `Authorization: Bearer <idToken>` (o site repassa o da sessão) e preenche `request.user`, uma vez
 * por requisição. Hook da instância: roda antes dos hooks de rota do rate limit. Token ausente,
 * inválido ou expirado segue anônimo, sem erro; sem verificador (sem FIREBASE_PROJECT_ID), sempre anônimo.
 */
export default fp(
	async (fastify, { verifier }: { verifier: TokenVerifier | null }) => {
		fastify.decorateRequest("user", null);
		if (!verifier) return;
		fastify.addHook("onRequest", async (request) => {
			const header = request.headers.authorization;
			if (!header?.startsWith("Bearer ")) return;
			try {
				request.user = await verifier.verify(header.slice(7).trim());
			} catch {
				// Anônimo: conta pelo IP
			}
		});
	},
);
