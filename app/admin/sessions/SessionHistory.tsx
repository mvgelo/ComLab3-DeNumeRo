"use client";

import { useCallback, useEffect, useState } from "react";
import SessionAttendance, { type Attendee } from "./SessionAttendance";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import ListFilters from "@/app/components/ListFilters";
import { matchesSearch, inDateRange } from "@/lib/search";
import { formatPhShort } from "../types";
import type { Session } from "./page";

export default function SessionHistory({ refresh, onEdit, onChange }: {
  refresh: string;
  onEdit: (session: Session) => void;
  onChange: () => Promise<void>;
}) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Session | null>(null);
  const [logs, setLogs] = useState<Attendee[]>([]);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/sessions?history=true", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSessions(data.sessions || []);
      setSelected(current => current && data.sessions?.some((row: Session) => row.id === current.id) ? current : null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load class history.");
    }
  }, []);
  useEffect(() => {
    const first = window.setTimeout(() => {
      setNow(Date.now());
      void load();
    }, 0);
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load, refresh]);
  const rows = sessions.filter(row =>
    matchesSearch(
      [row.subject?.code, row.subject?.name, row.grade_level || "All grades", row.section, row.teacher?.full_name],
      search,
    ) &&
    inDateRange(row.started_at, from, to));

  async function view(row: Session) {
    setSelected(row);
    setLogs([]);
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/sessions?sessionId=" + row.id, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setLogs(data.records || []);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load attendance.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="data-panel">
      <div className="management-toolbar">
        <h2>Class schedule and history</h2>
        <ListFilters placeholder="Search classes…" search={search} onSearch={setSearch} from={from} to={to} onFrom={setFrom} onTo={setTo} />
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <ResponsiveTable
        label="Class sessions"
        headers={["Class", "Teacher", "Audience", "Starts (PHT)", "Ends (PHT)", "Status", "Actions"]}
        bulk={{
          kind: "sessions",
          endpoint: "/api/admin/sessions",
          onDone: async () => {
            await load();
            await onChange();
          },
          message: "Selected sessions will be removed from the schedule. Attendance records remain in Records.",
        }}
      >
        {rows.map(row => {
          const inactive = Boolean(row.ended_at || (row.scheduled_end_at && Date.parse(row.scheduled_end_at) <= now));
          const scheduled = Date.parse(row.started_at) > now;
          return (
            <tr key={row.id}>
              <td>
                {row.subject?.code}{" "}
                ·{" "}
                {row.subject?.name}
                {row.repeat_id && <small className="record-detail">Weekly</small>}
              </td>
              <td>{row.teacher?.full_name}</td>
              <td>{row.grade_level ? [row.grade_level, row.section].join(" · ") : "All grades"}</td>
              <td>{formatPhShort(row.started_at)}</td>
              <td>
                {row.ended_at
                  ? formatPhShort(row.ended_at)
                  : row.scheduled_end_at ? formatPhShort(row.scheduled_end_at) : "—"}
              </td>
              <td>
                <span className={`chip ${inactive ? "mute" : scheduled ? "warn" : "ok"}`}>
                  {inactive ? "Inactive" : scheduled ? "Scheduled" : "Active"}
                </span>
              </td>
              <td>
                <div className="row-actions">
                  <button onClick={() => void view(row)}>Attendance</button>
                  {!inactive && <button onClick={() => onEdit(row)}>Edit</button>}
                </div>
              </td>
            </tr>
          );
        })}
      </ResponsiveTable>
      {!rows.length && <p className="no-records">No class sessions match these filters.</p>}
      {selected && (
        <section className="history-attendance">
          <div className="management-toolbar">
            <h3>{selected.subject?.code} attendance · {formatPhShort(selected.started_at)}</h3>
            <button className="text-button" onClick={() => setSelected(null)}>Close attendance</button>
          </div>
          {loading ? <p className="no-records" role="status">Loading attendance…</p> : (
            <>
              <SessionAttendance rows={logs} />
            </>
          )}
        </section>
      )}
    </section>
  );
}
