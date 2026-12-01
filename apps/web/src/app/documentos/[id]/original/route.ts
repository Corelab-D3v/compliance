import { apiHeaders } from "@/lib/api-client";
import { env } from "@/lib/env";

// A API devolve 302 para uma URL assinada do R2 (5 minutos); repassamos o redirecionamento.
export async function GET(
  _req: Request,
  ctx: RouteContext<"/documentos/[id]/original">,
) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const res = await fetch(new URL(`/document/${id}/download`, env.API_URL), {
    redirect: "manual",
    headers: await apiHeaders(),
  });
  const location = res.headers.get("location");
  if (!location) return new Response(null, { status: res.status || 502 });
  return Response.redirect(location, 302);
}
