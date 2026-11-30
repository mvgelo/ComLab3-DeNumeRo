"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import ListFilters from "@/app/components/ListFilters";
import { useSchoolOptions } from "@/app/components/AcademicSelect";
import { matchesSearch } from "@/lib/search";
import ManagementHeader from "../ManagementHeader";
import { formatPhShort } from "../types";
import { useToast } from "@/app/components/ui/Toast";
import EmptyState from "@/app/components/ui/EmptyState";
import { GRADES } from "@/lib/school";
import { sendJson } from "@/lib/http";

type RequestRow = {
  id: string;
  grade: string;
  section: string;
  message: string;
  status: string;
  response: string | null;
  reviewer_name: string | null;
  reviewed_at: string | null;
  created_at: string;
  subject: { code: string; name: string } | null;
  teacher: { full_name: string } | null;
};
type Subject = { id: string; code: string; name: string };

export default function TeacherRequests() {
  const [role, setRole] = useState("");
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState(GRADES[4]);
  const [section, setSection] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<RequestRow | null>(null);
  const [reply, setReply] = useState("");
  const options = useSchoolOptions();

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/teacher-requests", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setRows(data.requests || []);
      setRole(data.role);
      if (data.role === "Teacher") {
        const response = await fetch("/api/subjects", { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load official subjects.");
        setSubjects((await response.json()).subjects || []);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load requests.");
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function save(method: "POST" | "PATCH", body: object) {
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/admin/teacher-requests", method, body);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage("");
      setReview(null);
      setReply("");
      toast(method === "POST" ? "Request sent for administrator review." : "Review saved.");
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save the request.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save("POST", { subjectId: subject, grade, section, message });
  }

  const filtered = rows.filter(row =>
    (!filter || row.status === filter) &&
    matchesSearch(
      [
        row.teacher?.full_name,
        row.subject?.name,
        row.subject?.code,
        row.grade,
        row.section,
        row.message,
        row.status,
        row.response,
        row.reviewer_name,
      ],
      search,
    ));

  return (
    <>
      <ManagementHeader
        title="Teacher requests"
        description={role === "Teacher"
          ? "Request a teaching assignment or send another request to your administrator."
          : "Review assignment requests and respond to teachers."}
      />
      {error && <p className="form-error" role="alert">{error}</p>}
      {role === "Teacher" && (
        <section className="data-panel">
          <form className="session-form" onSubmit={submit}>
            <div><h2>New request</h2></div>
            <label>
              Request type
              <select
                value={subject}
                onChange={event => {
                  setSubject(event.target.value);
                  setSection("");
                }}
              >
                <option value="">General request</option>
                {subjects.map(row => <option key={row.id} value={row.id}>Teach {row.code} · {row.name}</option>)}
              </select>
            </label>
            {subject && (
              <>
                <label>
                  Grade level
                  <select
                    value={grade}
                    onChange={event => {
                      setGrade(event.target.value);
                      setSection("");
                    }}
                  >
                    {GRADES.map(value => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <label>
                  Section
                  <select required value={section} onChange={event => setSection(event.target.value)}>
                    <option value="">Select section</option>
                    {options.sections.filter(row => row.grade === grade).map(row => (
                      <option key={row.section}>{row.section}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className="request-message">
              Request details
              <textarea
                required
                rows={3}
                maxLength={1000}
                placeholder="Explain the assignment or change you are requesting."
                value={message}
                onChange={event => setMessage(event.target.value)}
              />
            </label>
            <button className="primary" disabled={busy}>Submit request</button>
          </form>
        </section>
      )}
      {review && (
        <section className="data-panel">
          <form
            className="session-form"
            onSubmit={event => {
              event.preventDefault();
              const decision = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
              if (decision) void save("PATCH", { id: review.id, decision, reply });
            }}
          >
            <div>
              <h2>Review request</h2>
              <p>{review.teacher?.full_name} · {review.subject?.name || "General request"}</p>
              <p>{review.message}</p>
            </div>
            <label className="request-message">
              Reply to teacher
              <textarea rows={3} maxLength={1000} value={reply} onChange={event => setReply(event.target.value)} />
            </label>
            <div className="row-actions">
              <button type="button" onClick={() => setReview(null)}>Cancel</button>
              <button disabled={busy} value="Declined">Decline</button>
              <button disabled={busy} value="Approved">Approve {review.subject ? "assignment" : "request"}</button>
            </div>
          </form>
        </section>
      )}
      {role && (
        <section className="data-panel">
          <div className="management-toolbar">
            <h2>{role === "Teacher" ? "My requests" : "All requests"}</h2>
            <ListFilters placeholder="Search requests…" search={search} onSearch={setSearch} />
            <label className="filter-select">
              Status
              <select value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="">All statuses</option>
                {["Pending", "Approved", "Declined"].map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
          </div>
          <ResponsiveTable
            label="Teacher requests"
            headers={["Teacher", "Request", "Submitted (PHT)", "Status", "Reviewed by", "Reply", "Actions"]}
            bulk={role === "Admin" ? { kind: "requests", onDone: load } : undefined}
          >
            {filtered.map(row => (
              <tr key={row.id}>
                <td>{role === "Teacher" ? "You" : row.teacher?.full_name}</td>
                <td className="cell-wrap">
                  <b>{row.subject ? [row.subject.code, row.grade, row.section].join(" · ") : "General request"}</b>
                  <span className="record-detail">{row.message}</span>
                </td>
                <td>{formatPhShort(row.created_at)}</td>
                <td>
                  <span
                    className={`chip ${row.status === "Approved" ? "ok" : row.status === "Pending" ? "warn" : "mute"}`}
                  >
                    {row.status}
                  </span>
                </td>
                <td>
                  {row.reviewer_name || (row.status === "Pending" ? "—" : "Reviewer not recorded")}
                  {row.reviewed_at && <small className="record-detail">{formatPhShort(row.reviewed_at)}</small>}
                </td>
                <td className="cell-wrap">{row.response || "—"}</td>
                <td>
                  {role === "Admin" && row.status === "Pending" && (
                    <div className="row-actions">
                      <button
                        onClick={() => {
                          setReview(row);
                          setReply("");
                        }}
                      >
                        Review
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </ResponsiveTable>
          {!filtered.length && (
            <EmptyState
              title="No requests found"
              hint={role === "Teacher" ? "Use the form above to send one." : "Nothing matches these filters."}
            />
          )}
        </section>
      )}
    </>
  );
}
