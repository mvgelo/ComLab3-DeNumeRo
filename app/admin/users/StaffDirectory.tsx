"use client";
import { useCallback, useEffect, useState } from "react";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import TextInput from "@/app/components/TextInput";
import ListFilters from "@/app/components/ListFilters";
import EditListActions from "@/app/components/EditListActions";
import useBulkEdit from "@/app/components/useBulkEdit";
import AssignmentsEditor, { type AssignmentDraft } from "../AssignmentsEditor";
import { matchesSearch } from "@/lib/search";
import { sendJson } from "@/lib/http";
import { QrCode } from "lucide-react";
import StaffQrModal from "./StaffQrModal";

type Staff = {
  id: string;
  full_name: string;
  role: "Admin" | "Teacher";
  created_at: string;
  assignments: AssignmentDraft[];
  teacher_assignments: { subject_id: string; grade_level: string; section: string }[];
};
type Subject = { id: string; code: string; name: string };

export default function StaffDirectory({ refresh, subjects }: { refresh: number; subjects: Subject[] }) {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [currentId, setCurrentId] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<Staff | null>(null);
  const [busy, setBusy] = useState(false);
  const [qrFor, setQrFor] = useState<Staff | null>(null);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setStaff(
        (data.staff || []).map((person: Staff) => ({
          ...person,
          assignments: person.teacher_assignments.map(a => ({
            subjectId: a.subject_id,
            grade: a.grade_level,
            section: a.section,
          })),
        })),
      );
      setCurrentId(data.currentUserId);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load staff.");
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, refresh]);
  const editor = useBulkEdit(staff, "/api/admin/users", load, row => ({
    id: row.id,
    fullName: row.full_name,
    role: row.role,
    assignments: row.assignments,
  }));
  const rows = editor.rows.filter(row => matchesSearch(
    [
      row.full_name,
      row.role,
      ...row.assignments.flatMap(a => [a.grade, a.section, subjects.find(s => s.id === a.subjectId)?.name]),
    ],
    search,
  ));

  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      const response = await sendJson("/api/admin/users", "DELETE", { id: deleting.id });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDeleting(null);
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to delete account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="staff-directory">
      <div className="management-toolbar">
        <h2>Registered staff</h2>
        <ListFilters placeholder="Search staff…" search={search} onSearch={setSearch} />
        <EditListActions
          editing={editor.editing}
          busy={editor.busy}
          count={editor.dirty.length}
          onEdit={editor.begin}
          onSave={() => void editor.save()}
          onCancel={editor.cancel}
          label="staff"
        />
      </div>
      <p className="panel-note">Your own permissions must be edited by another administrator.</p>
      {(error || editor.error) && <p role="alert" className="form-error">{error || editor.error}</p>}
      {(["Teacher", "Admin"] as const).map(group => {
        const groupRows = rows.filter(row => staff.find(person => person.id === row.id)?.role === group);
        const title = group === "Teacher" ? "Teachers" : "Administrators";
        return (
          <section className="staff-group" key={group}>
            <h3>{title} <small>{groupRows.length}</small></h3>
            <ResponsiveTable
              label={title}
              selectionKey={title + search}
              bulk={{
                kind: "staff",
                onDone: async () => {
                  editor.cancel();
                  await load();
                },
                omit: [currentId],
                editing: editor.editing,
                disabled: editor.busy || editor.dirty.length > 0,
                message: "This removes the selected staff accounts and their sign-in access.",
              }}
              headers={["Name", "Role", "Teaching assignments", "Actions"]}
            >
              {groupRows.map(row => (
                <tr key={row.id}>
                  <td>
                    {editor.editing ? (
                      <TextInput
                        aria-label={`Name for ${row.full_name}`}
                        value={row.full_name}
                        disabled={editor.busy || row.id === currentId}
                        onChange={event => editor.change(row.id, { full_name: event.target.value })}
                      />
                    ) : row.full_name}
                  </td>
                  <td>
                    {editor.editing ? (
                      <select
                        aria-label={`Role for ${row.full_name}`}
                        value={row.role}
                        disabled={editor.busy || row.id === currentId}
                        onChange={event => editor.change(row.id, { role: event.target.value as Staff["role"] })}
                      >
                        <option value="Admin">Administrator</option>
                        <option>Teacher</option>
                      </select>
                    ) : row.role}
                  </td>
                  <td className={editor.editing ? "assignments-cell" : "cell-wrap"}>
                    {row.role === "Teacher"
                      ? (
                        editor.editing ? (
                          <AssignmentsEditor
                            value={row.assignments}
                            subjects={subjects}
                            disabled={editor.busy || row.id === currentId}
                            onChange={assignments => editor.change(row.id, { assignments })}
                          />
                        ) : row.assignments.map(a => `${subjects.find(s=>s.id===a.subjectId)?.code||"Retired subject"} / ${a.grade} / ${a.section}`).join(
                          "; ",
                        )
                      )
                      : "Full administration"}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button disabled={editor.editing} onClick={() => setQrFor(row)}><QrCode />QR</button>
                      <button
                        className="danger"
                        disabled={editor.editing || busy || row.id === currentId}
                        onClick={() => setDeleting(row)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </ResponsiveTable>
            {!groupRows.length && <p className="no-records">No {title.toLowerCase()} found.</p>}
          </section>
        );
      })}
      {qrFor && <StaffQrModal person={qrFor} onClose={() => setQrFor(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete staff account?"
        message={`Delete ${deleting?.full_name||"this staff member"}'s account and sign-in access? This cannot be undone.`}
        confirmLabel={busy ? "Deleting…" : "Delete account"}
        onCancel={() => {
          if (!busy) setDeleting(null);
        }}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
