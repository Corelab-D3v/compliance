import { z } from "zod";
import { env } from "@/lib/env";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success)
    return new Response("Arquivo não encontrado.", { status: 404 });
  const res = await fetch(new URL(`/attachment/${id}/download`, env.API_URL), {
    redirect: "manual",
    headers: env.INTERNAL_API_KEY
      ? { "x-internal-key": env.INTERNAL_API_KEY }
      : undefined,
  }).catch(() => null);
  const location = res?.headers.get("location");
  if (res && res.status >= 300 && res.status < 400 && location)
    return Response.redirect(location, 302);
  return new Response("Arquivo indisponível.", { status: 404 });
}
