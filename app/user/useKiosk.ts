import { useCallback, useRef, useState } from "react";
import { deviceCode } from "@/lib/device-code";
import type {
  Contact,
  DoneInfo,
  LiveSession,
  PendingLoan,
  ScanTarget,
  Step,
  StudentInfo,
  Subject,
  VisitorInput,
} from "./types";
import { guestDetailsError, type GuestDetails } from "@/lib/guest";
import { MAX_LOAN_DAYS, phDay } from "@/lib/school";
import { sendJson } from "@/lib/http";

const EMPTY_CONTACT: Contact = { phone: "", email: "", facebook: "" };
const phToday = () => phDay();
const phTime = (iso?: string) => new Date(iso ?? Date.now()).toLocaleString("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "long",
  timeStyle: "short",
});
const countContacts = (contact: Contact) => [
  contact.phone,
  contact.email,
  contact.facebook,
].filter(value => value.trim()).length;

// All kiosk state and actions live here; screens in screens.tsx only render.
export function useKiosk() {
  const [step, setStep] = useState<Step>("idle");
  const [scan, setScan] = useState<ScanTarget>(null);
  const [student, setStudent] = useState<StudentInfo | null>(null);
  const [personQr, setPersonQr] = useState("");
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [pending, setPending] = useState<PendingLoan[]>([]);
  const [guest, setGuest] = useState<(GuestDetails & { key: string }) | null>(null);
  const [loadingChoices, setLoadingChoices] = useState(false);
  const [approvalPin, setApprovalPin] = useState("");
  const [deviceQr, setDeviceQr] = useState("");
  const [deviceType, setDeviceType] = useState("");
  const [approvalQr, setApprovalQr] = useState("");
  const [contact, setContact] = useState<Contact>(EMPTY_CONTACT);
  const [editContact, setEditContact] = useState(false);
  const [returnDate, setReturnDate] = useState(phToday);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<DoneInfo | null>(null);
  const [revision, setRevision] = useState(0);
  const submitting = useRef(false);
  const startedAt = useRef<number | null>(null);
  const lookup = useRef<AbortController | null>(null);

  const startTiming = useCallback(() => {
    startedAt.current ??= performance.now();
  }, []);

  const loadSessions = useCallback(async (info: StudentInfo) => {
    const controller = new AbortController();
    lookup.current = controller;
    setSessions([]);
    setSubjects([]);
    setSessionId("");
    setSubjectId("");
    setLoadingChoices(true);
    try {
      const params = new URLSearchParams({ scope: "upcoming", grade: info.grade, section: info.section });
      const [classResponse, subjectResponse] = await Promise.all([
        fetch("/api/kiosk/sessions?" + params, { cache: "no-store", signal: controller.signal }),
        fetch("/api/subjects", { cache: "no-store", signal: controller.signal }),
      ]);
      if (!classResponse.ok || !subjectResponse.ok) throw new Error("Unable to load attendance choices.");
      const [classes, official] = await Promise.all([classResponse.json(), subjectResponse.json()]);
      if (controller.signal.aborted) return;
      const available = (official.subjects ?? []) as Subject[];
      setSubjects(available);
      setSessions(
        ((classes.sessions ?? []) as LiveSession[]).filter(item => available.some(subject =>
          subject.id === item.subjectId)),
      );
    } catch {
      if (!controller.signal.aborted) setError("Unable to load attendance choices. Try refreshing.");
    } finally {
      if (!controller.signal.aborted) setLoadingChoices(false);
    }
  }, []);

  const reset = useCallback(() => {
    lookup.current?.abort();
    startedAt.current = null;
    submitting.current = false;
    setStudent(null);
    setPersonQr("");
    setDeviceQr("");
    setDeviceType("");
    setApprovalQr("");
    setApprovalPin("");
    setSessions([]);
    setSessionId("");
    setSubjects([]);
    setSubjectId("");
    setPending([]);
    setGuest(null);
    setLoadingChoices(false);
    setContact(EMPTY_CONTACT);
    setEditContact(false);
    setReturnDate(phToday());
    setError("");
    setDone(null);
    setScan(null);
    setSaving(false);
    setRevision(value => value + 1);
    setStep("idle");
  }, []);

  const go = useCallback((next: Step) => {
    lookup.current?.abort();
    setLoadingChoices(false);
    setError("");
    setScan(null);
    if (next === "borrow" || next === "return") {
      setDeviceQr("");
      setDeviceType("");
      setApprovalQr("");
      setApprovalPin("");
    }
    if (next === "attendance" && student) void loadSessions(student);
    if (next === "pending" && student) {
      const controller = new AbortController();
      lookup.current = controller;
      setPending([]);
      setLoadingChoices(true);
      void (async () => {
        try {
          const response = await sendJson(
            "/api/kiosk/pending-loans",
            "POST",
            {
              fullName: student.fullName,
              studentNumber: student.lrn,
              grade: student.grade,
              section: student.section,
              strand: student.strand,
              personQr,
            },
            { signal: controller.signal },
          );
          const data = await response.json();
          if (controller.signal.aborted) return;
          if (!response.ok) throw new Error(data.error);
          setPending(data.loans ?? []);
        } catch (failure) {
          if (!controller.signal.aborted)
            setError(failure instanceof Error ? failure.message : "Unable to load pending loans.");
        } finally {
          if (!controller.signal.aborted) setLoadingChoices(false);
        }
      })();
    }
    if (next !== "idle") startTiming();
    setStep(next);
  }, [loadSessions, personQr, startTiming, student]);

  function startGuest(details: GuestDetails) {
    const issue = guestDetailsError(details);
    if (issue) {
      setError(issue);
      return;
    }
    setGuest({ ...details, key: crypto.randomUUID() });
    setContact(EMPTY_CONTACT);
    setEditContact(true);
    go("borrow");
  }

  const beginSession = useCallback((info: StudentInfo, qr: string) => {
    const saved: Contact = { phone: info.phone, email: info.email, facebook: info.facebook };
    setStudent(info);
    setPersonQr(qr);
    setContact(saved);
    setEditContact(countContacts(saved) < 2);
    startTiming();
    setError("");
    setStep("choose");
  }, [startTiming]);

  const loadStudent = useCallback(async (value: string) => {
    const response = await fetch(`/api/student?code=${encodeURIComponent(value)}`);
    const data = await response.json() as Partial<StudentInfo> & { error?: string };
    if (!response.ok || !data.fullName || !data.lrn) {
      setError(data.error || "We couldn’t find that ID.");
      setStep("notfound");
      return;
    }
    beginSession(
      {
        fullName: data.fullName,
        lrn: data.lrn,
        role: data.role || "Student",
        grade: data.grade || "",
        section: data.section || "",
        strand: data.strand || "",
        phone: data.phone || "",
        email: data.email || "",
        facebook: data.facebook || "",
      },
      value.startsWith("STUDENT:") ? value : "",
    );
  }, [beginSession]);

  const onScan = useCallback(async (value: string) => {
    startTiming();
    try {
      if (scan === "approval") {
        if (!value.startsWith("ADMIN:")) setError("That is not a valid administrator approval QR code.");
        else {
          setApprovalQr(value);
          setError("");
        }
      } else if (scan === "device") {
        const asset = deviceCode(value);
        if (!asset) {
          setError("Scan the device asset QR, not an email, student ID QR or approval QR.");
          return;
        }
        const response = await fetch(`/api/equipment?code=${encodeURIComponent(asset)}`);
        const data = await response.json() as { type?: string; assetCode?: string; status?: string; error?: string };
        if (!response.ok || !data.assetCode || !deviceCode(data.assetCode))
          setError(data.error || "That device is not registered.");
        else if (step === "borrow" && data.status !== "Available")
          setError(`${data.assetCode} is ${String(data.status).toLowerCase()} right now. Choose another device.`);
        else if (step === "return" && data.status === "Available")
          setError(`${data.assetCode} is not checked out, so there is nothing to return.`);
        else {
          setDeviceType(data.type || "");
          setDeviceQr(data.assetCode.toUpperCase());
          setError("");
        }
      } else if (scan === "person") await loadStudent(value);
    } catch {
      setError("Unable to look up this QR code. Please try again.");
      setStep(current => current === "idle" ? "notfound" : current);
    } finally {
      setScan(null);
    }
  }, [loadStudent, scan, startTiming, step]);

  const send = useCallback(async (
    path: string,
    payload: Record<string, string>,
    title: string,
    fallbackName: string,
  ) => {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError("");
    const body: Record<string, string> = { submissionKey: crypto.randomUUID(), ...payload };
    if (startedAt.current !== null) body.durationMs = String(Math.round(performance.now() - startedAt.current));
    try {
      const response = await sendJson(path, "POST", body);
      const result = await response.json() as {
        error?: string;
        fullName?: string;
        recordedAt?: string;
        status?: string;
      };
      if (!response.ok) {
        setError(result.error || "Unable to save the record.");
        return;
      }
      setDone({
        title: result.status === "Late" ? `${title} · Late` : title,
        details: `${result.fullName || fallbackName} · ${phTime(result.recordedAt)} (PHT)`,
      });
      setRevision(value => value + 1);
      setStep("done");
    } catch {
      setError("Unable to connect to the server. Please try again.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }, []);

  const closeScan = useCallback(() => setScan(null), []);
  const chooseDevice = useCallback((assetCode: string, type: string) => {
    setDeviceQr(assetCode.toUpperCase());
    setDeviceType(type);
    setError("");
  }, []);

  const submitAttendance = useCallback(async () => {
    if (!student) return;
    const selection: Record<string, string> | null = sessionId && sessions.some(item => item.id === sessionId)
      ? { sessionId }
      : subjectId && subjects.some(item => item.id === subjectId) ? { subjectId, attendanceMode: "subject" } : null;
    if (!selection) {
      setError("Choose a session or subject.");
      return;
    }
    await send(
      "/api/kiosk/attendance",
      {
        role: "Student",
        fullName: student.fullName,
        studentNumber: student.lrn,
        grade: student.grade,
        section: student.section,
        strand: student.strand,
        ...selection,
        personQr,
      },
      "Attendance recorded",
      student.fullName,
    );
  }, [personQr, send, sessionId, sessions, student, subjectId, subjects]);

  const submitBorrow = useCallback(async () => {
    if (!student && !guest) return;
    if (!deviceQr) {
      setError("Scan or choose a device first.");
      return;
    }
    if (countContacts(contact) < 2) {
      setEditContact(true);
      setError("Add at least two contact details (phone, email or Facebook).");
      return;
    }
    if (returnDate < phToday() || returnDate > phDay(MAX_LOAN_DAYS)) {
      setError(`Choose a return date from today up to ${MAX_LOAN_DAYS} days ahead.`);
      return;
    }
    const loan = { ...contact, serialCode: deviceQr, returnDate };
    if (guest) {
      if (!/^\d{6}$/.test(approvalPin)) {
        setError("An administrator must enter their six-digit PIN.");
        return;
      }
      await send(
        "/api/kiosk/borrowing",
        {
          ...loan,
          borrowerType: "guest",
          fullName: guest.fullName,
          organization: guest.organization,
          visitorKind: guest.visitorKind,
          visitorLrn: guest.visitorLrn,
          submissionKey: guest.key,
          approvalPin,
        },
        "Guest loan recorded",
        `${guest.fullName} · ${deviceQr}`,
      );
    } else if (student) {
      await send(
        "/api/kiosk/borrowing",
        {
          ...loan,
          fullName: student.fullName,
          studentNumber: student.lrn,
          grade: student.grade,
          section: student.section,
          strand: student.strand,
          personQr,
        },
        "Borrowing recorded",
        `${student.fullName} · ${deviceQr}`,
      );
    }
  }, [approvalPin, contact, deviceQr, guest, personQr, returnDate, send, student]);

  const submitReturn = useCallback(async () => {
    if (!deviceCode(deviceQr)) {
      setError(
        "Enter the device asset code, for example CL3-01. Email addresses and identity QR codes cannot be used here.",
      );
      return;
    }
    if (!approvalQr && !/^\d{6}$/.test(approvalPin)) {
      setError("Scan the staff approval QR or enter the 6-digit PIN.");
      return;
    }
    await send(
      "/api/kiosk/return",
      { serialCode: deviceQr, ...(approvalQr ? { approvalQr } : { approvalPin }) },
      "Device returned",
      deviceQr,
    );
  }, [approvalPin, approvalQr, deviceQr, send]);

  const submitManual = useCallback(async (info: StudentInfo) => {
    setSaving(true);
    setError("");
    try {
      const response = await sendJson("/api/kiosk/verify-student", "POST", { ...info, studentNumber: info.lrn });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to verify details.");
      beginSession(info, "");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to verify details.");
    } finally {
      setSaving(false);
    }
  }, [beginSession]);

  const submitVisitor = useCallback(async (visitor: VisitorInput) => {
    startTiming();
    await send(
      "/api/kiosk/attendance",
      {
        role: visitor.role,
        fullName: visitor.fullName,
        childName: visitor.childName,
        childGrade: visitor.childGrade,
        childSection: visitor.childSection,
      },
      "Attendance recorded",
      visitor.fullName,
    );
  }, [send, startTiming]);

  async function submitGuestAttendance(details: GuestDetails, sessionId: string) {
    const issue = guestDetailsError(details);
    if (issue) {
      setError(issue);
      return;
    }
    await send(
      "/api/kiosk/attendance",
      { role: "Guest", ...details, sessionId },
      "Guest attendance recorded",
      details.fullName,
    );
  }

  return {
    step,
    scan,
    student,
    guest,
    personQr,
    sessions,
    sessionId,
    subjects,
    subjectId,
    pending,
    loadingChoices,
    approvalPin,
    deviceQr,
    deviceType,
    approvalQr,
    contact,
    editContact,
    returnDate,
    error,
    saving,
    done,
    revision,
    contactCount: countContacts(contact),
    today: phToday(),
    maxDate: phDay(MAX_LOAN_DAYS),
    go,
    reset,
    startGuest,
    openScan: setScan,
    closeScan,
    onScan,
    chooseDevice,
    pickSession: (id: string) => {
      setSessionId(id);
      setSubjectId("");
    },
    pickSubject: (id: string) => {
      setSubjectId(id);
      setSessionId("");
    },
    setApprovalPin,
    setDeviceQr,
    setContact,
    setEditContact,
    setReturnDate,
    setError,
    submitAttendance,
    submitBorrow,
    submitReturn,
    submitManual,
    submitVisitor,
    submitGuestAttendance,
  };
}

export type Kiosk = ReturnType<typeof useKiosk>;
