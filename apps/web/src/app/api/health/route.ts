// Healthcheck do Coolify: responde sem tocar na API (o "/" monta o painel e gastava o limite de requisições).
export function GET() {
  return Response.json({ ok: true });
}
