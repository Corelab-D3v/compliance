import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type Quote = { author: string; text: string };

// A Lina e a equipe falam com a voz da marca; a própria pessoa fica neutra
const authorTone = (author: string) =>
  author === "Você" ? "text-ink-soft" : "text-teal-strong";

/** Autor e 1-2 linhas do texto citado. Sem o texto (fora da tela), diz só que é uma mensagem anterior. */
function QuoteBody({ quote }: { quote: Quote | null }) {
  return (
    <>
      <span
        className={cn(
          "block font-medium text-[12px] leading-tight",
          quote ? authorTone(quote.author) : "text-ink-faint",
        )}
      >
        {quote?.author ?? "Mensagem anterior"}
      </span>
      {quote ? (
        <span className="mt-0.5 line-clamp-2 whitespace-normal text-[13px] text-ink-soft leading-snug">
          {quote.text}
        </span>
      ) : null}
    </>
  );
}

/** Citação dentro da pergunta enviada: clicar leva até a mensagem original. */
export function SentQuote({
  quote,
  onJump,
}: {
  quote: Quote | null;
  onJump?: () => void;
}) {
  const className =
    "mb-2 block w-full min-w-0 rounded-[12px] bg-surface/70 px-2.5 py-1.5 text-left";
  if (!onJump || !quote)
    return (
      <span className={className}>
        <QuoteBody quote={quote} />
      </span>
    );
  return (
    <button
      type="button"
      onClick={onJump}
      aria-label={`Ir para a mensagem citada de ${quote.author}: ${quote.text.slice(0, 80)}`}
      className={cn(
        className,
        "transition-colors duration-150 hover:bg-surface focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2",
      )}
    >
      <QuoteBody quote={quote} />
    </button>
  );
}

/** O campo aponta para o bloco (aria-describedby): o leitor de tela diz a quem a pessoa responde. */
export const COMPOSER_QUOTE_ID = "citacao-da-resposta";

/** Bloco acima do campo enquanto a pessoa responde a uma mensagem: X (ou Esc) cancela. */
export function ComposerQuote({
  quote,
  onCancel,
}: {
  quote: Quote | null;
  onCancel: () => void;
}) {
  const who = quote?.author ?? "uma mensagem anterior";
  return (
    <section
      id={COMPOSER_QUOTE_ID}
      aria-label={`Respondendo a ${who}`}
      className="mx-1 mt-0.5 mb-1 flex animate-rise items-start gap-2.5 rounded-[16px] bg-surface-2 py-2 pr-1.5 pl-3"
    >
      <Icon name="reply" size={15} className="mt-0.5 text-ink-faint" />
      <span className="min-w-0 flex-1">
        <QuoteBody quote={quote} />
      </span>
      <button
        type="button"
        onClick={onCancel}
        title="Cancelar resposta (Esc)"
        className="grid size-8 shrink-0 place-items-center rounded-full text-ink-faint transition-colors pointer-coarse:size-11 hover:bg-surface-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-1"
      >
        <Icon name="close" size={15} />
        <span className="sr-only">Cancelar resposta a {who}</span>
      </button>
    </section>
  );
}
