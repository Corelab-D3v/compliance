import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TokenVerifier } from "@/infra/auth/token-verifier.js";
import { ADMIN, bearer, fakeVerifier, USER } from "@/testing/fake-auth.js";
import authPlugin, { requireAdmin, requireUser } from "./auth.plugin.js";
import errorHandlerPlugin from "./error-handler.plugin.js";

let fastify: FastifyInstance;
const build = async (verifier: TokenVerifier | null) => {
	fastify = Fastify();
	await fastify.register(errorHandlerPlugin);
	await fastify.register(authPlugin, { verifier });
	fastify.get("/open", async (req) => ({ user: req.user }));
	fastify.get("/me", { preHandler: requireUser }, async (req) => ({
		user: req.user,
	}));
	fastify.patch("/admin", { preValidation: requireAdmin }, async (req) => ({
		user: req.user,
	}));
	await fastify.ready();
	return fastify;
};
afterEach(() => fastify.close());

describe("auth plugin", () => {
	it("rota aberta funciona sem token e com token inválido (anônimo)", async () => {
		const app = await build(fakeVerifier);
		for (const headers of [
			{},
			bearer("expirado"),
			{ authorization: "Basic x" },
		]) {
			const res = await app.inject({ url: "/open", headers });
			expect(res.statusCode).toBe(200);
			expect(res.json().user).toBeNull();
		}
		const res = await app.inject({ url: "/open", headers: USER });
		expect(res.json().user).toEqual({ uid: "user-1", admin: false });
	});

	it("requireUser: 401 sem token válido; com token passa o uid", async () => {
		const app = await build(fakeVerifier);
		for (const headers of [{}, bearer("expirado")])
			expect((await app.inject({ url: "/me", headers })).statusCode).toBe(401);
		const res = await app.inject({ url: "/me", headers: USER });
		expect(res.statusCode).toBe(200);
		expect(res.json().user.uid).toBe("user-1");
	});

	it("requireAdmin: 401 sem token ou inválido, 403 sem a claim, 200 com a claim", async () => {
		const app = await build(fakeVerifier);
		const patch = (headers: Record<string, string>) =>
			app.inject({ method: "PATCH", url: "/admin", headers });
		expect((await patch({})).statusCode).toBe(401);
		expect((await patch(bearer("expirado"))).statusCode).toBe(401);
		const forbidden = await patch(USER);
		expect(forbidden.statusCode).toBe(403);
		expect(forbidden.json().error).toBe("FORBIDDEN");
		const ok = await patch(ADMIN);
		expect(ok.statusCode).toBe(200);
		expect(ok.json().user).toEqual({ uid: "admin-1", admin: true });
	});

	it("requireAdmin confere revogação; token revogado é 401", async () => {
		const verify = vi.fn(
			async (token: string, opts?: { checkRevoked?: boolean }) => {
				if (opts?.checkRevoked) throw new Error("revoked");
				return fakeVerifier.verify(token);
			},
		);
		const app = await build({ verify });
		const res = await app.inject({
			method: "PATCH",
			url: "/admin",
			headers: ADMIN,
		});
		expect(res.statusCode).toBe(401);
		expect(verify).toHaveBeenCalledWith("admin-token", { checkRevoked: true });
	});

	it("sem credenciais (verificador null): admin e /me respondem 503, nunca liberam", async () => {
		const app = await build(null);
		for (const headers of [{}, ADMIN]) {
			const admin = await app.inject({
				method: "PATCH",
				url: "/admin",
				headers,
			});
			expect(admin.statusCode).toBe(503);
			expect(admin.json().error).toBe("AUTH_UNAVAILABLE");
			expect((await app.inject({ url: "/me", headers })).statusCode).toBe(503);
		}
		expect(
			(await app.inject({ url: "/open", headers: ADMIN })).statusCode,
		).toBe(200);
	});

	it("rota sem o plugin registrado também falha fechada", async () => {
		fastify = Fastify();
		await fastify.register(errorHandlerPlugin);
		fastify.patch("/admin", { preValidation: requireAdmin }, async () => ({}));
		const res = await fastify.inject({
			method: "PATCH",
			url: "/admin",
			headers: ADMIN,
		});
		expect(res.statusCode).toBe(503);
	});
});
