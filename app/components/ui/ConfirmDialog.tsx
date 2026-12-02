"use client";

import { useEffect, useId, useRef } from "react";

type Props = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Larger text and touch-sized buttons for the public kiosk. */
  kiosk?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

// Accessible replacement for window.confirm(): native <dialog> traps focus and closes on Esc.
export default function ConfirmDialog({ open, title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", danger = true, kiosk = false, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog ref={dialog} className={kiosk ? "ui-confirm kiosk" : "ui-confirm"} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onCancel(); }}>
      <form method="dialog" onSubmit={event => { event.preventDefault(); onConfirm(); }}>
        <h2 id={titleId}>{title}</h2>
        <p>{message}</p>
        <div className="ui-confirm-actions">
          <button type="button" onClick={onCancel} autoFocus>{cancelLabel}</button>
          <button type="submit" className={danger ? "danger" : ""}>{confirmLabel}</button>
        </div>
      </form>
    </dialog>
  );
}
