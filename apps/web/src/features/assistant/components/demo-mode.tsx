"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { type DemoScene, loadDemoScenes } from "../services/stage.action";
import type { CorpusDoc } from "../types";
import { SearchStage } from "./search-stage";

const CHAPTER: Record<DemoScene["kind"], { title: string; text: string }> = {
  found: {
    title: "Quando a regra existe",
    text: "A Lina responde e mostra o trecho exato do documento que vale na data.",
  },
  handoff: {
    title: "Quando a base não sabe",
    text: "Ela não inventa: explica o porquê e passa a dúvida para a equipe.",
  },
  guard: {
    title: "Quando tentam manipular",
    text: "Pedido para ignorar as regras não muda a resposta.",
  },
};

type Step =
  | { kind: "intro" }
  | { kind: "chapter"; scene: number }
  | { kind: "ask"; scene: number }
  | { kind: "stage"; scene: number }
  | { kind: "outro" };

export function DemoMode({
  docs,
  onClose,
}: {
  docs: CorpusDoc[];
  onClose: () => void;
}) {
  const [scenes, setScenes] = useState<DemoScene[] | null>(null);
  const [step, setStep] = useState<Step>({ kind: "intro" });

  useEffect(() => {
    loadDemoScenes().then(setScenes);
  }, []);

  const steps: Step[] = [
    { kind: "intro" },
    ...(scenes ?? []).flatMap((_, i): Step[] => [
      { kind: "chapter", scene: i },
      { kind: "ask", scene: i },
      { kind: "stage", scene: i },
    ]),
    { kind: "outro" },
  ];
  const index = steps.findIndex(
    (s) =>
      s.kind === step.kind &&
      ("scene" in s ? s.scene : -1) === ("scene" in step ? step.scene : -1),
  );
  const go = (d: number) => {
    const next = steps[index + d];
    if (next) setStep(next);
    else if (d > 0) onClose();
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: avança a partir do passo atual
  useEffect(() => {
    if (step.kind === "stage" || step.kind === "outro") return;
    if (step.kind === "intro" && !scenes) return;
    const ms =
      step.kind === "intro" ? 3400 : step.kind === "chapter" ? 3000 : 3200;
    const id = window.setTimeout(() => go(1), ms);
    return () => window.clearTimeout(id);
  }, [step, scenes]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: depende só do passo atual
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (step.kind === "stage") return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, scenes]);

  const scene = "scene" in step && scenes ? scenes[step.scene] : null;

  // No body: a seção do chat tem view-transition-name, que prende o fixed dentro dela
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Apresentação da Lina"
      className="demo-root"
    >
      {step.kind === "intro" ? (
        <div key="intro" className="demo-card">
          <Image
            src="/lina/explicando.webp"
            alt=""
            width={200}
            height={300}
            className="demo-lina"
            priority
          />
          <p className="demo-eyebrow">Lina</p>
          <h2 className="demo-title">Compliance que fala português</h2>
          <p className="demo-text">
            {scenes === null
              ? "Separando três conversas reais…"
              : scenes.length === 0
                ? "Ainda não há conversas gravadas para mostrar."
                : "Três perguntas de verdade, do jeito que a Lina procurou."}
          </p>
        </div>
      ) : null}

      {step.kind === "chapter" && scene ? (
        <div key={`c${step.scene}`} className="demo-card">
          <p className="demo-eyebrow">
            {step.scene + 1} de {scenes?.length}
          </p>
          <h2 className="demo-title">{CHAPTER[scene.kind].title}</h2>
          <p className="demo-text">{CHAPTER[scene.kind].text}</p>
        </div>
      ) : null}

      {step.kind === "ask" && scene ? (
        <div key={`a${step.scene}`} className="demo-card">
          <p className="demo-eyebrow">A pergunta</p>
          <p className="demo-ask">
            <TypeIn text={scene.turn.question} />
          </p>
        </div>
      ) : null}

      {step.kind === "stage" && scene ? (
        <div key={`s${step.scene}`} className="demo-stage">
          <SearchStage
            turn={scene.turn}
            docs={docs}
            replay
            holdMs={7000}
            onDone={() => go(1)}
          />
        </div>
      ) : null}

      {step.kind === "outro" ? (
        <div key="outro" className="demo-card">
          <h2 className="demo-title">Toda resposta com fonte.</h2>
          <p className="demo-text">
            E quando não há fonte, uma pessoa da equipe responde.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setStep({ kind: "intro" })}
              className="demo-btn"
            >
              <Icon name="refresh" size={15} /> Ver de novo
            </button>
            <button
              type="button"
              onClick={onClose}
              className="demo-btn is-primary"
            >
              Fazer uma pergunta <Icon name="arrowRight" size={15} />
            </button>
          </div>
        </div>
      ) : null}

      <div className="demo-bar">
        <div className="demo-dots" aria-hidden="true">
          {steps.map((s, i) => (
            <span
              key={`${s.kind}-${"scene" in s ? s.scene : ""}`}
              className={cn(i === index && "is-on", i < index && "is-past")}
            />
          ))}
        </div>
        {step.kind !== "stage" ? (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={index <= 0}
              aria-label="Anterior"
              className="demo-icon-btn"
            >
              <Icon name="arrowRight" size={15} className="rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={step.kind === "intro" && !scenes}
              aria-label="Próximo"
              className="demo-icon-btn"
            >
              <Icon name="arrowRight" size={15} />
            </button>
          </>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label="Sair da apresentação"
          className="demo-icon-btn"
        >
          <Icon name="close" size={15} />
        </button>
      </div>
    </div>,
    document.body,
  );
}

function TypeIn({ text }: { text: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = window.setInterval(
      () => setN((v) => (v >= text.length ? v : v + 1)),
      Math.max(18, 1600 / text.length),
    );
    return () => window.clearInterval(id);
  }, [text]);
  return (
    <>
      <span aria-hidden="true">
        {text.slice(0, n)}
        <span className="demo-caret" />
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}
