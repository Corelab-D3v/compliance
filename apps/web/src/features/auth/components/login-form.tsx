"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { loadAuth, pushSession } from "../lib/firebase";

const ERRORS: Record<string, string> = {
  "auth/invalid-credential": "E-mail ou senha não conferem.",
  "auth/invalid-email": "Esse e-mail não parece válido.",
  "auth/user-disabled": "Essa conta foi desativada.",
  "auth/too-many-requests":
    "Muitas tentativas seguidas. Espere um pouco e tente de novo.",
  "auth/network-request-failed": "Sem conexão. Confira a internet.",
  "auth/popup-closed-by-user": "",
  "auth/cancelled-popup-request": "",
};

const field =
  "h-11 w-full rounded-[10px] border border-border-strong bg-surface px-3.5 text-[14.5px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-teal";

function safeBack(v: string | null, fallback: string) {
  return v?.startsWith("/") && !v.startsWith("//") ? v : fallback;
}

export function LoginForm({ team = true }: { team?: boolean }) {
  const router = useRouter();
  const back = safeBack(
    useSearchParams().get("volta"),
    team ? "/equipe" : "/minha-conta",
  );
  const [ready, setReady] = useState<"loading" | "on" | "off">("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<"senha" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadAuth().then((a) => setReady(a ? "on" : "off"));
  }, []);

  async function finish(user: import("firebase/auth").User) {
    await pushSession(await user.getIdToken(true));
    const { claims } = await user.getIdTokenResult();
    if (team && claims.admin !== true)
      setError(
        "Você entrou, mas sua conta não tem acesso de administrador. Pode ver tudo, mas não mudar.",
      );
    router.replace(back);
    router.refresh();
  }

  async function run(kind: "senha" | "google") {
    setError(null);
    setBusy(kind);
    try {
      const auth = await loadAuth();
      if (!auth) return;
      const m = await import("firebase/auth");
      const cred =
        kind === "google"
          ? await m.signInWithPopup(auth, new m.GoogleAuthProvider())
          : await m.signInWithEmailAndPassword(auth, email.trim(), password);
      await finish(cred.user);
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      const msg = ERRORS[code];
      if (msg !== "") setError(msg ?? "Não consegui entrar agora.");
    } finally {
      setBusy(null);
    }
  }

  if (ready === "off")
    return (
      <p className="rounded-[12px] border border-border bg-surface-2 px-4 py-3.5 text-[13.5px] text-ink-soft leading-relaxed">
        {team
          ? "O login ainda não está ligado neste ambiente. Tudo da equipe continua visível; só as ações (resolver, publicar, configurar) pedem conta de administrador."
          : "O login ainda não está ligado neste ambiente. Você pode conversar com a Lina normalmente, só o histórico não fica salvo na sua conta."}
      </p>
    );

  const disabled = ready === "loading" || busy !== null;

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run("senha");
        }}
        className="space-y-3.5"
      >
        <label className="block">
          <span className="mb-1.5 block font-medium text-[13px] text-ink">
            E-mail
          </span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
            placeholder="voce@empresa.com"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block font-medium text-[13px] text-ink">
            Senha
          </span>
          <span className="relative block">
            <input
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={cn(field, "pr-11")}
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? "Esconder senha" : "Mostrar senha"}
              aria-pressed={show}
              className={cn(
                "absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-[8px] transition-colors hover:bg-surface-3",
                show ? "text-teal" : "text-ink-faint",
              )}
            >
              <Icon name="eye" size={17} />
            </button>
          </span>
        </label>

        {error ? (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={disabled}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-inverse font-medium text-[14.5px] text-on-inverse transition-opacity disabled:opacity-50"
        >
          {busy === "senha" ? (
            <span className="size-4 animate-spin rounded-full border-2 border-on-accent/40 border-t-on-accent" />
          ) : null}
          Entrar
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-[12px] text-ink-faint">
        <span className="h-px flex-1 bg-border" />
        ou
        <span className="h-px flex-1 bg-border" />
      </div>

      <button
        type="button"
        onClick={() => run("google")}
        disabled={disabled}
        className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-[10px] border border-border-strong bg-surface font-medium text-[14.5px] text-ink transition-colors hover:bg-surface-2 disabled:opacity-50"
      >
        {busy === "google" ? (
          <span className="size-4 animate-spin rounded-full border-2 border-border-strong border-t-ink" />
        ) : (
          <span className="grid size-5 place-items-center rounded-full border border-border font-semibold text-[11px]">
            G
          </span>
        )}
        Entrar com Google
      </button>
    </div>
  );
}
