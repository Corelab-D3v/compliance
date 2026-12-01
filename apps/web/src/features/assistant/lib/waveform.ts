export function waveform(buffer: ArrayBuffer, bars: number): number[] {
  const view = new DataView(buffer);
  let offset = 12;
  let start = -1;
  let size = 0;
  while (offset + 8 <= view.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
    const len = view.getUint32(offset + 4, true);
    if (id === "data") {
      start = offset + 8;
      size = Math.min(len, view.byteLength - start);
      break;
    }
    offset += 8 + len + (len % 2);
  }
  const samples = start < 0 ? 0 : Math.floor(size / 2);
  if (samples < bars) return Array.from({ length: bars }, () => 0.35);

  const step = Math.floor(samples / bars);
  const peaks = Array.from({ length: bars }, (_, b) => {
    let peak = 0;
    for (let i = b * step; i < (b + 1) * step; i += 8) {
      const v = Math.abs(view.getInt16(start + i * 2, true));
      if (v > peak) peak = v;
    }
    return peak;
  });
  const max = Math.max(...peaks, 1);
  return peaks.map((p) => Math.max(0.12, p / max));
}
