import type { FastifyServerOptions } from "fastify";

export const serverOptions: FastifyServerOptions = {
	// Só o proxy do Coolify (1 salto) é confiável: o IP do cliente é o que ele acrescentou ao
	// X-Forwarded-For, não um valor que o próprio cliente mandou.
	trustProxy: (_address: string, hop: number) => hop === 0,
};
