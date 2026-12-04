import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { TokenVerifier } from "./token-verifier.js";

/**
 * Adapter do Firebase Auth para a porta TokenVerifier. Só o projectId, sem conta de serviço:
 * verifyIdToken confere assinatura, emissor e audiência com as chaves públicas do Google
 * (sem checkRevoked, que exigiria credencial). O assistente não guarda segredo do Firebase.
 */
export function firebaseTokenVerifier(projectId: string): TokenVerifier {
	const auth = getAuth(getApps()[0] ?? initializeApp({ projectId }));
	return {
		async verify(idToken) {
			const { uid, name } = await auth.verifyIdToken(idToken);
			return { uid, ...(typeof name === "string" && name && { name }) };
		},
	};
}
