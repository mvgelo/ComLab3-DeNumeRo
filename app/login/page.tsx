"use client";
import TextInput from "@/app/components/TextInput";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
export default function LoginPage() {
  const router = useRouter(); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [show, setShow] = useState(false); const [error, setError] = useState(""); const [loading, setLoading] = useState(false);
  async function signIn(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setLoading(true); setError(""); const { error: authError } = await createClient().auth.signInWithPassword({ email, password }); if (authError) { setError("Incorrect email or password. Please try again."); setLoading(false); return; } router.push("/admin/today"); }
  return <main className="login-page"><Link href="/" className="login-back"><ArrowLeft /> Back to welcome screen</Link><section className="login-panel"><div className="login-mark"><ShieldCheck /></div><h1>Staff login</h1><p>Administrators and teachers can sign in to access laboratory records.</p><form onSubmit={signIn}><label>Email address<TextInput type="email" name="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@school.edu.ph" required /></label><label>Password<div className="password-field"><TextInput type={show ? "text" : "password"} name="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" required /><button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>{show ? <EyeOff /> : <Eye />}</button></div></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="login-submit" disabled={loading}><LockKeyhole />{loading ? "Signing in..." : "Sign in securely"}</button></form><small><ShieldCheck /> Protected staff area</small></section></main>;
}
