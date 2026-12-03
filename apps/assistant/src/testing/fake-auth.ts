import type { FastifyInstance } from "fastify";
import { vi } from "vitest";
import type { TokenVerifier } from "@/infra/auth/token-verifier.js";
import authPlugin from "@/infra/plugins/auth.plugin.js";

/** Verificador falso: nunca fala com o Firebase. Tokens conhecidos abaixo; o resto é inválido. */
const USERS: Record<string, { uid: string }> = {
	"user-token": { uid: "user-1" },
	"user2-token": { uid: "user-2" },
};

export const fakeVerifier = {
	verify: vi.fn<TokenVerifier["verify"]>(async (token) => {
		const user = USERS[token];
		if (!user) throw new Error("invalid token");
		return user;
	}),
} satisfies TokenVerifier;

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
export const USER = bearer("user-token");

/** Registra o plugin de auth com o verificador falso (ou null = sem FIREBASE_PROJECT_ID). */
export const registerFakeAuth = (
	fastify: FastifyInstance,
	verifier: TokenVerifier | null = fakeVerifier,
) => fastify.register(authPlugin, { verifier });
