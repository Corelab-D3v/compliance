"use client";

import { useEffect } from "react";
import { Icon } from "@/components/ui/icon";
import type { Conversation } from "../types";
import { HistoryList } from "./history-list";

export function HistoryDrawer({
  open,
  current,
  onClose,
  onPick,
}: {
  open: boolean;
  current?: string;
  onClose: () => void;
  onPick: (c: Conversation) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Fechar conversas"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 animate-fade bg-scrim"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Conversas anteriores"
        className="absolute inset-x-0 bottom-0 flex h-[80dvh] animate-[sheet-up_420ms_var(--ease-drawer)_both] flex-col rounded-t-[20px] bg-surface-2"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <p className="font-semibold text-[16px] text-ink">Conversas</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-surface-3 pointer-coarse:size-11"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <HistoryList
          current={current}
          onPick={(c) => {
            onPick(c);
            onClose();
          }}
          className="min-h-0 flex-1 overflow-y-auto px-2 pb-4"
        />
      </div>
    </div>
  );
}
