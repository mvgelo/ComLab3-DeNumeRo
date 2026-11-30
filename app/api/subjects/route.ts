import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { normalizeLabel } from "@/lib/validation";
import { requireAdmin, serviceClient } from "@/lib/staff";
import { readPages } from "@/lib/pages";

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await request.json() as { id?: string };
  if (!id) return NextResponse.json({ error: "Select a subject." }, { status: 400 });
  // Retire the subject from all selectors while preserving attendance history.
  const { error } = await auth.supabase.from("subjects").update({ active: false }).eq("id", id);
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = serviceClient();
  const { data, error } = await readPages((a, b) => supabase.from("subjects")
    .select("id,code,name,created_at")
    .eq("active", true)
    .order("name")
    .range(a, b));
  if (error)
    return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ subjects: data ?? [] }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const supabase = auth.supabase;
  const body = await request.json() as { code?: string; name?: string };
  const code = normalizeLabel(body.code);
  const name = normalizeLabel(body.name);
  if (!code || !name)
    return NextResponse.json({ error: "Subject code and official name are required." }, { status: 400 });
  const { data, error } = await supabase.from("subjects")
    .insert({ code, name })
    .select("id,code,name,created_at")
    .single();
  if (error)
    return NextResponse.json(
      { error: error.code === "23505" ? "That subject code or name already exists." : error.message },
      { status: 400 },
    );
  return NextResponse.json(data, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { records } = await request.json();
  if (!Array.isArray(records) || !records.length || records.length > 500)
    return NextResponse.json({ error: "Save 1 to 500 subjects." }, { status: 400 });
  const { error } = await auth.supabase.rpc("save_subjects", { records });
  return (
    error
      ? NextResponse.json(
        { error: error.code === "23505" ? "Subject codes and names must be unique." : error.message },
        { status: 400 },
      )
      : NextResponse.json({ ok: true })
  );
}
