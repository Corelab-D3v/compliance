"use server";

import { revalidatePath } from "next/cache";
import { env } from "@/lib/env";

export type UploadState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "success"; message: string };

/** Repassa o arquivo para POST /document; a API valida, versiona e avisa o assistente. */
export async function uploadDocument(
  _prev: UploadState,
  formData: FormData,
): Promise<UploadState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Escolha um arquivo .md ou .pdf." };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { status: "error", message: "O arquivo passa de 10 MB." };
  }

  const body = new FormData();
  body.set("file", file, file.name);
  try {
    const res = await fetch(new URL("/document", env.API_URL), {
      method: "POST",
      body,
      headers: env.INTERNAL_API_KEY
        ? { "x-internal-key": env.INTERNAL_API_KEY }
        : undefined,
    });
    const json: unknown = await res.json().catch(() => null);
    const message =
      json && typeof json === "object" && "message" in json
        ? String(json.message)
        : res.statusText;
    if (!res.ok) return { status: "error", message };
    revalidatePath("/documentos");
    return {
      status: "success",
      message:
        res.status === 200
          ? "Esse arquivo já estava publicado. Nada mudou."
          : "Versão publicada. A Lina já está reindexando os documentos.",
    };
  } catch {
    return {
      status: "error",
      message: "Não consegui falar com a API agora. Tente de novo.",
    };
  }
}
