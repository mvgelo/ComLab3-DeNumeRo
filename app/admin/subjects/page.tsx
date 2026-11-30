"use client";
import TextInput from "@/app/components/TextInput";
import ListFilters from "@/app/components/ListFilters";
import EditListActions from "@/app/components/EditListActions";
import useBulkEdit from "@/app/components/useBulkEdit";
import { matchesSearch } from "@/lib/search";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import { FormEvent, useCallback, useEffect, useState } from "react";
import ManagementHeader from "../ManagementHeader";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import EmptyState from "@/app/components/ui/EmptyState";
import { useToast } from "@/app/components/ui/Toast";
import { sendJson } from "@/lib/http";

type Subject = { created_at: string; id: string; code: string; name: string };

export default function SubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<Subject | null>(null);
  const [search, setSearch] = useState("");
  const toast = useToast();
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/subjects", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSubjects(data.subjects || []);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load subjects.");
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  const editor = useBulkEdit(subjects, "/api/subjects", load);
  const filtered = editor.rows.filter(row => matchesSearch([row.code, row.name], search));

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/subjects", "POST", Object.fromEntries(new FormData(form)));
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      form.reset();
      toast("Subject added.");
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to add subject.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(subject: Subject) {
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/subjects", "DELETE", { id: subject.id });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      toast("Subject removed.");
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to remove subject.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ManagementHeader
        title="Official subjects"
        description="Manage the subjects available for attendance and teaching assignments."
      />
      <div className="admin-columns">
        <section className="data-panel management-panel form-panel">
          <div className="management-form">
            <h2>Add official subject</h2>
            {error && <p className="form-error" role="alert">{error}</p>}
            <form className="auth-form" onSubmit={create}>
              <div className="form-two">
                <label>Subject code<TextInput name="code" placeholder="e.g. PR2" required /></label>
                <label>
                  Official subject name
                  <TextInput name="name" placeholder="e.g. Practical Research 2" required />
                </label>
              </div>
              <button className="primary-button" disabled={busy}>Add official subject</button>
            </form>
          </div>
        </section>
        <section className="data-panel management-panel">
          <div className="management-toolbar">
            <h2>Registered subjects</h2>
            <ListFilters placeholder="Search subjects…" search={search} onSearch={setSearch} />
            <EditListActions
              editing={editor.editing}
              busy={editor.busy}
              count={editor.dirty.length}
              onEdit={editor.begin}
              onSave={() => void editor.save()}
              onCancel={editor.cancel}
              label="subjects"
            />
          </div>
          {editor.error && <p className="form-error" role="alert">{editor.error}</p>}
          <ResponsiveTable
            label="Official subjects"
            bulk={{
              kind: "subjects",
              onDone: async () => {
                editor.cancel();
                await load();
              },
              editing: editor.editing,
              disabled: editor.busy || editor.dirty.length > 0,
              message: "These subjects will leave the selectors. Linked attendance records remain.",
            }}
            headers={["Subject", "Code", "Action"]}
          >
            {filtered.map(subject => (
              <tr key={subject.id}>
                <td>
                  {editor.editing ? (
                    <TextInput
                      aria-label={`Name for ${subject.code}`}
                      value={subject.name}
                      disabled={editor.busy}
                      onChange={event => editor.change(subject.id, { name: event.target.value })}
                    />
                  ) : subject.name}
                </td>
                <td>
                  {editor.editing ? (
                    <TextInput
                      aria-label={`Code for ${subject.name}`}
                      value={subject.code}
                      disabled={editor.busy}
                      onChange={event => editor.change(subject.id, { code: event.target.value })}
                    />
                  ) : subject.code}
                </td>
                <td>
                  <div className="row-actions">
                    <button
                      className="danger"
                      disabled={busy || editor.editing}
                      onClick={() => setPendingRemoval(subject)}
                    >
                      Remove
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </ResponsiveTable>
          {!filtered.length && <EmptyState title="No subjects match" hint="Add a subject or clear your filters." />}
        </section>
      </div>
      <ConfirmDialog
        open={Boolean(pendingRemoval)}
        title="Remove subject?"
        message={pendingRemoval
          ? `Remove ${pendingRemoval.name} from the official subjects? Previous attendance will be kept.`
          : ""}
        confirmLabel="Remove"
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => {
          const target = pendingRemoval;
          setPendingRemoval(null);
          if (target) void remove(target);
        }}
      />
    </>
  );
}
