"use client";
import BrandMarks from "@/app/components/BrandMarks";
import { EXTERNAL_STUDENT, VISITOR_KINDS } from "@/lib/guest";
import TextInput from "@/app/components/TextInput";
import SecretInput from "@/app/components/SecretInput";
import { GRADES } from "@/lib/school";
import { Skeleton } from "@/app/components/ui/Skeleton";
import AcademicSelect, { useSchoolOptions } from "@/app/components/AcademicSelect";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import StudentQrCard from "@/app/components/StudentQrCard";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  ClipboardCheck,
  Laptop,
  PackageCheck,
  Printer,
  QrCode,
  RefreshCw,
  UserRound,
  ListChecks,
} from "lucide-react";
import { AvailableNow, useDeviceCounts, useLiveSessions } from "./devices";
import type { Kiosk } from "./useKiosk";
import type { StudentInfo } from "./types";

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "?";

function PhClock() {
  const [text, setText] = useState("");
  useEffect(() => {
    const tick = () => setText(
      new Date().toLocaleString("en-PH", {
        timeZone: "Asia/Manila",
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }),
    );
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 20_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  return <span suppressHydrationWarning>{text ? `${text} · PHT` : ""}</span>;
}

const FLOW = ["Scan ID", "Choose", "Confirm"];

function Steps({ k }: { k: Kiosk }) {
  const current = k.step === "done" ? FLOW.length : k.step === "choose" || k.step === "pending" ? 1 : 2;
  return (
    <ol className="kx-steps" aria-label="Progress">
      {FLOW.map((label, index) => {
        const state = index < current ? "done" : index === current ? "current" : "todo";
        return (
          <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
            <i>{state === "done" ? <Check size={14} aria-hidden="true" /> : index + 1}</i>
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Shell({ k, photo, children }: {
  k: Kiosk;
  photo: "welcome" | "attendance" | "inventory";
  children: ReactNode;
}) {
  return (
    <main className="kx" data-photo={photo}>
      <div className="kx-bg" aria-hidden="true" />
      <header className="kx-head">
        <Link href="/" className="kx-brand">
          <BrandMarks />
          <div><b>Computer Laboratory 3: DiNumeRo</b><small>Dayap National Integrated High School</small></div>
        </Link>
        {k.student && ["choose", "pending", "attendance", "borrow", "return", "done"].includes(k.step) && (
          <Steps k={k} />
        )}
        {k.step === "idle" ? <Link href="/" className="kx-link"><ArrowLeft aria-hidden="true" /> Back to home</Link> : (
          <button type="button" className="kx-link" onClick={k.reset}>Start over</button>
        )}
      </header>
      <section className="kx-body">{children}</section>
      <footer className="kx-foot"><span>Need help? Ask your teacher or lab volunteer.</span><PhClock /></footer>
    </main>
  );
}

const ErrorLine = ({ k }: { k: Kiosk }) => <p className="kx-error" role="alert" hidden={!k.error}>{k.error}</p>;

// ---------- idle: scan once ----------
export function Idle({ k }: { k: Kiosk }) {
  const counts = useDeviceCounts(k.revision);
  const live = useLiveSessions(k.revision);
  return (
    <div className="kx-idle">
      <div className="kx-copy">
        <p className="kx-eyebrow">Welcome to Computer Laboratory 3: DiNumeRo</p>
        <h1>Scan your ID to begin</h1>
        <p className="kx-lede">
          Scan your ID for attendance or borrowing. Returning a device needs only the device and administrator approval.
        </p>
        <div className="kx-actions">
          <button type="button" className="kx-btn lime" onClick={() => k.openScan("person")}>
            <QrCode aria-hidden="true" />
            Scan my ID
          </button>
          <button type="button" className="kx-btn ghost" onClick={() => k.go("manual")}>No QR? Enter my details</button>
          <button type="button" className="kx-btn white" onClick={() => k.go("return")}>
            <PackageCheck aria-hidden="true" />
            Return a device
          </button>
        </div>
        <div className="kx-visitor-paths">
          <button type="button" onClick={() => k.go("visitor")}>
            <UserRound aria-hidden="true" />
            <span><b>Teacher or parent</b><small>Record a school visit</small></span>
            <span aria-hidden="true">→</span>
          </button>
          <button type="button" onClick={() => k.go("guest")}>
            <ClipboardCheck aria-hidden="true" />
            <span><b>Guest services</b><small>Attendance and borrowing</small></span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <ErrorLine k={k} />
      </div>
      <aside className="kx-side">
        <button type="button" className="kx-scanzone" onClick={() => k.openScan("person")}>
          <span aria-hidden="true"><QrCode /></span>
          <b>Tap to scan your ID QR</b>
          <small>The camera opens when you tap</small>
        </button>
        <div className="kx-glass kx-live">
          <span className="kx-live-label">Now in session</span>
          {live.length ? live.slice(0, 3).map(item => (
            <p key={item.id}>
              <b>{item.subjectCode} · {item.grade} {item.section}</b>
              <small>{item.teacherName}</small>
            </p>
          )) : <p><small>No class is open right now.</small></p>}
        </div>
        <div className="kx-glass">
          <div className="kx-row">
            <span>Devices available</span>
            <b>{counts ? `${counts.available} of ${counts.total}` : "—"}</b>
          </div>
        </div>
      </aside>
    </div>
  );
}

// ---------- manual entry (no QR) ----------
export function Manual({ k }: { k: Kiosk }) {
  const options = useSchoolOptions();
  const [form, setForm] = useState({ lrn: "", fullName: "", grade: "", section: "", strand: "" });
  const set = (key: keyof typeof form) => (value: string) => setForm(current => ({ ...current, [key]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const info: StudentInfo = {
      fullName: form.fullName.trim(),
      lrn: form.lrn.trim(),
      role: "Student",
      grade: form.grade,
      section: form.section.trim(),
      strand: form.strand.trim(),
      phone: "",
      email: "",
      facebook: "",
    };
    void k.submitManual(info);
  }

  return (
    <>
    <ConfirmDialog
      kiosk
      open={Boolean(k.offer) && k.step === "manual"}
      title="Do you want to register your information in the system?"
      message="We couldn’t find your Student ID/LRN. If you choose Yes, you add your contact details and get your own QR code, so next time you only need to scan it. If you choose No, your visit is still recorded, but your details are not saved."
      confirmLabel="Yes, register me"
      cancelLabel="No, just record my visit"
      danger={false}
      onConfirm={k.startRegistration}
      onCancel={k.skipRegistration}
    />
    <form className="kx-card narrow" onSubmit={submit}>
      <h2>Enter your details</h2>
      <Field label="Student ID / LRN">
        <TextInput
          placeholder="e.g. 123456789012"
          pattern="[0-9]{12}"
          maxLength={12}
          required
          value={form.lrn}
          onChange={e => set("lrn")(e.target.value)}
          inputMode="numeric"
          autoComplete="off"
        />
      </Field>
      <Field label="Full name">
        <TextInput
          placeholder="e.g. Juan M. Dela Cruz"
          required
          value={form.fullName}
          onChange={e => set("fullName")(e.target.value)}
          autoComplete="off"
        />
      </Field>
      <div className="kx-two">
        <Field label="Grade level">
          <select
            required
            value={form.grade}
            onChange={e => {
              set("grade")(e.target.value);
              set("section")("");
            }}
          >
            <option value="">Select grade</option>
            {GRADES.map(grade => <option key={grade}>{grade}</option>)}
          </select>
        </Field>
        <Field label="Section">
          <AcademicSelect
            label="Section"
            required
            value={form.section}
            onChange={set("section")}
            options={options.sections.filter(item => item.grade === form.grade).map(item => item.section)}
          />
        </Field>
      </div>
      <Field label="Strand (optional)">
        <AcademicSelect
          label="Strand"
          value={form.strand}
          onChange={set("strand")}
          options={options.strands}
        />
      </Field>
      <ErrorLine k={k} />
      <button className="kx-btn green" type="submit" disabled={k.saving}>
        {k.saving ? "Checking details…" : "Continue"}
      </button>
      {options.error && (
        <p className="kx-error" role="alert">
          {options.error}{" "}
          <button type="button" onClick={options.retry}>Retry</button>
        </p>
      )}
      <button className="kx-btn plain" type="button" onClick={k.reset}>Back</button>
    </form>
    </>
  );
}

// ---------- register: contact details for a student who is new to the system ----------
export function Register({ k }: { k: Kiosk }) {
  const [contact, setContact] = useState({ phone: "", email: "", facebook: "" });
  const set = (key: keyof typeof contact) => (value: string) => setContact(current => ({ ...current, [key]: value }));
  const person = k.offer;
  if (!person) return null;
  return (
    <form className="kx-card narrow" onSubmit={event => { event.preventDefault(); void k.submitRegistration(contact); }}>
      <h2>Finish registering</h2>
      <dl className="kx-facts">
        <div><dt>Student</dt><dd>{person.fullName}</dd></div>
        <div><dt>Student ID / LRN</dt><dd>{person.lrn}</dd></div>
        <div><dt>Grade & section</dt><dd>{[person.grade, person.section, person.strand].filter(Boolean).join(" · ")}</dd></div>
      </dl>
      <p className="kx-muted">Add at least two ways to reach you. They are used when you borrow a device.</p>
      <div className="kx-two">
        <Field label="Phone">
          <TextInput type="tel" value={contact.phone} onChange={e => set("phone")(e.target.value)} placeholder="09171234567" autoComplete="off" />
        </Field>
        <Field label="Facebook profile link">
          <TextInput type="url" name="facebook" value={contact.facebook} onChange={e => set("facebook")(e.target.value)} placeholder="https://www.facebook.com/juan.delacruz" autoComplete="off" />
        </Field>
      </div>
      <Field label="Email">
        <TextInput type="email" value={contact.email} onChange={e => set("email")(e.target.value)} placeholder="e.g. juan@example.com" autoComplete="off" />
      </Field>
      <ErrorLine k={k} />
      <button className="kx-btn green" type="submit" disabled={k.saving}>
        {k.saving ? "Registering…" : "Register and get my QR"}
      </button>
      <button className="kx-btn plain" type="button" disabled={k.saving} onClick={k.cancelRegistration}>Back</button>
    </form>
  );
}

// ---------- registered: show the new QR ----------
export function Registered({ k }: { k: Kiosk }) {
  const person = k.registered;
  if (!person) return null;
  const { info } = person;
  return (
    <div className="kx-two-col kx-registered">
      <div className="kx-card kx-qr-panel">
        <StudentQrCard student={{ id: person.id, full_name: info.fullName, student_number: info.lrn, grade_level: info.grade, section: info.section, strand: info.strand }} />
      </div>
      <div className="kx-card">
        <h2>You’re registered, {info.fullName.split(" ")[0]}!</h2>
        <p className="kx-take-photo"><Camera aria-hidden="true" />Take a photo of your QR code.</p>
        <p className="kx-muted">Next time, scan it at the kiosk instead of typing your details.</p>
        <div className="kx-print">
          <b>Want a printed copy?</b>
          {k.printState === "sent" ? (
            <p className="kx-sent" role="status"><Check aria-hidden="true" />Request sent. The administrators will print your QR.</p>
          ) : (
            <button type="button" className="kx-btn ghost-dark" disabled={k.printState === "sending"} onClick={() => void k.requestPrintedCopy()}>
              <Printer aria-hidden="true" />
              {k.printState === "sending" ? "Sending request…" : "Request a printed copy from the administrators"}
            </button>
          )}
          <small className="kx-muted small">This may take a few days. You can come back later to collect it.</small>
        </div>
        <ErrorLine k={k} />
        <button type="button" className="kx-btn green" onClick={k.continueRegistered}>Continue</button>
      </div>
    </div>
  );
}

// ---------- visitor (teacher / parent) ----------
export function Visitor({ k }: { k: Kiosk }) {
  const options = useSchoolOptions();
  const [role, setRole] = useState<"Teacher" | "Parent">("Teacher");
  const [form, setForm] = useState({ fullName: "", childName: "", childGrade: "", childSection: "" });
  const set = (key: keyof typeof form) => (value: string) => setForm(current => ({ ...current, [key]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    void k.submitVisitor({
      role,
      ...form,
      fullName: form.fullName.trim(),
      childName: form.childName.trim(),
      childSection: form.childSection.trim(),
    });
  }

  return (
    <form className="kx-card narrow" onSubmit={submit}>
      <h2>Record a visit</h2>
      <div className="kx-segment" role="group" aria-label="Visitor type">
        {(["Teacher", "Parent"] as const).map(option => (
          <button type="button" key={option} aria-pressed={role === option} onClick={() => setRole(option)}>
            {option}
          </button>
        ))}
      </div>
      <Field label="Your full name">
        <TextInput
          placeholder="e.g. Juan M. Dela Cruz"
          required
          value={form.fullName}
          onChange={e => set("fullName")(e.target.value)}
          autoComplete="off"
        />
      </Field>
      {role === "Parent" && (
        <>
          <Field label="Child’s full name">
            <TextInput
              placeholder="e.g. Juan M. Dela Cruz"
              required
              value={form.childName}
              onChange={e => set("childName")(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <div className="kx-two">
            <Field label="Child’s grade">
              <select
                required
                value={form.childGrade}
                onChange={e => {
                  set("childGrade")(e.target.value);
                  set("childSection")("");
                }}
              >
                <option value="">Select grade</option>
                {GRADES.map(grade => <option key={grade}>{grade}</option>)}
              </select>
            </Field>
            <Field label="Child’s section">
              <AcademicSelect
                label="Section"
                required
                value={form.childSection}
                onChange={set("childSection")}
                options={options.sections.filter(item => item.grade === form.childGrade).map(item => item.section)}
              />
            </Field>
          </div>
        </>
      )}
      <ErrorLine k={k} />
      <button className="kx-btn green" type="submit" disabled={k.saving}>
        {k.saving ? "Saving…" : "Record visit"}
      </button>
      {options.error && (
        <p className="kx-error" role="alert">
          {options.error}{" "}
          <button type="button" onClick={options.retry}>Retry</button>
        </p>
      )}
      <button className="kx-btn plain" type="button" onClick={k.reset}>Back</button>
    </form>
  );
}

// ---------- choose ----------
export function Choose({ k }: { k: Kiosk }) {
  const student = k.student;
  if (!student) return null;
  const tiles = [
    {
      step: "attendance" as const,
      title: "Record attendance",
      hint: "Pick your class and confirm",
      icon: <ClipboardCheck aria-hidden="true" />,
      hot: true,
    },
    {
      step: "borrow" as const,
      title: "Borrow a device",
      hint: "Scan the device QR",
      icon: <Laptop aria-hidden="true" />,
      hot: false,
    },
    {
      step: "return" as const,
      title: "Return a device",
      hint: "Needs staff approval",
      icon: <PackageCheck aria-hidden="true" />,
      hot: false,
    },
  ];
  return (
    <div className="kx-center">
      <div className="kx-greet">
        <span className="kx-avatar" aria-hidden="true">{initials(student.fullName)}</span>
        <div>
          <h1>Hi, {student.fullName}</h1>
          <p>{[student.grade, student.section].filter(Boolean).join(" · ") || "Student"}{student.unregistered ? " · Not registered" : ""}</p>
        </div>
      </div>
      <div className="kx-tiles">
        {tiles.map(tile => (
          <button
            key={tile.step}
            type="button"
            className={`kx-tile ${tile.hot ? "hot" : ""}`}
            onClick={() => k.go(tile.step)}
          >
            <span className="kx-tile-icon">{tile.icon}</span>
            <b>{tile.title}</b>
            <small>{tile.hint}</small>
          </button>
        ))}
      </div>
      <button className="kx-btn ghost" type="button" onClick={() => k.go("pending")}>
        <ListChecks aria-hidden="true" />
        View my pending loans
      </button>
      <button type="button" className="kx-textlink" onClick={k.reset}>
        Not{" "}
        {student.fullName.split(" ")[0]}
        ? Start over
      </button>
    </div>
  );
}

// ---------- attendance ----------
export function Attendance({ k }: { k: Kiosk }) {
  const student = k.student;
  if (!student) return null;
  const subjectPicker = <Field label={k.sessions.length ? "Pick the subject instead" : "Choose your subject"}>
    <select value={k.subjectId} onChange={event => k.pickSubject(event.target.value)}>
      <option value="">{k.subjects.length ? "Select a subject" : "No official subjects available"}</option>
      {k.subjects.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
    </select>
  </Field>;
  return (
    <div className="kx-card">
      <h2>Confirm attendance</h2>
      <dl className="kx-facts">
        <div><dt>Student</dt><dd>{student.fullName}</dd></div>
        <div>
          <dt>Grade & section</dt>
          <dd>{[student.grade, student.section].filter(Boolean).join(" · ") || "—"}</dd>
        </div>
      </dl>
      {k.loadingChoices ? (
        <div role="status" aria-label="Loading attendance choices" style={{ display: "grid", gap: 10 }}>
          <Skeleton height={66} />
          <Skeleton height={66} />
        </div>
      ) : (
        <>
          {k.sessions.length > 0 && (
            <fieldset className="kx-sessions">
              <legend>Choose your class</legend>
              {k.sessions.map(item => (
                <label key={item.id} className="kx-session">
                  <input
                    type="radio"
                    name="class-session"
                    checked={k.sessionId === item.id}
                    onChange={() => k.pickSession(item.id)}
                  />
                  <b>{item.subjectName}</b>
                  <small>
                    {item.subjectCode}{" "}
                    ·{" "}
                    {item.teacherName}{" "}
                    ·{" "}
                    {new Date(item.startedAt).toLocaleTimeString("en-PH", {
                      timeZone: "Asia/Manila",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </small>
                  <span className={item.active ? "badge" : "badge soon"}>
                    {item.active ? "In session" : "Scheduled"}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {k.sessions.length > 0 ? (
            <details open={Boolean(k.subjectId)}>
              <summary className="kx-inline">My class isn’t listed</summary>
              {subjectPicker}
            </details>
          ) : subjectPicker}
        </>
      )}
      <button type="button" className="kx-inline" onClick={() => k.go("attendance")} disabled={k.loadingChoices}>
        <RefreshCw size={15} aria-hidden="true" />{" "}
        Refresh classes
      </button>
      <ErrorLine k={k} />
      <button
        className="kx-btn green"
        type="button"
        disabled={k.saving || k.loadingChoices || (!k.sessionId && !k.subjectId)}
        onClick={() => void k.submitAttendance()}
      >
        {k.saving ? "Saving…" : "Confirm attendance"}
      </button>
      <button className="kx-btn plain" type="button" onClick={() => k.go("choose")}>Back</button>
    </div>
  );
}

export function PendingLoans({ k }: { k: Kiosk }) {
  return (
    <section className="kx-card narrow">
      <h2>My pending loans</h2>
      {k.loadingChoices ? (
        <div role="status" aria-label="Loading your loans" style={{ display: "grid", gap: 10 }}>
          <Skeleton height={62} />
          <Skeleton height={62} />
        </div>
      ) : k.pending.length > 0 ? (
        <ul className="kx-loan-list">
          {k.pending.map(loan => (
            <li key={loan.equipment?.asset_code} className={loan.due_at && loan.due_at < k.today ? "late" : ""}>
              <div>
                <b>{loan.equipment?.asset_code}</b>
                <small>{loan.equipment?.device_type || loan.equipment?.name}</small>
              </div>
              <div>
                <small>{loan.due_at && loan.due_at < k.today ? "Overdue" : "Due"}</small>
                <strong>
                  {loan.due_at
                    ? new Date(loan.due_at + "T00:00:00+08:00").toLocaleDateString("en-PH", {
                      timeZone: "Asia/Manila",
                      dateStyle: "medium",
                    })
                    : "—"}
                </strong>
              </div>
            </li>
          ))}
        </ul>
      ) : !k.error && <p className="kx-empty">You have no devices to return.</p>}
      <ErrorLine k={k} />
      {k.error && <button type="button" className="kx-inline" onClick={() => k.go("pending")}>Try again</button>}
      <button type="button" className="kx-btn plain" onClick={() => k.go("choose")}>Back</button>
    </section>
  );
}

export function GuestBorrower({ k }: { k: Kiosk }) {
  const [name, setName] = useState(k.guest?.fullName || "");
  const [visitorKind, setVisitorKind] = useState(k.guest?.visitorKind || "");
  const [visitorLrn, setVisitorLrn] = useState(k.guest?.visitorLrn || "");
  const [visitorGrade, setVisitorGrade] = useState(k.guest?.visitorGrade || "");
  const [visitorSection, setVisitorSection] = useState(k.guest?.visitorSection || "");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [organization, setOrganization] = useState(k.guest?.organization || "");
  const [sessions, setSessions] = useState<{ id: string; subjectName: string; startedAt: string }[]>([]);
  const [session, setSession] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/kiosk/organizations?q=" + encodeURIComponent(organization), {
          signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          if (!controller.signal.aborted) setSuggestions(data.organizations);
        }
      } catch {
        /* Manual organization entry is always available. */
      }
    }, 150);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [organization]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/kiosk/sessions?scope=guest", { signal: controller.signal })
      .then(response => response.ok ? response.json() : { sessions: [] })
      .then(data => {
        if (!controller.signal.aborted) setSessions(data.sessions || []);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return (
    <form
      className="kx-card narrow"
      onSubmit={event => {
        event.preventDefault();
        const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        const details = {
          fullName: name.trim(),
          organization: organization.trim(),
          visitorKind,
          visitorLrn: visitorKind === EXTERNAL_STUDENT ? visitorLrn : "",
          visitorGrade: visitorKind === EXTERNAL_STUDENT ? visitorGrade.trim() : "",
          visitorSection: visitorKind === EXTERNAL_STUDENT ? visitorSection.trim() : "",
        };
        if (action === "borrow") k.startGuest(details);
        else void k.submitGuestAttendance(details, session);
      }}
    >
      <h2>Guest services</h2>
      <Field label="Full name">
        <TextInput
          value={name}
          onChange={event => setName(event.target.value)}
          placeholder="e.g. Maria L. Santos"
          required
        />
      </Field>
      <Field label="Visitor role">
        <select required value={visitorKind} onChange={event => setVisitorKind(event.target.value)}>
          <option value="">Select your role</option>
          {VISITOR_KINDS.map(kind => <option key={kind}>{kind}</option>)}
        </select>
      </Field>
      {visitorKind === EXTERNAL_STUDENT && (
        <Field label="Learner Reference Number (LRN)">
          <TextInput
            required
            inputMode="numeric"
            pattern="[0-9]{12}"
            maxLength={12}
            title="Enter exactly 12 digits"
            placeholder="e.g. 123456789012"
            value={visitorLrn}
            onChange={event => setVisitorLrn(event.target.value)}
          />
        </Field>
      )}
      {visitorKind === EXTERNAL_STUDENT && (
        <div className="kx-two">
          <Field label="Grade or year level">
            <TextInput required maxLength={40} placeholder="e.g. Grade 10" value={visitorGrade} onChange={event => setVisitorGrade(event.target.value)} />
          </Field>
          <Field label="Section">
            <TextInput required maxLength={40} placeholder="e.g. Rizal" value={visitorSection} onChange={event => setVisitorSection(event.target.value)} />
          </Field>
        </div>
      )}
      <Field label="School or organization">
        <TextInput
          list="known-organizations"
          autoComplete="off"
          value={organization}
          onChange={event => setOrganization(event.target.value)}
          placeholder="e.g. Laguna National High School"
          maxLength={150}
          required
        />
        <datalist id="known-organizations">{suggestions.map(name => <option key={name} value={name} />)}</datalist>
      </Field>
      {sessions.length > 0 && (
        <Field label="Open session for attendance (optional)">
          <select value={session} onChange={event => setSession(event.target.value)}>
            <option value="">General visit</option>
            {sessions.map(row => (
              <option key={row.id} value={row.id}>
                {row.subjectName}{" "}
                ·{" "}
                {new Date(row.startedAt).toLocaleTimeString("en-PH", {
                  timeZone: "Asia/Manila",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </option>
            ))}
          </select>
        </Field>
      )}
      <ErrorLine k={k} />
      <button type="submit" value="attendance" className="kx-btn green" disabled={k.saving}>
        {k.saving ? "Recording…" : "Record guest attendance"}
      </button>
      <button type="submit" value="borrow" className="kx-btn plain" disabled={k.saving}>Borrow as a guest</button>
      <button type="button" className="kx-btn plain" onClick={k.reset}>Back</button>
    </form>
  );
}

// ---------- device scan block shared by borrow + return ----------
function DeviceScan({ k, label, title }: { k: Kiosk; label: string; title?: string }) {
  return (
    <div className="kx-card">
      {title && <h2>{title}</h2>}
      <button
        type="button"
        className={`kx-scanzone ink ${k.deviceQr ? "ok" : ""}`}
        onClick={() => k.openScan("device")}
      >
        <span aria-hidden="true">{k.deviceQr ? <Check /> : <QrCode />}</span>
        <b>{k.deviceQr ? `Device ready: ${k.deviceQr}` : label}</b>
        <small>{k.deviceQr ? (k.deviceType || "Tap to scan a different device") : "Tap to open the camera"}</small>
      </button>
      <Field label="Or type the asset code">
        <TextInput
          name="device-asset-code"
          aria-label="Device asset code"
          inputMode="text"
          autoCapitalize="characters"
          spellCheck={false}
          value={k.deviceQr}
          onChange={e => k.setDeviceQr(e.target.value.toUpperCase())}
          placeholder="e.g. CL3-01"
          autoComplete="off"
        />
      </Field>
    </div>
  );
}

// ---------- borrow ----------
export function Borrow({ k }: { k: Kiosk }) {
  const person = k.guest || k.student;
  if (!person) return null;
  const set = (key: "phone" | "email" | "facebook") => (value: string) => k.setContact({ ...k.contact, [key]: value });
  const saved = [k.contact.phone, k.contact.email, k.contact.facebook].filter(Boolean);
  return (
    <div className="kx-two-col">
      <div className="kx-stack">
        <DeviceScan k={k} title="Choose a device" label="Scan the device QR" />
        <AvailableNow
          refreshKey={k.revision}
          selected={k.deviceQr}
          onPick={device => k.chooseDevice(device.assetCode, device.type || device.name)}
        />
      </div>
      <div className="kx-card">
        <h2>{k.guest ? "Guest loan details" : "Borrow details"}</h2>
        <dl className="kx-facts">
          <div><dt>Borrower</dt><dd>{person.fullName}</dd></div>
          {k.guest && <div><dt>Organization</dt><dd>{k.guest.organization}</dd></div>}
        </dl>
        <Field label="Return by">
          <TextInput
            type="date"
            min={k.today}
            max={k.maxDate}
            value={k.returnDate}
            onChange={e => k.setReturnDate(e.target.value)}
            required
          />
        </Field>
        <div className="kx-contact">
          <div className="kx-row">
            <b>Contact details</b>
            {k.contactCount >= 2 && (
              <button type="button" className="kx-inline" onClick={() => k.setEditContact(!k.editContact)}>
                {k.editContact ? "Done" : "Edit"}
              </button>
            )}
          </div>
          {!k.editContact && k.contactCount >= 2 ? <p className="kx-muted">On file: {saved.join(" · ")}</p> : (
            <>
              <div className="kx-two">
                <Field label="Phone">
                  <TextInput
                    type="tel"
                    value={k.contact.phone}
                    onChange={e => set("phone")(e.target.value)}
                    placeholder="09171234567"
                  />
                </Field>
                <Field label="Facebook profile link">
                  <TextInput
                    type="url"
                    name="facebook"
                    placeholder="https://www.facebook.com/juan.delacruz"
                    value={k.contact.facebook}
                    onChange={e => set("facebook")(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Email">
                <TextInput
                  placeholder="e.g. juan@example.com"
                  type="email"
                  value={k.contact.email}
                  onChange={e => set("email")(e.target.value)}
                />
              </Field>
            </>
          )}
        </div>
        {k.guest && (
          <Field label="Administrator approval PIN">
            <SecretInput
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={k.approvalPin}
              onChange={event => k.setApprovalPin(event.target.value.replace(/\D/g, ""))}
              placeholder="Enter 6 digits"
            />
          </Field>
        )}
        <ErrorLine k={k} />
        <button
          className="kx-btn green"
          type="button"
          disabled={k.saving || !k.deviceQr || Boolean(k.guest && k.approvalPin.length !== 6)}
          onClick={() => void k.submitBorrow()}
        >
          {k.saving ? "Saving…" : "Confirm borrow"}
        </button>
        <button className="kx-btn plain" type="button" onClick={() => k.go(k.guest ? "guest" : "choose")}>Back</button>
      </div>
    </div>
  );
}

// ---------- return ----------
export function Return({ k }: { k: Kiosk }) {
  return (
    <div className="kx-two-col">
      <DeviceScan k={k} title="Return a device" label="Scan the device you’re returning" />
      <div className="kx-card">
        <h2>Staff approval</h2>
        <button
          type="button"
          className={`kx-scanzone ink ${k.approvalQr ? "ok" : ""}`}
          onClick={() => k.openScan("approval")}
        >
          <span aria-hidden="true">{k.approvalQr ? <Check /> : <UserRound />}</span>
          <b>{k.approvalQr ? "Approval scanned" : "Scan staff approval QR"}</b>
          <small>{k.approvalQr ? "Tap to scan again" : "Tap to open the camera"}</small>
        </button>
        <p className="kx-muted small kx-or">— or —</p>
        <Field label="Administrator PIN (6 digits)">
          <SecretInput
            name="return-approval-pin"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            autoComplete="new-password"
            value={k.approvalPin}
            onChange={e => k.setApprovalPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="Enter 6 digits"
          />
        </Field>
        <ErrorLine k={k} />
        <button
          className="kx-btn green"
          type="button"
          disabled={k.saving || !k.deviceQr || (!k.approvalQr && k.approvalPin.length !== 6)}
          onClick={() => void k.submitReturn()}
        >
          {k.saving ? "Saving…" : k.approvalQr || k.approvalPin.length === 6 ? "Complete return" : "Approval required"}
        </button>
        <button className="kx-btn plain" type="button" onClick={() => k.student ? k.go("choose") : k.reset()}>
          Back
        </button>
      </div>
    </div>
  );
}

// ---------- done (auto-resets) ----------
export function Done({ k }: { k: Kiosk }) {
  return (
    <div className="kx-center kx-done" role="status">
      <span className="kx-check" aria-hidden="true"><Check strokeWidth={3} /></span>
      <h1>{k.done?.title ?? "Done"}</h1>
      <p className="kx-lede">{k.done?.details}</p>
      <div className="kx-progress" aria-hidden="true"><i /></div>
      <button type="button" className="kx-btn white" onClick={k.reset}>Done</button>
    </div>
  );
}

// ---------- not found ----------
export function NotFound({ k }: { k: Kiosk }) {
  return (
    <div className="kx-center kx-done" role="alert">
      <span className="kx-check warn" aria-hidden="true"><AlertTriangle /></span>
      <h1>We couldn’t find that ID</h1>
      <p className="kx-lede">{k.error || "The QR may be damaged, or your ID is not registered yet."}</p>
      <div className="kx-actions">
        <button
          type="button"
          className="kx-btn lime"
          onClick={() => {
            k.go("idle");
            k.openScan("person");
          }}
        >
          Scan again
        </button>
        <button type="button" className="kx-btn ghost" onClick={() => k.go("manual")}>Enter my details</button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="kx-field"><span>{label}</span>{children}</label>;
}
