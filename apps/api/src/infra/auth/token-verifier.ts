/** Quem fez a requisição, segundo o ID token. Só o uid: o e-mail fica no provedor (LGPD). */
export type AuthUser = { uid: string; admin: boolean };

/**
 * Porta do login: valida o ID token que o front obteve no provedor (hoje o Firebase).
 * Lança se o token for inválido, expirado ou (com checkRevoked) revogado.
 */
export interface TokenVerifier {
	verify(idToken: string, opts?: { checkRevoked?: boolean }): Promise<AuthUser>;
}
