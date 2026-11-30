"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { VISITOR_KINDS } from "@/lib/guest";
import { csvCell } from "@/lib/csv";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import EmptyState from "@/app/components/ui/EmptyState";
import TableSkeleton from "@/app/components/ui/TableSkeleton";
import { formatPhShort, formatPhTime, type Attendance } from "./types";

type Props = {
  audience: "students" | "visitors";
  filters: string;
  canDelete: boolean;
  version: number;
  onChange: () => Promise<void>;
};

async function pageOf(filters: string, offset: number, limit: number, signal?: AbortSignal): Promise<{
  rows: Attendance[];
  total: number;
}> {
  const response = await fetch(`/api/admin/attendance-records?${filters}&offset=${offset}&limit=${limit}`, {
    cache: "no-store",
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to load attendance.");
  return data;
}

const studentColumns = ["Name", "LRN", "Grade", "Section", "Strand", "Subject", "Recorded (PHT)"];
const visitorColumns = [
  "Name",
  "Visitor role",
  "School or organization",
  "Child’s name",
  "Visitor LRN",
  "Subject",
  "Recorded (PHT)",
];

function fields(row: Attendance, visitors: boolean) {
  const p = row.student;
  return (
    visitors
      ? [
        p?.full_name,
        p?.visitor_kind || p?.role,
        p?.role === "Guest" ? p.course : "",
        row.child_name,
        p?.visitor_lrn,
        row.subject?.name,
      ]
      : [p?.full_name, p?.student_number, row.class_grade_level, row.class_section, p?.strand, row.subject?.name]
  );
}

export default function AttendanceDirectory({ audience, filters, canDelete, version, onChange }: Props) {
  const visitors = audience === "visitors";
  const title = visitors ? "Visitor attendance" : "School student attendance";
  const [role, setRole] = useState("");
  const query = filters + "&" + new URLSearchParams({ audience, role });
  const [position, setPosition] = useState({ query, index: 0 });
  const index = position.query === query ? position.index : 0;
  const [size, setSize] = useState(5);
  const key = JSON.stringify([query, index, size, version]);
  const [result, setResult] = useState({ key: "", rows: [] as Attendance[], total: 0, error: "" });
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const loading = result.key !== key;
  const headers = visitors ? visitorColumns : studentColumns;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await pageOf(query, index * size, size, controller.signal);
        if (controller.signal.aborted) return;
        if (!data.rows.length && index > 0) {
          setPosition({ query, index: Math.max(0, Math.ceil(data.total / size) - 1) });
        } else setResult({ ...data, key, error: "" });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({
            key,
            rows: [],
            total: 0,
            error: error instanceof Error ? error.message : "Unable to load attendance.",
          });
      }
    }, 150);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, key, index, size]);

  async function download() {
    setExporting(true);
    setExportError("");
    try {
      const lines = [headers.map(csvCell).join(",")];
      for (let offset = 0; ; offset += 250) {
        const data = await pageOf(query, offset, 250);
        for (const row of data.rows)
          lines.push([...fields(row, visitors), formatPhTime(row.scanned_at)].map(csvCell).join(","));
        if (data.rows.length < 250 || offset + 250 >= data.total) break;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
      link.download = `DiNumeRo-${audience}-attendance.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Unable to export attendance.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="attendance-directory" aria-label={title}>
      <div className="management-toolbar">
        <div>
          <h3>{title}</h3>
          <span className="record-detail" aria-live="polite">
            {loading ? "Loading…" : `${result.total} matching ${result.total === 1 ? "entry" : "entries"}`}
          </span>
        </div>
        <div className="directory-filters">
          {visitors && (
            <label>
              Visitor role
              <select value={role} onChange={event => setRole(event.target.value)}>
                <option value="">All visitors</option>
                {["Teacher", "Guest", ...VISITOR_KINDS].map(kind => <option key={kind}>{kind}</option>)}
              </select>
            </label>
          )}
          <button
            type="button"
            className="table-action"
            disabled={exporting || loading || !result.total}
            onClick={() => void download()}
          >
            <Download size={16} />
            {exporting ? "Exporting…" : "Export CSV"}
          </button>
        </div>
      </div>
      {(exportError || (!loading && result.error)) && (
        <p className="form-error" role="alert">{exportError || result.error}</p>
      )}
      <ResponsiveTable
        label={title}
        selectionKey={query}
        headers={headers}
        pagination={{
          page: index,
          pageSize: size,
          total: loading ? 0 : result.total,
          onPage: value => setPosition({ query, index: value }),
          onPageSize: value => {
            setSize(value);
            setPosition({ query, index: 0 });
          },
        }}
        bulk={canDelete ? { kind: "attendance", onDone: onChange, disabled: loading } : undefined}
      >
        {loading && <TableSkeleton columns={headers.length} />}
        {
          !loading &&
          result.rows.map(row => (
            <tr key={row.id}>
              {fields(row, visitors).map((value, i) => (
                <td key={headers[i]}>{i === 0 ? <b>{value || "—"}</b> : value || "—"}</td>
              ))}
              <td>{formatPhShort(row.scanned_at)}</td>
            </tr>
          ))
        }
      </ResponsiveTable>
      {!loading && !result.error && !result.rows.length && (
        <EmptyState
          title={visitors ? "No visitor attendance found" : "No student attendance found"}
          hint="Try another date, subject or search term."
        />
      )}
    </section>
  );
}
