/**
 * Marca (ou tira) a custom claim de admin num usuário do Firebase:
 *   npm run set-admin -w @compliance/api -- <email|uid> [--remove]
 * Lê FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY e FIREBASE_ADMIN_CLAIM
 * (padrão admin) do ambiente ou de apps/api/.env. Não precisa de banco.
 */
import "dotenv/config";
import { getAuth } from "firebase-admin/auth";
import { firebaseApp } from "../src/infra/auth/firebase.js";

const [who, flag] = process.argv.slice(2);
const remove = flag === "--remove";
const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } =
	process.env;
const claim = process.env.FIREBASE_ADMIN_CLAIM || "admin";
if (
	!who ||
	(flag && !remove) ||
	!FIREBASE_PROJECT_ID ||
	!FIREBASE_CLIENT_EMAIL ||
	!FIREBASE_PRIVATE_KEY
) {
	console.error(
		"Uso: npm run set-admin -w @compliance/api -- <email|uid> [--remove]\n(precisa de FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY no ambiente ou em apps/api/.env)",
	);
	process.exit(1);
}

const auth = getAuth(
	firebaseApp({
		projectId: FIREBASE_PROJECT_ID,
		clientEmail: FIREBASE_CLIENT_EMAIL,
		privateKey: FIREBASE_PRIVATE_KEY,
	}),
);
const user = who.includes("@")
	? await auth.getUserByEmail(who)
	: await auth.getUser(who);
// Mescla com as claims que já existem em vez de sobrescrever
const { [claim]: _, ...others } = user.customClaims ?? {};
await auth.setCustomUserClaims(
	user.uid,
	remove ? others : { ...others, [claim]: true },
);
if (remove) {
	// Derruba as sessões: requireAdmin confere revogação, então o token antigo para de valer já
	await auth.revokeRefreshTokens(user.uid);
	console.log(`${user.uid}: claim "${claim}" removida e sessões revogadas.`);
} else
	console.log(
		`${user.uid}: claim "${claim}" marcada. A pessoa precisa renovar o token (sair e entrar de novo, ou getIdToken(true)) para a claim valer.`,
	);
