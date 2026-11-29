import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { resendMailer } from "./resend.js";

const message = { to: "time@example.com", subject: "Assunto", text: "Corpo" };
const logger = () =>
	({ warn: vi.fn(), info: vi.fn() }) as unknown as FastifyBaseLogger & {
		warn: ReturnType<typeof vi.fn>;
	};

describe("resendMailer", () => {
	it("sem chave não chama a rede", async () => {
		const fetchImpl = vi.fn();
		const mailer = resendMailer({
			apiKey: undefined,
			from: "Compliance <a@b.c>",
			fetchImpl: fetchImpl as unknown as typeof fetch,
			logger: logger(),
		});
		expect(await mailer.send(message)).toBe(false);
		expect(fetchImpl).not.toHaveBeenCalled();
	});

	it("2xx: true, com remetente, destinatário e texto", async () => {
		const fetchImpl = vi.fn(async () => Response.json({ id: "e1" }));
		const mailer = resendMailer({
			apiKey: "re_test",
			from: "Compliance <a@b.c>",
			fetchImpl: fetchImpl as unknown as typeof fetch,
			logger: logger(),
		});
		expect(await mailer.send(message)).toBe(true);
		const [url, init] = fetchImpl.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(url).toBe("https://api.resend.com/emails");
		expect(JSON.parse(init.body as string)).toEqual({
			from: "Compliance <a@b.c>",
			to: ["time@example.com"],
			subject: "Assunto",
			text: "Corpo",
		});
	});

	it("403: false e log só com o status, sem o corpo", async () => {
		const log = logger();
		const fetchImpl = vi.fn(
			async () =>
				new Response("domínio não verificado re_test", { status: 403 }),
		);
		const mailer = resendMailer({
			apiKey: "re_test",
			from: "Compliance <a@b.c>",
			fetchImpl: fetchImpl as unknown as typeof fetch,
			logger: log,
		});
		expect(await mailer.send(message)).toBe(false);
		expect(fetchImpl).toHaveBeenCalledTimes(1);
		expect(log.warn).toHaveBeenCalledWith({ status: 403 }, expect.any(String));
		expect(JSON.stringify(log.warn.mock.calls)).not.toContain("domínio");
	});

	it("erro de rede: false sem lançar", async () => {
		const fetchImpl = vi.fn(async () => {
			throw new TypeError("fetch failed");
		});
		const mailer = resendMailer({
			apiKey: "re_test",
			from: "Compliance <a@b.c>",
			fetchImpl: fetchImpl as unknown as typeof fetch,
			logger: logger(),
		});
		expect(await mailer.send(message)).toBe(false);
	});
});
