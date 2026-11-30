"use client";
import { FormEvent, useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import SecretInput from "@/app/components/SecretInput";
import { useToast } from "@/app/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import ManagementHeader from "../ManagementHeader";
import QuickSignIn from "./QuickSignIn";

// Every staff member can replace the temporary password an administrator gave them.
export default function AccountPage() {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void createClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (next.length < 8) {
      setError("Use at least 8 characters for the new password.");
      return;
    }
    if (next !== repeat) {
      setError("The new passwords do not match.");
      return;
    }
    if (next === current) {
      setError("Choose a password different from the current one.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const check = await supabase.auth.signInWithPassword({ email, password: current });
      if (check.error) {
        setError("The current password is incorrect.");
        return;
      }
      const update = await supabase.auth.updateUser({ password: next });
      if (update.error) {
        setError(update.error.message || "Unable to change the password.");
        return;
      }
      setCurrent("");
      setNext("");
      setRepeat("");
      toast("Password changed.");
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ManagementHeader title="My account" description={email ? `Signed in as ${email}.` : "Change your password."} />
      <section className="data-panel panel-form">
        <form className="session-form" onSubmit={save}>
          <div><h2><KeyRound aria-hidden="true" /> Change password</h2></div>
          <label>
            Current password
            <SecretInput
              autoComplete="current-password"
              value={current}
              onChange={event => setCurrent(event.target.value)}
              required
            />
          </label>
          <span />
          <label>
            New password
            <SecretInput
              autoComplete="new-password"
              minLength={8}
              value={next}
              onChange={event => setNext(event.target.value)}
              required
            />
          </label>
          <label>
            Repeat new password
            <SecretInput
              autoComplete="new-password"
              minLength={8}
              value={repeat}
              onChange={event => setRepeat(event.target.value)}
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary" disabled={busy || !current || !next || !repeat}>
            {busy ? "Saving…" : "Change password"}
          </button>
        </form>
      </section>
      <QuickSignIn />
    </>
  );
}
