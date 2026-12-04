import {
	DeleteObjectCommand,
	GetObjectCommand,
	PutObjectCommand,
} from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import { r2Storage } from "./r2.js";

const config = {
	endpoint: "https://acc.r2.cloudflarestorage.com",
	accessKeyId: "id",
	secretAccessKey: "secret",
	bucket: "compliance-dev",
};

describe("r2Storage", () => {
	it("put grava no bucket com chave e content-type", async () => {
		const send = vi.fn().mockResolvedValue({});
		await r2Storage({ ...config, send }).put(
			"documents/abc.md",
			Buffer.from("x"),
			"text/markdown",
		);
		const cmd = send.mock.calls[0][0];
		expect(cmd).toBeInstanceOf(PutObjectCommand);
		expect(cmd.input).toMatchObject({
			Bucket: "compliance-dev",
			Key: "documents/abc.md",
			ContentType: "text/markdown",
		});
	});

	it("delete apaga a chave do bucket", async () => {
		const send = vi.fn().mockResolvedValue({});
		await r2Storage({ ...config, send }).delete("conversations/c/a.png");
		const cmd = send.mock.calls[0][0];
		expect(cmd).toBeInstanceOf(DeleteObjectCommand);
		expect(cmd.input).toEqual({
			Bucket: "compliance-dev",
			Key: "conversations/c/a.png",
		});
	});

	it("get lê o texto da chave; chave inexistente vira null", async () => {
		const send = vi.fn().mockResolvedValueOnce({
			Body: { transformToString: async () => '{"rows":[]}' },
		});
		const storage = r2Storage({ ...config, send });
		expect(await storage.get("evaluations/a.json")).toBe('{"rows":[]}');
		expect(send.mock.calls[0][0]).toBeInstanceOf(GetObjectCommand);
		expect(send.mock.calls[0][0].input).toEqual({
			Bucket: "compliance-dev",
			Key: "evaluations/a.json",
		});
		send.mockRejectedValueOnce(
			Object.assign(new Error("missing"), { name: "NoSuchKey" }),
		);
		expect(await storage.get("evaluations/b.json")).toBeNull();
		send.mockRejectedValueOnce(new Error("down"));
		await expect(storage.get("evaluations/c.json")).rejects.toThrow("down");
	});

	it("signedUrl assina download de 5 minutos com o nome do arquivo", async () => {
		const presign = vi.fn().mockResolvedValue("https://signed");
		const url = await r2Storage({ ...config, presign }).signedUrl(
			"documents/abc.md",
			"regulamento-v2.md",
		);
		expect(url).toBe("https://signed");
		const [, cmd, opts] = presign.mock.calls[0];
		expect(cmd).toBeInstanceOf(GetObjectCommand);
		expect(cmd.input.ResponseContentDisposition).toBe(
			"attachment; filename=\"regulamento-v2.md\"; filename*=UTF-8''regulamento-v2.md",
		);
		expect(opts).toEqual({ expiresIn: 300 });
	});

	it("signedUrl com acento manda fallback ASCII e filename* em UTF-8", async () => {
		const presign = vi.fn().mockResolvedValue("https://signed");
		const storage = r2Storage({ ...config, presign });
		await storage.signedUrl("documents/abc.pdf", "política-ação.pdf");
		await storage.signedUrl("documents/abc.pdf", 'política-"ação".pdf');
		const [first, quoted] = presign.mock.calls.map(
			([, cmd]) => cmd.input.ResponseContentDisposition,
		);
		expect(first).toBe(
			"attachment; filename=\"pol_tica-a__o.pdf\"; filename*=UTF-8''pol%C3%ADtica-a%C3%A7%C3%A3o.pdf",
		);
		// Aspas saem do fallback e vão codificadas no filename*
		expect(quoted).toBe(
			"attachment; filename=\"pol_tica-a__o.pdf\"; filename*=UTF-8''pol%C3%ADtica-%22a%C3%A7%C3%A3o%22.pdf",
		);
	});
});
