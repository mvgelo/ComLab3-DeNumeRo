"use client";
import { useEffect, useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download } from "lucide-react";

export type StudentQrDetails = { id: string; full_name: string; student_number: string; grade_level: string; section: string; strand?: string | null };

export default function StudentQrCard({ student }: { student: StudentQrDetails }) {
  const qr = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLCanvasElement>(null);
  const grade = student.grade_level.replace(/^GRADE\s*(\d+)/i, "GRADE $1");
  const details = [grade, student.section, student.strand].filter(Boolean).join(" - ");

  // The visible card and downloaded PNG are the same canvas, so their layout
  // cannot drift between registration, the directory, and the exported copy.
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
    ctx.fillText(student.full_name, 380, 100, 640);
    ctx.font = "700 25px Arial";
    ctx.fillText(details, 380, 145, 640);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr.current, 130, 190, 500, 500);
    ctx.font = "700 26px Arial";
    ctx.fillText(student.student_number, 380, 760, 640);
    ctx.font = "700 22px Arial";
    ctx.fillStyle = "#167455";
    ctx.fillText("DiNumeRo STUDENT QR", 380, 820);
  }, [student.id, student.full_name, student.student_number, details]);

  function download() {
    if (!card.current) return;
    const link = document.createElement("a");
    link.download = `${student.student_number}-qr.png`;
    link.href = card.current.toDataURL("image/png");
    link.click();
  }

  return <article className="student-qr-card">
    <div hidden aria-hidden="true"><QRCodeCanvas ref={qr} value={`STUDENT:${student.id}`} size={500} level="H" marginSize={2} /></div>
    <canvas ref={card} width={760} height={900} role="img" aria-label={`DiNumeRo student QR: ${student.full_name}, ${details}, LRN ${student.student_number}`} />
    <button type="button" onClick={download}><Download />Download labeled QR</button>
  </article>;
}
