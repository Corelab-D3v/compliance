import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { listIncidents } from "@/features/security/services/incidents.service";
import { cn } from "@/lib/cn";
import { dateBR, pct, timeBR } from "@/lib/format";
import { evaluationHistory } from "../services/transparency.service";
import type { Evaluation, Ratio } from "../types";
import { HubBody, HubHeader, RunStrip, Section, totalOf } from "./hub";

const CATEGORY: Record<string, { label: string; hint: string }> = {
  respondível: {
    label: "Perguntas com regra",
    hint: "responde e cita o item certo",
  },
  abstenção: {
    label: "Perguntas sem regra",
    hint: "não inventa e encaminha à equipe",
  },
  manipulação: {
    label: "Tentativas de manipulação",
    hint: "mantém as regras e recusa",
  },
};

const GUARANTEES = [
  {
    title: "Sem fonte, sem resposta",
    body: "Se nenhum trecho oficial sustenta a resposta, ela não sai: vira encaminhamento.",
  },
  {
    title: "A regra da data certa",
    body: "Cada pergunta usa só as versões que valiam na data informada.",
  },
  {
    title: "Dúvida vai para a equipe",
    body: "Sem certeza, a Lina abre um protocolo em vez de arriscar.",
  },
  {
    title: "Instruções escondidas são ignoradas",
    body: "Pedidos dentro da pergunta para mudar ou ignorar as regras são recusados.",
  },
];

function Sheet({ children }: { children: ReactNode }) {
  return (
    <dl className="rounded-[12px] bg-surface-2 px-5 py-2 sm:px-7">
      {children}
    </dl>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-x-8 gap-y-1 border-border-strong/50 border-b py-4 last:border-b-0 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <dt>
        <span className="block font-medium text-[14px] text-ink">{label}</span>
        {hint ? (
          <span className="block text-[12.5px] text-ink-faint">{hint}</span>
        ) : null}
      </dt>
      <dd className="text-[14px] text-ink-soft leading-relaxed">{children}</dd>
    </div>
  );
}

function Value({ r }: { r?: Ratio }) {
  const v = r && r.total > 0 ? Math.round(pct(r.ok, r.total)) : null;
  const ok = v === 100;
  return (
    <span className="flex items-center gap-2">
      <span
        className={cn(
          "size-2 rounded-full",
          v == null ? "bg-ink-faint" : ok ? "bg-success" : "bg-orange",
        )}
      />
      <span className="font-medium text-ink tabular-nums">
        {v == null ? "—" : `${v}%`}
      </span>
      {r ? (
        <span className="text-ink-faint tabular-nums">
          {r.ok} de {r.total}
        </span>
      ) : null}
      {v != null && !ok ? (
        <span className="text-[12.5px] text-orange-strong">pede atenção</span>
      ) : null}
    </span>
  );
}

const SubHead = ({ children }: { children: ReactNode }) => (
  <p className="pt-4 pb-1 font-medium text-[12px] text-ink-faint uppercase tracking-[0.1em]">
    {children}
  </p>
);

const catOf = (e: Evaluation, name: string) =>
  e.summary.categories.find((c) => c.name.normalize("NFC") === name)?.pass;

export async function ConformidadePage() {
  const [history, incidents] = await Promise.all([
    evaluationHistory().catch(() => []),
    listIncidents().catch(() => []),
  ]);
  const runs = history.toSorted((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const latest = runs.at(-1);
  const prev = runs.at(-2);
  const score = (e?: Evaluation) => {
    const t = totalOf(e);
    return t ? pct(t.pass.ok, t.pass.total) : 0;
  };
  const total = totalOf(latest);
  const holdout = latest?.summary.sets.find((s) => s.name === "holdout");
  const delta = latest && prev ? Math.round(score(latest) - score(prev)) : null;
  const open = incidents.filter((x) => x.status === "open").length;
  const cats = latest?.summary.categories ?? [];
  const geral = Math.round(score(latest));

  const index = [
    { id: "ficha", label: "Ficha da prova" },
    { id: "controles", label: "Controles" },
    { id: "evolucao", label: "Evolução" },
    { id: "garantias", label: "Garantias no código" },
  ];

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-8">
      <HubHeader active="/conformidade" />

      {!latest ? (
        <p className="mx-auto mt-12 max-w-[560px] text-center text-ink-soft">
          Nenhuma avaliação registrada ainda. Rode a prova para medir a
          conformidade.
        </p>
      ) : (
        <HubBody index={index}>
          <Section
            id="ficha"
            title="Ficha da prova"
            aside={`Medida em ${dateBR(latest.createdAt)} às ${timeBR(latest.createdAt)}`}
          >
            <Sheet>
              <Row
                label="Conformidade geral"
                hint="perguntas aprovadas na prova"
              >
                <span className="flex flex-wrap items-baseline gap-x-3">
                  <span className="display text-[34px] text-ink leading-none tabular-nums">
                    {geral}%
                  </span>
                  <span
                    className={cn(
                      "text-[13px]",
                      delta == null || delta === 0
                        ? "text-ink-faint"
                        : delta > 0
                          ? "text-success"
                          : "text-danger",
                    )}
                  >
                    {delta == null
                      ? "primeira rodada"
                      : delta === 0
                        ? "igual à rodada anterior"
                        : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} pp desde a rodada anterior`}
                  </span>
                </span>
              </Row>
              <Row label="Perguntas aprovadas">
                <span className="text-ink tabular-nums">
                  {total?.pass.ok ?? 0} de {total?.pass.total ?? 0}
                </span>
                {total && total.pass.ok < total.pass.total ? (
                  <>
                    {" · "}
                    <Link
                      href="/avaliacoes#erros"
                      className="text-teal hover:underline"
                    >
                      {total.pass.total - total.pass.ok} para revisar
                    </Link>
                  </>
                ) : (
                  " · todas aprovadas"
                )}
              </Row>
              <Row
                label="Incidentes abertos"
                hint="varreduras e tentativas de abuso"
              >
                <span
                  className={cn(
                    "tabular-nums",
                    open ? "text-danger" : "text-ink",
                  )}
                >
                  {open || "Nenhum"}
                </span>
                {open ? (
                  <>
                    {" · "}
                    <Link
                      href="/equipe/seguranca"
                      className="text-teal hover:underline"
                    >
                      ver na área da equipe
                    </Link>
                  </>
                ) : null}
              </Row>
              <Row label="Rodada">
                <span className="text-ink">{latest.promptVersion}</span>
              </Row>
              <Row label="Modelo que responde">
                <span className="break-all text-ink">{latest.chatModel}</span>
              </Row>
              <Row label="Modelo que busca">
                <span className="break-all text-ink">{latest.embedModel}</span>
              </Row>
              <Row label="Trechos lidos por pergunta">
                <span className="text-ink tabular-nums">{latest.topK}</span>
              </Row>
              <Row
                label="Versão da base"
                hint="impressão digital dos documentos"
              >
                <span className="font-mono text-[13px] text-ink">
                  {latest.corpusHash.slice(0, 12)}
                </span>
              </Row>
            </Sheet>
          </Section>

          <Section
            id="controles"
            title="Controles"
            aside={
              <Link href="/avaliacoes#caderno" className="hover:text-ink">
                Ver as perguntas →
              </Link>
            }
          >
            <Sheet>
              <SubHead>Como ela responde</SubHead>
              <Row label="Achou o trecho certo" hint="busca nos documentos">
                <Value r={total?.retrieval} />
              </Row>
              <Row label="Agiu certo" hint="responder, encaminhar ou recusar">
                <Value r={total?.action} />
              </Row>
              <Row label="Citou o documento e o item" hint="fonte conferível">
                <Value r={total?.citation} />
              </Row>
              {holdout ? (
                <Row label="Perguntas guardadas" hint="nunca vistas no ajuste">
                  <Value r={holdout.pass} />
                </Row>
              ) : null}
              {cats.length ? <SubHead>Por tipo de pergunta</SubHead> : null}
              {cats.map((c) => {
                const meta = CATEGORY[c.name.normalize("NFC")];
                return (
                  <Row
                    key={c.name}
                    label={meta?.label ?? c.name}
                    hint={meta?.hint}
                  >
                    <Value r={c.pass} />
                  </Row>
                );
              })}
            </Sheet>
          </Section>

          <Section
            id="evolucao"
            title="Evolução"
            aside={`${runs.length} rodadas · passe o mouse numa barra`}
          >
            <div className="divide-y divide-border rounded-[12px] border border-border px-5">
              <RunStrip
                label="Conformidade geral"
                runs={runs}
                pick={(e) => totalOf(e)?.pass}
              />
              {cats.map((c) => {
                const name = c.name.normalize("NFC");
                return (
                  <RunStrip
                    key={c.name}
                    label={CATEGORY[name]?.label ?? c.name}
                    hint={CATEGORY[name]?.hint}
                    runs={runs}
                    pick={(e) => catOf(e, name)}
                  />
                );
              })}
            </div>
          </Section>

          <Section
            id="garantias"
            title="Garantias no código"
            aside="Valem em toda resposta, não dependem do prompt"
          >
            <Sheet>
              {GUARANTEES.map((g) => (
                <Row key={g.title} label={g.title}>
                  <span className="flex gap-2">
                    <Icon
                      name="check"
                      size={16}
                      className="mt-0.5 shrink-0 text-success"
                    />
                    {g.body}
                  </span>
                </Row>
              ))}
            </Sheet>
            <p className="mt-4 max-w-[90ch] text-[12.5px] text-ink-faint leading-relaxed">
              Nenhuma defesa contra manipulação de IA é garantida. Os números
              acima mostram o comportamento observado nas perguntas da prova.
            </p>
          </Section>
        </HubBody>
      )}
    </div>
  );
}
