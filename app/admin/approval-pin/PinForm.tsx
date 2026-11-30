"use client";

import { FormEvent, useEffect, useState } from "react";
import SecretInput from "@/app/components/SecretInput";
import { KeyRound } from "lucide-react";
import { useToast } from "@/app/components/ui/Toast";
import { sendJson } from "@/lib/http";

export default function PinForm() {
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    let active = true;
    fetch("/api/admin/approval-pin", { cache: "no-store" })
      .then(response => response.json())
      .then((data: { hasPin?: boolean }) => {
        if (active) setHasPin(Boolean(data.hasPin));
      })
      .catch(() => {
        if (active) setHasPin(null);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (pin !== confirm) {
      setMessage({ text: "The two PINs do not match.", ok: false });
      return;
    }
    setBusy(true);
    try {
      const response = await sendJson("/api/admin/approval-pin", "POST", { pin });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to save the PIN.");
      setHasPin(true);
      setPin("");
      setConfirm("");
      toast("PIN saved. You can now approve returns at the kiosk with it.");
    } catch (failure) {
      setMessage({ text: failure instanceof Error ? failure.message : "Unable to save the PIN.", ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="data-panel panel-form">
      <form className="session-form" onSubmit={save}>
        <div>
          <h2><KeyRound aria-hidden="true" /> {hasPin ? "Change your PIN" : "Set your PIN"}</h2>
          <p>
            {hasPin === null
              ? "Checking…"
              : hasPin
                ? "A PIN is already set. Saving a new one replaces it."
                : "You have not set a PIN yet. The approval QR keeps working either way."}
          </p>
        </div>
        <label>
          New PIN (6 digits)
          <SecretInput
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            autoComplete="new-password"
            placeholder="Enter 6 digits"
            value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, ""))}
            required
          />
        </label>
        <label>
          Repeat PIN
          <SecretInput
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            autoComplete="new-password"
            placeholder="Repeat the same 6 digits"
            value={confirm}
            onChange={e => setConfirm(e.target.value.replace(/\D/g, ""))}
            required
          />
        </label>
        <button className="primary" disabled={busy || pin.length !== 6 || confirm.length !== 6}>
          {busy ? "Saving…" : "Save PIN"}
        </button>
        {message && (
          <p className={message.ok ? "" : "form-error"} role={message.ok ? "status" : "alert"}>{message.text}</p>
        )}
        <p>Keep it private. Anyone with this PIN can approve returns in your name.</p>
      </form>
    </section>
  );
}
