import { sessionUser } from "@/lib/session";
import { ReadOnlyNotice } from "./read-only-notice";

/** Faixa de modo leitura do console: some para admin. Ler e ver continua aberto (a banca usa sem login). */
export async function ReadOnlyBanner() {
  const user = await sessionUser();
  if (user?.admin) return null;
  return <ReadOnlyNotice signedIn={user !== null} />;
}
