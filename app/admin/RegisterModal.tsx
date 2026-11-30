"use client";
import TextInput from "@/app/components/TextInput";
import { FormEvent, useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Printer, QrCode, Upload, UserPlus, X } from "lucide-react";
import DeviceQrCard from "@/app/components/DeviceQrCard";

import StudentQrCard, { type StudentQrDetails } from "@/app/components/StudentQrCard";

import AcademicSelect, { useSchoolOptions } from "@/app/components/AcademicSelect";
import { needsStrand } from "@/lib/validation";
import { BATCH_EXAMPLES, EQUIPMENT_TYPES, equipmentAsset, equipmentErrors } from "@/lib/equipment-validation";
import { studentErrors } from "@/lib/student-validation";
import { parseCsv } from "@/lib/csv";
import { GRADES } from "@/lib/school";
import { sendJson } from "@/lib/http";

type Kind = "student" | "equipment";
type CreatedRecord = { code: string; type: string; student?: StudentQrDetails };

export default function RegisterModal({ kind, onClose, onSaved }: {
  kind: Kind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedRecord[]>([]);
  const [fileName, setFileName] = useState("");
  const [equipmentType, setEquipmentType] = useState("Laptop");
  const [batch, setBatch] = useState("");
  const [deviceNumber, setDeviceNumber] = useState("");
  const [grade, setGrade] = useState(GRADES[0]);
  const [section, setSection] = useState("");
  const [strand, setStrand] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      requestAnimationFrame(() => {
        if (trigger?.isConnected) trigger.focus();
      });
    };
  }, []);
  const formRef = useRef<HTMLFormElement>(null);
  const options = useSchoolOptions();

  function markErrors(errors: Record<string, string>) {
    setFieldErrors(errors);
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  }

  function field(name: string) {
    return {
      "aria-invalid": Boolean(fieldErrors[name]),
      "aria-describedby": fieldErrors[name] ? "error-" + name : undefined,
    };
  }

  const hint = (name: string) =>
    fieldErrors[name] ? <small className="field-error" id={"error-" + name}>{fieldErrors[name]}</small> : null;

  async function save(body: object) {
    const response = await sendJson(kind === "student" ? "/api/admin/students" : "/api/admin/equipment", "POST", body);
    const data = await response.json() as {
      id?: string;
      error?: string;
      fieldErrors?: Record<string, string>;
      asset_code?: string;
      full_name?: string;
      name?: string;
      records?: (StudentQrDetails & { asset_code?: string; device_type?: string; name?: string })[];
    };
    if (!response.ok) {
      if (data.fieldErrors) markErrors(data.fieldErrors);
      throw new Error(data.error || "Unable to register records.");
    }
    const records = data.records ||
      [data as StudentQrDetails & { asset_code?: string; device_type?: string; name?: string }];
    setCreated(
      records.map(record => ({
        code: kind === "student" ? `STUDENT:${record.id}` : record.asset_code || "",
        student: kind === "student" ? record : undefined,
        type: record.device_type || record.name?.split(" | ")[0] || "Other",
      })),
    );
    onSaved();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const body = kind === "student"
      ? {
        studentNumber: values.lrn,
        name: values.name,
        section: values.section,
        grade: values.grade,
        strand: values.strand,
        phone: values.phone,
        email: values.email,
        facebook: values.facebook,
        status: "Active",
      }
      : values;
    try {
      if (kind === "student") {
        const invalid = studentErrors(body as Record<string, string>);
        if (Object.keys(invalid).length) {
          markErrors(invalid);
          setError("Please correct the highlighted fields.");
          return;
        }
      } else {
        const invalid = equipmentErrors(values);
        if (Object.keys(invalid).length) {
          markErrors(invalid);
          setError("Please correct the highlighted fields.");
          return;
        }
      }
      await save(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to connect to Supabase.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = (event.currentTarget.elements.namedItem("csv") as HTMLInputElement).files?.[0];
    if (!file) return;
    setSaving(true);
    setError("");
    try {
      const rows = parseCsv(await file.text());
      const records = kind === "student"
        ? rows.map(r => ({
          studentNumber: r.lrn || r.student_number,
          name: r.full_name || r.name,
          section: r.section,
          grade: r.grade || r.grade_level,
          strand: r.strand,
          phone: r.phone,
          email: r.email,
          facebook: r.facebook,
          status: r.status || "Active",
        }))
        : rows.map(r => ({
          type: r.type,
          model: r.batch || r.model,
          serial: r.device_number || r.manufacturer_serial || r.serial,
          assetCode: r.asset_code,
          laboratory: r.laboratory || "CL3",
          condition: r.condition || "Good",
          status: r.status || "Available",
        }));
      await save({ records });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to process CSV.");
    } finally {
      setSaving(false);
    }
  }

  function template() {
    const content = kind === "student"
      ? "full_name,lrn,grade,section,strand,phone,email,facebook,status\nJuan M. Dela Cruz,123456789012,GRADE 11,RIZAL,STEM,09171234567,juan@example.com,,Active"
      : "type,batch,device_number,laboratory,condition,status\nLaptop,CL1,01,CL3,Good,Available";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type: "text/csv" }));
    link.download = `comlab3-${kind}-template.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <dialog
      ref={dialogRef}
      className="registration-dialog"
      aria-label={`Register ${kind}`}
      onCancel={event => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <section
        className={`register-modal ${created.length > 1 ? "batch-results-modal" : ""} ${kind === "student" && created.length === 1 ? "single-student-qr-result" : ""}`}
      >
        <button className="role-close" aria-label="Close dialog" disabled={saving} onClick={onClose}><X /></button>
        {created.length ? (
          <div className="qr-result">
            <h2>{created.length} {kind}{created.length > 1 ? "s" : ""} registered</h2>
            <div className="batch-qr-grid">
              {created.map(record =>
                record.student ? <StudentQrCard key={record.code} student={record.student} /> : (
                  <DeviceQrCard key={record.code} code={record.code} type={record.type} />
                ))}
            </div>
            <div className="qr-actions">
              <button onClick={() => window.print()}><Printer />Print QR labels</button>
              <button onClick={onClose}>Done</button>
            </div>
          </div>
        ) : (
          <>
            <div className="form-card-heading">
              <span>{kind === "student" ? <UserPlus /> : <QrCode />}</span>
              <div><h2>Register {kind}</h2></div>
            </div>
            <p className="register-description">
              {kind === "student"
                ? "Enter student details below. Phone, email, and Facebook are optional."
                : "Add a device and generate its asset QR code."}
            </p>
            <div className="register-mode-tabs" role="group" aria-label="Registration method">
              <button
                aria-pressed={mode === "single"}
                className={mode === "single" ? "active" : ""}
                onClick={() => setMode("single")}
              >
                Single record
              </button>
              <button
                aria-pressed={mode === "batch"}
                className={mode === "batch" ? "active" : ""}
                onClick={() => setMode("batch")}
              >
                Batch CSV
              </button>
            </div>
            {mode === "single" ? (
              <form
                ref={formRef}
                className="kiosk-form"
                noValidate={kind === "student"}
                onSubmit={submit}
                onChange={event => {
                  const name = (event.target as unknown as HTMLInputElement).name;
                  const key = name === "lrn" ? "studentNumber" : name;
                  setFieldErrors(current => {
                    const next = { ...current };
                    delete next[key];
                    return next;
                  });
                }}
              >
                {kind === "student" ? (
                  <>
                    <label>
                      Full name
                      <TextInput name="name" placeholder="e.g. Juan M. Dela Cruz" required {...field("name")} />
                      {hint("name")}
                    </label>
                    <label>
                      Student ID / LRN
                      <TextInput
                        name="lrn"
                        inputMode="numeric"
                        pattern="[0-9]{12}"
                        maxLength={12}
                        placeholder="e.g. 123456789012"
                        required
                        {...field("studentNumber")}
                      />
                      {hint("studentNumber")}
                    </label>
                    <div className="form-two">
                      <label>
                        Grade level
                        <select
                          name="grade"
                          value={grade}
                          onChange={event => {
                            setGrade(event.target.value);
                            setSection("");
                          }}
                          {...field("grade")}
                        >
                          {GRADES.map(g => <option key={g}>{g}</option>)}
                        </select>
                        {hint("grade")}
                      </label>
                      <label>
                        Section
                        <AcademicSelect
                          name="section"
                          label="Section"
                          value={section}
                          onChange={setSection}
                          options={options.sections.filter(item => item.grade === grade).map(item => item.section)}
                          allowCustom
                          required
                          {...field("section")}
                        />
                        {hint("section")}
                      </label>
                    </div>
                    <label>
                      {needsStrand(grade) ? "Strand (required)" : "Strand (if applicable)"}
                      <AcademicSelect
                        name="strand"
                        label="Strand"
                        value={strand}
                        onChange={setStrand}
                        options={options.strands}
                        allowCustom
                        required={needsStrand(grade)}
                        {...field("strand")}
                      />
                      {hint("strand")}
                    </label>
                    {options.error && (
                      <p role="alert" className="form-error">
                        {options.error}{" "}
                        <button type="button" onClick={options.retry}>Retry</button>
                      </p>
                    )}
                    <div className="form-two">
                      <label>
                        Phone
                        <TextInput name="phone" type="tel" placeholder="e.g. 09171234567" {...field("phone")} />
                        {hint("phone")}
                      </label>
                      <label>
                        Email
                        <TextInput name="email" type="email" placeholder="e.g. juan@example.com" {...field("email")} />
                        {hint("email")}
                      </label>
                    </div>
                    <label>
                      Facebook profile link
                      <TextInput
                        name="facebook"
                        type="url"
                        placeholder="https://www.facebook.com/juan.delacruz"
                        {...field("facebook")}
                      />
                      {hint("facebook")}
                    </label>
                  </>
                ) : (
                  <>
                    <div className="form-two">
                      <label>
                        Equipment type
                        <select
                          name="type"
                          value={equipmentType}
                          onChange={event => {
                            setEquipmentType(event.target.value);
                            setBatch("");
                          }}
                          {...field("type")}
                        >
                          {EQUIPMENT_TYPES.map(type => <option key={type}>{type}</option>)}
                        </select>
                        {hint("type")}
                      </label>
                      <label>
                        Laboratory
                        <TextInput
                          name="laboratory"
                          defaultValue="CL3"
                          placeholder="e.g. CL3"
                          required
                          {...field("laboratory")}
                        />
                        {hint("laboratory")}
                      </label>
                    </div>
                    <div className="form-two">
                      <label>
                        Batch
                        <TextInput
                          name="model"
                          value={batch}
                          onChange={event => setBatch(event.target.value)}
                          placeholder={"e.g. " + BATCH_EXAMPLES[equipmentType.toUpperCase()]}
                          required
                          {...field("model")}
                        />
                        {hint("model")}
                      </label>
                      <label>
                        Device number
                        <TextInput
                          name="serial"
                          inputMode="numeric"
                          pattern="(0[1-9]|[1-9][0-9])"
                          maxLength={2}
                          value={deviceNumber}
                          onChange={event => setDeviceNumber(event.target.value.replace(/\D/g, ""))}
                          placeholder="e.g. 01"
                          required
                          {...field("serial")}
                        />
                        {hint("serial")}
                      </label>
                    </div>
                    <div className="asset-preview">
                      <span>Automatic asset code</span>
                      <output>{equipmentAsset(batch, deviceNumber) || "BATCH-01"}</output>
                      <small>This exact code will appear on the device QR.</small>
                    </div>
                    <div className="form-two">
                      <label>
                        Condition
                        <select name="condition">
                          <option>Good</option>
                          <option>Fair</option>
                          <option>Needs repair</option>
                        </select>
                      </label>
                      <label>
                        Status
                        <select name="status"><option>Available</option><option>Maintenance</option></select>
                      </label>
                    </div>
                  </>
                )}
                {error && <p className="form-error">{error}</p>}
                <button className="kiosk-submit" disabled={saving}>{saving ? "Saving..." : `Register ${kind}`}</button>
              </form>
            ) : (
              <div className="batch-upload">
                <button className="template-button" onClick={template}><FileSpreadsheet />Download CSV template</button>
                <form onSubmit={uploadCsv}>
                  <label className="csv-drop">
                    <Upload />
                    <b>{fileName || "Choose CSV file"}</b>
                    <TextInput
                      name="csv"
                      type="file"
                      accept=".csv"
                      required
                      onChange={e => setFileName(e.target.files?.[0]?.name || "")}
                    />
                  </label>
                  {error && <p className="form-error">{error}</p>}
                  <button className="kiosk-submit" disabled={saving}>
                    {saving ? "Processing..." : "Upload records"}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </section>
    </dialog>
  );
}
