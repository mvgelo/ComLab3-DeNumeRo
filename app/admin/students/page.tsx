"use client";
import AcademicSelect, { useSchoolOptions } from "@/app/components/AcademicSelect";
import TextInput from "@/app/components/TextInput";
import ListFilters from "@/app/components/ListFilters";
import { matchesSearch } from "@/lib/search";
import { needsStrand } from "@/lib/validation";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import { useCallback, useEffect, useMemo, useState } from "react";
import RegisterModal from "../RegisterModal";
import ManagementHeader from "../ManagementHeader";
import { Printer, QrCode, Save, Trash2 } from "lucide-react";
import Modal from "@/app/components/ui/Modal";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import EmptyState from "@/app/components/ui/EmptyState";
import TableSkeleton from "@/app/components/ui/TableSkeleton";
import { useToast } from "@/app/components/ui/Toast";
import { GRADES, schoolYear } from "@/lib/school";
import StudentQrCard from "@/app/components/StudentQrCard";
import { sendJson } from "@/lib/http";

type Student = {
  created_at: string;
  registered_at: string | null;
  qr_print_requested_at: string | null;
  id: string;
  student_number: string;
  full_name: string;
  grade_level: string;
  section: string;
  strand: string | null;
  phone: string | null;
  email: string | null;
  facebook: string | null;
  status: "Active" | "Inactive";
};

export default function RegisteredStudentsPage() {
  const options = useSchoolOptions();
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Student | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [gradeFilter, setGradeFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [strandFilter, setStrandFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [printFilter, setPrintFilter] = useState("");
  const [registering, setRegistering] = useState(false);
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState<string[]>([]);
  const load = useCallback(async () => {
    setLoading(true);
    const response = await fetch("/api/admin/students", { cache: "no-store" });
    const data = await response.json() as { students?: Student[]; canEdit?: boolean; error?: string };
    if (!response.ok) setError(data.error || "Unable to load students.");
    else {
      setStudents(data.students ?? []);
      setCanEdit(Boolean(data.canEdit));
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  const sectionOptions = [
    ...new Set(
      students.filter(row => !gradeFilter || row.grade_level === gradeFilter).map(row => row.section).filter(Boolean),
    ),
  ].sort();
  const strandOptions = [...new Set(students.flatMap(row => row.strand ? [row.strand] : []))].sort();
  const rows = useMemo(
    () => students.filter(student =>
      (!gradeFilter || student.grade_level === gradeFilter) &&
      (!sectionFilter || student.section === sectionFilter) &&
      (!strandFilter || student.strand === strandFilter) &&
      (!statusFilter || student.status === statusFilter) &&
      (!printFilter || Boolean(student.qr_print_requested_at)) &&
      matchesSearch(
        [
          student.full_name,
          student.student_number,
          student.grade_level,
          student.section,
          student.strand,
          student.status,
          ...(canEdit ? [student.phone, student.email, student.facebook] : []),
        ],
        search,
      )),
    [students, search, canEdit, gradeFilter, sectionFilter, strandFilter, statusFilter, printFilter],
  );
  // One section per school year, newest first. A student belongs to the year they were registered in.
  const groups = useMemo(() => {
    const byYear = new Map<string, Student[]>();
    for (const student of rows) {
      const year = schoolYear(student.registered_at ?? student.created_at);
      byYear.set(year, [...(byYear.get(year) ?? []), student]);
    }
    return [...byYear.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [rows]);
  const printRequests = students.filter(student => student.qr_print_requested_at).length;

  async function save() {
    setSaving(true);
    setError("");
    try {
      const records = students.filter(student => dirty.includes(student.id)).map(student => ({
        id: student.id,
        name: student.full_name,
        studentNumber: student.student_number,
        grade: student.grade_level,
        section: student.section,
        strand: student.strand || "",
        status: student.status,
        phone: student.phone || "",
        email: student.email || "",
        facebook: student.facebook || "",
      }));
      const response = await sendJson("/api/admin/students", "PATCH", { records });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save changes.");
      setEditing(false);
      setDirty([]);
      toast("Student changes saved.");
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save changes.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(student: Student) {
    setDeleting(true);
    setError("");
    const response = await sendJson("/api/admin/students", "DELETE", { id: student.id });
    const result = await response.json() as { error?: string };
    if (!response.ok) setError(result.error || "Unable to delete student.");
    else {
      toast("Student deleted.");
      await load();
    }
    setDeleting(false);
    setPendingDelete(null);
  }

  async function markPrinted(student: Student) {
    setError("");
    const response = await sendJson("/api/admin/students/print-request", "DELETE", { id: student.id });
    const result = await response.json() as { error?: string };
    if (!response.ok) setError(result.error || "Unable to update the request.");
    else {
      toast("Print request cleared.");
      await load();
    }
  }

  function update(id: string, field: keyof Student, value: string) {
    setDirty(current => Array.from(new Set([...current, id])));
    setStudents(current => current.map(student =>
      student.id === id
        ? {
          ...student,
          ...(field === "grade_level" ? { section: "" } : {}),
          [field]: value,
          ...(["grade_level", "section"].includes(field) ? { status: "Active" as const } : {}),
        }
        : student));
  }

  const headers = [
    "Student",
    "Student ID",
    "Grade",
    "Section",
    "Strand",
    ...(canEdit ? ["Contact details"] : []),
    "Status",
    "Actions",
  ];
  const bulk = canEdit
    ? {
      kind: "students",
      onDone: async () => {
        setEditing(false);
        setDirty([]);
        await load();
      },
      editing,
      disabled: saving || dirty.length > 0,
      message: "This removes the selected student accounts, invalidates their QR cards, and deletes their attendance and loan history.",
    }
    : undefined;

  const renderRow = (student: Student) => (
            <tr key={student.id}>
              <td>
                {editing ? (
                  <TextInput
                    required
                    aria-label={`Name for ${student.student_number}`}
                    value={student.full_name}
                    disabled={saving}
                    onChange={event => update(student.id, "full_name", event.target.value)}
                  />
                ) : (
                  <>
                    <b>{student.full_name}</b>
                    {student.qr_print_requested_at && <span className="chip warn print-chip">Print requested</span>}
                  </>
                )}
              </td>
              <td>
                {editing ? (
                  <TextInput
                    required
                    aria-label={`LRN for ${student.full_name}`}
                    inputMode="numeric"
                    pattern="[0-9]{12}"
                    maxLength={12}
                    value={student.student_number}
                    disabled={saving}
                    onChange={event => update(student.id, "student_number", event.target.value)}
                  />
                ) : <code>{student.student_number}</code>}
              </td>
              <td>
                {!editing ? student.grade_level : (
                  <select
                    aria-label={`Grade for ${student.full_name}`}
                    value={student.grade_level}
                    disabled={!canEdit || !editing || saving}
                    onChange={e => update(student.id, "grade_level", e.target.value)}
                  >
                    {GRADES.map(grade => <option key={grade}>{grade}</option>)}
                  </select>
                )}
              </td>
              <td>
                {!editing ? student.section : (
                  <AcademicSelect
                    required
                    label="Section"
                    value={student.section}
                    disabled={!canEdit || !editing || saving}
                    onChange={value => update(student.id, "section", value)}
                    options={options.sections.filter(item =>
                      item.grade === student.grade_level).map(item => item.section)}
                    allowCustom
                  />
                )}
              </td>
              <td>
                {!editing ? (student.strand || "—") : (
                  <AcademicSelect
                    required={needsStrand(student.grade_level)}
                    label="Strand"
                    value={student.strand || ""}
                    disabled={!canEdit || !editing || saving}
                    onChange={value => update(student.id, "strand", value)}
                    options={options.strands}
                    allowCustom
                  />
                )}
              </td>
              {canEdit && (
                <td className="student-contact-cell">
                  {editing ? (
                    <div className="student-contact-fields">
                      <TextInput
                        type="tel"
                        aria-label={"Phone for " + student.full_name}
                        value={student.phone || ""}
                        placeholder="e.g. 09171234567"
                        disabled={saving}
                        onChange={event => update(student.id, "phone", event.target.value)}
                      />
                      <TextInput
                        type="email"
                        aria-label={"Email for " + student.full_name}
                        value={student.email || ""}
                        placeholder="e.g. juan@example.com"
                        disabled={saving}
                        onChange={event => update(student.id, "email", event.target.value)}
                      />
                      <TextInput
                        type="url"
                        aria-label={"Facebook link for " + student.full_name}
                        value={student.facebook || ""}
                        placeholder="Facebook profile link"
                        disabled={saving}
                        onChange={event => update(student.id, "facebook", event.target.value)}
                      />
                    </div>
                  ) : (
                    <div className="student-contact-values">
                      {[student.phone, student.email, student.facebook].filter(Boolean).map(value => (
                        <span key={value}>{value}</span>
                      ))}
                      {!(student.phone || student.email || student.facebook) && "—"}
                    </div>
                  )}
                </td>
              )}
              <td>
                {!editing ? (
                  <span className={`chip ${student.status === "Active" ? "ok" : "mute"}`}>{student.status}</span>
                ) : (
                  <select
                    aria-label={`Status for ${student.full_name}`}
                    value={student.status}
                    disabled={!canEdit || !editing || saving}
                    onChange={e => update(student.id, "status", e.target.value)}
                  >
                    <option>Active</option>
                    <option>Inactive</option>
                  </select>
                )}
              </td>
              <td>
                <div className="row-actions">
                  <button onClick={() => setSelected(student)}><QrCode />QR</button>
                  {canEdit && student.qr_print_requested_at && (
                    <button disabled={editing} onClick={() => void markPrinted(student)}><Printer />Mark printed</button>
                  )}
                  {canEdit && (
                    <button className="danger" onClick={() => setPendingDelete(student)}><Trash2 />Delete</button>
                  )}
                </div>
              </td>
            </tr>
  );

  return (
    <>
      <ManagementHeader
        title="Registered students"
        description="Manage student details, registration status, and QR copies, grouped by school year. Accounts expire three years after creation."
      />
      <section className="data-panel management-panel">
        <div className="management-toolbar students-toolbar">
          <ListFilters placeholder="Search students…" search={search} onSearch={setSearch} />
          <div className="directory-filters">
            <label>
              Grade level
              <select
                value={gradeFilter}
                disabled={editing}
                onChange={event => {
                  setGradeFilter(event.target.value);
                  setSectionFilter("");
                }}
              >
                <option value="">All grades</option>
                {GRADES.map(grade => <option key={grade}>{grade}</option>)}
              </select>
            </label>
            <label>
              Section
              <select value={sectionFilter} disabled={editing} onChange={event => setSectionFilter(event.target.value)}>
                <option value="">All sections</option>
                {sectionOptions.map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>
              Strand
              <select value={strandFilter} disabled={editing} onChange={event => setStrandFilter(event.target.value)}>
                <option value="">All strands</option>
                {strandOptions.map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>
              Status
              <select value={statusFilter} disabled={editing} onChange={event => setStatusFilter(event.target.value)}>
                <option value="">All statuses</option>
                <option>Active</option>
                <option>Inactive</option>
              </select>
            </label>
            <label>
              QR copies
              <select value={printFilter} disabled={editing} onChange={event => setPrintFilter(event.target.value)}>
                <option value="">All students</option>
                <option value="requested">Print requested ({printRequests})</option>
              </select>
            </label>
          </div>
          {canEdit && (
            <div className="row-actions directory-toolbar">
              <button className="primary" disabled={editing} onClick={() => setRegistering(true)}>Add student</button>
              {editing ? (
                <>
                  <button disabled={saving || !dirty.length} onClick={() => void save()}>
                    <Save />
                    {saving ? "Saving..." : `Save changes (${dirty.length})`}
                  </button>
                  <button
                    disabled={saving}
                    onClick={() => {
                      setEditing(false);
                      setDirty([]);
                      void load();
                    }}
                  >
                    Cancel
                  </button>
                </>
              ) : <button onClick={() => setEditing(true)}>Edit students</button>}
            </div>
          )}
        </div>
        {error && <p className="form-error">{error}</p>}
        {loading && !students.length ? (
          <ResponsiveTable label="Registered students" headers={headers}>
            <TableSkeleton columns={headers.length} />
          </ResponsiveTable>
        ) : groups.map(([year, list]) => (
          <section className="staff-group year-group" key={year} aria-label={year}>
            <h3>{year} <small>{list.length} {list.length === 1 ? "student" : "students"}</small></h3>
            <ResponsiveTable
              label={`Registered students ${year}`}
              selectionKey={[year, search, gradeFilter, sectionFilter, strandFilter, statusFilter, printFilter].join("|")}
              bulk={bulk}
              headers={headers}
            >
              {list.map(student => renderRow(student))}
            </ResponsiveTable>
          </section>
        ))}
        {!loading && !rows.length && (
          <EmptyState title="No students found" hint="Change the filters or add a student." />
        )}
      </section>
      {registering && (
        <RegisterModal kind="student" onClose={() => setRegistering(false)} onSaved={() => void load()} />
      )}
      {selected && (
        <Modal title={selected.full_name} onClose={() => setSelected(null)} hideTitle>
          <StudentQrCard student={selected} />
        </Modal>
      )}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete ${pendingDelete?.full_name ?? "this student"}?`}
        message="This permanently removes the registration, attendance, and borrowing history and invalidates this QR code. This cannot be undone."
        confirmLabel={deleting ? "Deleting…" : "Delete student"}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={() => {
          if (pendingDelete && !deleting) void remove(pendingDelete);
        }}
      />
    </>
  );
}
