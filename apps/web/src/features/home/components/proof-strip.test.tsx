import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProofStrip } from "./proof-strip";

describe("ProofStrip", () => {
  it("sem avaliação (API fora), a faixa some sem quebrar a página", () => {
    expect(renderToStaticMarkup(<ProofStrip evaluation={null} />)).toBe("");
  });
});
