import { NextResponse } from "next/server";
import { selectedIds } from "@/lib/pages";
import { requireAdmin, serviceClient } from "@/lib/staff";

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json() as { ids?: string[]; kind?: string };
  const ids = selectedIds(body);
  if (!ids || !body.kind) return NextResponse.json({ error: "Choose up to 500 records." }, { status: 400 });
  if (body.kind === "staff") {
    if (ids.includes(auth.user.id)) return NextResponse.json({ error: "Remove your own account from the selection." }, { status: 400 });
    const { data, error } = await auth.supabase.from("profiles").select("id").in("id", ids).in("role", ["Admin","Teacher"]);
    if (error || data?.length !== ids.length) return NextResponse.json({ error: "One or more staff accounts could not be found." }, { status: 400 });
    const db = serviceClient();
    const failed: string[] = [];
    for (const id of ids) {
      const result = await db.auth.admin.deleteUser(id);
      if (result.error) failed.push(id);
    }
    if (failed.length) return NextResponse.json({ error: `Deleted ${ids.length - failed.length} of ${ids.length} accounts. Reloaded the list so you can retry remaining accounts.` }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  const { error } = body.kind === "sessions"
    ? await auth.supabase.rpc("manage_class_sessions", { ids, action: "delete" })
    : await auth.supabase.rpc("delete_record_rows", { kind: body.kind, ids });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
