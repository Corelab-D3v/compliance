import { connection } from "next/server";
import { env } from "@/lib/env";

export async function GET() {
  await connection();
  const config =
    env.FIREBASE_WEB_API_KEY &&
    env.FIREBASE_WEB_AUTH_DOMAIN &&
    env.FIREBASE_WEB_PROJECT_ID
      ? {
          apiKey: env.FIREBASE_WEB_API_KEY,
          authDomain: env.FIREBASE_WEB_AUTH_DOMAIN,
          projectId: env.FIREBASE_WEB_PROJECT_ID,
          appId: env.FIREBASE_WEB_APP_ID,
        }
      : null;
  return Response.json(config, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
