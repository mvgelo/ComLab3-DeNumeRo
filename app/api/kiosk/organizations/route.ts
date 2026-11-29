import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import { normalizeLabel } from "@/lib/validation";

export async function GET(request: Request) {
  const prefix = normalizeLabel(new URL(request.url).searchParams.get("q")).slice(0,150);
  let query = serviceClient().from("guest_organizations").select("name").order("name").limit(25);
  if (prefix) query = query.like("name", prefix.replace(/[\\%_]/g, "\\$&") + "%");
  const { data, error } = await query;
  return error ? NextResponse.json({ error: "Unable to load school suggestions." }, { status: 503 })
    : NextResponse.json({ organizations: data.map(row => row.name) });
}
