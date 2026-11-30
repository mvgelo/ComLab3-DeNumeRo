import Link from "next/link";

export default function NotFound() {
  return <main className="notice-page"><div>
    <span className="code">404</span>
    <h1>This page does not exist</h1>
    <p>The link may be old or mistyped. Head back to the start and choose where to go.</p>
    <div className="actions"><Link className="lime" href="/">Back to start</Link><Link href="/user">Open the kiosk</Link></div>
  </div></main>;
}
