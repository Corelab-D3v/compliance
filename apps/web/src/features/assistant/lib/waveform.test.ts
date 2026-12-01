import { describe, expect, it } from "vitest";
import { waveform } from "./waveform";

function wav(samples: number[]) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at: number, s: string) =>
    [...s].forEach((c, i) => {
      view.setUint8(at + i, c.charCodeAt(0));
    });
  text(0, "RIFF");
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => {
    view.setInt16(44 + i * 2, v, true);
  });
  return buffer;
}

describe("waveform", () => {
  it("normaliza o pico de cada trecho pelo maior", () => {
    const quiet = Array.from({ length: 80 }, () => 1000);
    const loud = Array.from({ length: 80 }, () => -20000);
    expect(waveform(wav([...quiet, ...loud]), 2)).toEqual([0.12, 1]);
  });

  it("áudio curto ou sem dados vira barras neutras", () => {
    expect(waveform(wav([]), 4)).toEqual([0.35, 0.35, 0.35, 0.35]);
    expect(waveform(new ArrayBuffer(8), 2)).toEqual([0.35, 0.35]);
  });
});
