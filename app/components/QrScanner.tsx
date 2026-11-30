"use client";
import { useEffect, useId, useState } from "react";
import { Camera, X } from "lucide-react";

export default function QrScanner({ title, onResult, onClose }: {
  title: string;
  onResult: (value: string) => void;
  onClose: () => void;
}) {
  const id = `qr-${useId().replaceAll(":", "")}`;
  const [error, setError] = useState("");
  useEffect(() => {
    let scanner: import("html5-qrcode").Html5Qrcode | undefined;
    let active = true;
    let stopping = false;
    const stopScanner = async () => {
      if (!scanner || stopping) return;
      stopping = true;
      try {
        if (scanner.isScanning) await scanner.stop();
        await scanner.clear();
      } catch {
        /* Scanner may already be closed by the browser. */
      }
    };
    import("html5-qrcode").then(async ({ Html5Qrcode }) => {
      if (!active) return;
      scanner = new Html5Qrcode(id);
      try {
        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: (width, height) => {
              const size = Math.floor(Math.min(230, width * .75, height * .75));
              return { width: size, height: size };
            },
          },
          text => {
            if (stopping) return;
            void stopScanner().then(() => onResult(text)).finally(onClose);
          },
          () => undefined,
        );
      } catch {
        if (active) setError("Camera unavailable. Allow camera access or use manual entry.");
      }
    });
    return () => {
      active = false;
      void stopScanner();
    };
  }, [id, onClose, onResult]);
  return (
    <div className="scanner-backdrop">
      <section className="scanner-modal">
        <button type="button" onClick={onClose} aria-label="Close scanner"><X /></button>
        <div className="scanner-title">
          <Camera />
          <div><b>{title}</b><small>Hold the QR code inside the frame</small></div>
        </div>
        <div id={id} className="scanner-view" />
        {error && <p className="form-error">{error}</p>}
      </section>
    </div>
  );
}
