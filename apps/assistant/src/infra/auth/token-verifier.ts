/**
 * Quem perguntou, segundo o ID token. O uid serve para o balde do limite e para a memória; o nome
 * (displayName, quando a conta tem) só para o cumprimento, sem ser guardado.
 */
export type AuthUser = { uid: string; name?: string };

/** Porta do login: valida o ID token do Firebase. Lança se for inválido ou expirado. */
export interface TokenVerifier {
	verify(idToken: string): Promise<AuthUser>;
}
