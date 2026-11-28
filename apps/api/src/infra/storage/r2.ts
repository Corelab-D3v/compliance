import {
	GetObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Arquivos privados (R2). Download só por URL assinada de curta duração. */
export interface IStorage {
	put(key: string, body: Buffer, contentType: string): Promise<void>;
	signedUrl(key: string, filename: string): Promise<string>;
}

type R2Config = {
	endpoint: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
	// Injetáveis nos testes
	send?: (command: PutObjectCommand) => Promise<unknown>;
	presign?: typeof getSignedUrl;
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
	const send = c.send ?? ((cmd: PutObjectCommand) => client.send(cmd));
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
		async signedUrl(key, filename) {
			const cmd = new GetObjectCommand({
				Bucket: c.bucket,
				Key: key,
				ResponseContentDisposition: `attachment; filename="${filename.replaceAll('"', "")}"`,
			});
			return presign(client, cmd, { expiresIn: 300 });
		},
	};
}
