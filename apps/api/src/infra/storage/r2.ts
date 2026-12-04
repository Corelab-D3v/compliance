import {
	DeleteObjectCommand,
	GetObjectCommand,
	type GetObjectCommandOutput,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Arquivos privados (R2). Download só por URL assinada de curta duração. */
export interface IStorage {
	put(key: string, body: Buffer, contentType: string): Promise<void>;
	/** Idempotente: chave inexistente também é sucesso. */
	delete(key: string): Promise<void>;
	/** Conteúdo como texto; null quando a chave não existe. */
	get(key: string): Promise<string | null>;
	signedUrl(key: string, filename: string): Promise<string>;
}

type R2Config = {
	endpoint: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
	// Injetáveis nos testes
	send?: (
		command: PutObjectCommand | DeleteObjectCommand | GetObjectCommand,
	) => Promise<unknown>;
	presign?: typeof getSignedUrl;
};

/** RFC 6266: fallback ASCII para clientes antigos e filename* em UTF-8 para o nome com acento. */
const contentDisposition = (filename: string) => {
	const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
	// encodeURIComponent deixa ' ( ) * passarem; em filename* o ' é separador
	const utf8 = encodeURIComponent(filename).replace(
		/['()*]/g,
		(c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
	);
	return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
};

export function r2Storage(c: R2Config): IStorage {
	const client = new S3Client({
		region: "auto",
		endpoint: c.endpoint,
		credentials: {
			accessKeyId: c.accessKeyId,
			secretAccessKey: c.secretAccessKey,
		},
	});
	const send =
		c.send ??
		((cmd: PutObjectCommand | DeleteObjectCommand | GetObjectCommand) =>
			client.send(cmd as PutObjectCommand));
	const presign = c.presign ?? getSignedUrl;
	return {
		async put(key, body, contentType) {
			await send(
				new PutObjectCommand({
					Bucket: c.bucket,
					Key: key,
					Body: body,
					ContentType: contentType,
				}),
			);
		},
		async delete(key) {
			await send(new DeleteObjectCommand({ Bucket: c.bucket, Key: key }));
		},
		async get(key) {
			try {
				const res = (await send(
					new GetObjectCommand({ Bucket: c.bucket, Key: key }),
				)) as GetObjectCommandOutput;
				return (await res.Body?.transformToString("utf-8")) ?? null;
			} catch (error) {
				if ((error as { name?: string }).name === "NoSuchKey") return null;
				throw error;
			}
		},
		async signedUrl(key, filename) {
			const cmd = new GetObjectCommand({
				Bucket: c.bucket,
				Key: key,
				ResponseContentDisposition: contentDisposition(filename),
			});
			return presign(client, cmd, { expiresIn: 300 });
		},
	};
}
