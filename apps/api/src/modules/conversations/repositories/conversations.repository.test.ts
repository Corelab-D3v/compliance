import { drizzle, type NodePgClient } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { ConversationsRepository } from "./conversations.repository.js";

// Drizzle de verdade sobre um client falso: registra o SQL gerado e devolve as linhas pedidas
const fakeDb = (rowsFor: (sql: string) => unknown[][] = () => []) => {
	const queries: { text: string; values: unknown[] }[] = [];
	const client = {
		query: async (q: { text: string }, values: unknown[]) => {
			queries.push({ text: q.text, values });
			return { rows: rowsFor(q.text), fields: [] };
		},
	};
	return {
		db: drizzle({ client: client as unknown as NodePgClient }) as unknown as Db,
		queries,
	};
};

const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";

describe("ConversationsRepository.recentContext", () => {
	it("filtra pelo IP de quem pergunta, sem manter_fontes nem conversar, limite 3 e janela de 30 min, do mais antigo ao mais novo", async () => {
		// O banco devolve do mais novo ao mais antigo (ORDER BY created_at DESC)
		const { db, queries } = fakeDb(() => [
			["terceira", "r3", "responder", null],
			["segunda", "r2", "abster_e_encaminhar", "Resposta da equipe"],
			["primeira", "r1", "manter_fontes", null],
		]);
		const turns = await new ConversationsRepository({ db }).recentContext(
			id,
			"200.1.2.3",
			{ limit: 3, minutes: 30 },
		);

		expect(queries).toHaveLength(1);
		const [q] = queries;
		expect(q.text).toMatch(/"conversation_id" = \$1/);
		// Igualdade exclui client_ip nulo
		expect(q.text).toMatch(/"client_ip" = \$2/);
		expect(q.text).toMatch(/"action" not in \(\$3, \$4\)/);
		// Resposta da equipe só de encaminhamento resolvido, pela troca (left join)
		expect(q.text).toMatch(
			/case when "handoffs"\."status" = 'resolved' then "handoffs"\."resolution" end/,
		);
		expect(q.text).toMatch(
			/left join "handoffs" on "handoffs"\."interaction_id" = "interactions"\."id"/,
		);
		// Janela: troca recente ou resposta da equipe recente
		expect(q.text).toMatch(
			/\("interactions"\."created_at" > now\(\) - make_interval\(mins => \$5\) or "handoffs"\."resolved_at" > now\(\) - make_interval\(mins => \$6\)\)/,
		);
		expect(q.text).toMatch(
			/order by "interactions"\."created_at" desc limit \$7/,
		);
		expect(q.values).toEqual([
			id,
			"200.1.2.3",
			"manter_fontes",
			"conversar",
			30,
			30,
			3,
		]);
		expect(turns[1].teamReply).toBe("Resposta da equipe");
		expect(turns.map((t) => t.question)).toEqual([
			"primeira",
			"segunda",
			"terceira",
		]);
	});
});

describe("ConversationsRepository.quotedTurn", () => {
	it("só a troca pedida, se for desta conversa, do mesmo IP e não manter_fontes, sem janela de tempo", async () => {
		const quoted = "6e1d8f2a-4c1b-4d58-8a62-1a2b3c4d5e6f";
		const { db, queries } = fakeDb(() => [
			["Qual o prazo?", "30 dias.", "responder", null],
		]);
		const turn = await new ConversationsRepository({ db }).quotedTurn(
			id,
			"200.1.2.3",
			quoted,
		);
		const [q] = queries;
		expect(q.text).toMatch(/"conversation_id" = \$1/);
		expect(q.text).toMatch(/"client_ip" = \$2/);
		expect(q.text).toMatch(/"action" not in \(\$3, \$4\)/);
		expect(q.text).toMatch(/"interactions"\."id" = \$5/);
		expect(q.text).not.toMatch(/make_interval/);
		expect(q.values).toEqual([
			id,
			"200.1.2.3",
			"manter_fontes",
			"conversar",
			quoted,
			1,
		]);
		expect(turn).toEqual({
			question: "Qual o prazo?",
			answer: "30 dias.",
			action: "responder",
			teamReply: null,
		});
	});

	it("troca de outra conversa ou IP não volta (null)", async () => {
		const { db } = fakeDb(() => []);
		expect(
			await new ConversationsRepository({ db }).quotedTurn(id, "200.1.2.3", id),
		).toBeNull();
	});
});

describe("ConversationsRepository.handoffsOf", () => {
	it("só encaminhamentos de trocas desta conversa (e da pessoa, com uid), sem quem resolveu", async () => {
		const { db, queries } = fakeDb(() => []);
		const repo = new ConversationsRepository({ db });
		await repo.handoffsOf(id);
		await repo.handoffsOf(id, "user-1");
		const [anon, mine] = queries;
		expect(anon.text).toMatch(
			/inner join "interactions" on "handoffs"\."interaction_id" = "interactions"\."id"/,
		);
		expect(anon.text).toMatch(/where "interactions"\."conversation_id" = \$1 /);
		expect(anon.text).not.toContain("resolved_by");
		expect(anon.values).toEqual([id, 100]);
		expect(mine.text).toMatch(/"interactions"\."user_id" = \$2/);
		expect(mine.values).toEqual([id, "user-1", 100]);
	});
});

describe("ConversationsRepository.list", () => {
	it("faz uma única consulta agregada, paginada pela última atividade", async () => {
		const { db, queries } = fakeDb((sql) =>
			/count\(distinct/.test(sql)
				? [[1]]
				: [
						[
							id,
							"2026-11-28 12:00:00",
							"2026-11-28 12:05:00",
							2,
							"Posso resgatar antes?",
							"200.1.2.3",
						],
					],
		);
		const { rows, total } = await new ConversationsRepository({ db }).list({
			page: 2,
			limit: 10,
		});

		// Uma consulta para a página (agregada) e uma para o total
		expect(queries).toHaveLength(2);
		const page = queries.find((q) => !/count\(distinct/.test(q.text));
		expect(page?.text).toMatch(/group by "interactions"\."conversation_id"/);
		expect(page?.text).toMatch(/"conversation_id" is not null/);
		expect(page?.text).toMatch(
			// Desempate por id: página estável quando duas conversas têm a mesma última atividade
			/order by max\("interactions"\."created_at"\) desc, "interactions"\."conversation_id" limit \$1 offset \$2/,
		);
		expect(page?.values).toEqual([10, 10]);
		expect(total).toBe(1);
		expect(rows[0]).toMatchObject({
			id,
			turns: 2,
			firstQuestion: "Posso resgatar antes?",
			clientIp: "200.1.2.3",
		});
		expect(rows[0].startedAt).toBeInstanceOf(Date);
		expect(rows[0].lastAt.toISOString()).toBe("2026-11-28T12:05:00.000Z");
	});
});

describe("ConversationsRepository.getTurns", () => {
	it("traz no máximo as 100 trocas mais recentes, em ordem cronológica", async () => {
		// O banco devolve da mais nova para a mais antiga (ORDER BY created_at DESC)
		const row = (q: string) => [
			"5d0c7f1e-3b0a-4c47-9a51-0f1b2c3d4e5f",
			q,
			"2026-11-28",
			"responder",
			"r",
			[],
			"answered",
			"compliance-v5",
			null,
			1,
			null,
			id,
			null,
			"2026-11-28 12:00:00",
		];
		const { db, queries } = fakeDb(() => [row("nova"), row("antiga")]);
		const turns = await new ConversationsRepository({ db }).getTurns(id);
		const [q] = queries;
		expect(q.text).toMatch(
			/order by "interactions"\."created_at" desc limit \$2/,
		);
		expect(q.values).toEqual([id, 100]);
		expect(turns.map((t) => t.question)).toEqual(["antiga", "nova"]);
	});
});

describe("ConversationsRepository com userId (rotas /me)", () => {
	it("list e getTurns filtram pelo uid na página, no total e no detalhe", async () => {
		const { db, queries } = fakeDb((sql) =>
			/count\(distinct/.test(sql) ? [[0]] : [],
		);
		const repo = new ConversationsRepository({ db });
		await repo.list({ page: 1, limit: 10, userId: "user-1" });
		await repo.getTurns(id, "user-1");
		expect(queries).toHaveLength(3);
		for (const q of queries) {
			expect(q.text).toMatch(/"interactions"\."user_id" = \$\d/);
			expect(q.values).toContain("user-1");
		}
	});

	it("sem userId não filtra por uid (tela da equipe)", async () => {
		const { db, queries } = fakeDb((sql) =>
			/count\(distinct/.test(sql) ? [[0]] : [],
		);
		await new ConversationsRepository({ db }).list({ page: 1, limit: 10 });
		for (const q of queries) expect(q.text).not.toMatch(/user_id/);
	});
});

describe("ConversationsRepository.contextFiles", () => {
	it("só nome e leitura dos arquivos desta conversa enviados pelo mesmo IP", async () => {
		const { db, queries } = fakeDb();
		await new ConversationsRepository({ db }).contextFiles("c1", "200.1.2.3");
		const [{ text, values }] = queries;
		expect(text).toMatch(
			/^select "filename", "extraction" from "attachments" where \("attachments"\."conversation_id" = \$1 and "attachments"\."uploaded_ip" = \$2\)/,
		);
		expect(values).toEqual(["c1", "200.1.2.3"]);
	});
});
