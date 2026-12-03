/** Quem perguntou, segundo o ID token. Só o uid: serve para o balde do limite. */
export type AuthUser = { uid: string };

/** Porta do login: valida o ID token do Firebase. Lança se for inválido ou expirado. */
export interface TokenVerifier {
	verify(idToken: string): Promise<AuthUser>;
}
