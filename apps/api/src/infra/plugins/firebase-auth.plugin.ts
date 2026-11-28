import { eq } from "drizzle-orm";
import fp from "fastify-plugin";
import admin from "firebase-admin";
import { env } from "@/core/config/env.js";
import { NotFoundError, UnauthorizedError } from "@/core/errors/index.js";
import { getDb } from "@/infra/db/client.js";
import { users } from "@/infra/db/schema/index.js";

declare module "fastify" {
	interface FastifyRequest {
		authUser: {
			id: string;
			email: string;
			name: string;
		};
	}
	interface FastifyContextConfig {
		isPublic?: boolean;
	}
}

let firebaseApp: admin.app.App;

function getFirebaseApp() {
	if (!firebaseApp) {
		const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } =
			env;
		// Sem credenciais, rota protegida responde 401 em vez de derrubar o servidor
		if (
			!FIREBASE_PROJECT_ID ||
			!FIREBASE_CLIENT_EMAIL ||
			!FIREBASE_PRIVATE_KEY
		) {
			throw new UnauthorizedError("Authentication is not configured");
		}
		firebaseApp = admin.initializeApp({
			credential: admin.credential.cert({
				projectId: FIREBASE_PROJECT_ID,
				clientEmail: FIREBASE_CLIENT_EMAIL,
				privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
			}),
		});
	}
	return firebaseApp;
}

export default fp(async (fastify) => {
	const db = getDb();

	// Adiciona o decorator para ser usado nas rotas
	fastify.decorate("publicRoute", { isPublic: true });

	fastify.addHook("onRequest", async (request, _reply) => {
		// Ignora rotas de documentação e rotas marcadas explicitamente como públicas
		if (
			request.url.startsWith("/docs") ||
			request.url.startsWith("/openapi.json") ||
			request.routeOptions?.config?.isPublic
		) {
			return;
		}

		const authHeader = request.headers.authorization;
		if (!authHeader?.startsWith("Bearer ")) {
			throw new UnauthorizedError("Missing or invalid Authorization header");
		}

		const token = authHeader.slice(7);

		let decoded: admin.auth.DecodedIdToken;
		try {
			decoded = await getFirebaseApp().auth().verifyIdToken(token);
		} catch {
			throw new UnauthorizedError("Invalid or expired token");
		}

		if (!decoded.email) {
			throw new UnauthorizedError("Token does not contain an email address");
		}

		const [user] = await db
			.select()
			.from(users)
			.where(eq(users.email, decoded.email))
			.limit(1);

		if (!user) {
			throw new NotFoundError("User", decoded.email);
		}

		request.authUser = user;
	});
});
