import type { Metadata } from "next";
import "./globals.css";
import InactivityGuard from "./components/InactivityGuard";

export const metadata: Metadata = {
  title: "DiNumeRo",
  description: "QR code based attendance and electronics borrowing system for DiNumeRo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body>{children}<InactivityGuard /></body>
    </html>
  );
}
