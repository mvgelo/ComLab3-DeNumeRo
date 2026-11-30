import type { Metadata, Viewport } from "next";
import "./globals.css";
import InactivityGuard from "./components/InactivityGuard";

export const metadata: Metadata = {
  title: { default: "DiNumeRo", template: "%s · DiNumeRo" },
  description: "QR code based attendance and electronics borrowing system for Computer Laboratory 3.",
};
export const viewport: Viewport = { themeColor: "#0b3025", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}<InactivityGuard /></body>
    </html>
  );
}
