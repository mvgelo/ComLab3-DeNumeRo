"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Circle, Laptop, PackageCheck, Users } from "lucide-react";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import EmptyState from "@/app/components/ui/EmptyState";
import Stat from "@/app/components/ui/Stat";
import { Skeleton } from "@/app/components/ui/Skeleton";
import TableSkeleton from "@/app/components/ui/TableSkeleton";
import { phDay } from "@/lib/school";
import ManagementHeader from "../ManagementHeader";
import { formatPhShort, type Borrowing } from "../types";

type LiveSession = {
  id: string;
  grade_level: string;
  section: string;
  started_at: string;
  subject: { code: string; name: string } | null;
  teacher: { full_name: string } | null;
};
type Data = {
  role: "Admin" | "Teacher";
  attendanceCount: number;
  borrowing: Borrowing[];
  availableCount: number;
  equipmentCount: number;
};

// Admin landing page: what needs attention today.
export default function TodayPage() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [sessions, setSessions] = useState<LiveSession[] | null>(null);
  const [setup, setSetup] = useState<{ subjects: boolean; pin: boolean } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [records, live, subjects, pin] = await Promise.all([
        fetch("/api/admin/records?scope=today", { cache: "no-store" }),
        fetch("/api/admin/sessions", { cache: "no-store" }),
        fetch("/api/subjects", { cache: "no-store" }),
        fetch("/api/admin/approval-pin", { cache: "no-store" }),
      ]);
      const body = await records.json() as Data & { error?: string };
      if (!records.ok) throw new Error(body.error || "Unable to load today’s records.");
      if (body.role === "Teacher") {
        router.replace("/admin/sessions");
        return;
      }
      setData(body);
      const liveBody = live.ok ? await live.json() as { sessions?: LiveSession[] } : {};
      setSessions((liveBody.sessions ?? []).filter(session => Date.parse(session.started_at) <= Date.now()));
      const subjectBody = subjects.ok ? await subjects.json() as { subjects?: unknown[] } : {};
      const pinBody = pin.ok ? await pin.json() as { hasPin?: boolean } : {};
      setSetup({ subjects: Boolean(subjectBody.subjects?.length), pin: Boolean(pinBody.hasPin) });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load today’s records.");
    }
  }, [router]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const today = phDay();
  const overdue = useMemo(() => data?.borrowing.filter(row => row.due_at && row.due_at < today) ?? [], [data, today]);
  const loading = !data && !error;
  const checklist = [
    { label: "Official subjects added", done: Boolean(setup?.subjects), href: "/admin/subjects" },
    { label: "Equipment registered", done: Boolean(data?.equipmentCount), href: "/admin?view=inventory" },
    { label: "Approval PIN set", done: Boolean(setup?.pin), href: "/admin/approval-pin" },
  ];
  return (
    <>
      <ManagementHeader title="Today" description="Everything that needs attention right now." />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="admin-stats">
        <Stat icon={<Users />} label="Attendance today" value={data ? data.attendanceCount : null} />
        <Stat
          icon={<Laptop />}
          label="Active borrowings"
          value={data ? data.borrowing.length : null}
          onOpen={() => router.push("/admin?view=active")}
        />
        <Stat
          icon={<AlertTriangle />}
          label="Overdue returns"
          value={data ? overdue.length : null}
          alert
          onOpen={() => router.push("/admin?view=active")}
        />
        <Stat
          icon={<PackageCheck />}
          label="Devices available"
          value={data ? data.availableCount : null}
          onOpen={() => router.push("/admin?view=inventory&availability=available")}
        />
      </div>
      <div className="today-grid">
        <section className="data-panel">
          <div className="data-tools">
            <div><h2>Overdue returns</h2><p>Borrowers who passed their return date.</p></div>
            <Link className="today-link" href="/admin?view=active">All borrowings</Link>
          </div>
          <ResponsiveTable headers={["Borrower", "Device", "Due", "Contact"]} label="Overdue returns">
            {loading && <TableSkeleton columns={4} />}
            {overdue.map(row => (
              <tr key={row.id} className="row-overdue">
                <td>
                  <b>{row.student?.full_name}</b>
                  <br />
                  <small>{[row.student?.grade_level, row.student?.section].filter(Boolean).join(" · ")}</small>
                </td>
                <td>{row.equipment?.device_type} <code>{row.equipment?.asset_code}</code></td>
                <td>{row.due_at}<span className="overdue-tag">Overdue</span></td>
                <td className="cell-wrap">
                  {[row.contact_phone, row.contact_email, row.contact_facebook].filter(Boolean).join(" · ")}
                </td>
              </tr>
            ))}
          </ResponsiveTable>
          {!loading && !overdue.length && (
            <EmptyState title="Nothing overdue" hint="Every borrowed device is within its return date." />
          )}
        </section>
        <div className="today-side">
          <section className="data-panel">
            <div className="data-tools">
              <h2>Live classes</h2>
              <Link className="today-link" href="/admin/sessions">Manage</Link>
            </div>
            {sessions === null ? (
              <div style={{ padding: "0 14px 12px", display: "grid", gap: 8 }}>
                <Skeleton height={38} />
                <Skeleton height={38} />
              </div>
            ) : sessions.length ? (
              <ul className="today-list">
                {sessions.map(item => (
                  <li key={item.id}>
                    <b>{item.subject?.code} · {item.grade_level || "All grades"} {item.section}</b>
                    <small>{item.teacher?.full_name} · since {formatPhShort(item.started_at)}</small>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No class is running" hint="Teachers open a class from Class sessions." />}
          </section>
          <section className="data-panel">
            <div className="data-tools"><h2>Setup checklist</h2></div>
            <ul className="today-list">
              {checklist.map(item => (
                <li key={item.label}>
                  <b className={item.done ? "today-done" : ""}>
                    {item.done ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />}{" "}
                    {item.label}
                  </b>
                  {!setup ? <Skeleton width={50} /> : !item.done && (
                    <Link className="today-link" href={item.href}>Do this</Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
