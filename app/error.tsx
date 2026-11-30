"use client";
import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="notice-page"><div role="alert">
    <span className="code">Oops</span>
    <h1>Something went wrong</h1>
    <p>The page could not be shown. Your records are safe. Try again, or return to the start.</p>
    <div className="actions"><button className="lime" onClick={reset}>Try again</button><Link href="/">Back to start</Link></div>
  </div></main>;
}
