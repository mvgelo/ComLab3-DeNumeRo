"use client";
import ListFilters from "@/app/components/ListFilters";
import { matchesSearch, inDateRange } from "@/lib/search";
import { phDay } from "@/lib/school";
import AttendanceDirectory from "./AttendanceDirectory";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Laptop,
  PackageCheck,
  Plus,
  QrCode,
  RefreshCw,
  RotateCw,
  Users,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import EquipmentDirectory, { type Availability } from "./EquipmentDirectory";
import RegisterModal from "./RegisterModal";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import Modal from "@/app/components/ui/Modal";
import Stat from "@/app/components/ui/Stat";
import { useToast } from "@/app/components/ui/Toast";
import Breadcrumbs from "@/app/components/Breadcrumbs";
import EmptyState from "@/app/components/ui/EmptyState";
import TableSkeleton from "@/app/components/ui/TableSkeleton";
import { formatPhShort, type Borrowing, type Equipment, type Subject, type View } from "./types";
import { sendJson } from "@/lib/http";

const VIEWS: Record<View, { title: string; description: string }> = {
  attendance: { title: "Attendance records", description: "Review class attendance and export your records." },
  active: { title: "Active borrowings", description: "Track outstanding loans and approve received devices." },
  available: { title: "Full inventory", description: "Every device with its availability, condition, and QR." },
  inventory: { title: "Full inventory", description: "Every device with its availability, condition, and QR. Filter by Available or Not available." },
};
type ApprovalQr = { name: string; qrValue: string };

export default function AdminPage() {
  const router = useRouter();
  const query = useSearchParams();
  const toast = useToast();
  const requested = query.get("view");
  // Available devices used to be its own page. It is now the Availability filter on Full inventory, so old links still land there.
  const view: View = requested === "active" ? "active" : requested === "inventory" || requested === "available" ? "inventory" : "attendance";
  const availabilityParam = requested === "available" ? "available" : query.get("availability");
  const availability: Availability = availabilityParam === "available" || availabilityParam === "unavailable" ? availabilityParam : "all";
  const [borrowing, setBorrowing] = useState<Borrowing[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [subjects, setSubjects] = useState<NonNullable<Subject>[]>([]);
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [registering, setRegistering] = useState(false);
  const [staffRole, setStaffRole] = useState<"Admin" | "Teacher">("Teacher");
  const [attendanceCount, setAttendanceCount] = useState(0);
  const [attendanceVersion, setAttendanceVersion] = useState(0);
  const [returning, setReturning] = useState<Borrowing | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);
  const [approvalQr, setApprovalQr] = useState<ApprovalQr | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const isAdmin = staffRole === "Admin";

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/records", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load records.");
      setStaffRole(data.role);
      setAttendanceCount(data.attendanceCount || 0);
      setBorrowing(data.borrowing || []);
      setEquipment(data.equipment || []);
      setSubjects(data.subjects || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load records.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void loadRecords(), 0);
    return () => window.clearTimeout(timer);
  }, [loadRecords]);
  const refreshAll = async () => {
    await loadRecords();
    setAttendanceVersion(value => value + 1);
  };

  async function approveReturn() {
    if (!returning || returnBusy) return;
    const code = returning.equipment?.asset_code;
    setReturnBusy(true);
    setError("");
    try {
      const response = await sendJson("/api/admin/returns", "POST", { assetCode: code });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to return this device.");
      toast(`${code} returned and available again.`);
      await loadRecords();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Unable to connect. Try again.", "bad");
    } finally {
      setReturning(null);
      setReturnBusy(false);
    }
  }

  async function approvalCode(method: "GET" | "POST") {
    try {
      const response = await fetch("/api/admin/approval-code", { method, cache: "no-store" });
      const data = await response.json() as Partial<ApprovalQr> & { error?: string };
      if (!response.ok || !data.name || !data.qrValue) throw new Error(data.error || "Unable to load the approval QR.");
      setApprovalQr({ name: data.name, qrValue: data.qrValue });
      if (method === "POST") toast("New approval QR created. Print it and discard the old one.");
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Unable to load the approval QR.", "bad");
    }
  }

  function downloadApprovalQr() {
    const source = document.querySelector<HTMLCanvasElement>("#admin-approval-qr");
    if (!source || !approvalQr) return;
    const canvas = document.createElement("canvas");
    canvas.width = 680;
    canvas.height = 800;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 680, 800);
    context.strokeStyle = "#167455";
    context.lineWidth = 20;
    context.strokeRect(16, 16, 648, 768);
    context.fillStyle = "#0b2d24";
    context.textAlign = "center";
    context.font = "700 34px Arial";
    context.fillText(approvalQr.name, 340, 80, 600);
    context.font = "600 22px Arial";
    context.fillText("RETURN APPROVAL QR", 340, 120);
    context.drawImage(source, 90, 160, 500, 500);
    context.font = "600 20px Arial";
    context.fillStyle = "#167455";
    context.fillText("DiNumeRo ADMIN", 340, 720);
    const link = document.createElement("a");
    link.download = `${approvalQr.name.replaceAll(" ", "-")}-approval-qr.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  const today = phDay();
  const isOverdue = (row: { due_at: string | null; returned_at: string | null }) =>
    !row.returned_at && Boolean(row.due_at) && (row.due_at as string) < today;
  const active = useMemo(() => borrowing.filter(row => !row.returned_at), [borrowing]);
  const available = useMemo(() => equipment.filter(row => row.status === "Available"), [equipment]);
  const overdue = active.filter(isOverdue);
  const filters = new URLSearchParams({
    q: search,
    subject: subjectFilter === "all" ? "" : subjectFilter,
    from,
    to,
  }).toString();
  const activeRows = active.filter(row =>
    inDateRange(row.borrowed_at, from, to) &&
    matchesSearch(
      [
        row.student?.full_name,
        row.student?.student_number,
        row.student?.visitor_lrn,
        row.student?.course,
        row.student?.grade_level,
        row.student?.section,
        row.equipment?.asset_code,
        row.equipment?.model,
        row.equipment?.device_type,
        row.contact_email,
        row.contact_phone,
      ],
      search,
    ));
  const returnedRows = borrowing.filter(row =>
    row.returned_at &&
    inDateRange(row.returned_at, from, to) &&
    matchesSearch(
      [row.student?.full_name, row.equipment?.asset_code, row.equipment?.model, row.approver?.full_name],
      search,
    ));
  const open = (next: View) => () => router.push(`/admin?view=${next}`);
  const setAvailability = (value: Availability) => router.replace(value === "all" ? "/admin?view=inventory" : `/admin?view=inventory&availability=${value}`);
  const count = (value: number) => loading ? null : value;

  return (
    <>
      <Breadcrumbs items={[{ label: `${staffRole} dashboard`, href: "/admin" }, { label: VIEWS[view].title }]} />
      <header>
        <div><h1>{VIEWS[view].title}</h1><p className="management-description">{VIEWS[view].description}</p></div>
        <div className="admin-header-actions">
          <button onClick={() => router.push("/user")}><ExternalLink />Service portal</button>
          {isAdmin && view === "active" && (
            <button onClick={() => void approvalCode("GET")}><QrCode />Approval QR</button>
          )}
          {isAdmin && view === "inventory" && (
            <button className="primary" onClick={() => setRegistering(true)}><Plus />Add device</button>
          )}
        </div>
      </header>
      <div className="admin-stats">
        <Stat icon={<Users />} label="Attendance entries" value={count(attendanceCount)} onOpen={open("attendance")} />
        <Stat icon={<Laptop />} label="Active borrowings" value={count(active.length)} onOpen={open("active")} />
        <Stat
          icon={<PackageCheck />}
          label="Available devices"
          value={count(available.length)}
          onOpen={() => router.push("/admin?view=inventory&availability=available")}
        />
        <Stat
          icon={<AlertTriangle />}
          label="Overdue returns"
          value={count(overdue.length)}
          alert
          onOpen={open("active")}
        />
      </div>
      <section className="data-panel">
        <div className="data-tools">
          <div>
            <h2>{!isAdmin ? "Assigned records only" : VIEWS[view].title}</h2>
            {(error || !isAdmin) && <p>{error || "Access is limited to your assigned subject, grade, and section."}</p>}
          </div>
          <div className="data-actions">
            <ListFilters
              placeholder={view === "attendance" ? "Search attendance…" : view === "active" ? "Search borrowings…" : "Search devices…"}
              search={search}
              onSearch={setSearch}
              {...(view === "attendance" || view === "active" ? { from, to, onFrom: setFrom, onTo: setTo } : {})}
            />
            {view === "attendance" && (
              <label className="filter-select">
                Subject
                <select value={subjectFilter} onChange={event => setSubjectFilter(event.target.value)}>
                  <option value="all">All subjects</option>
                  {subjects.map(subject => (
                    <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>
                  ))}
                </select>
              </label>
            )}
            <span className="toolbar-filters" />
            <button onClick={() => void refreshAll()}><RefreshCw />Refresh</button>
            <span className="toolbar-end" />
          </div>
        </div>
        {view === "attendance" && (
          <>
            {(["students", "visitors"] as const).map(audience => (
              <AttendanceDirectory
                key={audience}
                audience={audience}
                filters={filters}
                canDelete={isAdmin}
                version={attendanceVersion}
                onChange={refreshAll}
              />
            ))}
          </>
        )}
        {view === "active" && (
          <div className="panel-split">
            <section>
              <div className="records-subheading"><h3>Outstanding borrowings</h3><span className="toolbar-end" /></div>
              <ResponsiveTable
                label="Outstanding loans"
                bulk={isAdmin
                  ? {
                    kind: "loans",
                    onDone: loadRecords,
                    message: "Deleting an outstanding loan moves the device to Maintenance. Check that the equipment is physically present before making it available again.",
                  }
                  : undefined}
                headers={[
                  "Borrower",
                  "Student ID",
                  "Grade & section",
                  "Device",
                  "Asset code",
                  "Device number",
                  "Borrowed",
                  "Due",
                  "Contact",
                  "Return",
                ]}
              >
                {loading && <TableSkeleton columns={10} />}
                {activeRows.map(row => (
                  <tr key={row.id} className={isOverdue(row) ? "row-overdue" : ""}>
                    <td><b>{row.student?.full_name}</b></td>
                    <td>{row.student?.role === "Guest" ? row.student.visitor_lrn || "Guest" : row.student?.student_number}</td>
                    <td>
                      {[row.student?.grade_level, row.student?.section].filter(Boolean).join(" · ") || (row.student?.role === "Guest" ? "-" : "")}
                      {row.student?.role === "Guest" && row.student.course && <small className="cell-sub">{row.student.course}</small>}
                    </td>
                    <td>{row.equipment?.device_type} {row.equipment?.model}</td>
                    <td><code>{row.equipment?.asset_code}</code></td>
                    <td>{row.equipment?.manufacturer_serial || "-"}</td>
                    <td>{formatPhShort(row.borrowed_at)}</td>
                    <td>{row.due_at || "-"}{isOverdue(row) && <span className="overdue-tag">Overdue</span>}</td>
                    <td className="cell-wrap">
                      {[row.contact_phone, row.contact_email, row.contact_facebook].filter(Boolean).join(" · ")}
                    </td>
                    <td>
                      {isAdmin ? (
                        <button className="table-action" disabled={returnBusy} onClick={() => setReturning(row)}>
                          Approve return
                        </button>
                      ) : <span>Administrator approval required</span>}
                    </td>
                  </tr>
                ))}
              </ResponsiveTable>
              {!loading && !activeRows.length && (
                <EmptyState title="No active loans" hint="Everything has been returned." />
              )}
            </section>
            <section>
              <div className="records-subheading"><h3>Recently approved returns</h3><span className="toolbar-end" /></div>
              <ResponsiveTable
                label="Approved returns"
                bulk={isAdmin ? { kind: "returns", onDone: loadRecords } : undefined}
                headers={["Borrower", "Device", "Asset code", "Returned at", "Approved by"]}
              >
                {loading && <TableSkeleton columns={5} />}
                {returnedRows.map(row => (
                  <tr key={row.id}>
                    <td><b>{row.student?.full_name}</b></td>
                    <td>{row.equipment?.device_type} {row.equipment?.model}</td>
                    <td><code>{row.equipment?.asset_code}</code></td>
                    <td>{row.returned_at ? formatPhShort(row.returned_at) : "-"}</td>
                    <td>{row.approver?.full_name || "Legacy return"}</td>
                  </tr>
                ))}
              </ResponsiveTable>
            </section>
          </div>
        )}
        {
          view === "inventory" &&
          (
            loading && !equipment.length ? (
              <ResponsiveTable
                label="Equipment"
                headers={[
                  "Asset code",
                  "Type",
                  "Batch",
                  "Device number",
                  "Laboratory",
                  "Condition",
                  "Status",
                  "Actions",
                ]}
              >
                <TableSkeleton columns={8} />
              </ResponsiveTable>
            ) : (
              <EquipmentDirectory
                rows={equipment}
                availability={availability}
                onAvailability={setAvailability}
                search={search}
                canEdit={isAdmin}
                onSaved={() => void loadRecords()}
              />
            )
          )
        }
      </section>
      <ConfirmDialog
        open={Boolean(returning)}
        title="Approve this return?"
        message={`Confirm that ${returning?.equipment?.asset_code || "the device"} has been received. Your administrator account records the approval.`}
        confirmLabel={returnBusy ? "Returning…" : "Approve return"}
        danger={false}
        onCancel={() => {
          if (!returnBusy) setReturning(null);
        }}
        onConfirm={() => void approveReturn()}
      />
      <ConfirmDialog
        open={confirmRotate}
        title="Create a new approval QR?"
        message="The current approval QR stops working immediately. Print the new one and discard every old copy."
        confirmLabel="Create new QR"
        onCancel={() => setConfirmRotate(false)}
        onConfirm={() => {
          setConfirmRotate(false);
          void approvalCode("POST");
        }}
      />
      {isAdmin && registering && (
        <RegisterModal kind="equipment" onClose={() => setRegistering(false)} onSaved={() => void loadRecords()} />
      )}
      {approvalQr && (
        <Modal title={approvalQr.name} onClose={() => setApprovalQr(null)}>
          <p>Scan this QR at the return portal to approve a device return.</p>
          <div className="branded-qr">
            <QRCodeCanvas id="admin-approval-qr" value={approvalQr.qrValue} size={240} level="H" marginSize={2} />
          </div>
          <div className="qr-actions">
            <button type="button" onClick={downloadApprovalQr}><Download />Download</button>
            <button type="button" onClick={() => setConfirmRotate(true)}><RotateCw />Create new QR</button>
          </div>
        </Modal>
      )}
    </>
  );
}
