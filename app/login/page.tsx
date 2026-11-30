"use client";
import TextInput from "@/app/components/TextInput";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    const supabase = createClient();
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError || !data.user) {
        setError("Incorrect email or password.");
        return;
      }
      // Only staff may enter. Anyone else is signed straight back out with a clear message.
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
      if (profile?.role !== "Admin" && profile?.role !== "Teacher") {
        await supabase.auth.signOut();
        setError("This account does not have staff access. Ask an administrator to create your staff profile.");
        return;
      }
      router.replace(profile.role === "Admin" ? "/admin/today" : "/admin/sessions");
      router.refresh();
    } catch {
      setError("Unable to connect. Check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <Link href="/" className="login-back"><ArrowLeft /> Back to welcome screen</Link>
      <section className="login-panel">
        <div className="login-mark"><ShieldCheck /></div>
        <h1>Staff login</h1>
        <p>Administrators and teachers sign in to manage laboratory records.</p>
        <form onSubmit={signIn}>
          <label>
            Email address
            <TextInput
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="name@school.edu.ph"
              required
              autoFocus
            />
          </label>
          <label>
            Password
            <div className="password-field">
              <TextInput
                type={show ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? "Hide password" : "Show password"}
                aria-pressed={show}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="login-submit" disabled={loading}>
            <LockKeyhole />
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <small><ShieldCheck /> Protected staff area</small>
      </section>
    </main>
  );
}
