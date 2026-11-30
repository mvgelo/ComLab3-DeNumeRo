import { NextResponse } from "next/server";

/** Headers for responses that carry private or fast-changing data. */
export const NO_STORE = { "Cache-Control": "no-store" };

/** JSON error response: `{ error, ...extra }` with the given HTTP status. */
export const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status });
