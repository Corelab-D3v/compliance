import { describe, expect, it, vi } from "vitest";
import { apiAttachmentBytes } from "./attachment-bytes.js";

const ID = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
const KEY = "k".repeat(32);
const SIGNED = "https://r2.test/conversations/x.png?X-Amz-Signature=abc";
const redirect = () =>
	new Response(null, { status: 302, headers: { location: SIGNED } });
const bytes = (o?: Parameters<typeof apiAttachmentBytes>[0]["fetchImpl"]) =>
	apiAttachmentBytes({
		apiUrl: "https://api.test",
		internalKey: KEY,
		fetchImpl: o,
	});

describe("apiAttachmentBytes", () => {
	it("pede à API com a chave e segue o link assinado sem a chave", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(redirect())
			.mockResolvedValueOnce(new Response(Buffer.from("conteudo")));
		const data = await bytes(fetchImpl).get(ID, 1000);
		expect(data?.toString()).toBe("conteudo");
		const [first, second] = fetchImpl.mock.calls;
		expect(first[0]).toBe(`https://api.test/attachment/${ID}/download`);
		expect(
			(first[1]?.headers as Record<string, string> | undefined)?.[
				"x-internal-key"
			],
		).toBe(KEY);
		expect(first[1]?.redirect).toBe("manual");
		// A chave interna nunca vai para o host do R2
		expect(second[0]).toBe(SIGNED);
		expect(JSON.stringify(second[1])).not.toContain(KEY);
		expect(second[1]?.headers).toBeUndefined();
	});

	it("acima do limite (pelo header ou lendo) → null", async () => {
		const big = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(redirect())
			.mockResolvedValueOnce(
				new Response("x", { headers: { "content-length": "5000" } }),
			);
		expect(await bytes(big).get(ID, 1000)).toBeNull();
		const lying = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(redirect())
			.mockResolvedValueOnce(new Response(Buffer.alloc(2000)));
		expect(await bytes(lying).get(ID, 1000)).toBeNull();
	});

	it("404, sem redirect ou erro de rede → null, sem lançar", async () => {
		for (const fetchImpl of [
			vi
				.fn<typeof fetch>()
				.mockResolvedValue(new Response("", { status: 404 })),
			vi.fn<typeof fetch>().mockResolvedValue(new Response("ok")),
			vi.fn<typeof fetch>().mockRejectedValue(new Error("down")),
		])
			expect(await bytes(fetchImpl).get(ID, 1000)).toBeNull();
	});
});
