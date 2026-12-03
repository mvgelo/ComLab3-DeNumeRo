"use client";
import { useEffect, useState } from "react";
import Modal from "@/app/components/ui/Modal";
import StaffQrCard from "@/app/components/StaffQrCard";

type Person = { id: string; full_name: string; role: "Admin" | "Teacher" };

// Shows a staff member's existing QR, the same way Registered students shows a student's.
// It only displays the QR they already have; it never creates or replaces one.
export default function StaffQrModal({ person, onClose }: { person: Person; onClose: () => void }) {
  const [qrValue, setQrValue] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/users/qr?id=${person.id}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json() as { error?: string; qrValue?: string };
        if (!response.ok || !data.qrValue) throw new Error(data.error || "Unable to load the QR.");
        setQrValue(data.qrValue);
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load the QR.");
      });
    return () => controller.abort();
  }, [person.id]);

  return (
    <Modal title={`${person.full_name} sign-in QR`} onClose={onClose} hideTitle>
      {qrValue
        ? <StaffQrCard staff={{ name: person.full_name, role: person.role, qrValue }} />
        : error ? <p className="form-error" role="alert">{error}</p> : <p role="status">Loading QR…</p>}
    </Modal>
  );
}
