"use client";
import TextInput from "@/app/components/TextInput";
import AssignmentsEditor from "../AssignmentsEditor";
import { FormEvent, useCallback, useEffect, useState } from "react";
import ManagementHeader from "../ManagementHeader";
import { Eye, EyeOff, UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

import StaffDirectory from "./StaffDirectory";
import { useToast } from "@/app/components/ui/Toast";
import { SkeletonLines } from "@/app/components/ui/Skeleton";
import { sendJson } from "@/lib/http";

type Subject = { id: string; code: string; name: string };
type Assignment = { subjectId: string; grade: string; section: string };

export default function AdminUsersPage() {
  const [refresh, setRefresh] = useState(0);
  const toast = useToast();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [role, setRole] = useState("Teacher");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  // Controlled fields: always editable, and never refilled by the browser with the signed-in administrator's own login.
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const loadSubjects = useCallback(
    () => fetch("/api/subjects", { cache: "no-store" })
      .then(r => r.json())
      .then((data: { subjects?: Subject[] }) => setSubjects(data.subjects ?? [])),
    [],
  );
  useEffect(() => {
    const client = createClient();
    client.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        const result = await client.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
        setIsAdmin(result.data?.role === "Admin");
      }
      setCheckingRole(false);
    });
    void loadSubjects();
  }, [loadSubjects]);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (role === "Teacher" && !assignments.length) {
      setError("Tick at least one subject, grade level and section for this teacher.");
      return;
    }
    setLoading(true);
    setError("");
    const response = await sendJson("/api/admin/users", "POST", {
      fullName,
      email: email.trim(),
      password,
      role,
      assignments: role === "Teacher" ? assignments : [],
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) setError(result.error || "Unable to create account.");
    else {
      setRefresh(value => value + 1);
      toast(`${role} account created.`);
      setFullName("");
      setEmail("");
      setPassword("");
      setAssignments([]);
      setShowPassword(false);
    }
    setLoading(false);
  }

  const header = (
    <ManagementHeader title="Staff accounts" description="Manage staff access and teaching assignments." />
  );

  if (checkingRole)
    return (
      <>
        {header}
        <SkeletonLines lines={4} />
      </>
    );
  if (!isAdmin)
    return (
      <>
        {header}
        <p role="alert">Only administrators can manage staff and subjects.</p>
      </>
    );
  return (
    <>
      {header}
      <div className="admin-columns">
        <section className="data-panel management-panel">
          <div className="management-form">
            <h2>Create staff account</h2>
            <form onSubmit={createAccount} className="auth-form" autoComplete="off">
              <label>
                Account type
                <select name="role" value={role} onChange={e => setRole(e.target.value)}>
                  <option value="Teacher">Teacher</option>
                  <option value="Admin">Administrator</option>
                </select>
              </label>
              <label>Full name<TextInput name="fullName" value={fullName} onChange={event => setFullName(event.target.value)} placeholder="e.g. Maria L. Santos" autoComplete="off" required /></label>
              <div className="form-two">
                <label>
                  Email address
                  <TextInput name="newStaffEmail" value={email} onChange={event => setEmail(event.target.value)} placeholder="e.g. teacher@school.edu.ph" type="email" autoComplete="off" required />
                </label>
                <label>
                  Temporary password
                  <div className="password-field">
                    <TextInput
                      name="newStaffPassword"
                      value={password}
                      onChange={event => setPassword(event.target.value)}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      type={showPassword ? "text" : "password"}
                      minLength={8}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(current => !current)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                </label>
              </div>
              {role === "Teacher" && (
                <AssignmentsEditor
                  value={assignments}
                  onChange={setAssignments}
                  subjects={subjects}
                  disabled={loading}
                />
              )}
              {error && <p className="auth-error">{error}</p>}
              <button className="primary-button full-button" disabled={loading}>
                <UserPlus size={17} />
                {loading ? "Creating..." : "Create staff account"}
              </button>
            </form>
          </div>
        </section>
        <section className="data-panel management-panel">
          <StaffDirectory refresh={refresh} subjects={subjects} />
        </section>
      </div>
    </>
  );
}
