"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import ManagementHeader from "../ManagementHeader";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import ListFilters from "@/app/components/ListFilters";
import TextInput from "@/app/components/TextInput";
import { matchesSearch } from "@/lib/search";
import { sendJson } from "@/lib/http";

type Choice = { id: string; kind: string; grade: string; label: string };

export default function SchoolChoices() {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [kind, setKind] = useState("section");
  const [grade, setGrade] = useState("GRADE 7");
  const [label, setLabel] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Choice | null>(null);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/school-choices", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setChoices(data.choices || []);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load choices.");
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function mutate(method: string, body: object) {
    setBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/admin/school-choices", method, body);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      await load();
      setLabel("");
      setDeleting(null);
      window.dispatchEvent(new Event("school-options-changed"));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save choices.");
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    void mutate("POST", { kind, grade, label });
  }

  const rows = choices.filter(choice =>
    choice.kind === kind &&
    (kind !== "section" || choice.grade === grade) &&
    matchesSearch([choice.grade, choice.label], search));
  return (
    <>
      <ManagementHeader
        title="School choices"
        description="Manage strands and the sections offered for each grade. Removing a choice keeps existing records intact."
      />
      {error && <p role="alert" className="form-error">{error}</p>}
      <section className="data-panel">
        <form className="session-form inline-form" onSubmit={add}>
          <div><h2>Add a dropdown choice</h2></div>
          <label>
            Choice type
            <select value={kind} onChange={event => setKind(event.target.value)}>
              <option value="section">Section</option>
              <option value="strand">Strand</option>
            </select>
          </label>
          {kind === "section" && (
            <label>
              Grade level
              <select value={grade} onChange={event => setGrade(event.target.value)}>
                {[7, 8, 9, 10, 11, 12].map(value => <option key={value}>GRADE {value}</option>)}
              </select>
            </label>
          )}
          <label>
            {kind === "section" ? "Section name" : "Strand name"}
            <TextInput
              required
              value={label}
              onChange={event => setLabel(event.target.value)}
              placeholder={kind === "section" ? "e.g. RIZAL" : "e.g. STEM"}
            />
          </label>
          <button className="primary" disabled={busy}>Add {kind}</button>
        </form>
      </section>
      <section className="data-panel">
        <div className="management-toolbar">
          <h2>{kind === "section" ? `${grade} sections` : "Strands"}</h2>
          <ListFilters placeholder="Search choices…" search={search} onSearch={setSearch} />
        </div>
        <ResponsiveTable
          label="School choices"
          selectionKey={kind + grade + search}
          bulk={{
            kind: "choices",
            onDone: async () => {
              await load();
              window.dispatchEvent(new Event("school-options-changed"));
            },
            message: "These choices will be removed from dropdowns. Existing records remain.",
          }}
          headers={["Choice", "Grade", "Actions"]}
        >
          {rows.map(choice => (
            <tr key={choice.id}>
              <td>{choice.label}</td>
              <td>{choice.grade || "Grades 11–12"}</td>
              <td>
                <div className="row-actions">
                  <button className="danger" disabled={busy} onClick={() => setDeleting(choice)}>Remove</button>
                </div>
              </td>
            </tr>
          ))}
        </ResponsiveTable>
        {!rows.length && <p className="no-records">No choices found. Add one above.</p>}
      </section>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove dropdown choice?"
        message={`Remove ${deleting?.label||"this choice"} from ${deleting?.grade||"the strand list"}? Existing student and attendance records remain unchanged.`}
        onCancel={() => setDeleting(null)}
        confirmLabel="Remove choice"
        onConfirm={() => {
          if (deleting) void mutate("DELETE", { id: deleting.id });
        }}
      />
    </>
  );
}
