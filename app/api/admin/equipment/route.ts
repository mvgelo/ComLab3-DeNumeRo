import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/staff";
import { equipmentAsset, equipmentErrors, type EquipmentInput } from "@/lib/equipment-validation";
import { normalizeLabel } from "@/lib/validation";

type RecordInput = EquipmentInput & { id?: string };

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json() as RecordInput & { records?: RecordInput[] };
  const records = body.records || [body];
  if (!Array.isArray(records) || !records.length || records.length > 500)
    return NextResponse.json({ error: "Save 1 to 500 devices." }, { status: 400 });
  for (const [index, item] of records.entries()) {
    const errors = equipmentErrors(item);
    if (!item.id || Object.keys(errors).length)
      return NextResponse.json(
        {
          error: "Row " + (index + 1) + ": " + (Object.values(errors).join(" ") || "Select a device."),
          fieldErrors: errors,
        },
        { status: 400 },
      );
  }
  const { error } = await auth.supabase.rpc("save_equipment", { records });
  return (
    error
      ? NextResponse.json(
        { error: error.code === "23505" ? "A device already uses that batch and device number." : error.message },
        { status: 400 },
      )
      : NextResponse.json({ ok: true })
  );
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json() as { id?: string };
  if (!body.id) return NextResponse.json({ error: "Select a device." }, { status: 400 });
  const { error } = await auth.supabase.rpc("delete_record_rows", { kind: "equipment", ids: [body.id] });
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json() as EquipmentInput & { records?: EquipmentInput[] };
  const bulk = "records" in body;
  const records = bulk ? body.records : [body];
  if (!Array.isArray(records) || !records.length || records.length > 500)
    return NextResponse.json({ error: "Upload 1 to 500 devices." }, { status: 400 });
  for (const [index, item] of records.entries()) {
    const errors = equipmentErrors(item);
    if (item.status === "Borrowed") errors.status = "New devices must be Available or Maintenance.";
    if (Object.keys(errors).length)
      return NextResponse.json(
        { error: (bulk ? "CSV row " + (index + 2) + ": " : "") + Object.values(errors).join(" "), fieldErrors: errors },
        { status: 400 },
      );
  }
  const payload = records.map(item => ({
    device_type: normalizeLabel(item.type),
    model: normalizeLabel(item.model),
    manufacturer_serial: item.serial,
    name: normalizeLabel(item.type) + " | " + normalizeLabel(item.model),
    asset_code: equipmentAsset(item.model!, item.serial!),
    laboratory: normalizeLabel(item.laboratory),
    condition: item.condition,
    status: item.status,
  }));
  const { data, error } = await auth.supabase.from("equipment")
    .insert(payload)
    .select("id,name,asset_code,device_type,status");
  return (
    error
      ? NextResponse.json(
        { error: error.code === "23505" ? "A device already uses that batch and device number." : error.message },
        { status: 400 },
      )
      : NextResponse.json(bulk ? { records: data } : data?.[0], { status: 201 })
  );
}
