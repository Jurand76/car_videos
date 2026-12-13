"use client";

import { ReactNode, useEffect } from "react";

import { Button } from "@/components/ui/button";

type ConfirmDeleteDialogProps = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  deleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Modal that asks before something is deleted for good. */
export function ConfirmDeleteDialog({
  title,
  children,
  confirmLabel,
  deleting,
  error,
  onCancel,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleting) onCancel();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleting, onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Anuluj"
        tabIndex={-1}
        className="absolute inset-0 bg-slate-900/50"
        disabled={deleting}
        onClick={onCancel}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
        aria-describedby="confirm-delete-text"
        className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h3 id="confirm-delete-title" className="text-lg font-semibold text-slate-900">
          {title}
        </h3>
        <p id="confirm-delete-text" className="mt-2 text-sm text-slate-600">
          {children}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          {/* Focus starts on the safe choice. */}
          <Button type="button" variant="secondary" autoFocus disabled={deleting} onClick={onCancel}>
            Anuluj
          </Button>
          <Button type="button" variant="danger" loading={deleting} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function TrashIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden
    >
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M9 7V4h6v3" />
    </svg>
  );
}

export const TRASH_BUTTON_CLASS =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 outline-none ring-brand-500 transition hover:bg-red-50 hover:text-red-600 focus-visible:ring-2";

export function deleteErrorMessage(error: unknown, what: string): string {
  return error instanceof Error && error.message
    ? `Nie udało się usunąć ${what}: ${error.message}`
    : `Nie udało się usunąć ${what}. Spróbuj ponownie.`;
}
