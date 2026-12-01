import type { FastifyInstance } from "fastify";
import type { TokenVerifier } from "@/infra/auth/token-verifier.js";
import authPlugin from "@/infra/plugins/auth.plugin.js";

/** Verificador falso: nunca fala com o Firebase. Tokens conhecidos abaixo; o resto é inválido. */
const USERS: Record<string, { uid: string; admin: boolean }> = {
	"admin-token": { uid: "admin-1", admin: true },
	"user-token": { uid: "user-1", admin: false },
	"user2-token": { uid: "user-2", admin: false },
};

export const fakeVerifier: TokenVerifier = {
	async verify(token) {
		const user = USERS[token];
		if (!user) throw new Error("invalid token");
		return user;
	},
};

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
export const ADMIN = bearer("admin-token");
export const USER = bearer("user-token");

/** Registra o plugin de auth com o verificador falso (ou null = login desligado). */
export const registerFakeAuth = (
	fastify: FastifyInstance,
	verifier: TokenVerifier | null = fakeVerifier,
) => fastify.register(authPlugin, { verifier });
