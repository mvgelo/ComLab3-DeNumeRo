export type AssignmentInput = { subjectId?: string; grade?: string; section?: string };
export function expandAssignments(input: AssignmentInput[]) {
  const rows = input.flatMap(item => {
    if (!item.subjectId || !item.grade?.trim() || !item.section?.trim()) throw new Error("Complete every teaching assignment.");
    return item.section.split(/[,;\n]/).map(section => section.trim().toUpperCase()).filter(Boolean).map(section => ({ subject_id: item.subjectId!, grade_level: item.grade!.trim().toUpperCase(), section }));
  });
  return Array.from(new Map(rows.map(row => [`${row.subject_id}:${row.grade_level}:${row.section}`, row])).values());
}
