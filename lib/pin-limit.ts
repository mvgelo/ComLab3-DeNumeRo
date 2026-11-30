import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Counts one PIN attempt against a limit shared by every kiosk, so the six-digit space cannot be guessed.
 * Returns false when the limit is used up or cannot be checked.
 */
export async function pinAttemptAllowed(db: SupabaseClient) {
  const bucket = createHash("sha256").update("return-pin").digest("hex");
  const { data, error } = await db.rpc("consume_request_limit", { bucket, maximum: 20 });
  return !error && data === true;
}
