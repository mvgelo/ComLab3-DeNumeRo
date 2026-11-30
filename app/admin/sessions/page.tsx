"use client";
import Link from "next/link";
import TextInput from "@/app/components/TextInput";
import SessionAttendance from "./SessionAttendance";
import SessionHistory from "./SessionHistory";
import { useSchoolOptions } from "@/app/components/AcademicSelect";
import SectionToggles from "@/app/components/SectionToggles";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Clock3, Download, Pencil, Play, RefreshCw, Square, UserCheck, UserX, Users } from "lucide-react";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import EmptyState from "@/app/components/ui/EmptyState";
import { Skeleton } from "@/app/components/ui/Skeleton";
import Stat from "@/app/components/ui/Stat";
import { useToast } from "@/app/components/ui/Toast";
import { GRADES } from "@/lib/school";
import { csvCell } from "@/lib/csv";
import ManagementHeader from "../ManagementHeader";
import { formatPhShort, formatPhTime } from "../types";
import { sendJson } from "@/lib/http";

type Subject = { id: string; code: string; name: string };
export type Session = {
  id: string;
  teacher_id: string;
  grade_level: string;
  section: string;
  started_at: string;
  ended_at: string | null;
  scheduled_end_at: string | null;
  late_after_minutes: number;
  repeat_id?: string | null;
  subject: Subject | null;
  teacher: { full_name: string } | null;
};
type Assignment = { id: string; grade_level: string; section: string; subject: Subject | null };
type LogRow = {
  id: string;
  scanned_at: string;
  status: string;
  student: { id: string; full_name: string; student_number: string; role?: string } | null;
};
type Person = { id: string; full_name: string; student_number: string };
type Live = { session: Session; records: LogRow[]; notYet: Person[] };
type Overview = {
  role: "Admin" | "Teacher";
  sessions: Session[];
  assignments: Assignment[];
  subjects: Subject[];
  teachers: { id: string; full_name: string }[];
  currentUserId: string;
};

const LATE_OPTIONS = [5, 10, 15, 20, 30, 45, 60];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const phInput = (value: string) => new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16);

export default function SessionsPage() {
  const options = useSchoolOptions();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [selected, setSelected] = useState("");
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [subjectId, setSubjectId] = useState("");
  const [grade, setGrade] = useState(GRADES[4]);
  const [sections, setSections] = useState<string[]>([]);
  const [repeat, setRepeat] = useState("once");
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [teacherId, setTeacherId] = useState("");
  const [editing, setEditing] = useState<Session | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [stopRepeat, setStopRepeat] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const toast = useToast();
  const [late, setLate] = useState("15");
  const [startMode, setStartMode] = useState("now");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [now, setNow] = useState(0);

  const loadOverview = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/sessions", { cache: "no-store" });
      const data = await response.json() as Overview & { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to load classes.");
      setOverview(data);
      setSelected(current => data.sessions.some(item => item.id === current) ? current : data.sessions[0]?.id ?? "");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load classes.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void loadOverview();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [loadOverview]);

  const loadLive = useCallback(async (id: string) => {
    if (!id) {
      setLive(null);
      return;
    }
    try {
      const response = await fetch(`/api/admin/sessions?sessionId=${id}`, { cache: "no-store" });
      const data = await response.json() as Live & { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to load attendance.");
      setLive(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load attendance.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setNow(Date.now());
      void loadOverview();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadOverview]);
  // The attendance list refreshes by itself while a class is running.
  useEffect(() => {
    const first = window.setTimeout(() => void loadLive(selected), 0);
    const timer = selected ? window.setInterval(() => void loadLive(selected), 10_000) : undefined;
    return () => {
      window.clearTimeout(first);
      if (timer) window.clearInterval(timer);
    };
  }, [loadLive, selected]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!overview) return;
    const payload = {
      subjectId,
      grade: currentGrade,
      sections: currentGrade === "ALL" ? [] : sections,
      teacherId: teacherId || overview.currentUserId,
      lateAfterMinutes: late,
      weekdays: repeat === "weekly" ? weekdays : [],
      ...(editing ? { id: editing.id, action: "edit" } : {}),
    };
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/admin/sessions", editing ? "PATCH" : "POST", {
        ...payload,
        startsAt: startMode === "now" ? undefined : `${startsAt}:00+08:00`,
        endsAt: `${endsAt}:00+08:00`,
      });
      const data = await response.json() as { error?: string; id?: string; count?: number };
      if (!response.ok) throw new Error(data.error || "Unable to start the class.");
      await loadOverview();
      if (data.id) setSelected(data.id);
      setShowForm(false);
      setHistoryVersion(value => value + 1);
      toast(
        editing
          ? "Class session updated."
          : repeat === "weekly"
            ? "Weekly schedule saved."
            : startMode === "now" ? "Class started." : "Class scheduled.",
      );
      setEditing(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to start the class.");
    } finally {
      setBusy(false);
    }
  }

  function edit(row: Session) {
    setEditing(row);
    setShowForm(true);
    setSelected(row.id);
    setError("");
    setTeacherId(row.teacher_id);
    setSubjectId(row.subject?.id || "");
    setGrade(row.grade_level || "ALL");
    setSections(row.section ? [row.section] : []);
    setStartsAt(phInput(row.started_at));
    setEndsAt(row.scheduled_end_at ? phInput(row.scheduled_end_at) : "");
    setLate(String(row.late_after_minutes));
    setStartMode("scheduled");
    setRepeat("once");
    setWeekdays([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function end(action = "end") {
    setConfirmEnd(false);
    setStopRepeat(false);
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/admin/sessions", "PATCH", { id: selected, action });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to end the class.");
      setLive(null);
      await loadOverview();
      setHistoryVersion(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to end the class.");
    } finally {
      setBusy(false);
    }
  }

  const counts = useMemo(
    () => ({
      present: live?.records.filter(row => row.status === "Present").length ?? 0,
      late: live?.records.filter(row => row.status === "Late").length ?? 0,
      notYet: live?.notYet.length ?? 0,
    }),
    [live],
  );

  function exportCsv() {
    if (!live) return;
    const rows = live.records.map(row => [
      row.student?.full_name,
      row.student?.role === "Student" ? row.student.student_number : "",
      row.status,
      formatPhTime(row.scanned_at),
    ]);
    const missing = live.notYet.map(person => [person.full_name, person.student_number, "Not yet", ""]);
    const csv = [["Name", "Student ID", "Status", "Time"], ...rows, ...missing].map(row => row.map(csvCell).join(
      ",",
    )).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = `class-${live.session.subject?.code ?? "session"}-${live.session.grade_level}-${live.session.section}.csv`.replaceAll(
      " ",
      "-",
    );
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const session = selected === live?.session.id && overview?.sessions.some(item => item.id === selected)
    ? live?.session
    : undefined;
  const scheduled = Boolean(session && Date.parse(session.started_at) > now);
  const open = overview?.sessions ?? [];
  const isTeacher = overview?.role === "Teacher";
  const subjects = isTeacher
    ? [
      ...new Map(
        overview?.assignments.flatMap(item => item.subject ? [[item.subject.id, item.subject] as const] : []),
      ).values(),
    ]
    : overview?.subjects ?? [];
  const assigned = overview?.assignments.filter(item => item.subject?.id === subjectId) ?? [];
  const grades = isTeacher
    ? [
      ...new Set([...assigned.map(item => item.grade_level), ...(editing?.grade_level ? [editing.grade_level] : [])]),
    ].sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)))
    : GRADES;
  const currentGrade = grade === "ALL" || grades.includes(grade) ? grade : grades[0] ?? "";
  const availableSections = [
    ...new Set([
      ...(
        isTeacher
          ? assigned.filter(item => item.grade_level === currentGrade).map(item => item.section)
          : options.sections.filter(item => item.grade === currentGrade).map(item => item.section)
      ),
      ...(editing?.grade_level === currentGrade && editing.section ? [editing.section] : []),
    ]),
  ].sort();
  const canStart = Boolean(
    subjects.some(subject => subject.id === subjectId) && currentGrade && (currentGrade === "ALL" || sections.length),
  );
  if (!overview)
    return (
      <>
        <ManagementHeader title="Class sessions" description="Class schedules and teaching assignments." />
        {error ? <p role="alert" className="form-error">{error}</p> : (
          <div className="page-skeleton" role="status" aria-label="Loading classes"><Skeleton height={200} /></div>
        )}
      </>
    );
  return (
    <>
      <ManagementHeader
        title={isTeacher ? "My classes" : "Class sessions"}
        description="Start a class, schedule future dates, or review attendance."
      />
      {error && <p className="form-error" role="alert">{error}</p>}
      {isTeacher && (
        <section className="data-panel assignments-panel">
          <div className="management-toolbar">
            <h2>My teaching assignments</h2>
            <Link className="today-link" href="/admin/teacher-requests">Request an assignment</Link>
          </div>
          {overview.assignments.length ? (
            <ResponsiveTable label="My teaching assignments" headers={["Subject", "Grade", "Section"]}>
              {overview.assignments.map(item => (
                <tr key={item.id}>
                  <td><b>{item.subject?.code}</b><span className="record-detail">{item.subject?.name}</span></td>
                  <td>{item.grade_level}</td>
                  <td>{item.section}</td>
                </tr>
              ))}
            </ResponsiveTable>
          ) : (
            <EmptyState
              title="No teaching assignments yet"
              hint="Request a subject, grade and section to start scheduling classes."
            />
          )}
        </section>
      )}
      {open.length > 0 && (
        <div className="session-controls">
          <label>
            Active and upcoming sessions
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              {open.map(item => (
                <option key={item.id} value={item.id}>
                  {item.subject?.code}{" "}
                  ·{" "}
                  {item.grade_level ? item.grade_level + " " + item.section : "All grades"}{" "}
                  ·{" "}
                  {formatPhShort(item.started_at)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setShowForm(value => !value);
              setEditing(null);
            }}
          >
            {showForm ? "Close scheduler" : "New class schedule"}
          </button>
        </div>
      )}
      {!session && !showForm && selected && open.some(item => item.id === selected) ? (
        <section
          className="data-panel"
          role="status"
          aria-label="Loading class"
          style={{ padding: 24, display: "grid", gap: 14 }}
        >
          <Skeleton width="45%" height={22} />
          <Skeleton width="70%" />
          <Skeleton height={120} />
        </section>
      ) : session && !showForm ? (
        <>
          <section className="session-live" aria-live="polite">
            <div>
              <p className="session-live-tag">
                <i />
                {scheduled ? "Scheduled" : "Live now"}
                {session.repeat_id && " · Weekly"}
              </p>
              <h2>{session.subject?.code} · {session.subject?.name}</h2>
              <p>
                {session.grade_level ? [session.grade_level, session.section].join(" · ") : "All grades"}
                {session.teacher?.full_name ? ` · ${session.teacher.full_name}` : ""}{" "}
                ·{" "}
                {scheduled ? "starts" : "started"}{" "}
                {formatPhShort(session.started_at)}
                {session.scheduled_end_at ? ` · ends ${formatPhShort(session.scheduled_end_at)}` : ""}{" "}
                · Late after{" "}
                {session.late_after_minutes}{" "}
                min
              </p>
            </div>
            <div className="session-live-actions">
              <button onClick={() => void loadLive(selected)}><RefreshCw />Refresh</button>
              <button onClick={exportCsv}><Download />CSV</button>
              <button onClick={() => edit(session)}><Pencil />Edit</button>
              {session.repeat_id && <button onClick={() => setStopRepeat(true)}>Stop repeating</button>}
              <button className="danger" disabled={busy} onClick={() => setConfirmEnd(true)}>
                <Square />
                {scheduled ? "Cancel scheduled class" : "End class"}
              </button>
            </div>
          </section>
          <div className="admin-stats">
            <Stat icon={<UserCheck />} label="Present" value={counts.present} />
            <Stat icon={<Clock3 />} label="Late" value={counts.late} />
            <Stat icon={<UserX />} label="Not yet" value={counts.notYet} />
            <Stat icon={<Users />} label="Scanned in" value={live?.records.length ?? 0} />
          </div>
          <section className="data-panel">
            <SessionAttendance rows={live?.records || []} />
            {Boolean(live?.notYet.length) && (
              <details className="session-missing">
                <summary>{live?.notYet.length} registered students have not scanned in</summary>
                <ResponsiveTable label="Students not yet recorded" headers={["Name", "Student ID"]}>
                  {live?.notYet.map(person => (
                    <tr key={person.id}><td>{person.full_name}</td><td>{person.student_number}</td></tr>
                  ))}
                </ResponsiveTable>
              </details>
            )}
          </section>
        </>
      ) : (
        <section className="data-panel panel-form">
          <form className="session-form" onSubmit={start}>
            <div>
              <h2>{editing ? "Edit class session" : "Start or schedule a class"}</h2>
              <p>
                {editing
                  ? "Changes apply to this occurrence. Times are Philippine time (PHT)."
                  : "All times are Philippine time (PHT)."}
              </p>
            </div>
            {!isTeacher && (
              <label>
                Teacher
                <select
                  required
                  value={teacherId || overview?.currentUserId || ""}
                  onChange={event => setTeacherId(event.target.value)}
                >
                  {editing && !(overview?.teachers || []).some(person => person.id === editing.teacher_id) && (
                    <option value={editing.teacher_id}>{editing.teacher?.full_name || "Assigned teacher"}</option>
                  )}
                  {(overview?.teachers || []).map(person => (
                    <option key={person.id} value={person.id}>
                      {person.full_name}
                      {person.id === overview?.currentUserId ? " (me)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Subject
              <select
                value={subjectId}
                onChange={event => {
                  setSubjectId(event.target.value);
                  setSections([]);
                }}
                required
              >
                <option value="">Select subject</option>
                {subjects.map(item => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}
              </select>
            </label>
            <label>
              Grade level
              <select
                value={currentGrade}
                onChange={event => {
                  setGrade(event.target.value);
                  setSections([]);
                }}
                required
              >
                {!grades.length && <option value="">Select a subject first</option>}
                <option value="ALL">No specific grade level</option>
                {grades.map(option => <option key={option}>{option}</option>)}
              </select>
            </label>
            {
              currentGrade &&
              currentGrade !== "ALL" &&
              (
                editing ? (
                  <label>
                    Section
                    <select required value={sections[0] || ""} onChange={event => setSections([event.target.value])}>
                      <option value="">Select section</option>
                      {availableSections.map(option => <option key={option}>{option}</option>)}
                    </select>
                  </label>
                ) : <SectionToggles sections={availableSections} selected={sections} onChange={setSections} />
              )
            }
            {!editing && (
              <label>
                Start class
                <select value={startMode} onChange={e => setStartMode(e.target.value)}>
                  <option value="now">Start now</option>
                  <option value="scheduled">Choose start date and time</option>
                </select>
              </label>
            )}
            {startMode === "scheduled" && (
              <label>
                Starts at (PHT)
                <TextInput
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={e => setStartsAt(e.target.value)}
                />
              </label>
            )}
            <label>
              Ends at (PHT)
              <TextInput type="datetime-local" required value={endsAt} onChange={e => setEndsAt(e.target.value)} />
            </label>
            {!editing && (
              <label>
                Repeat
                <select value={repeat} onChange={event => setRepeat(event.target.value)}>
                  <option value="once">Only once</option>
                  <option value="weekly">Weekly on selected days</option>
                </select>
              </label>
            )}
            {!editing && repeat === "weekly" && (
              <fieldset className="section-checklist">
                <legend>Repeat on</legend>
                {DAYS.map((day, index) => {
                  const value = String(index + 1);
                  return (
                    <label key={day}>
                      <input
                        type="checkbox"
                        checked={weekdays.includes(value)}
                        onChange={event => setWeekdays(current =>
                          event.target.checked ? [...current, value] : current.filter(item => item !== value))}
                      />
                      {day}
                    </label>
                  );
                })}
              </fieldset>
            )}
            <label>
              Mark Late after
              <select value={late} onChange={e => setLate(e.target.value)}>
                {[...new Set([...LATE_OPTIONS, Number(late)])].sort((a, b) => a - b).map(minutes => (
                  <option key={minutes} value={minutes}>{minutes} minutes</option>
                ))}
              </select>
            </label>
            <button
              className="primary"
              disabled={
                busy ||
                !canStart ||
                !endsAt ||
                (startMode === "scheduled" && !startsAt) ||
                (repeat === "weekly" && !weekdays.length)
              }
            >
              <Play />
              {busy
                ? "Saving…"
                : editing
                  ? "Save changes"
                  : repeat === "weekly"
                    ? "Save weekly schedule"
                    : startMode === "now" ? "Start class" : "Schedule class"}
            </button>
          </form>
        </section>
      )}
      <ConfirmDialog
        open={confirmEnd}
        title={scheduled ? "Cancel this scheduled session?" : "End this class session?"}
        message="This class leaves the kiosk’s session picker. Students can still record attendance by choosing the subject."
        confirmLabel={scheduled ? "Cancel session" : "End class"}
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => void end()}
      />
      <ConfirmDialog
        open={stopRepeat}
        title="Stop this weekly schedule?"
        message="Future occurrences will be removed. Existing attendance records are preserved."
        confirmLabel="Stop repeating"
        onCancel={() => setStopRepeat(false)}
        onConfirm={() => void end("stop-repeat")}
      />
      <SessionHistory
        refresh={`${historyVersion}:${overview?.sessions.map(item=>item.id).join(",") || ""}`}
        onEdit={edit}
        onChange={loadOverview}
      />
    </>
  );
}
