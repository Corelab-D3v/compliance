import { exportMe } from "@/features/account/services/me.service";
import { hasSession } from "@/lib/session";

export async function GET() {
  if (!(await hasSession()))
    return Response.json({ message: "Entre para baixar." }, { status: 401 });
  try {
    const data = await exportMe();
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="meus-dados-lina.json"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { message: "Não consegui gerar o arquivo agora." },
      { status: 502 },
    );
  }
}
