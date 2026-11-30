import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";

const failure = (message: string, status: number) => NextResponse.json(
  { error: message },
  { status, headers: { "Cache-Control": "no-store" } },
);

function validPayload(value: unknown, depth = 0): boolean {
  if (depth > 5) return false;
  if (typeof value === "string") return value.length <= 4096;
  if (typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.length <= 500 && value.every(item => validPayload(item, depth + 1));
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).every(([key, item]) => {
    if (["__proto__", "constructor", "prototype"].includes(key)) return false;
    if (["records", "assignments"].includes(key)) return Array.isArray(item) && validPayload(item, depth + 1);
    if (key === "sections")
      return (
        Array.isArray(item) &&
          item.length <= 40 &&
          item.every(section => typeof section === "string" && section.length <= 120)
      );
    if (key === "ids" || key === "weekdays")
      return (
        Array.isArray(item) &&
          item.length <= (key === "ids" ? 500 : 7) &&
          item.every(value => typeof value === "string" && value.length <= 36)
      );
    return typeof item === "string" && item.length <= 4096;
  });
}

export async function validateApiRequest(request: Request) {
  if (!["POST", "PATCH", "DELETE", "PUT"].includes(request.method)) return null;
  const origin = request.headers.get("origin");
  const allowedOrigin = process.env.APP_ORIGIN || new URL(request.url).origin;
  if ((origin && origin !== allowedOrigin) || request.headers.get("sec-fetch-site") === "cross-site")
    return failure("Cross-site requests are not allowed.", 403);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return failure("Send an application/json request.", 415);
  const limit = 512 * 1024;
  if (Number(request.headers.get("content-length")) > limit) return failure("Request is too large.", 413);
  const reader = request.clone().body?.getReader();
  if (!reader) return failure("A JSON object is required.", 400);
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        void reader.cancel();
        return failure("Request is too large.", 413);
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    const body: unknown = JSON.parse(bytes.toString("utf8"));
    if (!body || Array.isArray(body) || typeof body !== "object" || !validPayload(body))
      return failure("Invalid request fields.", 400);
  } catch {
    return failure("Invalid JSON request.", 400);
  }
  return null;
}

// Shared database counters protect all instances. Without a trusted proxy header,
// use one conservative shared bucket instead of trusting spoofable forwarding headers.
export async function limitPublicRequest(request: Request) {
  const path = new URL(request.url).pathname;
  const scope = path.startsWith("/api/kiosk/") && request.method !== "GET" ? "kiosk-write" : "public-read";
  const header = process.env.RATE_LIMIT_IP_HEADER;
  const identity = header ? request.headers.get(header)?.split(",")[0].trim() || "shared" : "shared";
  const key = createHash("sha256").update(`${scope}:${identity}`).digest("hex");
  try {
    const { data, error } = await serviceClient().rpc("consume_request_limit", {
      bucket: key,
      maximum: scope === "kiosk-write" ? 60 : 120,
    });
    if (error) return failure("Service protection is unavailable. Please try again later.", 503);
    if (data !== true)
      return NextResponse.json(
        { error: "Too many requests. Please wait a minute." },
        { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } },
      );
    return null;
  } catch {
    return failure("Service protection is unavailable. Please try again later.", 503);
  }
}
