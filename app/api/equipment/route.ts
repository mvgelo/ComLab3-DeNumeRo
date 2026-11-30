import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
import { EQUIPMENT_TYPES } from "@/lib/equipment-validation";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code")?.trim().toUpperCase();
  const supabase = serviceClient();
  if (params.get("list") === "true") {
    const page = Math.max(0, Math.min(10000, Number.parseInt(params.get("page") || "0", 10) || 0));
    const status = params.get("status");
    let query = supabase.from("equipment")
      .select("asset_code,name,device_type,model,status,borrowing_logs(due_at,returned_at)", { count: "exact" })
      .is("borrowing_logs.returned_at", null);
    if (status === "Available" || status === "Borrowed") query = query.eq("status", status);
    const type = params.get("type")?.toUpperCase();
    if (type && EQUIPMENT_TYPES.some(known => known.toUpperCase() === type)) query = query.ilike("device_type", type);
    const search = (params.get("q") || "").trim().slice(0, 100);
    for (const word of search.split(/\s+/).filter(Boolean)) {
      // Quote PostgREST values so punctuation cannot introduce extra filters.
      const pattern = JSON.stringify(`%${word.replace(/[\\%_]/g, "\\$&")}%`);
      query = query.or(["asset_code", "name", "device_type", "model"].map(column => `${column}.ilike.${pattern}`).join(","));
    }
    const { data, error, count } = await query.order("asset_code").range(page * 6, page * 6 + 6);
    if (error) return NextResponse.json({ error: "Unable to load device availability." }, { status: 503 });
    const devices = (data || []).slice(0, 6).map(device => ({
      assetCode: device.asset_code, name: device.name, type: device.device_type, batch: device.model,
      status: device.status, estimatedReturn: device.status === "Borrowed" ? device.borrowing_logs?.[0]?.due_at || null : null,
    }));
    return NextResponse.json({ devices, total: count, hasMore: (data?.length || 0) > 6 }, { headers: NO_STORE });
  }
  if (!code) return NextResponse.json({ error: "Asset code is required." }, { status: 400 });
  const { data, error } = await supabase.from("equipment").select("name,asset_code,status,device_type,model,manufacturer_serial").eq("asset_code", code).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to look up equipment." }, { status: 503 });
  if (!data) return NextResponse.json({ error: "Equipment is not registered." }, { status: 404 });
  const parts: string[] = data.name.split(" | ");
  return NextResponse.json({ assetCode: data.asset_code, type: data.device_type || parts[0], model: data.model || parts[1] || "", serial: data.manufacturer_serial || data.asset_code, status: data.status }, { headers: NO_STORE });
}
