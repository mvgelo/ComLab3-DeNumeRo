import { NextResponse } from "next/server";
import { VISITOR_KINDS } from "@/lib/guest";
import { uuidPattern } from "@/lib/pages";
import { requireStaff } from "@/lib/staff";

export async function GET(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const params = new URL(request.url).searchParams;
  const audience = params.get("audience") || "all";
  const subject = params.get("subject") || "";
  const role = params.get("role") || "";
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  const isDay = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
  };
  if (!["all","students","visitors"].includes(audience) || (subject && !uuidPattern.test(subject)) || (role && !["Student","Parent","Teacher","Guest",...VISITOR_KINDS].includes(role))
    || (from && !isDay(from)) || (to && !isDay(to))) {
    return NextResponse.json({error:"Choose valid attendance filters."},{status:400});
  }
  const integer = (key: string, fallback: number, max: number) => {
    const value = Number.parseInt(params.get(key) || "",10);
    return Number.isFinite(value) ? Math.min(max,Math.max(0,value)) : fallback;
  };
  const { data,error } = await auth.supabase.rpc("page_attendance_records", {
    audience, search_text:(params.get("q") || "").trim().slice(0,120), role_filter:role, subject_filter:subject || null,
    from_day:from || null, to_day:to || null, start_row:integer("offset",0,10_000_000), page_size:integer("limit",5,250),
  });
  return error ? NextResponse.json({error:"Unable to load attendance."},{status:400})
    : NextResponse.json(data,{headers:{"Cache-Control":"no-store"}});
}
