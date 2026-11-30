import Image from "next/image";
import type { ReactNode } from "react";
import { morph } from "../lib/morph";

/** Cabeçalho da conversa, igual na prévia do início e na página do chat (é o mesmo elemento na transição). */
export function LinaHeader({ children }: { children?: ReactNode }) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4"
      style={morph("lina-header", "lina-part")}
    >
      <div className="flex items-center gap-3">
        <Image
          src="/lina/rosto.webp"
          alt=""
          width={40}
          height={40}
          className="size-10 shrink-0 rounded-full bg-peach object-cover object-top"
        />
        <div>
          <p className="serif text-[22px] text-ink leading-none">Lina</p>
          <p className="mt-1 text-[13px] text-ink-soft">
            Sua assistente de compliance
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-ink-soft">{children}</div>
    </div>
  );
}
