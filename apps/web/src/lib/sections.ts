export type Section = { heading: string; text: string };

export type Change = {
  heading: string;
  before: string;
  after: string;
};

export function parseSections(md: string): Section[] {
  const out: Section[] = [];
  let cur: Section | null = null;
  for (const line of md.split("\n")) {
    const h = line.match(/^##\s+(.+)$/);
    if (h) {
      cur = { heading: h[1].trim(), text: "" };
      out.push(cur);
    } else if (cur && line.trim()) {
      cur.text = `${cur.text} ${line.trim()}`.trim();
    }
  }
  return out;
}

export function changedSections(before: Section[], after: Section[]) {
  const old = new Map(before.map((s) => [s.heading, s.text]));
  return after
    .filter((s) => old.has(s.heading) && old.get(s.heading) !== s.text)
    .map((s) => ({
      heading: s.heading,
      before: old.get(s.heading) ?? "",
      after: s.text,
    }));
}

export type Segment = { text: string; type: "same" | "add" | "del" };

export function diffWords(before: string, after: string): Segment[] {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const lcs = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);

  const out: Segment[] = [];
  const push = (text: string, type: Segment["type"]) => {
    const last = out.at(-1);
    if (last?.type === type) last.text += ` ${text}`;
    else out.push({ text, type });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push(a[i], "same");
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) push(a[i++], "del");
    else push(b[j++], "add");
  }
  while (i < a.length) push(a[i++], "del");
  while (j < b.length) push(b[j++], "add");
  return out;
}

export const firstSentence = (text: string) =>
  text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? text;
