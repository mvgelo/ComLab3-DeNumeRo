import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { requireAdmin, serviceClient } from "@/lib/staff";
import { isValidName, normalizeLabel } from "@/lib/validation";
import { expandAssignments, type AssignmentInput } from "@/lib/assignments";
import { readPages } from "@/lib/pages";

type StaffInput = {
  id?: string;
  email?: string;
  password?: string;
  fullName?: string;
  role?: "Admin" | "Teacher";
  assignments?: AssignmentInput[];
};

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { data, error } = await readPages((a, b) => auth.supabase.from("profiles")
    .select("id,full_name,role,created_at,teacher_assignments(subject_id,grade_level,section)")
    .in("role", ["Admin", "Teacher"])
    .order("full_name")
    .order("id")
    .range(a, b));
  return (
    error
      ? NextResponse.json({ error: error.message }, { status: 400 })
      : NextResponse.json({ staff: data, currentUserId: auth.user.id })
  );
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json() as StaffInput;
  if (
    !body.email?.trim() ||
    !body.password ||
    body.password.length < 8 ||
    !isValidName(body.fullName || "") ||
    !["Admin", "Teacher"].includes(body.role || "")
  )
    return NextResponse.json(
      { error: "Name, role, email, and a password of at least 8 characters are required." },
      { status: 400 },
    );
  let createdId: string | undefined;
  try {
    const assignments = body.role === "Teacher" ? expandAssignments(body.assignments || []) : [];
    if (body.role === "Teacher" && !assignments.length) throw new Error("Teachers require teaching assignments.");
    const admin = serviceClient();
    const created = await admin.auth.admin.createUser({
      email: body.email.trim(),
      password: body.password,
      email_confirm: true,
    });
    if (created.error || !created.data.user) throw new Error(created.error?.message || "Unable to create staff.");
    createdId = created.data.user.id;
    const profile = await admin.from("profiles").insert({
      id: createdId,
      full_name: normalizeLabel(body.fullName),
      role: body.role,
    });
    if (profile.error) throw new Error(profile.error.message);
    if (assignments.length) {
      const result = await admin.from("teacher_assignments").insert(
        assignments.map(a => ({ ...a, teacher_id: createdId })),
      );
      if (result.error) throw new Error(result.error.message);
    }
    return NextResponse.json({ id: createdId }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (createdId) await serviceClient().auth.admin.deleteUser(createdId);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to create staff." },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json() as StaffInput & { records?: StaffInput[] };
  if (Array.isArray(body.records)) {
    if (!body.records.length || body.records.length > 500)
      return NextResponse.json({ error: "Save 1 to 500 staff accounts." }, { status: 400 });
    try {
      const records = body.records.map(item => {
        if (!item.id || !isValidName(item.fullName || "") || !["Admin", "Teacher"].includes(item.role || ""))
          throw new Error("Enter a valid name and role for every staff member.");
        const assignments = item.role === "Teacher" ? expandAssignments(item.assignments || []) : [];
        if (item.role === "Teacher" && !assignments.length)
          throw new Error("Teachers need at least one teaching assignment.");
        return { ...item, fullName: normalizeLabel(item.fullName), assignments };
      });
      const { error } = await auth.supabase.rpc("save_staff", { records });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Unable to save staff." },
        { status: 400 },
      );
    }
  }
  if (!body.id) return NextResponse.json({ error: "Select a staff member." }, { status: 400 });
  try {
    if (!isValidName(body.fullName || "") || !["Admin", "Teacher"].includes(body.role || ""))
      throw new Error("Enter a valid name and role.");
    const assignments = body.role === "Teacher" ? expandAssignments(body.assignments || []) : [];
    const { error } = await auth.supabase.rpc("update_staff", {
      target: body.id,
      new_name: normalizeLabel(body.fullName),
      new_role: body.role,
      assignments,
    });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to update staff." },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await request.json() as { id?: string };
  if (!id || id === auth.user.id)
    return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
  const { data } = await auth.supabase.from("profiles")
    .select("role")
    .eq("id", id)
    .in("role", ["Admin", "Teacher"])
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "Staff account not found." }, { status: 404 });
  const { error } = await serviceClient().auth.admin.deleteUser(id);
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}
