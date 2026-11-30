import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/staff";
import { normalizeLabel } from "@/lib/validation";
import { GRADE_PATTERN } from "@/lib/school";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { data, error } = await auth.supabase.from("school_choices")
    .select("id,kind,grade,label,active")
    .eq("active", true)
    .order("grade")
    .order("label");
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ choices: data });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json();
  const kind = body.kind;
  const grade = kind === "section" ? normalizeLabel(body.grade) : "";
  const label = normalizeLabel(body.label);
  if (
    !["section", "strand"].includes(kind) || !label || (kind === "section" && !GRADE_PATTERN.test(grade))
  ) return NextResponse.json({ error: "Choose a grade for sections and enter a choice name." }, { status: 400 });
  const { error } = await auth.supabase.from("school_choices").upsert(
    { kind, grade, label, active: true },
    { onConflict: "kind,grade,label" },
  );
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await request.json();
  if (!id) return NextResponse.json({ error: "Select a choice." }, { status: 400 });
  const { error } = await auth.supabase.from("school_choices").update({ active: false }).eq("id", id);
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}
