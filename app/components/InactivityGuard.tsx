"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Clock3 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const IDLE_BEFORE_PROMPT = 5 * 60_000;
const PROMPT_SECONDS = 120;
const WATCHED_EVENTS = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"] as const;

// After five idle minutes, asks whether anyone is still there and then returns to the welcome screen.
export default function InactivityGuard() {
  const pathname = usePathname(), router = useRouter();
  const idleTimer = useRef<number | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(PROMPT_SECONDS);
  const exempt = pathname === "/" || pathname === "/login";

  const returnHome = useCallback(async () => {
    setPromptOpen(false);
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }, [router]);

  const armTimer = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => { setSecondsLeft(PROMPT_SECONDS); setPromptOpen(true); }, IDLE_BEFORE_PROMPT);
  }, []);

  useEffect(() => {
    if (exempt) return;
    const onActivity = () => { if (!promptOpen) armTimer(); };
    WATCHED_EVENTS.forEach(name => window.addEventListener(name, onActivity, { passive: true }));
    onActivity();
    return () => { WATCHED_EVENTS.forEach(name => window.removeEventListener(name, onActivity)); if (idleTimer.current) window.clearTimeout(idleTimer.current); };
  }, [exempt, promptOpen, armTimer]);

  useEffect(() => {
    if (!promptOpen) return;
    const countdown = window.setInterval(() => setSecondsLeft(current => Math.max(0, current - 1)), 1000);
    const leave = window.setTimeout(() => void returnHome(), PROMPT_SECONDS * 1000);
    return () => { window.clearInterval(countdown); window.clearTimeout(leave); };
  }, [promptOpen, returnHome]);

  if (!promptOpen || exempt) return null;
  const clock = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;
  return <div className="idle-backdrop" role="dialog" aria-modal="true" aria-labelledby="idle-title"><section className="idle-card">
    <span className="idle-icon"><Clock3 /></span><h2 id="idle-title">Are you still there?</h2>
    <p>No activity was detected. This session returns to the starting screen in</p>
    <strong className="idle-countdown" aria-live="off">{clock}</strong>
    <button className="kiosk-submit" autoFocus onClick={() => { setPromptOpen(false); setSecondsLeft(PROMPT_SECONDS); }}>Yes, continue</button>
    <button className="text-button" onClick={() => void returnHome()}>Return to the starting screen now</button>
  </section></div>;
}
