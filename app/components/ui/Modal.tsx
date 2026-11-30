"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

// Native <dialog>: focus is trapped, Escape closes it, and a click on the backdrop dismisses it.
export default function Modal({ title, onClose, children, wide = false, hideTitle = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; hideTitle?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return <dialog ref={dialog} className={wide ? "ui-modal wide" : "ui-modal"} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="ui-modal-body">
      <button type="button" className="ui-modal-close" aria-label="Close dialog" onClick={onClose}><X /></button>
      <h2 id={titleId} className={hideTitle ? "sr-only" : "ui-modal-title"}>{title}</h2>
      {children}
    </div>
  </dialog>;
}
