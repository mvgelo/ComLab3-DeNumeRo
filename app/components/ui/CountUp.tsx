"use client";
import { useEffect, useRef, useState } from "react";

// Counts up to the value once it is known; skips the animation for people who prefer reduced motion.
export default function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || value === from.current) { from.current = value; return; }
    const start = performance.now(), origin = from.current, span = Math.min(700, 120 + Math.abs(value - origin) * 12);
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / span);
      setShown(Math.round(origin + (value - origin) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick); else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown}</>;
}
