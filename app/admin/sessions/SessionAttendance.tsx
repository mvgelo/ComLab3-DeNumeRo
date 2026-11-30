import ResponsiveTable from "@/app/components/ResponsiveTable";
import { formatPhShort } from "../types";

export type Attendee = {
  id: string;
  status: string;
  scanned_at: string;
  student: { full_name: string; student_number: string; role?: string; visitor_kind?: string | null } | null;
};

export default function SessionAttendance({ rows }: { rows: Attendee[] }) {
  return (
    <>
      {(["students", "visitors"] as const).map(group => {
        const students = group === "students";
        const entries = rows.filter(row => row.student && (row.student.role === "Student") === students);
        const title = students ? "School student attendance" : "Visitor attendance";
        return (
          <section className="attendance-directory" key={group}>
            <div className="management-toolbar"><h3>{title}</h3></div>
            {entries.length ? (
              <ResponsiveTable
                label={title}
                headers={["Name", students ? "Student ID" : "Visitor role", "Status", "Recorded (PHT)"]}
              >
                {entries.map(row => (
                  <tr key={row.id}>
                    <td><b>{row.student?.full_name}</b></td>
                    <td>{students ? row.student?.student_number : row.student?.visitor_kind || row.student?.role}</td>
                    <td>
                      <span className={`session-status ${row.status === "Late" ? "late" : "present"}`}>
                        {row.status}
                      </span>
                    </td>
                    <td>{formatPhShort(row.scanned_at)}</td>
                  </tr>
                ))}
              </ResponsiveTable>
            ) : <p className="no-records">{students ? "No school students recorded." : "No visitors recorded."}</p>}
          </section>
        );
      })}
    </>
  );
}
