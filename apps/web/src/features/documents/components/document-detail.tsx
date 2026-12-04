import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { NAV_BACK, NAV_TAB } from "@/components/motion/transition-types";
import { Icon } from "@/components/ui/icon";
import { LockedAction } from "@/components/ui/locked-action";
import { outlineButton, solidButton } from "@/components/ui/page-header";
import { AdminOnly } from "@/features/auth/components/admin-only";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import {
  docKind,
  parseDoc,
  protocolOf,
  shortDocName,
  todayInSaoPaulo,
} from "@/lib/documents";
import { dateBR, dayKey } from "@/lib/format";
import { diffWords } from "@/lib/sections";
import { byVigencia, dmy, vigenciaOf } from "@/lib/vigencia";
import { getDocument, listDocuments } from "../services/documents.service";
import type { OfficialDocument } from "../types";
import { DocumentStatus } from "./document-status";
import { StatusTag } from "./documents-table";

const periodo = (d: OfficialDocument) =>
  d.validTo
    ? `de ${dmy(d.validFrom)} a ${dmy(d.validTo)}`
    : `desde ${dmy(d.validFrom)}`;

function VersionTimeline({
  versions,
  openId,
  today,
}: {
  versions: OfficialDocument[];
  openId: string;
  today: string;
}) {
  const last = versions.at(-1);
  return (
    <div className="rounded-[12px] bg-surface-2 px-5 pt-5 pb-6 sm:px-8">
      <p className="text-center font-medium text-[13.5px] text-ink">
        Mudanças ao longo do tempo
      </p>
      <ol className="relative -mx-2 mt-6 flex items-start overflow-x-auto px-2 pb-1">
        {versions.map((v, i) => {
          const open = v.id === openId;
          const st = vigenciaOf(v, today);
          const inForce = st === "vigente";
          const off = st === "desativado";
          return (
            <li
              key={v.id}
              className="relative flex min-w-[96px] flex-1 flex-col items-center text-center"
            >
              {i > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-[21px] right-1/2 left-[-50%] h-0.5 bg-border-strong"
                />
              ) : null}
              <Link
                href={`/documentos/${v.id}`}
                transitionTypes={NAV_TAB}
                aria-current={open ? "page" : undefined}
                className={cn(
                  "relative grid size-11 place-items-center rounded-full border-2 transition-colors",
                  open
                    ? off
                      ? "border-ink-faint bg-ink-faint text-on-accent"
                      : "border-teal bg-teal text-on-accent"
                    : off
                      ? "border-ink-faint border-dashed bg-surface text-ink-faint hover:bg-surface-3"
                      : "border-teal bg-surface text-teal hover:bg-teal-soft",
                )}
              >
                <Icon name="docs" size={18} />
                <span className="sr-only">Abrir a versão {v.version}</span>
              </Link>
              <span
                className={cn(
                  "mt-2 text-[13px] tabular-nums",
                  open
                    ? "font-semibold text-ink"
                    : off
                      ? "text-ink-faint"
                      : "text-teal",
                )}
              >
                {dmy(v.validFrom)}
              </span>
              <span className="text-[12px] text-ink-faint">
                v{v.version}
                {inForce ? " · em vigor" : off ? " · desativada" : ""}
              </span>
            </li>
          );
        })}
        {last && !last.validTo ? (
          <li
            aria-hidden="true"
            className="relative flex w-16 shrink-0 sm:w-24"
          >
            <span className="absolute top-[21px] right-2 left-[-50%] h-0.5 bg-ink" />
            <span className="absolute top-[16px] right-1 size-3 rotate-45 border-ink border-t-2 border-r-2" />
          </li>
        ) : null}
      </ol>
    </div>
  );
}

export async function DocumentDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [doc, all] = await Promise.all([
    getDocument(id).catch(nullIfNotFound),
    listDocuments(),
  ]);
  if (!doc) notFound();
  await connection();
  const today = todayInSaoPaulo();
  const kind = docKind(doc.filename);
  const status = vigenciaOf(doc, today);
  const versions = all
    .filter((d) => d.title === doc.title)
    .toSorted(byVigencia);
  const at = versions.findIndex((v) => v.id === doc.id);
  const earlier = versions.slice(0, Math.max(at, 0));
  const prevMeta =
    earlier.findLast((v) => v.active !== false) ?? earlier.at(-1);
  const next = at >= 0 ? versions[at + 1] : undefined;
  const prev = prevMeta
    ? await getDocument(prevMeta.id).catch(nullIfNotFound)
    : null;

  const parsed = parseDoc(doc.text);
  const before = prev
    ? new Map(parseDoc(prev.text).items.map((it) => [it.item, it.body]))
    : null;
  const notes = before
    ? parsed.items
        .filter((it) => before.has(it.item) && before.get(it.item) !== it.body)
        .map((it, n) => ({
          ref: `A${n + 1}`,
          item: it.item,
          heading: it.heading,
          diff: diffWords(before.get(it.item) ?? "", it.body),
        }))
    : [];
  const added = before
    ? parsed.items.filter((it) => !before.has(it.item)).map((it) => it.item)
    : [];
  const noteOf = new Map(notes.map((n) => [n.item, n.ref]));

  const situacao =
    status === "vigente"
      ? `Esta é a versão em vigor ${periodo(doc)}.`
      : status === "futuro"
        ? `Esta versão ainda não vale: entra em vigor em ${dmy(doc.validFrom)}.`
        : status === "encerrado"
          ? `Esta versão valeu ${periodo(doc)}${next ? ` e foi substituída pela v${next.version}` : ""}.`
          : "Esta versão foi desativada e não é mais usada nas respostas.";
  const mudou = prevMeta
    ? notes.length || added.length
      ? ` Em relação à v${prevMeta.version}, ${[
          notes.length
            ? `${notes.length === 1 ? "mudou o item" : "mudaram os itens"} ${notes.map((n) => n.item).join(", ")}`
            : "",
          added.length
            ? `${added.length === 1 ? "entrou o item" : "entraram os itens"} ${added.join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join(" e ")}.`
      : ` O texto é igual ao da v${prevMeta.version}.`
    : " É a primeira versão publicada.";

  const history = versions.toReversed();
  const published = versions.toSorted((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const days: { day: string; list: OfficialDocument[] }[] = [];
  for (const v of published) {
    const day = dayKey(v.createdAt);
    const g = days.at(-1);
    if (g?.day === day) g.list.push(v);
    else days.push({ day, list: [v] });
  }

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-8 pb-20 sm:px-8 lg:pt-10">
      <nav
        aria-label="Caminho"
        className="flex items-center gap-1.5 text-[13.5px] text-ink-soft"
      >
        <Link
          href="/documentos"
          transitionTypes={NAV_BACK}
          className="hover:text-ink"
        >
          Documentos
        </Link>
        <Icon name="arrowRight" size={13} className="text-ink-faint" />
        <span className="text-ink">{shortDocName(doc.title)}</span>
      </nav>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="display text-[clamp(26px,3vw,38px)] text-ink leading-[1.1]">
            {parsed.title}
          </h1>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-ink-soft">
            <StatusTag status={status} />
            <span>Versão {doc.version}</span>
            <span>{periodo(doc)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/documentos/${doc.id}/original`} className={outlineButton}>
            <Icon name="download" size={16} /> Baixar original
          </a>
          <Link
            href={`/chat?q=${encodeURIComponent(`O que diz o ${kind.label.toLowerCase()}?`)}&data=${doc.validFrom}`}
            className={solidButton}
          >
            <Icon name="chat" size={16} /> Perguntar sobre ele
          </Link>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="space-y-7 lg:sticky lg:top-[84px] lg:self-start">
          <nav aria-label="Qual versão">
            <p className="mb-2 font-medium text-[13px] text-ink">Qual versão</p>
            <ol className="space-y-1">
              {history.map((v) => {
                const open = v.id === doc.id;
                const st = vigenciaOf(v, today);
                return (
                  <li key={v.id}>
                    <Link
                      href={`/documentos/${v.id}`}
                      transitionTypes={NAV_TAB}
                      aria-current={open ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13.5px] transition-colors",
                        open
                          ? "bg-inverse text-on-inverse"
                          : "border border-border text-teal hover:bg-surface-2",
                      )}
                    >
                      {open ? <Icon name="check" size={14} /> : null}
                      <span className="min-w-0 flex-1 truncate">
                        v{v.version}
                        <span
                          className={open ? "opacity-75" : "text-ink-faint"}
                        >
                          {" · "}
                          {st === "vigente"
                            ? "em vigor"
                            : st === "futuro"
                              ? `a partir de ${dmy(v.validFrom)}`
                              : st === "desativado"
                                ? "desativada"
                                : v === versions[0]
                                  ? "original"
                                  : `até ${dmy(v.validTo ?? v.validFrom)}`}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </nav>

          {parsed.items.length ? (
            <nav aria-label="Neste documento" className="max-lg:hidden">
              <p className="mb-2 font-medium text-[13px] text-ink">
                Neste documento
              </p>
              <ol className="max-h-[50vh] space-y-px overflow-y-auto">
                {parsed.items.map((it) => (
                  <li key={`${it.item}-${it.heading}`}>
                    <a
                      href={`#item-${it.item}`}
                      className="flex gap-2 rounded-[6px] px-2 py-1 text-[13px] text-ink-soft hover:bg-surface-2 hover:text-ink"
                    >
                      <span className="w-7 shrink-0 text-ink-faint tabular-nums">
                        {it.item}
                      </span>
                      <span className="truncate">{it.heading}</span>
                      {noteOf.has(it.item) ? (
                        <span className="ml-auto size-1.5 shrink-0 self-center rounded-full bg-teal" />
                      ) : null}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}

          <div className="border-border border-t pt-4 max-lg:hidden">
            <p className="text-[12px] text-ink-faint">Para a equipe</p>
            <AdminOnly
              fallback={
                <LockedAction
                  wrapperClassName="mt-2 w-full"
                  className="h-10 w-full rounded-full text-[13.5px]"
                >
                  {doc.active ? "Desativar versão" : "Reativar versão"}
                </LockedAction>
              }
            >
              <DocumentStatus
                key={String(doc.active)}
                id={doc.id}
                active={doc.active}
              />
            </AdminOnly>
          </div>
        </aside>

        <div className="min-w-0">
          {versions.length > 1 ? (
            <VersionTimeline
              versions={versions}
              openId={doc.id}
              today={today}
            />
          ) : null}

          <div
            className={cn(
              "mt-4 rounded-[12px] border-2 px-5 py-4",
              status === "vigente" ? "border-success/60" : "border-border",
            )}
          >
            <p className="font-semibold text-[14px] text-ink">
              Situação desta versão
            </p>
            <p className="mt-1 text-[14px] text-ink-soft leading-relaxed">
              {situacao}
              {mudou}
            </p>
          </div>

          {parsed.header ? (
            <p className="mt-8 text-[14.5px] text-ink-soft leading-relaxed">
              {parsed.header}
            </p>
          ) : null}

          <ol className="mt-8 space-y-6">
            {parsed.items.map((it) => {
              const ref = noteOf.get(it.item);
              const isNew = added.includes(it.item);
              return (
                <li
                  key={`${it.item}-${it.heading}`}
                  id={`item-${it.item}`}
                  className="grid scroll-mt-24 grid-cols-[44px_minmax(0,1fr)] gap-x-3"
                >
                  <span className="pt-px font-semibold text-[14px] text-ink tabular-nums">
                    {it.item}
                  </span>
                  <div>
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-[15px] text-ink">
                      {it.heading}
                      {isNew ? (
                        <span className="rounded-full bg-teal-soft px-2 py-0.5 font-medium text-[11.5px] text-teal-strong">
                          novo nesta versão
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1.5 whitespace-pre-line text-[15px] text-ink/85 leading-[1.7]">
                      {ref ? (
                        <a
                          href={`#nota-${ref}`}
                          className="mr-1 font-semibold text-[12px] text-teal align-super hover:underline"
                        >
                          [{ref}]
                        </a>
                      ) : null}
                      {it.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          {notes.length && prevMeta ? (
            <section
              aria-labelledby="notas"
              className="mt-10 overflow-hidden rounded-[12px] border border-border"
            >
              <h2
                id="notas"
                className="bg-surface-2 px-5 py-3 font-semibold text-[14px] text-ink"
              >
                Notas de alteração
              </h2>
              <ol className="divide-y divide-border">
                {notes.map((n) => (
                  <li
                    key={n.ref}
                    id={`nota-${n.ref}`}
                    className="grid scroll-mt-24 grid-cols-[44px_minmax(0,1fr)] gap-x-3 px-5 py-4"
                  >
                    <a
                      href={`#item-${n.item}`}
                      className="font-semibold text-[13px] text-teal hover:underline"
                    >
                      {n.ref}
                    </a>
                    <div className="text-[14px] leading-relaxed">
                      <p className="text-ink">
                        Item {n.item} ({n.heading}) alterado em{" "}
                        {dmy(doc.validFrom)} pela v{doc.version}, no lugar do
                        texto da v{prevMeta.version}:
                      </p>
                      <p className="mt-1.5 text-ink-soft">
                        {n.diff.map((s, k) =>
                          s.type === "same" ? (
                            // biome-ignore lint/suspicious/noArrayIndexKey: trechos fixos do diff
                            <span key={k}>{s.text} </span>
                          ) : s.type === "del" ? (
                            // biome-ignore lint/suspicious/noArrayIndexKey: trechos fixos do diff
                            <span key={k}>
                              <del className="text-danger decoration-danger/60">
                                {s.text}
                              </del>{" "}
                            </span>
                          ) : (
                            // biome-ignore lint/suspicious/noArrayIndexKey: trechos fixos do diff
                            <span key={k}>
                              <ins className="rounded-[3px] bg-teal-soft px-0.5 text-teal-strong no-underline">
                                {s.text}
                              </ins>{" "}
                            </span>
                          ),
                        )}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section aria-labelledby="historico" className="mt-12">
            <h2 id="historico" className="font-semibold text-[18px] text-ink">
              Histórico de versões
            </h2>
            <div className="mt-4 space-y-5">
              {days.map((g) => (
                <div key={g.day} className="relative pl-6">
                  <span
                    aria-hidden="true"
                    className="absolute top-2 bottom-0 left-[5px] w-px bg-border-strong"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-[5px] left-0 size-[11px] rounded-full border-2 border-border-strong bg-bg"
                  />
                  <p className="text-[13px] text-ink-soft">
                    Publicadas em {dateBR(g.list[0].createdAt)}
                  </p>
                  <ul className="mt-2 divide-y divide-border overflow-hidden rounded-[10px] border border-border">
                    {g.list.map((v) => {
                      const open = v.id === doc.id;
                      return (
                        <li
                          key={v.id}
                          className={cn(
                            "flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3",
                            open && "bg-teal-soft/50",
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/documentos/${v.id}`}
                              className="font-medium text-[14px] text-ink hover:underline"
                            >
                              {shortDocName(v.title)} v{v.version}
                            </Link>
                            <p className="mt-0.5 text-[12.5px] text-ink-faint">
                              {v.uploadedIp
                                ? "enviada pela equipe"
                                : "carga inicial"}{" "}
                              · vale {periodo(v)}
                            </p>
                          </div>
                          <StatusTag status={vigenciaOf(v, today)} />
                          <span className="rounded-[6px] border border-border px-2 py-0.5 font-mono text-[12px] text-ink-soft">
                            {protocolOf(v.id)}
                          </span>
                          <a
                            href={`/documentos/${v.id}/original`}
                            title="Baixar original"
                            className="grid size-8 place-items-center rounded-[6px] text-ink-soft hover:bg-surface-2 hover:text-ink"
                          >
                            <Icon name="download" size={16} />
                            <span className="sr-only">
                              Baixar a v{v.version}
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
