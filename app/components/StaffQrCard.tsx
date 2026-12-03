"use client";
import { useEffect, useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download } from "lucide-react";

export type StaffQrDetails = { name: string; role: "Admin" | "Teacher"; qrValue: string };

// Same labeled-card approach as StudentQrCard: the card you see is the PNG you download.
export default function StaffQrCard({ staff }: { staff: StaffQrDetails }) {
  const qr = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLCanvasElement>(null);
  const roleLabel = staff.role === "Admin" ? "ADMINISTRATOR" : "TEACHER";

  useEffect(() => {
    const ctx = card.current?.getContext("2d");
    if (!ctx || !qr.current) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 760, 900);
    ctx.strokeStyle = "#167455";
    ctx.lineWidth = 22;
    ctx.strokeRect(18, 18, 724, 864);
    ctx.strokeStyle = "#a7e86d";
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 42, 676, 816);
    ctx.fillStyle = "#0b2d24";
    ctx.textAlign = "center";
    ctx.font = "700 38px Arial";
    ctx.fillText(staff.name, 380, 100, 640);
    ctx.font = "700 25px Arial";
    ctx.fillText(roleLabel, 380, 145, 640);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr.current, 130, 190, 500, 500);
    ctx.font = "700 22px Arial";
    ctx.fillStyle = "#167455";
    ctx.fillText("Keep private. Scans sign you in.", 380, 760, 640);
    ctx.fillText("DiNumeRo STAFF SIGN-IN QR", 380, 820);
  }, [staff.name, staff.qrValue, roleLabel]);

  function download() {
    if (!card.current) return;
    const link = document.createElement("a");
    link.download = `${staff.name.replace(/\s+/g, "-")}-staff-qr.png`;
    link.href = card.current.toDataURL("image/png");
    link.click();
  }

  return <article className="student-qr-card">
    <div hidden aria-hidden="true"><QRCodeCanvas ref={qr} value={staff.qrValue} size={500} level="H" marginSize={2} /></div>
    <canvas ref={card} width={760} height={900} role="img" aria-label={`DiNumeRo staff sign-in QR: ${staff.name}, ${roleLabel}`} />
    <button type="button" onClick={download}><Download />Download labeled QR</button>
  </article>;
}
