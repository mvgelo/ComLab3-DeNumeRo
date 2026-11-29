"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Clock3 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const IDLE_BEFORE_PROMPT = 5 * 60_000;
const PROMPT_DURATION = 120;

export default function InactivityGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const idleTimer = useRef<number | null>(null);
  const countdownTimer = useRef<number | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(PROMPT_DURATION);

  const clearTimers = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    if (countdownTimer.current) window.clearInterval(countdownTimer.current);
  }, []);

  const returnHome = useCallback(async () => {
    clearTimers();
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }, [clearTimers, router]);

  const beginIdleTimer = useCallback(() => {
    if (pathname === "/" || promptOpen) return;
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      setSecondsLeft(PROMPT_DURATION);
      setPromptOpen(true);
    }, IDLE_BEFORE_PROMPT);
  }, [pathname, promptOpen]);

  useEffect(() => {
    if (pathname === "/") { clearTimers(); const timer = window.setTimeout(() => setPromptOpen(false), 0); return () => window.clearTimeout(timer); }
    const events = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"] as const;
    events.forEach(event => window.addEventListener(event, beginIdleTimer, { passive: true }));
    beginIdleTimer();
    return () => { events.forEach(event => window.removeEventListener(event, beginIdleTimer)); clearTimers(); };
  }, [beginIdleTimer, clearTimers, pathname]);

  useEffect(() => {
    if (!promptOpen) return;
    countdownTimer.current = window.setInterval(() => {
      setSecondsLeft(current => {
        if (current <= 1) { void returnHome(); return 0; }
        return current - 1;
      });
    }, 1000);
    return () => { if (countdownTimer.current) window.clearInterval(countdownTimer.current); };
  }, [promptOpen, returnHome]);

  function continueSession() {
    setPromptOpen(false);
    setSecondsLeft(PROMPT_DURATION);
    window.setTimeout(beginIdleTimer, 0);
  }

  if (!promptOpen || pathname === "/") return null;
  return <div className="idle-backdrop" role="dialog" aria-modal="true" aria-labelledby="idle-title"><section className="idle-card">
    <span className="idle-icon"><Clock3 /></span><h2 id="idle-title">Are you still there?</h2>
    <p>No activity was detected. This session will return to the starting screen in:</p>
    <strong className="idle-countdown">{String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}</strong>
    <button className="kiosk-submit" onClick={continueSession}>Yes, continue session</button><button className="text-button" onClick={() => void returnHome()}>Return to starting screen now</button>
  </section></div>;
}
