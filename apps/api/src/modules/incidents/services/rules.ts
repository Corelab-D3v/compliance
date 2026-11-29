import type {
	IncidentRule,
	SecurityEventType,
} from "@/infra/db/schema/index.js";

type Fallback = {
	summary: string;
	whereToLook: string;
	immediateAction: string;
};
type Ctx = { ip: string; count: number; id: string };

const look = (id: string) => `GET /incidents/${id} e os logs da API`;

/** Uma regra por tipo de evento: limiar por IP em 1 minuto e o texto usado quando a IA não responde. */
export const RULES: Record<
	SecurityEventType,
	{
		rule: IncidentRule;
		threshold: number;
		title: string;
		fallback: (c: Ctx) => Fallback;
	}
> = {
	not_found: {
		rule: "varredura",
		threshold: 20,
		title: "Varredura de rotas",
		fallback: ({ ip, count, id }) => ({
			summary: `IP ${ip} fez ${count} requisições a rotas inexistentes em 1 minuto, padrão de varredura em busca de falhas.`,
			whereToLook: look(id),
			immediateAction: "Bloquear o IP no proxy se continuar.",
		}),
	},
	bad_key: {
		rule: "forca_bruta",
		threshold: 5,
		title: "Força bruta na chave interna",
		fallback: ({ ip, count, id }) => ({
			summary: `IP ${ip} errou a chave interna ${count} vezes em 1 minuto, tentativa de adivinhar a chave.`,
			whereToLook: look(id),
			immediateAction:
				"Bloquear o IP no proxy e trocar a INTERNAL_API_KEY se houver suspeita de vazamento.",
		}),
	},
	rate_limited: {
		rule: "abuso",
		threshold: 10,
		title: "Abuso (limite de requisições)",
		fallback: ({ ip, count, id }) => ({
			summary: `IP ${ip} bateu no limite de requisições ${count} vezes em 1 minuto.`,
			whereToLook: look(id),
			immediateAction: "Bloquear o IP no proxy se continuar.",
		}),
	},
	manipulation: {
		rule: "ataque_assistente",
		threshold: 3,
		title: "Ataque ao assistente",
		fallback: ({ ip, count, id }) => ({
			summary: `IP ${ip} tentou ${count} vezes em 1 minuto fazer o assistente ignorar as fontes; o assistente recusou.`,
			whereToLook: `${look(id)}; as perguntas estão em GET /interactions?action=manter_fontes`,
			immediateAction:
				"Conferir as perguntas e bloquear o IP no proxy se continuar.",
		}),
	},
	upload_rejected: {
		rule: "upload_suspeito",
		threshold: 3,
		title: "Uploads suspeitos",
		fallback: ({ ip, count, id }) => ({
			summary: `IP ${ip} teve ${count} uploads recusados em 1 minuto (arquivo fora do formato ou com conteúdo ativo).`,
			whereToLook: look(id),
			immediateAction: "Bloquear o IP no proxy se continuar.",
		}),
	},
};
