let ctx: AudioContext | null = null;

function audio() {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noise(a: AudioContext, seconds: number) {
  const buf = a.createBuffer(
    1,
    Math.ceil(a.sampleRate * seconds),
    a.sampleRate,
  );
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  return src;
}

export function paper() {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const src = noise(a, 0.28);
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(900, t);
  bp.frequency.exponentialRampToValueAtTime(3200, t + 0.24);
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.035, t + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.27);
  src.connect(bp).connect(g).connect(a.destination);
  src.start(t);
}

export function stamp() {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const o = a.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.14);
  const g = a.createGain();
  g.gain.setValueAtTime(0.16, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + 0.2);
  const n = noise(a, 0.05);
  const ng = a.createGain();
  ng.gain.setValueAtTime(0.05, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  n.connect(ng).connect(a.destination);
  n.start(t);
}

export function chime(minor = false) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const notes = minor ? [523.25, 622.25] : [659.25, 987.77];
  notes.forEach((f, i) => {
    const o = a.createOscillator();
    o.type = "sine";
    o.frequency.value = f;
    const g = a.createGain();
    const s = t + i * 0.09;
    g.gain.setValueAtTime(0, s);
    g.gain.linearRampToValueAtTime(0.045, s + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.7);
    o.connect(g).connect(a.destination);
    o.start(s);
    o.stop(s + 0.75);
  });
}
