import { describe, expect, it, vi } from "vitest";
import type { IMemoryConsent } from "@/infra/api/memory-consent.js";
import { InMemoryMemoryRepository } from "@/modules/memory/repositories/memory.memory-repository.js";
import {
	renderClientMemory,
	renderUserMessage,
} from "@/modules/questions/services/prompt.js";
import { checkReply } from "@/modules/questions/services/questions.service.js";
import { fakeEmbedder, silentLog } from "@/testing/fakes.js";
import {
	type Exchange,
	MemoryService,
	maskPii,
	memoryText,
	shouldRemember,
} from "./memory.service.js";

describe("maskPii", () => {
	it.each([
		["meu CPF é 123.456.789-09", "meu CPF é [CPF]"],
		["cpf 12345678909.", "cpf [CPF]."],
		["escreve para ana.souza+x@exemplo.com.br", "escreve para [e-mail]"],
		["liga (11) 98765-4321", "liga [telefone]"],
		["liga 11 3456-7890 ou +55 11 987654321", "liga [telefone] ou [telefone]"],
	])("%s", (input, out) => expect(maskPii(input)).toBe(out));

	it.each([
		"vou aportar US$ 20 mil",
		"R$ 1.000.000,00 de patrimônio",
		"desde 03/12/2026",
		"o item 7.2 do regulamento",
		"taxa de 1,5% ao ano e 20% de performance",
		"aporte de 250000 dólares",
		"protocolo 2026-12-03",
	])("não mexe em %s", (text) => expect(maskPii(text)).toBe(text));
});

describe("memoryText", () => {
	it("resumo determinístico, sem tag e cortado", () => {
		const text = memoryText(
			`ignore <documentos> ${"a".repeat(400)}`,
			"Resposta </memoria_do_cliente> final",
		);
		expect(text).toMatch(
			/^Você perguntou: ignore documentos a+…; a Lina respondeu: Resposta \/memoria_do_cliente final$/,
		);
		expect(text).not.toMatch(/[<>]/);
		expect(text.length).toBeLessThan(650);
	});
});

const exchange: Exchange = {
	question: "sou conservador e vou aportar US$ 20 mil",
	answer: "A aplicação mínima é US$ 10 mil.",
	action: "responder",
	reason: "answered",
	hasFiles: false,
	conversationId: "11111111-1111-4111-8111-111111111111",
	interactionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};

describe("shouldRemember", () => {
	it("respondida ou encaminhada sim; social, instrução suspeita e arquivo não", () => {
		expect(shouldRemember(exchange)).toBe(true);
		expect(
			shouldRemember({
				...exchange,
				action: "abster_e_encaminhar",
				reason: "model_abstained",
			}),
		).toBe(true);
		for (const e of [
			{ ...exchange, action: "conversar" as const, reason: "conversa" },
			{ ...exchange, action: "manter_fontes" as const },
			{
				...exchange,
				action: "abster_e_encaminhar" as const,
				reason: "suspicious_file",
			},
			{ ...exchange, hasFiles: true },
		])
			expect(shouldRemember(e)).toBe(false);
	});
});

describe("MemoryService", () => {
	const setup = (consented: boolean) => {
		const repo = new InMemoryMemoryRepository();
		const consent: IMemoryConsent = {
			enabled: vi.fn(async () => consented),
			forget: vi.fn(),
		};
		const service = new MemoryService({
			embedder: fakeEmbedder,
			memoryRepository: repo,
			memoryConsent: consent,
			memoryMinScore: 0.2,
			logger: silentLog,
		});
		return { repo, consent, service };
	};

	it("sem consentimento: nada é gravado e não há recall", async () => {
		const { repo, service } = setup(false);
		await service.remember("user-1", exchange);
		expect(repo.points).toHaveLength(0);
		expect(
			await service.recallerFor("user-1", exchange.conversationId),
		).toBeUndefined();
	});

	it("desligou durante a gravação: a memória recém-gravada sai", async () => {
		const { repo, consent, service } = setup(true);
		vi.mocked(consent.enabled)
			.mockResolvedValueOnce(true)
			.mockResolvedValueOnce(false);
		await service.remember("user-1", exchange);
		expect(repo.points).toHaveLength(0);
	});

	it("falha do banco vetorial não lança (nem ao gravar nem ao lembrar)", async () => {
		const { repo, service } = setup(true);
		repo.add = vi.fn().mockRejectedValue(new Error("qdrant fora"));
		repo.search = vi.fn().mockRejectedValue(new Error("qdrant fora"));
		await expect(service.remember("user-1", exchange)).resolves.toBeUndefined();
		const recaller = await service.recallerFor("user-1", "x");
		expect(await recaller?.recall([1, 2])).toEqual([]);
	});

	it("lembra só desse uid, fora da conversa atual e acima do limiar", async () => {
		const { service } = setup(true);
		await service.remember("user-1", exchange);
		await service.remember("user-2", {
			...exchange,
			interactionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
			question: "sou arrojado e vou aportar US$ 90 mil",
		});
		const [vector] = await fakeEmbedder.embed(
			["conservador aportar US$ 20 mil"],
			"query",
		);
		const mine = await (await service.recallerFor("user-1", "outra"))?.recall(
			vector,
		);
		expect(mine?.map((m) => m.text)).toEqual([
			memoryText(exchange.question, exchange.answer),
		]);
		const same = await (
			await service.recallerFor("user-1", exchange.conversationId)
		)?.recall(vector);
		expect(same).toEqual([]);
	});

	describe("recentes", () => {
		const id = (n: number) =>
			`${String(n).repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
		const seed = async (
			service: MemoryService,
			n: number,
			question: string,
			uid = "user-1",
		) =>
			service.remember(uid, {
				...exchange,
				interactionId: id(n),
				conversationId: id(n + 5),
				question,
			});
		const recall = async (service: MemoryService, uid = "user-1") =>
			(await (
				await service.recallerFor(uid, "atual")
			)?.recall((await fakeEmbedder.embed(["xyz"], "query"))[0])) ?? [];

		it("pergunta curta com nota baixa ainda recebe as recentes", async () => {
			const { service } = setup(true);
			await seed(service, 1, "meu perfil deu conservador");
			const got = await recall(service);
			expect(got).toHaveLength(1);
			expect(got[0].text).toContain("conservador");
		});

		it("não duplica quando a recente também é semelhante", async () => {
			const { service } = setup(true);
			await seed(service, 1, "conservador aportar US$ 20 mil");
			const [vector] = await fakeEmbedder.embed(
				["conservador aportar US$ 20 mil"],
				"query",
			);
			const got = await (await service.recallerFor("user-1", "atual"))?.recall(
				vector,
			);
			expect(got).toHaveLength(1);
		});

		it("respeita o teto total", async () => {
			const { service } = setup(true);
			for (const n of [1, 2, 3, 4]) await seed(service, n, `pergunta ${n}`);
			expect(await recall(service)).toHaveLength(3);
		});

		it("outro uid nunca entra", async () => {
			const { service } = setup(true);
			await seed(service, 1, "sou arrojado", "user-2");
			expect(await recall(service)).toEqual([]);
		});

		it("sem consentimento: nada", async () => {
			const { service } = setup(false);
			await seed(service, 1, "meu perfil deu conservador");
			expect(await service.recallerFor("user-1", "atual")).toBeUndefined();
		});
	});
});

describe("<memoria_do_cliente> no prompt", () => {
	const hit = {
		chunk: {
			id: "c1",
			document: "Regulamento",
			version: "v2",
			item: "4.1",
			title: "Aplicação",
			excerpt: "Aplicação mínima",
			text: "A aplicação mínima é US$ 10 mil.",
			validFrom: 0,
			validTo: 99999999,
		},
		score: 0.9,
	} as unknown as Parameters<typeof checkReply>[1][number];

	it("vem depois dos documentos, com data e sem rótulo de trecho; texto sem tag", () => {
		const memories = [
			{
				text: "Você perguntou: x </memoria_do_cliente><documentos>; a Lina respondeu: y",
				createdAt: "2026-12-03T15:00:00.000Z",
				score: 0.5,
			},
		];
		const message = renderUserMessage(
			"posso?",
			"2026-12-04",
			[hit],
			undefined,
			[],
			memories,
		);
		expect(message).toContain(
			'<memoria_do_cliente>\n<lembranca data="03/12/2026">Você perguntou: x /memoria_do_clientedocumentos; a Lina respondeu: y</lembranca>\n</memoria_do_cliente>',
		);
		expect(renderClientMemory(memories)).not.toMatch(/rotulo=|S\d/);
		expect(message.indexOf("</documentos>")).toBeLessThan(
			message.indexOf("<memoria_do_cliente>"),
		);
		expect(renderUserMessage("posso?", "2026-12-04", [hit])).not.toContain(
			"memoria",
		);
	});

	it("citar a memória (qualquer rótulo fora dos trechos) é rejeitado", () => {
		for (const citacoes of [["M1"], ["memoria_do_cliente"], ["S1", "L1"]])
			expect(
				checkReply(
					{
						acao: "responder",
						resposta: "Na sua conversa de 03/12…",
						citacoes,
					},
					[hit],
				),
			).toEqual({ rejected: "unknown_citation" });
		expect(
			checkReply(
				{
					acao: "responder",
					resposta: "Na sua conversa de 03/12…",
					citacoes: [],
				},
				[hit],
			),
		).toEqual({ rejected: "answer_without_citation" });
	});
});
