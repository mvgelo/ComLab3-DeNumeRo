"use client";

import { useEffect, useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download } from "lucide-react";

const palettes: Record<string, [string, string, string]> = {
  LAPTOP: ["#244c20", "#77c85b", "#2d6929"],
  TABLET: ["#202853", "#6298d0", "#304783"],
  CALCULATOR: ["#535720", "#d3ce56", "#6a7426"],
  OTHER: ["#55335b", "#b695c2", "#62416c"],
};

export default function DeviceQrCard({ code, type }: { code: string; type: string }) {
  const qr = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = card.current?.getContext("2d");
    if (!ctx || !qr.current) return;
    const [outer, inner, ink] = palettes[type.trim().toUpperCase()] ?? palettes.OTHER;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 600, 666);
    ctx.lineWidth = 10;
    ctx.strokeStyle = outer;
    ctx.beginPath();
    ctx.roundRect(10, 10, 580, 646, 66);
    ctx.stroke();
    ctx.strokeStyle = inner;
    ctx.beginPath();
    ctx.roundRect(36, 36, 528, 594, 48);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.font = "900 86px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(code, 300, 141, 484);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr.current, 71, 151, 458, 458);
  }, [code, type]);

  function download() {
    if (!card.current) return;
    const link = document.createElement("a");
    link.download = `${code}-qr.png`;
    link.href = card.current.toDataURL("image/png");
    link.click();
  }

  return <article className="device-qr-card">
    <div hidden><QRCodeCanvas ref={qr} value={code} size={458} level="H" marginSize={4} /></div>
    <canvas ref={card} width={600} height={666} role="img" aria-label={`Equipment QR label for ${code}`} />
    <button type="button" onClick={download}><Download size={17} />Download QR label</button>
  </article>;
}
