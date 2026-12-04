"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSpeech, stopListening } from "../components/listen-button";
import type { Turn } from "../types";

export type VoicePhase =
  | "off"
  | "listening"
  | "thinking"
  | "speaking"
  | "paused"
  | "unsupported"
  | "denied";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};

type RecognitionCtor = new () => Recognition;

const recognitionCtor = (): RecognitionCtor | undefined => {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const rms = (a: AnalyserNode, buf: Uint8Array<ArrayBuffer>) => {
  a.getByteTimeDomainData(buf);
  let s = 0;
  for (const v of buf) s += ((v - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(s / buf.length) * 4.5);
};

export function useVoiceMode({
  turns,
  ask,
}: {
  turns: Turn[];
  ask: (q: string) => boolean;
}) {
  const [phase, setPhase] = useState<VoicePhase>("off");
  const [heard, setHeard] = useState("");
  const [turnId, setTurnId] = useState<string>();
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const before = useRef<"listening" | "speaking">("listening");
  const level = useRef(0);
  const rec = useRef<Recognition | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const micAnalyser = useRef<AnalyserNode | null>(null);
  const outAnalyser = useRef<AnalyserNode | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioUrl = useRef<string | null>(null);
  const waitFrom = useRef(-1);
  const played = useRef<string | null>(null);
  const frame = useRef(0);
  const askRef = useRef(ask);
  askRef.current = ask;
  const tickRef = useRef(0);

  const dropAudio = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    outAnalyser.current = null;
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current = null;
  }, []);

  const listen = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return setPhase("unsupported");
    rec.current?.abort();
    const r = new Ctor();
    r.lang = document.documentElement.dataset.lang === "en" ? "en-US" : "pt-BR";
    r.interimResults = true;
    r.continuous = false;
    let text = "";
    let failed = false;
    r.onresult = (e) => {
      text = Array.from(e.results, (x) => x[0].transcript).join("");
      setHeard(text);
    };
    r.onerror = (e) => {
      failed = e.error !== "no-speech" && e.error !== "aborted";
      if (e.error === "not-allowed") setPhase("denied");
      else if (failed) setPhase("unsupported");
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      if (failed || phaseRef.current !== "listening") return;
      const q = text.trim();
      if (q.length >= 2) {
        waitFrom.current = -1;
        if (askRef.current(q)) {
          setPhase("thinking");
          return;
        }
      }
      listen();
    };
    rec.current = r;
    setHeard("");
    setProblem(null);
    setPhase("listening");
    try {
      r.start();
    } catch {
      setPhase("unsupported");
    }
  }, []);

  useEffect(() => {
    if (phase === "thinking" && waitFrom.current < 0 && turns.length)
      waitFrom.current = turns.length - 1;
  }, [phase, turns.length]);

  const speak = useCallback(
    async (t: Turn) => {
      const a = t.answer;
      setTurnId(t.id);
      setProgress(0);
      tickRef.current = 0;
      if (!a?.interactionId) {
        setProgress(1);
        window.setTimeout(() => {
          if (phaseRef.current === "speaking") listen();
        }, 4000);
        setPhase("speaking");
        return;
      }
      setPhase("speaking");
      try {
        const buffer = await fetchSpeech(a.interactionId);
        if (phaseRef.current !== "speaking") return;
        dropAudio();
        audioUrl.current = URL.createObjectURL(
          new Blob([buffer], { type: "audio/wav" }),
        );
        const el = new Audio(audioUrl.current);
        audio.current = el;
        const c = ctx.current;
        if (c) {
          const an = c.createAnalyser();
          an.fftSize = 1024;
          const src = c.createMediaElementSource(el);
          src.connect(an);
          an.connect(c.destination);
          outAnalyser.current = an;
        }
        el.onended = () => {
          setProgress(1);
          if (phaseRef.current === "speaking") listen();
        };
        await el.play();
      } catch (e) {
        setProblem(
          e instanceof Error ? e.message : "Não consegui tocar a voz agora.",
        );
        setProgress(1);
        window.setTimeout(() => {
          if (phaseRef.current === "speaking") listen();
        }, 3000);
      }
    },
    [dropAudio, listen],
  );

  useEffect(() => {
    if (phase !== "thinking" || waitFrom.current < 0) return;
    const t = turns[waitFrom.current];
    if (!t || t.status === "pending" || played.current === t.id) return;
    played.current = t.id;
    if (t.status === "error") {
      setTurnId(t.id);
      setProblem(t.error ?? "Não consegui responder agora.");
      window.setTimeout(() => {
        if (phaseRef.current === "thinking") listen();
      }, 3000);
      return;
    }
    speak(t);
  }, [phase, turns, speak, listen]);

  useEffect(() => {
    if (phase === "off") return;
    const buf = new Uint8Array(1024);
    const tick = () => {
      const p = phaseRef.current;
      const out = outAnalyser.current;
      const mic = micAnalyser.current;
      if (p === "speaking" && out) level.current = rms(out, buf);
      else if (p === "listening" && mic) level.current = rms(mic, buf);
      else if (p === "thinking")
        level.current = 0.1 + 0.06 * Math.sin(performance.now() / 260);
      else level.current *= 0.9;
      const el = audio.current;
      if (p === "speaking" && el?.duration) {
        const at = el.currentTime / el.duration;
        const n = Math.round(at * 1000);
        if (n !== tickRef.current) {
          tickRef.current = n;
          setProgress(at);
        }
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [phase]);

  const start = useCallback(async () => {
    stopListening();
    played.current = null;
    setTurnId(undefined);
    if (!recognitionCtor()) return setPhase("unsupported");
    try {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      ctx.current = new AC();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      micStream.current = stream;
      const an = ctx.current.createAnalyser();
      an.fftSize = 1024;
      ctx.current.createMediaStreamSource(stream).connect(an);
      micAnalyser.current = an;
    } catch {
      return setPhase("denied");
    }
    listen();
  }, [listen]);

  const stop = useCallback(() => {
    const r = rec.current;
    rec.current = null;
    r?.abort();
    dropAudio();
    for (const t of micStream.current?.getTracks() ?? []) t.stop();
    micStream.current = null;
    micAnalyser.current = null;
    ctx.current?.close();
    ctx.current = null;
    setPhase("off");
    setHeard("");
    setProblem(null);
  }, [dropAudio]);

  const pause = useCallback(() => {
    const p = phaseRef.current;
    if (p === "paused") {
      if (before.current === "speaking" && audio.current) {
        setPhase("speaking");
        audio.current.play().catch(() => listen());
      } else listen();
      return;
    }
    if (p === "speaking") {
      before.current = "speaking";
      audio.current?.pause();
    } else {
      before.current = "listening";
      const r = rec.current;
      rec.current = null;
      r?.abort();
    }
    setPhase("paused");
  }, [listen]);

  const interrupt = useCallback(() => {
    dropAudio();
    setProgress(1);
    listen();
  }, [dropAudio, listen]);

  useEffect(() => stop, [stop]);

  return {
    phase,
    heard,
    turnId,
    progress,
    problem,
    level,
    start,
    stop,
    pause,
    interrupt,
  };
}
