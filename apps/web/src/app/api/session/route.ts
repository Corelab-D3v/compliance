import { connection } from "next/server";
import { createSession, deleteSession, sessionUser } from "@/lib/session";

export const POST = createSession;
export const DELETE = deleteSession;

export async function GET() {
  await connection();
  return Response.json(await sessionUser(), {
    headers: { "Cache-Control": "no-store" },
  });
}
