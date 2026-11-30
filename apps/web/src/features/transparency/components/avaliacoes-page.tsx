import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { Blobs, Clipboard, Sparks } from "@/components/ui/illustrations";
import { PageHeader, solidButton } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/lib/cn";
import { dateBR, pct } from "@/lib/format";
import {
  evaluationHistory,
  evaluationReport,
} from "../services/transparency.service";
import { CasesTable } from "./cases-table";

function Stat({
  icon,
  value,
  label,
  tone,
}: {
  icon: IconName;
  value: number;
  label: string;
  tone: string;
}) {
  return (
    <div className="card flex items-center gap-4 px-5 py-4">
      <span
        className={cn(
          "grid size-12 shrink-0 place-items-center rounded-full",
          tone,
        )}
      >
        <Icon name={icon} size={24} />
      </span>
      <div>
        <p className="font-semibold text-[24px] text-ink leading-none tabular-nums">
          {value}
        </p>
        <p className="mt-1 text-[13px] text-ink-soft">{label}</p>
      </div>
    </div>
  );
}

/** Avaliações: cada rodada da prova com gabarito e o caderno de questões da última. */
export async function AvaliacoesPage() {
  const history = await evaluationHistory().catch(() => []);
  const latest = history[0];
  const report = latest
    ? await evaluationReport(latest.id).catch(() => null)
    : null;

  const rows = history.map((e) => {
    const t = e.summary.sets.find((s) => s.name === "total");
    const score = t ? pct(t.pass.ok, t.pass.total) : 0;
    return { e, t, score, perfect: !!t && t.pass.ok === t.pass.total };
  });
  const perfect = rows.filter((r) => r.perfect).length;

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-8 pb-14 sm:px-10 lg:pt-10">
      <PageHeader
        title="Avaliações"
        action={
          <a href="#caderno" className={solidButton}>
            <Icon name="docs" size={16} /> Caderno de questões
          </a>
        }
      >
        Toda mudança no jeito da Lina responder passa por uma prova com
        gabarito: perguntas com resposta, sem resposta e tentativas de
        manipulação.
      </PageHeader>

      <div className="mt-7 grid gap-4 sm:grid-cols-3">
        <Stat
          icon="users"
          value={rows.length}
          label="Rodadas"
          tone="bg-pill-blue text-pill-blue-ink"
        />
        <Stat
          icon="checkCircle"
          value={perfect}
          label="Com nota máxima"
          tone="bg-pill-green text-pill-green-ink"
        />
        <Stat
          icon="clock"
          value={rows.length - perfect}
          label="Para revisar"
          tone="bg-pill-orange text-pill-orange-ink"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-[16px]">Últimas avaliações</h2>
            <Link
              href="/conformidade"
              className="inline-flex items-center gap-1 text-[13px] text-teal hover:underline"
            >
              Ver evolução <Icon name="arrowRight" size={14} />
            </Link>
          </div>
          <ul className="mt-3 divide-y divide-border">
            {rows.slice(0, 8).map(({ e, t, score, perfect: ok }) => (
              <li key={e.id} className="flex items-center gap-3 py-3.5">
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-[10px]",
                    ok
                      ? "bg-pill-green text-pill-green-ink"
                      : "bg-pill-orange text-pill-orange-ink",
                  )}
                >
                  <Icon name={ok ? "checkCircle" : "trend"} size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-[14px]">
                    Avaliação {e.promptVersion}
                  </p>
                  <p className="text-[12.5px] text-ink-soft">
                    Concluída em {dateBR(e.createdAt)} ·{" "}
                    {t ? `${t.pass.ok}/${t.pass.total}` : "—"} ·{" "}
                    {Math.round(score)}%
                  </p>
                </div>
                <Pill tone={ok ? "green" : "blue"}>
                  {ok ? "Aprovada" : "Em revisão"}
                </Pill>
              </li>
            ))}
          </ul>
        </section>
        <div
          className="relative hidden min-h-[320px] overflow-hidden rounded-[18px] lg:block"
          aria-hidden="true"
        >
          <Blobs variant="card" className="absolute inset-0 size-full" />
          <Sparks className="absolute top-6 left-8 -scale-x-100" />
          <Clipboard className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-[-6deg]" />
        </div>
      </div>

      <section className="card mt-6 px-5 py-4 text-[14px]">
        <h2 className="font-medium text-ink">Como repetir a avaliação</h2>
        <p className="mt-1 text-ink-soft">
          Tudo está no repositório: o gabarito em{" "}
          <code>apps/assistant/eval/perguntas.json</code>, a base de documentos
          fictícios e o script em <code>apps/assistant/scripts/eval.ts</code>.
          Com o assistente configurado, rode na raiz{" "}
          <code className="rounded-[6px] bg-surface-2 px-1.5 py-0.5 text-ink">
            npm run eval
          </code>
          . Com <code>API_URL</code> e <code>INTERNAL_API_KEY</code> definidos,
          a rodada é registrada e aparece nesta página.
        </p>
      </section>

      {report ? (
        <section id="caderno" className="mt-10 scroll-mt-6">
          <h2 className="serif text-[24px]">Caderno de questões</h2>
          <p className="mt-1 text-[14px] text-ink-soft">
            Todas as perguntas da rodada {latest?.promptVersion}. Abra uma para
            ver o que a Lina respondeu e refazer a pergunta no chat.
          </p>
          <div className="mt-5">
            <CasesTable rows={report.rows} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
