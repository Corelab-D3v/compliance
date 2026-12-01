import type { FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import {
	AppError,
	ForbiddenError,
	UnauthorizedError,
} from "@/core/errors/index.js";
import type { AuthUser, TokenVerifier } from "@/infra/auth/token-verifier.js";

declare module "fastify" {
	interface FastifyRequest {
		/** Dono do ID token válido; null = anônimo (login é opcional, edital 9.2-A). */
		user: AuthUser | null;
	}
	interface FastifyInstance {
		/** null = login não configurado (sem FIREBASE_*): rotas de admin respondem 503. */
		tokenVerifier: TokenVerifier | null;
	}
}

const bearer = (request: FastifyRequest) => {
	const header = request.headers.authorization;
	return header?.startsWith("Bearer ") ? header.slice(7).trim() : undefined;
};

const verifierOf = (request: FastifyRequest) => {
	const verifier = request.server.tokenVerifier;
	// Login desligado nunca libera: falha fechada
	if (!verifier)
		throw new AppError(
			"Login não configurado nesta API",
			503,
			"AUTH_UNAVAILABLE",
		);
	return verifier;
};

/**
 * Lê `Authorization: Bearer <idToken>` em toda requisição e preenche `request.user`.
 * Token ausente, inválido ou expirado segue anônimo: quem exige login são os preHandlers abaixo.
 */
export default fp(
	async (fastify, { verifier }: { verifier: TokenVerifier | null }) => {
		fastify.decorate("tokenVerifier", verifier);
		fastify.decorateRequest("user", null);
		fastify.addHook("onRequest", async (request) => {
			const token = bearer(request);
			if (!token || !verifier) return;
			try {
				request.user = await verifier.verify(token);
			} catch {
				// Anônimo; requireUser/requireAdmin respondem 401 onde importa
			}
		});
	},
);

/** preHandler: exige login (qualquer pessoa). 401 sem token válido. */
export async function requireUser(request: FastifyRequest) {
	verifierOf(request);
	if (!request.user) throw new UnauthorizedError("Faça login para continuar");
}

/**
 * preHandler das ações da equipe: 401 sem token válido, 403 sem a claim de admin.
 * Confere revogação aqui (uma chamada ao Firebase, só nessas rotas de pouco tráfego):
 * tirar o admin com `set-admin --remove` vale na hora, sem esperar o token expirar.
 */
export async function requireAdmin(request: FastifyRequest) {
	const verifier = verifierOf(request);
	const token = bearer(request);
	if (!token) throw new UnauthorizedError("Faça login para continuar");
	try {
		request.user = await verifier.verify(token, { checkRevoked: true });
	} catch {
		request.user = null;
		throw new UnauthorizedError("Sessão inválida ou expirada");
	}
	if (!request.user.admin)
		throw new ForbiddenError("Ação restrita à equipe de compliance");
}

/** uid de quem passou por requireUser/requireAdmin. */
export const uidOf = (request: FastifyRequest) => {
	if (!request.user) throw new UnauthorizedError();
	return request.user.uid;
};
