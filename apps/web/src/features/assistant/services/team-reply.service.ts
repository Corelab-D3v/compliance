import "server-only";
import { ApiError, apiFetch } from "@/lib/api-client";
import { teamRepliesSchema, teamReplyQuerySchema } from "../types";

/**
 * GET /api/lina/team-reply?conversationId=&since= → API /conversation/:id/team-reply.
 * Route handler e não server action: actions rodam uma por vez e a consulta periódica travaria o resto do chat.
 * Rota da chave interna (não /me): a conversa pode ter trocas de antes do login.
 */
export async function checkTeamReplies(request: Request) {
  const query = teamReplyQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success)
    return Response.json({ message: "Consulta inválida." }, { status: 400 });
  const { conversationId, since } = query.data;
  const qs = since ? `?since=${encodeURIComponent(since)}` : "";
  try {
    return Response.json(
      await apiFetch(
        `/conversation/${conversationId}/team-reply${qs}`,
        teamRepliesSchema,
        { cache: "no-store" },
      ),
    );
  } catch (e) {
    const status = e instanceof ApiError && e.status === 429 ? 429 : 502;
    return Response.json(
      { message: "Não consegui consultar a equipe agora." },
      { status },
    );
  }
}
