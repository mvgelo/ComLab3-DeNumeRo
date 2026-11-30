"use client";
import SectionToggles from "@/app/components/SectionToggles";
import { useSchoolOptions } from "@/app/components/AcademicSelect";

export type AssignmentDraft = { subjectId: string; grade: string; section: string };
type Subject = { id: string; code: string; name: string };

export default function AssignmentsEditor({ value, onChange, subjects, disabled = false }: {
  value: AssignmentDraft[];
  onChange: (value: AssignmentDraft[]) => void;
  subjects: Subject[];
  disabled?: boolean;
}) {
  const options = useSchoolOptions();

  function update(index: number, patch: Partial<AssignmentDraft>) {
    onChange(value.map((row, i) => i === index ? { ...row, ...patch } : row));
  }

  return (
    <div className="assignment-box">
      <b>Teaching assignments</b>
      <p>Select any number of sections for each subject and grade.</p>
      {options.error && <p role="alert" className="form-error">{options.error}</p>}
      {value.map((row, index) => {
        const selected = row.section.split(/[,;\n]/).map(value => value.trim()).filter(Boolean);
        const sections = [
          ...new Set([
            ...options.sections.filter(item => item.grade === row.grade).map(item => item.section),
            ...selected,
          ]),
        ].sort();
        return (
          <fieldset className="assignment-group" key={index} disabled={disabled}>
            <legend>Assignment {index + 1}</legend>
            <label>
              Subject
              <select
                required
                value={row.subjectId}
                onChange={event => update(index, { subjectId: event.target.value })}
              >
                <option value="">Select subject</option>
                {subjects.map(subject => (
                  <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
                ))}
                {row.subjectId && !subjects.some(subject => subject.id === row.subjectId) && (
                  <option value={row.subjectId}>Retired subject</option>
                )}
              </select>
            </label>
            <label>
              Grade
              <select value={row.grade} onChange={event => update(index, { grade: event.target.value, section: "" })}>
                {[7, 8, 9, 10, 11, 12].map(grade => <option key={grade}>GRADE {grade}</option>)}
              </select>
            </label>
            <SectionToggles
              sections={sections}
              selected={selected}
              onChange={next => update(index, { section: next.join(",") })}
            />
            <button className="text-button" type="button" onClick={() => onChange(value.filter((_, i) => i !== index))}>
              Remove assignment
            </button>
          </fieldset>
        );
      })}
      <button
        type="button"
        className="template-button"
        disabled={disabled}
        onClick={() => onChange([...value, { subjectId: "", grade: "GRADE 7", section: "" }])}
      >
        Add another assignment
      </button>
    </div>
  );
}
