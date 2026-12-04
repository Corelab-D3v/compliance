import { drizzle, type NodePgClient } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { AttachmentsRepository } from "./attachments.repository.js";

// Drizzle de verdade sobre um client falso: registra o SQL gerado
const fakeDb = () => {
	const queries: { text: string; values: unknown[] }[] = [];
	const client = {
		query: async (q: { text: string } | string, values: unknown[]) => {
			queries.push({ text: typeof q === "string" ? q : q.text, values });
			return { rows: [], fields: [] };
		},
	};
	return {
		db: drizzle({ client: client as unknown as NodePgClient }) as unknown as Db,
		queries,
	};
};

describe("AttachmentsRepository.findDeletable", () => {
	it("só arquivos de conversa, sem encaminhamento aberto, encerrada ou inativa", async () => {
		const { db, queries } = fakeDb();
		await new AttachmentsRepository({ db }).findDeletable({
			conversationId: "c1",
			inactiveHours: 2,
			limit: 200,
		});
		const [{ text, values }] = queries;
		expect(text).toMatch(/"attachments"\."conversation_id" is not null/);
		expect(text).toMatch(/not exists \(\s*select 1 from "handoffs"/);
		expect(text).toMatch(/"handoffs"\."status" <> 'resolved'/);
		expect(text).toMatch(/exists \(select 1 from "ended_conversations"/);
		// Corte pelo relógio do banco (created_at não tem fuso)
		expect(text).toMatch(
			/greatest\([\s\S]*\) < now\(\) - make_interval\(secs => \$\d+\)/,
		);
		// O próprio envio conta como atividade: conversa só com arquivo sai após o TTL
		expect(text).toMatch(
			/greatest\([\s\S]*max\("interactions"\."created_at"\)[\s\S]*max\(a2\.created_at\) from "attachments" a2[\s\S]*\)/,
		);
		expect(values).toEqual(expect.arrayContaining(["c1", 7200, 200]));
	});
});

describe("AttachmentsRepository.conversationState", () => {
	it("não exige trocas: o id que o site criou já recebe arquivo", async () => {
		const { db, queries } = fakeDb();
		await new AttachmentsRepository({ db })
			.conversationState("c1")
			.catch(() => {});
		expect(queries[0].text).not.toMatch(/from "interactions"/);
	});
});

describe("AttachmentsRepository.filenamesByConversation", () => {
	it("só os arquivos da conversa, mais antigos primeiro", async () => {
		const { db, queries } = fakeDb();
		await new AttachmentsRepository({ db })
			.filenamesByConversation("c1")
			.catch(() => {});
		expect(queries[0].text).toMatch(
			/select "filename" from "attachments" where "attachments"\."conversation_id" = \$1 order by "attachments"\."created_at" asc/,
		);
		expect(queries[0].values).toEqual(["c1"]);
	});
});

describe("AttachmentsRepository: leitura do arquivo (extraction)", () => {
	it("a leitura fica na própria linha do arquivo: a exclusão da linha apaga a leitura junto", async () => {
		const { db, queries } = fakeDb();
		const repo = new AttachmentsRepository({ db });
		await repo.setExtraction("a1", { status: "ilegivel", data: null });
		await repo.deleteById("a1");
		const [update, del] = queries;
		// Coluna de attachments, não tabela à parte: nada sobra depois do delete
		expect(update.text).toMatch(
			/^update "attachments" set "extraction" = \$1 where "attachments"\."id" = \$2/,
		);
		expect(update.values).toEqual([
			JSON.stringify({ status: "ilegivel", data: null }),
			"a1",
		]);
		expect(del.text).toMatch(
			/^delete from "attachments" where "attachments"\."id" = \$1/,
		);
	});
});
