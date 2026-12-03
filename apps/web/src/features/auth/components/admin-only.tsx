import Link from "next/link";
import type { ReactNode } from "react";
import { sessionUser } from "@/lib/session";

export async function AdminOnly({
  children,
  action,
  back,
}: {
  children: ReactNode;
  action: string;
  back: string;
}) {
  const user = await sessionUser();
  if (user?.admin) return children;
  return (
    <p className="text-[12.5px] text-ink-faint">
      {user ? (
        `Só administradores podem ${action}.`
      ) : (
        <>
          <Link
            href={`/equipe/entrar?volta=${encodeURIComponent(back)}`}
            className="font-medium text-teal hover:underline"
          >
            Entre como administrador
          </Link>{" "}
          para {action}.
        </>
      )}
    </p>
  );
}
