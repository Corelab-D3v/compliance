import type { ReactNode } from "react";

/** Título da página em serifa, com a frase de apoio e a ação principal à direita. */
export function PageHeader({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="serif text-[30px] text-ink leading-tight">{title}</h1>
        {children ? (
          <p className="mt-1.5 max-w-[62ch] text-[14.5px] text-ink-soft">
            {children}
          </p>
        ) : null}
      </div>
      {action}
    </header>
  );
}

/** Botão de contorno arredondado, como "Novo chat" e "Upload de documento". */
export const outlineButton =
  "inline-flex h-10 items-center gap-2 rounded-full border border-border-strong bg-surface px-4 text-[13.5px] text-ink transition-[transform,background-color] duration-150 hover:bg-surface-2 active:scale-[0.97]";

/** Botão cheio verde-petróleo, como "Nova avaliação". */
export const solidButton =
  "inline-flex h-10 items-center gap-2 rounded-full bg-teal-strong px-4 text-[13.5px] text-on-accent transition-transform duration-150 active:scale-[0.97] dark:bg-teal";
