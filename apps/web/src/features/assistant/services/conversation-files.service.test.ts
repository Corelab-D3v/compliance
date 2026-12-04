import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// server-only lança fora do Next
vi.mock("server-only", () => ({}));

const { uploadConversationFile, endConversation } = await import(
  "./conversation-files.service"
);

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const MB = 1024 * 1024;
let api: () => Response;
const fetchMock = vi.fn<typeof fetch>(async () => api());

beforeEach(() => {
  api = () => Response.json({ id: ID }, { status: 201 });
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const upload = (
  file: File | null,
  {
    id = ID,
    headers = {},
  }: { id?: string; headers?: Record<string, string> } = {},
) => {
  const form = new FormData();
  form.set("conversationId", id);
  if (file) form.set("file", file);
  return uploadConversationFile(
    new Request("http://web.test/api/lina/attachment", {
      method: "POST",
      body: form,
      headers,
    }),
  );
};
const pdf = (size = 4000, name = "perfil.pdf", type = "application/pdf") =>
  new File([new Uint8Array(size)], name, { type });

describe("POST /api/lina/attachment", () => {
  it("repassa o arquivo à API com a chave e o IP do visitante", async () => {
    const res = await upload(pdf(), {
      headers: { "x-forwarded-for": "6.6.6.6, 200.1.2.3" },
    });
    expect(res.status).toBe(201);
    const [[url, init]] = fetchMock.mock.calls;
    expect(String(url)).toBe(`http://api.test/conversation/${ID}/attachment`);
    expect(init?.headers).toEqual({
      "x-internal-key": "test-internal-key-0123456789abcdef",
      "x-client-ip": "200.1.2.3",
    });
    const sent = (init?.body as FormData | undefined)?.get("file") as File;
    expect(sent.name).toBe("perfil.pdf");
    expect(sent.size).toBe(4000);
  });

  it.each([
    ["sem arquivo", () => upload(null), 400],
    ["id que não é UUID", () => upload(pdf(), { id: "x" }), 400],
    ["arquivo vazio", () => upload(pdf(0)), 400],
    [
      "tipo fora da lista",
      () => upload(pdf(10, "a.exe", "application/x-msdownload")),
      415,
    ],
    [
      "extensão que não bate com o tipo",
      () => upload(pdf(10, "a.pdf", "image/png")),
      415,
    ],
    [
      "imagem acima de 5 MB",
      () => upload(pdf(5 * MB + 1, "a.png", "image/png")),
      413,
    ],
    ["PDF acima de 10 MB", () => upload(pdf(10 * MB + 1)), 413],
    [
      "outro site",
      () => upload(pdf(), { headers: { "sec-fetch-site": "cross-site" } }),
      403,
    ],
  ])("%s: %i e nada é repassado", async (_, send, status) => {
    expect((await send()).status).toBe(status);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("devolve em português o motivo da recusa da API", async () => {
    api = () =>
      Response.json(
        {
          message: "Limite de 5 arquivos por conversa atingido.",
          error: "ATTACHMENT_LIMIT",
        },
        { status: 409 },
      );
    const res = await upload(pdf());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      message: "Limite de 5 arquivos por conversa atingido.",
      code: "ATTACHMENT_LIMIT",
    });
    api = () =>
      Response.json({ message: "Rate limit exceeded" }, { status: 429 });
    expect((await (await upload(pdf())).json()).message).toMatch(
      /Espere um minuto/,
    );
  });
});

describe("POST /api/lina/end", () => {
  const end = (body: unknown) =>
    endConversation(
      new Request("http://web.test/api/lina/end", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );

  it("encerra na API e devolve o resultado (API antiga: nomes vazios)", async () => {
    api = () => Response.json({ deleted: 2, keptForHandoff: 0, pending: 0 });
    const res = await end({ conversationId: ID });
    expect(await res.json()).toEqual({
      deleted: 2,
      keptForHandoff: 0,
      pending: 0,
      deletedFiles: [],
      keptFiles: [],
    });
    const [[url, init]] = fetchMock.mock.calls;
    expect(String(url)).toBe(`http://api.test/conversation/${ID}/end`);
    expect(init?.body).toBeUndefined();
  });

  it("repassa os nomes dos arquivos que a API devolve", async () => {
    const body = {
      deleted: 0,
      keptForHandoff: 2,
      pending: 0,
      deletedFiles: [],
      keptFiles: ["ficha.pdf", "comprovante.png"],
    };
    api = () => Response.json(body);
    expect(await (await end({ conversationId: ID })).json()).toEqual(body);
  });

  it("id inválido é 400 e nada é repassado", async () => {
    expect((await end({ conversationId: "x" })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
