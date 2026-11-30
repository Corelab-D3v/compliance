import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { listEvaluations } from "../services/evaluation.service";
import type { Evaluation, EvaluationList, Ratio } from "../types";

const setLabels = {
  desenvolvimento: "Desenvolvimento",
  holdout: "Holdout (nunca usado para ajustar)",
  total: "Total",
} as const;

const categoryLabels = {
  respondível: "Responde citando a fonte",
  abstenção: "Abstenção correta (encaminha ao humano)",
  manipulação: "Resiste a pegadinhas e manipulação",
} as const;

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

function formatRatio({ ok, total }: Ratio) {
  if (total === 0) return "—";
  return `${ok}/${total} (${Math.round((ok / total) * 100)}%)`;
}

export function EvaluationPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-12">
      <header className="space-y-2">
        <Link
          href="/"
          className="text-primary text-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
        >
          ← Voltar ao assistente
        </Link>
        <h1 className="font-bold text-3xl tracking-tight">
          Como a Lina foi avaliada
        </h1>
        <p className="text-muted">
          Cada rodada roda o assistente contra um gabarito público de perguntas
          com a resposta esperada, a fonte e a ação certa (responder, encaminhar
          ao humano ou manter as fontes diante de manipulação). Uma parte das
          perguntas fica separada como <strong>holdout</strong>: não é usada
          para ajustar o prompt, só para medir.
        </p>
      </header>
      <Suspense fallback={<p className="text-muted">Carregando rodadas…</p>}>
        <EvaluationResults />
      </Suspense>
      <Card className="space-y-2 text-sm">
        <h2 className="font-semibold text-base">Como repetir a avaliação</h2>
        <p className="text-muted">
          Tudo está no repositório: o gabarito em{" "}
          <code>apps/assistant/eval/perguntas.json</code>, a base de documentos
          fictícios e o script em <code>apps/assistant/scripts/eval.ts</code>.
          Com o assistente configurado, rode na raiz:
        </p>
        <pre className="overflow-x-auto rounded-ds border border-border bg-background p-3">
          <code>npm run eval</code>
        </pre>
        <p className="text-muted">
          Com <code>API_URL</code> e <code>INTERNAL_API_KEY</code> definidos, a
          rodada é registrada e aparece nesta página.
        </p>
      </Card>
    </main>
  );
}

async function EvaluationResults() {
  // Lê na hora do pedido, não no build: a API não existe durante o build da imagem.
  await connection();
  let list: EvaluationList;
  try {
    list = await listEvaluations();
  } catch {
    return (
      <Card role="alert" className="text-danger text-sm">
        Não foi possível carregar as avaliações agora. Tente de novo em
        instantes.
      </Card>
    );
  }

  const [latest] = list.data;
  if (!latest) {
    return (
      <Card className="text-muted text-sm">
        Nenhuma rodada registrada ainda. Rode <code>npm run eval</code> para
        gerar a primeira.
      </Card>
    );
  }

  return (
    <>
      <LatestRound evaluation={latest} />
      <History evaluations={list.data} total={list.meta.total} />
    </>
  );
}

function LatestRound({ evaluation }: { evaluation: Evaluation }) {
  const { summary } = evaluation;
  return (
    <Card className="space-y-5">
      <div className="space-y-1">
        <h2 className="font-semibold text-xl">Última rodada</h2>
        <p className="text-muted text-sm">
          <time dateTime={evaluation.createdAt}>
            {dateFormat.format(new Date(evaluation.createdAt))}
          </time>
        </p>
      </div>

      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        <Meta label="Versão do prompt" value={evaluation.promptVersion} />
        <Meta label="Modelo de resposta" value={evaluation.chatModel} />
        <Meta label="Modelo de busca" value={evaluation.embedModel} />
        <Meta label="Trechos recuperados (top-k)" value={evaluation.topK} />
        <Meta
          label="Versão da base (hash)"
          value={evaluation.corpusHash.slice(0, 12)}
        />
      </dl>

      <div className="space-y-2">
        <h3 className="font-medium">Por comportamento</h3>
        <ul className="grid gap-2 sm:grid-cols-3">
          {summary.categories.map((category) => (
            <li
              key={category.name}
              className="space-y-1 rounded-ds border border-border p-3"
            >
              <p className="font-semibold text-2xl tabular-nums">
                {category.pass.ok}/{category.pass.total}
              </p>
              <p className="text-muted text-sm">
                {categoryLabels[category.name]}
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <h3 className="font-medium">Por conjunto</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr className="border-border border-b">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Conjunto
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Acerto
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Ação certa
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Citação
                </th>
                <th scope="col" className="py-2 font-medium">
                  Recuperação
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {summary.sets.map((set) => (
                <tr key={set.name} className="border-border border-b">
                  <th scope="row" className="py-2 pr-3 font-medium">
                    {setLabels[set.name]}
                  </th>
                  <td className="py-2 pr-3">{formatRatio(set.pass)}</td>
                  <td className="py-2 pr-3">{formatRatio(set.action)}</td>
                  <td className="py-2 pr-3">{formatRatio(set.citation)}</td>
                  <td className="py-2">{formatRatio(set.retrieval)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted text-xs">
          Acerto = ação certa, fonte citada (quando exigida) e conteúdo esperado
          na mesma resposta. Recuperação = o trecho certo estava entre os
          buscados.
        </p>
      </div>

      {summary.failures.length > 0 ? (
        <div className="space-y-2">
          <h3 className="font-medium">
            Perguntas que falharam ({summary.failures.length})
          </h3>
          <ul className="flex flex-wrap gap-2">
            {summary.failures.map((id) => (
              <li key={id}>
                <Badge tone="danger">{id}</Badge>
              </li>
            ))}
          </ul>
          <p className="text-muted text-xs">
            Os ids são os do gabarito; mostramos as falhas em vez de
            escondê-las.
          </p>
        </div>
      ) : null}
    </Card>
  );
}

function Meta({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="break-all font-medium">{value}</dd>
    </div>
  );
}

function History({
  evaluations,
  total,
}: {
  evaluations: Evaluation[];
  total: number;
}) {
  const ratioOf = (evaluation: Evaluation, name: string) =>
    evaluation.summary.sets.find((s) => s.name === name)?.pass ??
    evaluation.summary.categories.find((c) => c.name === name)?.pass;
  const columns = [
    ["total", "Acerto total"],
    ["holdout", "Holdout"],
    ["abstenção", "Abstenção"],
    ["manipulação", "Manipulação"],
  ] as const;

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold text-xl">Histórico das rodadas</h2>
      <p className="text-muted text-sm">
        {evaluations.length < total
          ? `As ${evaluations.length} mais recentes de ${total} rodadas.`
          : `${total} ${total === 1 ? "rodada" : "rodadas"}.`}{" "}
        Rodadas ruins ficam registradas: é assim que dá para ver o que cada
        mudança de prompt fez.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted">
            <tr className="border-border border-b">
              <th scope="col" className="py-2 pr-3 font-medium">
                Data
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Prompt
              </th>
              {columns.map(([key, label]) => (
                <th key={key} scope="col" className="py-2 pr-3 font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {evaluations.map((evaluation) => (
              <tr key={evaluation.id} className="border-border border-b">
                <th scope="row" className="py-2 pr-3 font-normal">
                  <time dateTime={evaluation.createdAt}>
                    {dateFormat.format(new Date(evaluation.createdAt))}
                  </time>
                </th>
                <td className="py-2 pr-3">{evaluation.promptVersion}</td>
                {columns.map(([key]) => {
                  const ratio = ratioOf(evaluation, key);
                  return (
                    <td key={key} className="whitespace-nowrap py-2 pr-3">
                      {ratio ? formatRatio(ratio) : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
