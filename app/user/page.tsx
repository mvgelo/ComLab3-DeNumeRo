"use client";

import { useEffect } from "react";
import QrScanner from "@/app/components/QrScanner";
import "../styles/kiosk.css";
import { Attendance, Borrow, Choose, Done, GuestBorrower, Idle, Manual, NotFound, PendingLoans, Register, Registered, Return, Shell, Visitor } from "./screens";
import { useKiosk } from "./useKiosk";

const AUTO_RESET_MS = 6000;
const SCAN_TITLES = { person: "Scan student ID", device: "Scan device asset QR", approval: "Scan staff approval QR" } as const;

export default function UserPage() {
  const k = useKiosk();
  const { step, reset } = k;

  // After a successful record, return to the idle screen so the next student starts clean.
  useEffect(() => {
    if (step !== "done") return;
    const timer = window.setTimeout(reset, AUTO_RESET_MS);
    return () => window.clearTimeout(timer);
  }, [reset, step]);

  const photo = step === "attendance" ? "attendance" : step === "borrow" || step === "return" ? "inventory" : "welcome";
  return <Shell k={k} photo={photo}>
    {step === "idle" && <Idle k={k} />}
    {step === "manual" && <Manual k={k} />}
    {step === "register" && <Register k={k} />}
    {step === "registered" && <Registered k={k} />}
    {step === "visitor" && <Visitor k={k} />}
    {step === "guest" && <GuestBorrower k={k} />}
    {step === "choose" && <Choose k={k} />}
    {step === "attendance" && <Attendance k={k} />}
    {step === "borrow" && <Borrow k={k} />}
    {step === "pending" && <PendingLoans k={k} />}
    {step === "return" && <Return k={k} />}
    {step === "done" && <Done k={k} />}
    {step === "notfound" && <NotFound k={k} />}
    {k.scan && <QrScanner title={SCAN_TITLES[k.scan]} onResult={k.onScan} onClose={k.closeScan} />}
  </Shell>;
}
