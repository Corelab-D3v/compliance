import { withSession } from "@/features/auth/lib/firebase";
import {
  type Answer,
  type AskInput,
  type Hit,
  streamEventSchema,
} from "../types";

export class StreamUnavailable extends Error {}

export async function askStream(
  input: AskInput,
  on: { rewrite?: (q: string) => void; hits?: (h: Hit[]) => void },
): Promise<Answer> {
  let res: Response;
  try {
    // Logada com o token vencido: o servidor responde 401, renova e repete uma vez
    res = await withSession(() =>
      fetch("/api/lina/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    );
  } catch {
    throw new StreamUnavailable();
  }
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    // 400, 401 (sessão que não renovou) e 429 são respostas de verdade; o resto (rota fora do ar) cai na rota sem stream
    if (res.status === 400 || res.status === 401 || res.status === 429)
      throw new Error(body?.message ?? "Não consegui responder agora.");
    throw new StreamUnavailable();
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value.replace(/\r\n/g, "\n");
    let cut = buffer.indexOf("\n\n");
    while (cut >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      cut = buffer.indexOf("\n\n");
      let event = "";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (!event || !data) continue;
      let json: unknown;
      try {
        json = JSON.parse(data);
      } catch {
        continue;
      }
      const parsed = streamEventSchema.safeParse({ event, data: json });
      if (!parsed.success) continue;
      const e = parsed.data;
      if (e.event === "rewrite") on.rewrite?.(e.data.rewrittenQuestion);
      else if (e.event === "retrieval") on.hits?.(e.data.hits);
      else if (e.event === "answer") {
        void reader.cancel();
        return e.data;
      } else throw new Error(e.data.message);
    }
  }
  throw new Error("A resposta foi interrompida. Tente de novo.");
}
