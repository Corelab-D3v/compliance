import { HubHeader } from "@/features/transparency/components/hub";
import { ApiError } from "@/lib/api-client";
import { getPlacedGraph } from "../services/insights.service";
import { GraphExplorer } from "./graph-explorer";

const LINKS = [
  {
    t: "Trata do assunto",
    d: "Cada item é ligado aos assuntos que aparecem no título e no texto, como resgate, taxa ou cadastro. É por aí que uma pergunta sobre resgate chega nos itens certos de documentos diferentes.",
  },
  {
    t: "Cita outro item",
    d: "Quando o texto diz “observado o item 7.2 do regulamento”, nasce uma ligação. O item citado ganha força na busca.",
  },
  {
    t: "Altera a versão anterior",
    d: "Item de mesmo número que mudou de uma versão para a outra. A busca só fica com o que vale na data da pergunta.",
  },
  {
    t: "Prevalece sobre",
    d: "Regra escrita no regulamento: se ele e a FAQ discordarem, vale o regulamento.",
  },
];

export async function BuscaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const date =
    typeof sp.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.data)
      ? sp.data
      : undefined;
  const day =
    date ??
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
      new Date(),
    );
  const placed = await getPlacedGraph(day).catch((e) => {
    if (e instanceof ApiError && e.status === 503) return null;
    throw e;
  });
  const counts = placed
    ? {
        items: placed.nodes.filter((n) => n.tipo === "item").length,
        concepts: placed.nodes.filter((n) => n.tipo === "conceito").length,
        links: placed.edges.length,
      }
    : null;

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-8">
      <HubHeader
        active="/busca"
        title="Como a Lina busca"
        lead="Antes de responder, ela procura os trechos certos nos documentos oficiais por dois caminhos: as ligações entre os itens e a semelhança do texto. Pergunte algo e veja o que ela juntou."
      />

      {!placed || !counts ? (
        <p className="mx-auto mt-12 max-w-[560px] text-center text-ink-soft">
          A base ainda está sendo indexada. Volte em alguns minutos.
        </p>
      ) : (
        <>
          <section
            aria-labelledby="mapa-t"
            className="mt-12 border-border border-t pt-10"
          >
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="mapa-t" className="font-semibold text-[20px] text-ink">
                O mapa da base oficial
              </h2>
              <p className="text-[13px] text-ink-faint tabular-nums">
                {placed.docs.length} documentos · {counts.items} itens ·{" "}
                {counts.concepts} assuntos · {counts.links} ligações
              </p>
            </div>
            <GraphExplorer key={placed.date} graph={placed} />
          </section>

          <section aria-labelledby="ligacoes-t" className="mt-16">
            <h2 id="ligacoes-t" className="font-semibold text-[20px] text-ink">
              De onde vêm as ligações
            </h2>
            <p className="mt-1 max-w-[70ch] text-[14.5px] text-ink-soft leading-relaxed">
              O grafo é montado a partir do próprio texto dos documentos, sem
              inteligência artificial: as mesmas regras sempre geram o mesmo
              grafo. Ele só aponta quais itens olhar; o que a Lina lê e cita vem
              sempre do texto oficial.
            </p>
            <ol className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {LINKS.map((l, i) => (
                <li key={l.t} className="border-border border-t pt-3">
                  <span className="block text-[12px] text-ink-faint tabular-nums">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <p className="mt-1 font-medium text-[14.5px] text-ink">
                    {l.t}
                  </p>
                  <p className="mt-1 text-[13.5px] text-ink-soft leading-relaxed">
                    {l.d}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}
