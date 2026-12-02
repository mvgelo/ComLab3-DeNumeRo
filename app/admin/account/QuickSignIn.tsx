"use client";
import { FormEvent, useEffect, useState } from "react";
import { Download, KeyRound, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import SecretInput from "@/app/components/SecretInput";
import Modal from "@/app/components/ui/Modal";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import { useToast } from "@/app/components/ui/Toast";
import { sendJson } from "@/lib/http";

type Status = { role: "Admin" | "Teacher"; hasQr: boolean; hasPin: boolean };

// Personal quick sign-in: a QR for every staff member and a PIN for administrators.
export default function QuickSignIn() {
  const toast = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [qr, setQr] = useState<{ name: string; qrValue: string } | null>(null);
  const [confirmQr, setConfirmQr] = useState(false);
  const [pin, setPin] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/staff-sign-in", { cache: "no-store" })
      .then(response => response.json())
      .then((data: Status) => { if (active && data.role) setStatus(data); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function createQr() {
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/admin/staff-sign-in", "POST", { kind: "qr" });
      const data = await response.json() as { error?: string; name?: string; qrValue?: string };
      if (!response.ok || !data.qrValue) throw new Error(data.error || "Unable to create the QR code.");
      setQr({ name: data.name || "Staff", qrValue: data.qrValue });
      setStatus(current => current && { ...current, hasQr: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to create the QR code.");
    } finally {
      setBusy(false);
      setConfirmQr(false);
    }
  }

  async function savePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pin !== repeat) {
      setError("The two PINs do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/admin/staff-sign-in", "POST", { kind: "pin", pin });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to save the PIN.");
      setPin("");
      setRepeat("");
      setStatus(current => current && { ...current, hasPin: true });
      toast("Sign-in PIN saved.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save the PIN.");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    const canvas = document.querySelector<HTMLCanvasElement>("#staff-sign-in-qr");
    if (!canvas) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = "DiNumeRo-staff-sign-in-qr.png";
    link.click();
  }

  const admin = status?.role === "Admin";
  return (
    <section className="data-panel panel-form">
      <div className="session-form quick-sign-in">
        <div>
          <h2><QrCode aria-hidden="true" /> Quick sign-in</h2>
          <p>Sign in from the welcome screen by scanning your QR{admin ? " or entering your PIN. The PIN signs you in on its own, no email needed" : ""}. Keep both private.</p>
        </div>
        <div className="quick-block">
          <b>Sign-in QR</b>
          <small>{status?.hasQr ? "A QR is active. Creating a new one replaces it." : "No QR yet."}</small>
          <button type="button" className="primary" disabled={busy || !status} onClick={() => (status?.hasQr ? setConfirmQr(true) : void createQr())}>
            <QrCode />{status?.hasQr ? "Replace QR" : "Create QR"}
          </button>
        </div>
        {admin && (
          <form className="quick-block" onSubmit={savePin}>
            <b>Sign-in PIN</b>
            <small>{status?.hasPin ? "A PIN is set. Saving a new one replaces it." : "No PIN yet. Choose one only you know; it cannot match another administrator's PIN."}</small>
            <div className="quick-pin">
              <SecretInput inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="new-password" placeholder="6 digits" aria-label="New sign-in PIN" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, ""))} required />
              <SecretInput inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="new-password" placeholder="Repeat PIN" aria-label="Repeat sign-in PIN" value={repeat} onChange={event => setRepeat(event.target.value.replace(/\D/g, ""))} required />
              <button className="primary" disabled={busy || pin.length !== 6 || repeat.length !== 6}><KeyRound />Save PIN</button>
            </div>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      {qr && (
        <Modal title="Your sign-in QR" onClose={() => setQr(null)}>
          <p>{qr.name}. Download it now. It is shown only once and cannot be recovered.</p>
          <div className="branded-qr">
            <QRCodeCanvas id="staff-sign-in-qr" value={qr.qrValue} size={240} level="H" marginSize={2} />
          </div>
          <div className="qr-actions">
            <button type="button" onClick={download}><Download />Download</button>
          </div>
        </Modal>
      )}
      <ConfirmDialog
        open={confirmQr}
        title="Replace your sign-in QR?"
        message="The current QR stops working immediately. Print or save the new one and discard old copies."
        confirmLabel="Replace QR"
        danger={false}
        onCancel={() => setConfirmQr(false)}
        onConfirm={() => void createQr()}
      />
    </section>
  );
}
