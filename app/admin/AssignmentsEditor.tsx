"use client";
import { useEffect, useRef, useState } from "react";
import SectionToggles from "@/app/components/SectionToggles";
import { useSchoolOptions } from "@/app/components/AcademicSelect";

export type AssignmentDraft = { subjectId: string; grade: string; section: string };
type Subject = { id: string; code: string; name: string };
type Picks = { subjects: string[]; grades: string[]; sections: Record<string, string[]> };

const GRADES = [7, 8, 9, 10, 11, 12].map(number => `GRADE ${number}`);
const splitSections = (value: string) => value.split(/[,;\n]/).map(item => item.trim()).filter(Boolean);

/** Reads the saved assignments back into checkbox choices. Blank starter rows count as nothing. */
function toPicks(rows: AssignmentDraft[]): Picks {
  const used = rows.filter(row => row.subjectId || row.section.trim());
  const sections: Record<string, string[]> = {};
  for (const row of used) sections[row.grade] = [...new Set([...(sections[row.grade] ?? []), ...splitSections(row.section)])];
  return {
    subjects: [...new Set(used.map(row => row.subjectId).filter(Boolean))],
    grades: GRADES.filter(grade => used.some(row => row.grade === grade)),
    sections,
  };
}

/** Every ticked subject is paired with every ticked grade and that grade's ticked sections. */
function toRows(picks: Picks): AssignmentDraft[] {
  return picks.subjects.flatMap(subjectId => picks.grades.map(grade => ({ subjectId, grade, section: (picks.sections[grade] ?? []).join(",") })));
}

const keys = (rows: AssignmentDraft[]) => new Set(rows.flatMap(row => splitSections(row.section).map(section => `${row.subjectId}|${row.grade}|${section.toUpperCase()}`)));

export default function AssignmentsEditor({ value, onChange, subjects, disabled = false }: {
  value: AssignmentDraft[];
  onChange: (value: AssignmentDraft[]) => void;
  subjects: Subject[];
  disabled?: boolean;
}) {
  const options = useSchoolOptions();
  const [picks, setPicks] = useState(() => toPicks(value));
  // Ticks that produce no row yet (a subject with no grade) live here; a change from outside (a form reset) replaces them.
  const sent = useRef(JSON.stringify(value));
  useEffect(() => {
    const now = JSON.stringify(value);
    if (now !== sent.current) {
      sent.current = now;
      setPicks(toPicks(value));
    }
  }, [value]);

  function commit(next: Picks) {
    const rows = toRows(next);
    setPicks(next);
    sent.current = JSON.stringify(rows);
    onChange(rows);
  }

  const toggle = (list: string[], item: string, on: boolean) => on ? [...list, item] : list.filter(entry => entry !== item);
  const retired = picks.subjects.filter(id => !subjects.some(subject => subject.id === id));
  const total = keys(toRows(picks)).size;
  // Older assignments could pair a subject with different sections per grade. Ticking a box applies the choices to every ticked subject.
  const uneven = value.length > 0 && !(() => {
    const current = keys(value), merged = keys(toRows(toPicks(value)));
    return current.size === merged.size && [...current].every(key => merged.has(key));
  })();

  return (
    <div className="assignment-box">
      <b>Teaching assignments</b>
      <p>Tick every subject and grade level this teacher handles, then the sections for each grade.</p>
      {options.error && <p role="alert" className="form-error">{options.error}</p>}
      {uneven && <p className="form-note">These assignments differ by subject. Changing any box applies your choices to every ticked subject.</p>}
      <fieldset className="check-group" disabled={disabled}>
        <legend>Subjects</legend>
        <div className="check-list subjects">
          {subjects.map(subject => (
            <label key={subject.id}>
              <input type="checkbox" checked={picks.subjects.includes(subject.id)} onChange={event => commit({ ...picks, subjects: toggle(picks.subjects, subject.id, event.target.checked) })} />
              <span><b>{subject.code}</b> {subject.name}</span>
            </label>
          ))}
          {retired.map(id => (
            <label key={id}>
              <input type="checkbox" checked onChange={() => commit({ ...picks, subjects: picks.subjects.filter(entry => entry !== id) })} />
              <span>Retired subject</span>
            </label>
          ))}
          {!subjects.length && <p>No subjects yet. Add them under Official subjects.</p>}
        </div>
      </fieldset>
      <fieldset className="check-group" disabled={disabled}>
        <legend>Grade levels</legend>
        <div className="check-list grades">
          {GRADES.map(grade => (
            <label key={grade}>
              <input type="checkbox" checked={picks.grades.includes(grade)} onChange={event => commit({ ...picks, grades: GRADES.filter(item => item === grade ? event.target.checked : picks.grades.includes(item)) })} />
              <span>{grade.replace("GRADE ", "Grade ")}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {picks.grades.map(grade => {
        const selected = picks.sections[grade] ?? [];
        const sections = [...new Set([...options.sections.filter(item => item.grade === grade).map(item => item.section), ...selected])].sort();
        return (
          <fieldset key={grade} className="check-group" disabled={disabled}>
            <legend>{grade.replace("GRADE ", "Grade ")} sections</legend>
            <SectionToggles sections={sections} selected={selected} onChange={next => commit({ ...picks, sections: { ...picks.sections, [grade]: next } })} />
          </fieldset>
        );
      })}
      <small className="assignment-count">
        {total ? `${total} ${total === 1 ? "assignment" : "assignments"} will be saved.` : "Nothing selected yet."}
      </small>
    </div>
  );
}
