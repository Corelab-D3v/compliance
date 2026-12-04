import { describe, expect, it } from "vitest";
import {
  cleanQuestion,
  fold,
  highlight,
  maskIp,
  maskIpsIn,
  rank,
  score,
  snippet,
  terms,
  topHits,
} from "./match";
import { searchPages } from "./pages";
import { moveActive, resultsMessage } from "./palette";

describe("fold e terms", () => {
  it("tira acento e caixa", () => {
    expect(fold("AÇÃO Média")).toBe("acao media");
    expect(terms("  Taxa   de ADMINISTRAÇÃO ")).toEqual([
      "taxa",
      "de",
      "administracao",
    ]);
  });
});

describe("highlight", () => {
  it("destaca os caracteres originais, com acento, quando a busca vem sem", () => {
    expect(highlight("Qual a ação?", "acao")).toEqual([
      { text: "Qual a ", hit: false },
      { text: "ação", hit: true },
      { text: "?", hit: false },
    ]);
  });

  it("destaca vários termos e junta os que se encostam", () => {
    const segs = highlight("Taxa de Administração", "taxa admin");
    expect(segs.filter((s) => s.hit).map((s) => s.text)).toEqual([
      "Taxa",
      "Admin",
    ]);
    expect(highlight("aaa", "aa")).toEqual([{ text: "aaa", hit: true }]);
  });

  it("palavras curtas só acendem quando são tudo o que se buscou", () => {
    const hits = (q: string) =>
      highlight("Tabela de taxas", q)
        .filter((s) => s.hit)
        .map((s) => s.text);
    expect(hits("taxa de administracao")).toEqual(["taxa"]);
    expect(hits("de")).toEqual(["de"]);
  });

  it("sem termo, devolve o texto inteiro sem destaque", () => {
    expect(highlight("Regulamento", "")).toEqual([
      { text: "Regulamento", hit: false },
    ]);
  });
});

describe("score", () => {
  const ts = terms("resgate");
  it("todos os termos precisam aparecer em algum campo", () => {
    expect(score(terms("resgate prazo"), "Prazo de resgate")).toBe(1);
    expect(score(terms("resgate taxa"), "Prazo de resgate")).toBe(-1);
    expect(
      score(terms("resgate pendente"), "Prazo de resgate", "Pendente"),
    ).toBe(1);
  });
  it("começo do título > começo de palavra > meio de palavra", () => {
    expect(score(ts, "Resgate antecipado")).toBe(0);
    expect(score(ts, "Prazo de resgate")).toBe(1);
    expect(score(ts, "Pré-resgate")).toBe(1);
    expect(score(terms("gate"), "Prazo de resgate")).toBe(2);
    expect(score(ts, "Outro assunto", "fala de resgate")).toBe(2);
  });
  it("busca vazia não encontra nada", () => {
    expect(score([], "Qualquer")).toBe(-1);
  });
});

describe("rank e topHits (agrupamento)", () => {
  const items = [
    { id: "a", s: 2 },
    { id: "b", s: -1 },
    { id: "c", s: 0 },
    { id: "d", s: 2 },
    { id: "e", s: 0 },
  ];

  it("ordena pela nota, mantém a ordem de chegada no empate e conta o total", () => {
    const { hits, total } = rank(items, (x) => x.s, 3);
    expect(hits.map((x) => x.id)).toEqual(["c", "e", "a"]);
    expect(total).toBe(4);
  });

  it("camadas na ordem dada, no máximo `max` no total", () => {
    const docs = [{ id: "doc", s: 1 }];
    const { hits, total } = topHits([docs, items], 3);
    expect(hits.map((x) => x.id)).toEqual(["doc", "c", "e"]);
    expect(total).toBe(5);
  });
});

describe("maskIp", () => {
  it("IPv4 perde o último octeto, como a API já mostra", () => {
    expect(maskIp("203.0.113.42")).toBe("203.0.113.x");
    expect(maskIp("138.94.54.x")).toBe("138.94.54.x");
  });
  it("IPv6 fica só com os dois primeiros grupos", () => {
    expect(maskIp("2001:db8:85a3::8a2e:370:7334")).toBe("2001:db8:…");
    expect(maskIp("::1")).toBe("IP oculto");
  });
  it("o resto não sai", () => {
    expect(maskIp("desconhecido")).toBe("IP oculto");
  });
  it("mascara IPs completos dentro de um texto", () => {
    expect(maskIpsIn("IP 203.0.113.42 fez 5 tentativas; 10.0.0.x também")).toBe(
      "IP 203.0.113.x fez 5 tentativas; 10.0.0.x também",
    );
  });
});

describe("snippet", () => {
  it("corta em volta do termo e marca as pontas", () => {
    const text = `${"a ".repeat(100)}prazo de resgate${" b".repeat(100)}`;
    const s = snippet(text, terms("resgate"), 30);
    expect(s).toContain("resgate");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
  });
  it("texto curto volta inteiro", () => {
    expect(snippet("Curto  e\nsimples", terms("x"))).toBe("Curto e simples");
  });
});

describe("cleanQuestion", () => {
  it("tira o número de controle do fim", () => {
    expect(cleanQuestion("Qual a taxa? (1733412345678)")).toBe("Qual a taxa?");
    expect(cleanQuestion("Item (12)")).toBe("Item (12)");
  });
});

describe("searchPages", () => {
  it("acha página por título, seção e palavra da equipe, sem acento", () => {
    expect(searchPages("seguranca")[0]?.href).toBe("/equipe/seguranca");
    expect(searchPages("incidentes").map((p) => p.href)).toContain(
      "/equipe/seguranca",
    );
    expect(searchPages("regras")[0]?.href).toBe("/equipe/seguranca#regras");
    expect(searchPages("zzz")).toEqual([]);
  });
});

describe("teclado da paleta", () => {
  it("↓ e ↑ dão a volta nas pontas", () => {
    expect(moveActive(0, 1, 3)).toBe(1);
    expect(moveActive(2, 1, 3)).toBe(0);
    expect(moveActive(0, -1, 3)).toBe(2);
  });
  it("sem opção ativa, ↓ vai para a primeira e ↑ para a última", () => {
    expect(moveActive(-1, 1, 3)).toBe(0);
    expect(moveActive(-1, -1, 3)).toBe(2);
  });
  it("lista vazia não tem opção ativa", () => {
    expect(moveActive(0, 1, 0)).toBe(-1);
  });
  it("anuncia o número de resultados", () => {
    expect(resultsMessage(0, false)).toBe("Nenhum resultado.");
    expect(resultsMessage(1, false)).toBe("1 resultado.");
    expect(resultsMessage(5, false)).toBe("5 resultados.");
    expect(resultsMessage(5, true)).toBe("Buscando…");
  });
});
