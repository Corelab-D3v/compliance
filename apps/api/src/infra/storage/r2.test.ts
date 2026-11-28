import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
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
			'attachment; filename="regulamento-v2.md"',
		);
		expect(opts).toEqual({ expiresIn: 300 });
	});
});
