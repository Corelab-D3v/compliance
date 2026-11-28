import { QdrantClient } from "@qdrant/js-client-rest";
import { env } from "@/core/config/env.js";

let client: QdrantClient | undefined;

export function getQdrant() {
	client ??= new QdrantClient({
		url: env.QDRANT_URL,
		apiKey: env.QDRANT_API_KEY,
		checkCompatibility: false,
	});
	return client;
}
