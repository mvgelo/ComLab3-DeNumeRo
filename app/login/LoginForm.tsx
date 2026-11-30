"use client";
import TextInput from "@/app/components/TextInput";
import SecretInput from "@/app/components/SecretInput";
import QrScanner from "@/app/components/QrScanner";
import { FormEvent, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, KeyRound, LockKeyhole, Mail, QrCode, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { sendJson } from "@/lib/http";

type Role = "admin" | "teacher";
type Method = "password" | "qr" | "pin";

export default function LoginForm({ role }: { role: Role }) {
  const router = useRouter();
  const admin = role === "admin";
  const [method, setMethod] = useState<Method>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [show, setShow] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const methods: { id: Method; label: string; Icon: typeof Mail }[] = [
    { id: "password", label: "Password", Icon: Mail },
    { id: "qr", label: "QR code", Icon: QrCode },
    ...(admin ? [{ id: "pin" as const, label: "PIN", Icon: KeyRound }] : []),
  ];

  function enter(staffRole: string) {
    router.replace(staffRole === "Admin" ? "/admin/today" : "/admin/sessions");
    router.refresh();
  }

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
      enter(profile.role);
    } catch {
      setError("Unable to connect. Check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function quick(url: string, body: object) {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await sendJson(url, "POST", body);
      const data = await response.json() as { error?: string; role?: string };
      if (!response.ok) {
        setError(data.error || "Unable to sign in.");
        return;
      }
      enter(data.role || "Teacher");
    } catch {
      setError("Unable to connect. Check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const onScan = useCallback((code: string) => void quick("/api/auth/staff-qr", { code }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const closeScan = useCallback(() => setScanning(false), []);

  return (
    <main className="login-page">
      <Link href="/" className="login-back"><ArrowLeft /> Back to welcome screen</Link>
      <section className="login-panel">
        <div className="login-mark"><ShieldCheck /></div>
        <h1>{admin ? "Administrator" : "Teacher"} sign-in</h1>
        <p>{admin ? "Manage attendance, inventory and laboratory records." : "Manage your classes and check attendance."}</p>
        <div className="login-methods" role="tablist" aria-label="Sign-in method">
          {methods.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={method === id}
              onClick={() => { setMethod(id); setError(""); }}
            >
              <Icon aria-hidden="true" />{label}
            </button>
          ))}
        </div>

        {method === "password" && (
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
        )}

        {method === "qr" && (
          <div className="login-quick">
            <p className="login-hint">Scan your personal staff QR code. You can create or replace it under My account after signing in with your password.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button type="button" className="login-submit" disabled={loading} onClick={() => { setError(""); setScanning(true); }}>
              <QrCode />
              {loading ? "Signing in…" : "Scan my QR code"}
            </button>
          </div>
        )}

        {method === "pin" && admin && (
          <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void quick("/api/auth/staff-pin", { email: email.trim(), pin }); }}>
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
              Sign-in PIN
              <SecretInput
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoComplete="off"
                placeholder="6 digits"
                value={pin}
                onChange={event => setPin(event.target.value.replace(/\D/g, ""))}
                required
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="login-submit" disabled={loading || pin.length !== 6}>
              <KeyRound />
              {loading ? "Signing in…" : "Sign in with PIN"}
            </button>
          </form>
        )}

        <small>
          <ShieldCheck /> Protected staff area ·{" "}
          <Link href={admin ? "/login?as=teacher" : "/login?as=admin"} className="login-switch">
            {admin ? "I’m a teacher" : "I’m an administrator"}
          </Link>
        </small>
      </section>
      {scanning && <QrScanner title="Scan your staff QR code" onResult={onScan} onClose={closeScan} />}
    </main>
  );
}
