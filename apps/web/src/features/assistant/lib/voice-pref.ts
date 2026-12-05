"use client";

import { useSyncExternalStore } from "react";
import { VOICES } from "../types";

export const VOICE_OPTIONS = VOICES;

export type VoiceId = (typeof VOICES)[number]["id"];

const KEY = "lina:voz";
const EVENT = "lina:voz";

export function getVoice(): VoiceId {
  try {
    return localStorage.getItem(KEY) === "diego" ? "diego" : "isabela";
  } catch {
    return "isabela";
  }
}

export function setVoice(voice: VoiceId) {
  try {
    localStorage.setItem(KEY, voice);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(fn: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
}

export const useVoice = () =>
  useSyncExternalStore(subscribe, getVoice, () => "isabela" as VoiceId);
