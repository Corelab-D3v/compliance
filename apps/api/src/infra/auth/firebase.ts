import { type App, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { TokenVerifier } from "./token-verifier.js";

export type FirebaseCredentials = {
	projectId: string;
	clientEmail: string;
	privateKey: string;
};

/** App do firebase-admin com a conta de serviço. Sem env.ts: o script set-admin usa sem banco. */
export function firebaseApp({
	projectId,
	clientEmail,
	privateKey,
}: FirebaseCredentials): App {
	return (
		getApps()[0] ??
		initializeApp({
			credential: cert({
				projectId,
				clientEmail,
				// No painel a chave costuma vir numa linha só, com \n literais
				privateKey: privateKey.replace(/\\n/g, "\n"),
			}),
		})
	);
}

/** Adapter do Firebase Auth para a porta TokenVerifier. `adminClaim`: custom claim que marca a equipe. */
export function firebaseTokenVerifier(
	credentials: FirebaseCredentials,
	adminClaim: string,
): TokenVerifier {
	const auth = getAuth(firebaseApp(credentials));
	return {
		async verify(idToken, opts) {
			const decoded = await auth.verifyIdToken(idToken, opts?.checkRevoked);
			return { uid: decoded.uid, admin: decoded[adminClaim] === true };
		},
	};
}
