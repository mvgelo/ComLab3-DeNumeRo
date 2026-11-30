import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
export async function GET() {
  const { data, error } = await serviceClient().rpc("school_options");
  if (error) return NextResponse.json({ error: "Unable to load school sections and strands." }, { status: 503 });
  return NextResponse.json(data, { headers: NO_STORE });
}
