"use client";

import { useRouter } from "next/navigation";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { DecisionChip } from "@/components/ui/decision-chip";
import { Icon } from "@/components/ui/icon";
import { outlineButton } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/lib/cn";
import { useConsoleSearch } from "../hooks/use-console-search";
import { highlight } from "../lib/match";
import { type ConsolePage, SHORTCUTS, searchPages } from "../lib/pages";
import { moveActive, resultsMessage } from "../lib/palette";
import { RECENT_LIMIT, type SearchHit } from "../types";

type Option =
  | { type: "page"; key: string; href: string; page: ConsolePage }
  | { type: "hit"; key: string; href: string; hit: SearchHit };

type Section = {
  key: string;
  label: string;
  note?: string;
  options: Option[];
};

const pageOption = (page: ConsolePage): Option => ({
  type: "page",
  key: page.href,
  href: page.href,
  page,
});

const kbd =
  "rounded-[4px] border border-border-strong border-b-2 bg-surface px-1 font-medium text-[11px] text-ink-soft";

function Marked({ text, query }: { text: string; query: string }) {
  return highlight(text, query).map((seg, i) =>
    seg.hit ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: pedaços fixos de um texto
      <mark key={i} className="bg-transparent font-semibold text-teal-strong">
        {seg.text}
      </mark>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: pedaços fixos de um texto
      <span key={i}>{seg.text}</span>
    ),
  );
}

function OptionBody({ option, query }: { option: Option; query: string }) {
  if (option.type === "page") {
    const { page } = option;
    return (
      <>
        <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-surface-2 text-ink-soft">
          <Icon name={page.icon} size={16} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
          <Marked text={page.title} query={query} />
        </span>
        <span className="shrink-0 text-[12px] text-ink-faint">
          {page.where}
        </span>
      </>
    );
  }
  const { hit } = option;
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[14px] text-ink leading-snug sm:line-clamp-1">
          <Marked text={hit.title} query={query} />
        </span>
        {hit.detail ? (
          <span className="mt-0.5 line-clamp-1 text-[13px] text-ink-soft">
            <Marked text={hit.detail} query={query} />
          </span>
        ) : null}
        <span className="mt-0.5 block text-[12px] text-ink-faint tabular-nums">
          <Marked text={hit.meta} query={query} />
        </span>
      </span>
      {hit.action ? (
        <DecisionChip action={hit.action} short className="mt-0.5" />
      ) : hit.badge ? (
        <Pill tone={hit.badge.tone} className="mt-0.5 h-6 px-2 text-[12px]">
          {hit.badge.label}
        </Pill>
      ) : null}
    </>
  );
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: "search" | "alert";
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex gap-3 px-3 pt-3 pb-2">
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2",
          icon === "alert" ? "text-orange" : "text-ink-soft",
        )}
      >
        <Icon name={icon} size={17} />
      </span>
      <div className="min-w-0 text-[13.5px] text-ink-soft">
        <p className="font-medium text-[14px] text-ink">{title}</p>
        {children}
      </div>
    </div>
  );
}

/**
 * Pesquisa do console: campo no topo (lupa no celular) e paleta com Ctrl/⌘+K.
 * Combobox com listbox agrupada; o <dialog> modal prende o foco e fecha com Esc.
 */
export function ConsoleSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [mac, setMac] = useState<boolean | null>(null);
  const { state, retry } = useConsoleSearch(open ? query : "");
  const uid = useId();
  const listId = `${uid}-lista`;
  const optId = (i: number) => `${uid}-op-${i}`;

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey)) return;
      if (e.altKey || e.shiftKey) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  const q = query.trim();
  const searching = q.length >= 2;
  const pages = q ? searchPages(q) : [];
  const groups =
    state.status === "done" || state.status === "loading"
      ? (state.groups ?? [])
      : [];
  const dataCount = groups.reduce((n, g) => n + g.hits.length, 0);
  const loading = state.status === "loading";
  // Lista que não respondeu não prova que não há nada: aí o grupo avisa a falha
  const settledEmpty =
    searching &&
    state.status === "done" &&
    dataCount === 0 &&
    !pages.length &&
    !groups.some((g) => g.failed);

  const sections: Section[] = [];
  if (!q || settledEmpty) {
    sections.push({
      key: "atalhos",
      label: "Ir para",
      options: SHORTCUTS.map(pageOption),
    });
  } else {
    if (pages.length)
      sections.push({
        key: "paginas",
        label: "Páginas",
        options: pages.map(pageOption),
      });
    for (const g of groups) {
      if (!g.hits.length && !g.failed) continue;
      sections.push({
        key: g.kind,
        label: g.label,
        note: g.failed
          ? "não respondeu agora"
          : g.total > g.hits.length
            ? `${g.hits.length} de ${g.total}`
            : undefined,
        options: g.hits.map((hit) => ({
          type: "hit",
          key: `${g.kind}-${hit.id}`,
          href: hit.href,
          hit,
        })),
      });
    }
    if (state.status === "error" && !pages.length)
      sections.push({
        key: "atalhos",
        label: "Ir para",
        options: SHORTCUTS.map(pageOption),
      });
  }
  const options = sections.flatMap((s) => s.options);
  const activeIndex = Math.min(active, options.length - 1);

  // Nova busca: a primeira opção volta a ficar ativa (Enter abre o melhor resultado)
  // biome-ignore lint/correctness/useExhaustiveDependencies: reinicia a cada busca ou resposta
  useEffect(() => setActive(0), [query, state]);

  const activeId = activeIndex >= 0 ? optId(activeIndex) : undefined;
  useEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive(
        moveActive(activeIndex, e.key === "ArrowDown" ? 1 : -1, options.length),
      );
    } else if (e.key === "Enter" && options[activeIndex]) {
      e.preventDefault();
      go(options[activeIndex].href);
    }
  };

  const shortcut =
    mac === null ? null : (
      <kbd className={cn(kbd, "ml-auto")}>{mac ? "⌘ K" : "Ctrl K"}</kbd>
    );
  let index = -1;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        className="press hidden h-9 w-[min(280px,22vw)] shrink items-center gap-2 rounded-[8px] border border-border-strong bg-surface px-3 text-[14px] text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink-soft xl:flex"
      >
        <Icon name="search" size={16} className="shrink-0" />
        <span className="truncate">Pesquisar no console</span>
        {shortcut}
      </button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        aria-label="Pesquisar no console"
        title="Pesquisar no console (Ctrl+K)"
        className="press grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-soft sm:size-9 transition-colors hover:bg-surface-3 hover:text-ink xl:hidden"
      >
        <Icon name="search" size={18} />
      </button>

      {/* biome-ignore lint/a11y/useKeyWithClickEvents: clique no fundo fecha; no teclado, Esc (nativo do dialog) */}
      <dialog
        ref={dialog}
        aria-label="Pesquisar no console"
        onClose={() => {
          setOpen(false);
          setQuery("");
        }}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-surface p-0 text-ink backdrop:bg-ink/30 open:flex open:animate-fade open:flex-col sm:m-auto sm:mt-[10vh] sm:h-auto sm:max-h-[min(620px,80dvh)] sm:w-[min(640px,calc(100vw-32px))] sm:rounded-[14px] sm:border sm:border-border sm:shadow-[0_30px_60px_-30px_rgb(0_0_0/0.35)]"
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-border border-b px-4">
          <Icon name="search" size={18} className="shrink-0 text-ink-faint" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-label="Pesquisar páginas, encaminhamentos, respostas, incidentes e documentos"
            placeholder="Pesquisar no console"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint"
          />
          {loading ? (
            <span
              aria-hidden
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-border-strong border-t-teal motion-reduce:animate-none"
            />
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Fechar"
            className="press shrink-0 rounded-[6px] text-[13px] text-ink-soft hover:text-ink max-sm:px-2 max-sm:py-1.5"
          >
            <span className="sm:hidden">Fechar</span>
            <kbd className={cn(kbd, "max-sm:hidden")}>Esc</kbd>
          </button>
        </div>

        <p role="status" className="sr-only">
          {searching && state.status !== "idle"
            ? state.status === "error"
              ? "Não deu para buscar agora."
              : resultsMessage(options.length, loading)
            : ""}
        </p>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
          {!q ? (
            <Notice icon="search" title="O que você procura?">
              <p className="mt-0.5">
                Uma pergunta da fila, uma resposta da Lina, a regra ou o começo
                do IP de um incidente, ou um item de documento (ex.: 3.2).
              </p>
            </Notice>
          ) : q.length < 2 ? (
            <p className="px-3 pt-3 text-[13px] text-ink-faint">
              Digite mais uma letra para buscar nos registros.
            </p>
          ) : null}

          {state.status === "error" ? (
            <Notice icon="alert" title="Não deu para buscar agora.">
              <p className="mt-0.5">
                Confira a conexão e tente de novo. As páginas continuam a um
                clique.
              </p>
              <button
                type="button"
                onClick={retry}
                className={cn(outlineButton, "mt-2.5 h-8 px-3 text-[13px]")}
              >
                <Icon name="refresh" size={14} /> Tentar de novo
              </button>
            </Notice>
          ) : null}

          {settledEmpty ? (
            <Notice icon="search" title={`Nada com “${q}”.`}>
              <p className="mt-0.5">
                A busca olha as {RECENT_LIMIT} mais recentes de cada lista.
                Tente outra palavra, um trecho da pergunta ou o número do item.
              </p>
            </Notice>
          ) : null}

          <div
            role="listbox"
            id={listId}
            aria-label="Resultados"
            className="mt-1"
          >
            {sections.map((section) => (
              // biome-ignore lint/a11y/useSemanticElements: grupo de opções dentro de listbox (fieldset não cabe aqui)
              <div
                key={section.key}
                role="group"
                aria-labelledby={`${uid}-${section.key}`}
                className="pt-2"
              >
                <div
                  id={`${uid}-${section.key}`}
                  className="flex items-baseline gap-1 px-3 pt-1 pb-1.5 font-medium text-[12px] text-ink-faint"
                >
                  {section.label}
                  {section.note ? (
                    <span className="font-normal">· {section.note}</span>
                  ) : null}
                </div>
                {section.options.map((option) => {
                  index++;
                  const i = index;
                  const on = i === activeIndex;
                  return (
                    // biome-ignore lint/a11y/useKeyWithClickEvents: o teclado fica no combobox (aria-activedescendant)
                    <div
                      key={option.key}
                      id={optId(i)}
                      role="option"
                      tabIndex={-1}
                      aria-selected={on}
                      onMouseMove={() => !on && setActive(i)}
                      onClick={() => go(option.href)}
                      className={cn(
                        "flex cursor-pointer gap-3 rounded-[10px] px-3",
                        option.type === "page"
                          ? "items-center py-2"
                          : "items-start py-2.5",
                        on && "bg-teal-soft ring-1 ring-teal ring-inset",
                      )}
                    >
                      <OptionBody option={option} query={q} />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {loading && !groups.length ? (
            <div aria-hidden className="space-y-1 px-3 pt-3">
              {[0, 1, 2].map((n) => (
                <div key={n} className="space-y-1.5 py-2">
                  <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface-3" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-surface-3" />
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-4 border-border border-t px-4 py-2.5 text-[12px] text-ink-faint max-sm:hidden">
          <span>
            <kbd className={kbd}>↑</kbd> <kbd className={kbd}>↓</kbd> navegar
          </span>
          <span>
            <kbd className={kbd}>Enter</kbd> abrir
          </span>
          <span className="ml-auto">
            Busca nas {RECENT_LIMIT} mais recentes de cada lista
          </span>
        </div>
      </dialog>
    </>
  );
}
