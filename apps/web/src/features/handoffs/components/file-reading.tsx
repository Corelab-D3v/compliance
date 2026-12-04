import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import {
  type CheckState,
  isSuspicious,
  money,
  suggestedCheck,
} from "../lib/suggested-check";
import type { ExtractedData, Extraction } from "../types";

const TYPE_LABEL: Record<ExtractedData["tipoDocumento"], string> = {
  ficha_cadastral: "Ficha cadastral",
  comprovante_endereco: "Comprovante de endereço",
  declaracao_origem: "Declaração de origem dos recursos",
  comprovante_renda: "Comprovante de renda",
  declaracao_financeira: "Declaração financeira",
  outro: "Outro documento",
};

const STATUS_NOTE: Record<Exclude<Extraction["status"], "lido">, string> = {
  pendente: "Ainda não lido. Abra o arquivo para conferir.",
  ilegivel: "A Lina não conseguiu ler este arquivo.",
  indisponivel: "Leitura indisponível. Abra o arquivo para conferir.",
};

function Note({
  tone,
  children,
}: {
  tone: "faint" | "attention";
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-start gap-1.5 text-[12.5px]",
        tone === "attention" ? "text-orange-strong" : "text-ink-soft",
      )}
    >
      <Icon
        name={tone === "attention" ? "alert" : "info"}
        size={14}
        className="mt-px shrink-0"
      />
      <span>{children}</span>
    </p>
  );
}

/** O que a Lina leu de um arquivo, abaixo dele na lista. Sem leitura (anexo da equipe), nada. */
export function ReadingSummary({
  extraction,
}: {
  extraction?: Extraction | null;
}) {
  if (!extraction) return null;
  if (isSuspicious(extraction))
    return (
      <Note tone="attention">
        Texto com cara de instrução dentro do arquivo. A Lina ignorou o
        conteúdo; confira com atenção.
      </Note>
    );
  if (extraction.status !== "lido" || !extraction.data)
    return (
      <Note tone="faint">
        {
          STATUS_NOTE[
            extraction.status === "lido" ? "indisponivel" : extraction.status
          ]
        }
      </Note>
    );
  const { tipoDocumento, campos, alertas, resumo } = extraction.data;
  const fields: [string, string][] = [
    ["Resumo", tipoDocumento === "outro" ? resumo : null],
    ["Nome", campos.nome],
    ["Documento", campos.documentoIdentificador],
    ["Endereço", campos.endereco],
    [
      "PEP",
      campos.pep == null
        ? null
        : campos.pep
          ? "Declarou que é"
          : "Declarou que não é",
    ],
    [
      "Valores",
      campos.valores?.map((v) => `${v.descricao}: ${money(v)}`).join("; "),
    ],
    [
      "Sem comprovação",
      campos.parcelasSemEvidencia
        ?.map((v) => `${v.descricao}: ${money(v)}`)
        .join("; "),
    ],
    ["Datas", campos.datas?.map((d) => `${d.descricao}: ${d.data}`).join("; ")],
  ].filter((f): f is [string, string] => Boolean(f[1]));
  return (
    <div className="space-y-1.5">
      <p className="text-[12.5px] text-ink-soft">
        Lido como{" "}
        <span className="fade-up inline-block font-medium text-ink">
          {TYPE_LABEL[tipoDocumento]}
        </span>
      </p>
      {fields.length ? (
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
          {fields.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-faint">{k}</dt>
              <dd className="break-words text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {alertas.includes("dados_incompletos") ? (
        <Note tone="attention">
          Partes do arquivo estão cortadas ou ilegíveis.
        </Note>
      ) : null}
      {alertas.includes("possivel_adulteracao") ? (
        <Note tone="attention">Sinais visíveis de edição no arquivo.</Note>
      ) : null}
      {alertas.includes("valores_truncados") ? (
        <Note tone="attention">
          O arquivo tem mais valores do que a leitura guarda: confira o resto no
          próprio arquivo.
        </Note>
      ) : null}
    </div>
  );
}

const STATE: Record<
  CheckState,
  { icon: "checkCircle" | "alert" | "minus"; className: string }
> = {
  ok: { icon: "checkCircle", className: "text-success" },
  atencao: { icon: "alert", className: "text-orange" },
  sem_dado: { icon: "minus", className: "text-ink-faint" },
};

/** Quadro "conferência sugerida" contra a KYC: sugestão da Lina, nunca decisão. */
export function SuggestedCheck({
  files,
}: {
  files: { filename: string; extraction?: Extraction | null }[];
}) {
  const { rows, unread, suspicious } = suggestedCheck(files);
  return (
    <div>
      <ul aria-label="Conferência sugerida" className="-my-2">
        {rows.map((r) => (
          <li
            key={r.key}
            className="flex gap-2.5 border-border border-b py-2 last:border-b-0"
          >
            <Icon
              name={STATE[r.state].icon}
              size={16}
              className={cn("mt-0.5 shrink-0", STATE[r.state].className)}
            />
            <div className="min-w-0 text-[13px]">
              <p className="text-ink-soft">{r.label}</p>
              <p className="font-medium text-ink">{r.answer}</p>
              {r.detail ? (
                <p className="mt-0.5 whitespace-pre-line break-words text-[12px] text-ink-faint">
                  {r.detail}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {unread.length || suspicious.length ? (
        <div className="mt-3 space-y-1.5 border-border border-t pt-3">
          {suspicious.length ? (
            <Note tone="attention">
              Fora do quadro por instrução suspeita: {suspicious.join(", ")}.
            </Note>
          ) : null}
          {unread.length ? (
            <Note tone="faint">
              Fora do quadro por não terem sido lidos: {unread.join(", ")}.
            </Note>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
