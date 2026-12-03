import type { ReactNode } from "react";

/** Título da página em serifa, com a frase de apoio e a ação principal à direita. */
export function PageHeader({
  title,
  eyebrow,
  children,
  action,
}: {
  title: string;
  eyebrow?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1.5 text-[12.5px] text-ink-faint">{eyebrow}</p>
        ) : null}
        <h1 className="serif text-[30px] text-ink leading-tight">{title}</h1>
        {children ? (
          <p className="mt-1.5 max-w-[62ch] text-[14.5px] text-ink-soft">
            {children}
          </p>
        ) : null}
      </div>
      {action ? (
        <div className="flex flex-wrap items-center gap-2">{action}</div>
      ) : null}
    </header>
  );
}

/** Botão de contorno arredondado, como "Novo chat" e "Upload de documento". */
export const outlineButton =
  "inline-flex h-10 items-center gap-2 rounded-[8px] border border-border-strong bg-surface px-4 text-[13.5px] text-ink transition-[transform,background-color] duration-150 hover:bg-surface-2 active:scale-[0.97]";

/** Botão cheio verde-petróleo, como "Nova avaliação". */
export const solidButton =
  "inline-flex h-10 items-center gap-2 rounded-[8px] bg-teal px-4 font-medium text-[13.5px] text-on-accent transition-[transform,background-color] duration-150 hover:bg-teal-strong active:scale-[0.97]";
