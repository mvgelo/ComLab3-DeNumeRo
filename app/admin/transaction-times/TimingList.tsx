"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import ListFilters from "@/app/components/ListFilters";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import { matchesSearch, inDateRange } from "@/lib/search";
import { formatDuration } from "@/lib/transaction-timing";
import { formatPhShort } from "../types";
import { sendJson } from "@/lib/http";

type Row = { id: string; measured: number; recorded: string };

export default function TimingList() {
  const [type, setType] = useState("attendance");
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/transaction-times?type=" + type, { cache: "no-store", signal });
      const data = await response.json();
      if (signal?.aborted) return;
      if (!response.ok) throw new Error(data.error);
      setRows(data.records || []);
    } catch (error) {
      if (!signal?.aborted) {
        setRows([]);
        setError(error instanceof Error ? error.message : "Unable to load transaction times.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [type]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [load]);
  const filtered = useMemo(
    () => rows.filter(row =>
      matchesSearch([row.id, formatDuration(row.measured), formatPhShort(row.recorded)], search) &&
      inDateRange(row.recorded, from, to)),
    [rows, search, from, to],
  );

  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      const response = await sendJson("/api/admin/transaction-times", "DELETE", { id: deleting.id, type });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDeleting(null);
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to delete timing record.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="data-panel">
      <div className="management-toolbar">
        <h2>Recorded transaction times</h2>
        <ListFilters placeholder="Search times…" search={search} onSearch={setSearch} from={from} to={to} onFrom={setFrom} onTo={setTo} />
      </div>
      <div className="subject-tabs">
        {["attendance", "borrowing", "return"].map(item => (
          <button key={item} className={type === item ? "active" : ""} onClick={() => setType(item)}>
            {item === "return" ? "Returning" : item[0].toUpperCase() + item.slice(1)}
          </button>
        ))}
      </div>
      <p className="panel-note">
        Deleting a timing entry removes only the measured duration. The attendance or borrowing record is kept.
      </p>
      {error && <p role="alert" className="form-error">{error}</p>}
      {loading ? <p className="no-records" role="status">Loading transaction times…</p> : (
        <>
          <ResponsiveTable
            label="Transaction times"
            selectionKey={type + search + from + to}
            bulk={{ kind: "timing-" + type, onDone: load, message: "Only the timing measurements will be removed." }}
            headers={["Recorded (PHT)", "Duration", "Record reference", "Actions"]}
          >
            {filtered.map(row => (
              <tr key={row.id}>
                <td>{formatPhShort(row.recorded)}</td>
                <td>{formatDuration(row.measured)}</td>
                <td><code>{row.id}</code></td>
                <td>
                  <div className="row-actions">
                    <button className="danger" disabled={busy} onClick={() => setDeleting(row)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </ResponsiveTable>
          {!filtered.length && <p className="no-records">No timing entries match these filters.</p>}
        </>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete timing entry?"
        message="Remove this measured duration? The underlying attendance or borrowing record stays intact."
        confirmLabel={busy ? "Deleting…" : "Delete timing entry"}
        onCancel={() => {
          if (!busy) setDeleting(null);
        }}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
