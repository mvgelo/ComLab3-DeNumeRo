"use client";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";

type Toast = { id: number; text: string; tone: "ok" | "bad" };
const ToastContext = createContext<(text: string, tone?: Toast["tone"]) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

// Short-lived confirmations in the corner instead of messages that push the page around.
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = ++next.current;
    setToasts(current => [...current.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts(current => current.filter(item => item.id !== id)), tone === "bad" ? 7000 : 4000);
  }, []);
  const value = useMemo(() => push, [push]);
  return <ToastContext.Provider value={value}>
    {children}
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map(item => <p key={item.id} className={`toast ${item.tone}`}>{item.tone === "ok" ? <CheckCircle2 aria-hidden="true" /> : <AlertCircle aria-hidden="true" />}{item.text}</p>)}
    </div>
  </ToastContext.Provider>;
}
