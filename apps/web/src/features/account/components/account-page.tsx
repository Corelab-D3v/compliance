import Link from "next/link";
import { LinaMark } from "@/components/ui/lina";
import { nullIfNotFound } from "@/lib/api-client";
import { sessionUser } from "@/lib/session";
import { getMyMemory, listMyConversations } from "../services/me.service";
import { ClientMemory } from "./client-memory";
import { MyConversations } from "./my-conversations";
import { MyData } from "./my-data";

export async function AccountPage() {
  const user = await sessionUser();

  if (!user)
    return (
      <div className="mx-auto grid min-h-[60dvh] w-full max-w-[520px] place-items-center px-4 py-16 text-center">
        <div>
          <LinaMark size={56} className="mx-auto" />
          <h1 className="display mt-5 text-[30px] text-ink leading-[1.1]">
            Suas conversas com a Lina
          </h1>
          <p className="mt-3 text-[14.5px] text-ink-soft leading-relaxed">
            Entrando, o que você perguntar fica guardado para ver de novo em
            qualquer aparelho. Não é preciso conta para conversar.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Link
              href="/entrar?volta=/minha-conta"
              className="inline-flex h-10 items-center rounded-full bg-inverse px-5 font-medium text-[14px] text-on-inverse"
            >
              Entrar
            </Link>
            <Link
              href="/chat"
              className="inline-flex h-10 items-center rounded-full border border-border-strong bg-surface px-5 font-medium text-[14px] text-ink hover:bg-surface-2"
            >
              Conversar sem conta
            </Link>
          </div>
        </div>
      </div>
    );

  const [list, memory] = await Promise.all([
    listMyConversations(1, 30).catch(nullIfNotFound),
    getMyMemory().catch(() => null),
  ]);
  const name = user.name ?? user.email ?? "você";

  return (
    <div className="mx-auto w-full max-w-[860px] px-4 pt-8 pb-20 sm:px-7">
      <header>
        <p className="text-[13px] text-ink-faint">
          {user.email ?? "Sua conta"}
        </p>
        <h1 className="display mt-1.5 text-[clamp(28px,3vw,38px)] text-ink leading-[1.1]">
          Olá, {name.split(/[ @]/)[0]}
        </h1>
      </header>

      <section className="mt-9">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="font-semibold text-[17px] text-ink">
            Minhas conversas
          </h2>
          {list && list.meta.total > 0 ? (
            <span className="text-[13px] text-ink-faint">
              {list.meta.total === 1
                ? "1 conversa"
                : `${list.meta.total} conversas`}
            </span>
          ) : null}
        </div>
        {!list ? (
          <p className="rounded-[14px] border border-border bg-surface-2 px-5 py-4 text-[14px] text-ink-soft">
            Não consegui carregar suas conversas agora. Tente de novo em
            instantes.
          </p>
        ) : list.data.length === 0 ? (
          <div className="rounded-[14px] border border-border border-dashed px-5 py-8 text-center">
            <p className="text-[14px] text-ink-soft">
              Você ainda não perguntou nada logado.
            </p>
            <Link
              href="/chat"
              className="mt-3 inline-flex text-[14px] text-teal hover:underline"
            >
              Fazer a primeira pergunta
            </Link>
          </div>
        ) : (
          <MyConversations items={list.data} />
        )}
      </section>

      <section className="mt-10" aria-labelledby="memory-title">
        <h2
          id="memory-title"
          className="mb-1 font-semibold text-[17px] text-ink"
        >
          Memória entre conversas
        </h2>
        <p className="mb-3 text-[13.5px] text-ink-soft">
          A Lina pode lembrar do que você contou antes. Ela nunca usa isso como
          fonte: as regras vêm sempre dos documentos oficiais.
        </p>
        <ClientMemory initial={memory} />
      </section>

      <section className="mt-10">
        <h2 className="mb-1 font-semibold text-[17px] text-ink">Meus dados</h2>
        <p className="mb-3 text-[13.5px] text-ink-soft">
          Pela LGPD você pode ver tudo o que guardamos e pedir para apagar.
        </p>
        <MyData />
      </section>
    </div>
  );
}
