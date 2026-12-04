import Form from "next/form";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { type Decision, DecisionChip } from "@/components/ui/decision-chip";
import { Icon } from "@/components/ui/icon";
import { outlineButton } from "@/components/ui/page-header";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { dateBR, pct, shortDay, timeBR } from "@/lib/format";
import {
  CALIBRATION_IDS,
  DEFAULT_MODEL_IDS,
  failureText,
  fusionText,
  membersLabel,
  modeLabel,
  modelLabel,
  parseIds,
  secs,
  tradeoff,
} from "../lib/compare";
import { evaluationCompare } from "../services/transparency.service";
import type {
  ComparedQuestion,
  ComparedRun,
  Comparison,
  Evaluation,
  Ratio,
} from "../types";

type Label = (r: ComparedRun) => { title: string; sub: string };

const DECISIONS = new Set<string>([
  "responder",
  "abster_e_encaminhar",
  "manter_fontes",
]);
const isDecision = (a: string | null): a is Decision =>
  a != null && DECISIONS.has(a);

const ROW =
  "grid gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,2.75fr)]";

/** Busca a comparação sem derrubar a página: o erro vira aviso dentro do bloco. */
async function load(ids: readonly string[]) {
  try {
    return { data: await evaluationCompare(ids) };
  } catch (e) {
    const missing =
      e instanceof ApiError && (e.status === 400 || e.status === 404);
    return { data: null, missing };
  }
}

function Unavailable({ missing }: { missing?: boolean }) {
  return (
    <div className="flex items-start gap-3 rounded-[12px] border border-border bg-surface-2 p-4 text-[14px] text-ink-soft">
      <Icon name="info" size={18} className="mt-0.5 shrink-0 text-ink-faint" />
      <p role="status">
        {missing ? (
          <>
            Uma das rodadas escolhidas não existe mais.{" "}
            <Link
              href="/avaliacoes#modelos"
              scroll={false}
              className="text-ink underline underline-offset-2"
            >
              Voltar à comparação padrão
            </Link>
            .
          </>
        ) : (
          "Não deu para carregar a comparação agora. Recarregue a página em alguns segundos."
        )}
      </p>
    </div>
  );
}

function Meter({
  value,
  tone,
  delay,
}: {
  value: number;
  tone: string;
  delay: number;
}) {
  return (
    <span
      aria-hidden="true"
      className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-3"
    >
      <span
        className={cn(
          "block h-full origin-left rounded-full motion-safe:animate-[grow-x_700ms_var(--ease-out)_both]",
          tone,
        )}
        style={{
          width: `${Math.max(2, Math.min(100, value))}%`,
          animationDelay: `${delay}ms`,
        }}
      />
    </span>
  );
}

function Delta({ now, before }: { now: Ratio; before?: Ratio }) {
  if (!before || before.total !== now.total) return null;
  const d = now.ok - before.ok;
  return (
    <span
      className={cn(
        "ml-1.5 text-[12px]",
        d > 0 ? "text-success" : d < 0 ? "text-danger" : "text-ink-faint",
      )}
    >
      {d === 0 ? "=" : `${d > 0 ? "+" : "−"}${Math.abs(d)}`}
      <span className="sr-only"> em relação à linha de cima</span>
    </span>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-faint sm:sr-only">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** Uma linha por rodada: acerto, busca e tempo lado a lado, para o custo de cada acerto ficar à vista. */
function RunRows({
  runs,
  label,
  deltas,
}: {
  runs: ComparedRun[];
  label: Label;
  deltas?: boolean;
}) {
  // Escala de pelo menos 10 s: 2,4 s não enche a barra só por ser o maior do bloco.
  const scale = Math.max(
    10_000,
    ...runs.map((r) => r.latency.total?.medianMs ?? 0),
  );
  return (
    <div>
      <div
        aria-hidden="true"
        className={cn(
          ROW,
          "pb-2 text-[12px] text-ink-faint max-sm:hidden [&>div]:grid [&>div]:grid-cols-3 [&>div]:gap-4",
        )}
      >
        <span>Rodada</span>
        <div>
          <span>Perguntas certas</span>
          <span>Achou o trecho</span>
          <span>Tempo por resposta</span>
        </div>
      </div>
      <ul className="divide-y divide-border border-border border-y">
        {runs.map((r, i) => {
          const { title, sub } = label(r);
          const t = r.totals;
          const prev = deltas ? runs[i - 1]?.totals : undefined;
          const time = r.latency.total;
          return (
            <li key={r.id} className={cn(ROW, "py-4")}>
              <div className="min-w-0">
                <p className="font-medium text-[14.5px] text-ink">{title}</p>
                <p className="mt-0.5 text-[12.5px] text-ink-faint">{sub}</p>
                {membersLabel(r) ? (
                  <p className="mt-0.5 text-[12px] text-ink-faint [overflow-wrap:anywhere]">
                    {membersLabel(r)}
                  </p>
                ) : null}
              </div>
              <dl className="grid grid-cols-3 gap-4">
                <Metric label="Perguntas certas">
                  <span className="font-medium text-[15px] text-ink tabular-nums">
                    {t.pass.ok}/{t.pass.total}
                    {deltas ? <Delta now={t.pass} before={prev?.pass} /> : null}
                  </span>
                  <Meter
                    value={pct(t.pass.ok, t.pass.total)}
                    tone="bg-teal"
                    delay={i * 60}
                  />
                </Metric>
                <Metric label="Achou o trecho">
                  <span className="font-medium text-[15px] text-ink tabular-nums">
                    {t.retrieval.ok}/{t.retrieval.total}
                    {deltas ? (
                      <Delta now={t.retrieval} before={prev?.retrieval} />
                    ) : null}
                  </span>
                  <Meter
                    value={pct(t.retrieval.ok, t.retrieval.total)}
                    tone="bg-series-2"
                    delay={i * 60 + 40}
                  />
                </Metric>
                <Metric label="Tempo">
                  {time ? (
                    <>
                      <span className="font-medium text-[15px] text-ink tabular-nums">
                        {secs(time.medianMs)}
                      </span>
                      <span className="ml-1.5 text-[12px] text-ink-faint tabular-nums max-md:block max-md:ml-0">
                        até {secs(time.p90Ms)}
                      </span>
                      <Meter
                        value={pct(time.medianMs, scale)}
                        tone="bg-orange"
                        delay={i * 60 + 80}
                      />
                    </>
                  ) : (
                    <span className="text-[13.5px] text-ink-faint">
                      não medido
                    </span>
                  )}
                </Metric>
              </dl>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[12.5px] text-ink-faint">
        Tempo: mediana de cada resposta; o “até” é o tempo em que saíram 9 de
        cada 10.
        {runs.some((r) => !r.latency.total)
          ? " Rodadas antigas não mediam o tempo."
          : ""}
      </p>
    </div>
  );
}

function Outcome({
  run,
  result,
  label,
}: {
  run: ComparedRun;
  result: ComparedQuestion["results"][number];
  label: Label;
}) {
  const { title, sub } = label(run);
  return (
    <div className="rounded-[10px] border border-border bg-surface p-3">
      <p className="text-[12.5px] text-ink">
        {title}
        <span className="block text-[12px] text-ink-faint max-sm:hidden">
          {sub}
        </span>
      </p>
      {!result ? (
        <p className="mt-2 text-[13px] text-ink-faint">
          {run.reportAvailable
            ? "Pergunta fora desta prova"
            : "Relatório indisponível"}
        </p>
      ) : (
        <>
          <p
            className={cn(
              "mt-2 flex items-center gap-1.5 font-medium text-[13.5px]",
              result.pass ? "text-success" : "text-danger",
            )}
          >
            <Icon
              name={result.pass ? "checkCircle" : "close"}
              size={15}
              strokeWidth={2.2}
            />
            {result.pass ? "Acertou" : "Errou"}
          </p>
          {isDecision(result.action) ? (
            <DecisionChip action={result.action} short className="mt-2" />
          ) : null}
          {result.failure ? (
            <p className="mt-1.5 text-[12.5px] text-ink-soft">
              {failureText(result.failure)}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** As perguntas em que as rodadas discordam, com o que cada uma fez. */
function ChangedQuestions({ data, label }: { data: Comparison; label: Label }) {
  const changed = data.questions.filter((q) => q.differs);
  if (!changed.length)
    return (
      <p className="text-[14px] text-ink-soft">
        Nenhuma pergunta muda de resultado entre estas rodadas.
      </p>
    );
  return (
    <ul className="space-y-5">
      {changed.map((q) => (
        <li key={q.id}>
          <p className="flex gap-3 text-[14.5px] text-ink">
            <span className="w-9 shrink-0 font-medium text-[12.5px] text-ink-faint tabular-nums leading-[1.6]">
              {q.id}
            </span>
            <span>{q.question}</span>
          </p>
          <div
            className="mt-2.5 grid gap-2 sm:grid-cols-2 sm:pl-12 md:grid-cols-[repeat(var(--n),minmax(0,1fr))]"
            style={{ "--n": data.runs.length } as CSSProperties}
          >
            {data.runs.map((run, i) => (
              <Outcome
                key={run.id}
                run={run}
                result={q.results[i] ?? null}
                label={label}
              />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

const STEP: Record<NonNullable<ComparedRun["graphCalibration"]>, string> = {
  "sem grafo": "Sem grafo",
  "antes da calibração": "Grafo antes da calibração",
  calibrado: "Grafo calibrado",
};

const calibrationLabel: Label = (r) => ({
  title: r.graphCalibration ? STEP[r.graphCalibration] : modeLabel(r),
  sub: `${dateBR(r.createdAt)} às ${timeBR(r.createdAt)}`,
});

/** As 3 rodadas fixas do Sonnet: sem grafo, grafo antes e depois da calibração. */
export async function CalibrationCompare() {
  const { data, missing } = await load(CALIBRATION_IDS);
  if (!data) return <Unavailable missing={missing} />;
  const calibrated = data.runs.find((r) => r.fusion);
  const sameModel = new Set(data.runs.map((r) => r.chatModel)).size === 1;
  const changed = data.questions.filter((q) => q.differs).length;
  return (
    <div className="space-y-8">
      <p className="max-w-[68ch] text-[14.5px] text-ink-soft leading-relaxed">
        A mesma prova
        {sameModel && data.runs[0]
          ? `, com o mesmo modelo (${modelLabel(data.runs[0])})`
          : ""}
        , mudando só o jeito de buscar os trechos: primeiro sem o grafo, depois
        com ele antes e depois da calibração.
      </p>
      <RunRows runs={data.runs} label={calibrationLabel} deltas />

      {calibrated?.fusion ? (
        <div className="rounded-[12px] bg-callout p-5">
          <h3 className="font-medium text-[15px] text-ink">
            Como o grafo ficou calibrado
          </h3>
          <ul className="mt-3 space-y-2 text-[14px] text-ink-soft leading-relaxed">
            {fusionText(calibrated.fusion).map((s) => (
              <li key={s} className="flex gap-2.5">
                <Icon
                  name="check"
                  size={15}
                  className="mt-[3px] shrink-0 text-teal"
                />
                {s}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <h3 className="font-medium text-[15px] text-ink">
          {changed
            ? `As ${changed} perguntas que mudaram`
            : "Perguntas que mudaram"}
        </h3>
        <div className="mt-4">
          <ChangedQuestions data={data} label={calibrationLabel} />
        </div>
      </div>
    </div>
  );
}

const modelRunLabel: Label = (r) => ({
  title: modelLabel(r),
  sub: `${modeLabel(r)} · ${dateBR(r.createdAt)}`,
});

const optionLabel = (e: Evaluation) =>
  `${shortDay(e.createdAt)} ${timeBR(e.createdAt)} · ${e.promptVersion.replace(/^compliance-/, "")}`;

function RunPicker({ ids, history }: { ids: string[]; history: Evaluation[] }) {
  const isDefault = ids.join() === DEFAULT_MODEL_IDS.join();
  return (
    <Form
      action="/avaliacoes"
      scroll={false}
      className="rounded-[12px] border border-border p-4"
    >
      <fieldset>
        <legend className="font-medium text-[14px] text-ink">
          Escolher outras rodadas
        </legend>
        <p className="mt-0.5 text-[12.5px] text-ink-faint">
          De 2 a 4. Rodadas antigas podem ter outra prova (menos perguntas).
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((slot) => (
            <label key={slot} className="block min-w-0 text-[12.5px]">
              <span className="text-ink-soft">Rodada {slot + 1}</span>
              <select
                name="rodada"
                defaultValue={ids[slot] ?? ""}
                className="mt-1 h-10 w-full min-w-0 truncate rounded-[8px] border border-border-strong bg-surface px-2.5 text-[13px] text-ink"
              >
                {slot >= 2 ? <option value="">Nenhuma</option> : null}
                {history.map((e) => (
                  <option key={e.id} value={e.id}>
                    {optionLabel(e)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" className={outlineButton}>
          <Icon name="refresh" size={15} />
          Comparar
        </button>
        {!isDefault ? (
          <Link
            href="/avaliacoes#modelos"
            scroll={false}
            className="text-[13.5px] text-ink-soft underline underline-offset-2 hover:text-ink"
          >
            Voltar à comparação padrão
          </Link>
        ) : null}
      </div>
    </Form>
  );
}

/** Até 4 rodadas lado a lado, escolhidas pela URL (`?rodada=…`), com acerto e tempo juntos. */
export async function ModelsCompare({
  searchParams,
  history,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
  history: Evaluation[];
}) {
  const ids = parseIds((await searchParams)?.rodada);
  const { data, missing } = await load(ids);
  const changed = data?.questions.filter((q) => q.differs).length ?? 0;
  const sentence = data ? tradeoff(data.runs) : null;
  return (
    <div className="space-y-6">
      {!data ? (
        <Unavailable missing={missing} />
      ) : (
        <>
          {sentence ? (
            <p className="max-w-[68ch] text-[16px] text-ink leading-relaxed">
              {sentence}
            </p>
          ) : null}
          <RunRows runs={data.runs} label={modelRunLabel} />
          {changed ? (
            <details className="group">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-[13.5px] text-ink-soft hover:text-ink">
                <Icon
                  name="arrowRight"
                  size={14}
                  className="transition-transform group-open:rotate-90"
                />
                Ver as {changed} perguntas em que estas rodadas discordam
              </summary>
              <div className="mt-4">
                <ChangedQuestions data={data} label={modelRunLabel} />
              </div>
            </details>
          ) : null}
        </>
      )}
      <RunPicker ids={ids} history={history} />
    </div>
  );
}

export function CompareSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3">
      {["a", "b", "c", "d"].map((k) => (
        <div
          key={k}
          className="h-14 animate-pulse rounded-[8px] bg-surface-2"
        />
      ))}
    </div>
  );
}
