import { cn } from "@/lib/cn";

const ghost = "notranslate invisible col-start-1 row-start-1";

/**
 * Rótulo que ocupa a largura do maior entre o texto em português e o `en`:
 * trocar o idioma (o tradutor troca só o texto visível) não mexe nos vizinhos.
 * As duas cópias escondidas ficam fora da tradução e dos leitores de tela.
 */
export function StableLabel({
  children,
  en,
  className,
}: {
  children: string;
  en: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-grid justify-items-center whitespace-nowrap",
        className,
      )}
    >
      <span className="col-start-1 row-start-1">{children}</span>
      <span aria-hidden="true" translate="no" className={ghost}>
        {children}
      </span>
      <span aria-hidden="true" translate="no" className={ghost}>
        {en}
      </span>
    </span>
  );
}
