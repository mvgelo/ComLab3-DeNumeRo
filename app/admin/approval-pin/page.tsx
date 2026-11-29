import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/staff";
import ManagementHeader from "../ManagementHeader";
import PinForm from "./PinForm";

export default async function ApprovalPinPage() {
  const auth = await requireAdmin();
  if (auth.error) redirect("/admin");
  return <><ManagementHeader title="Approval PIN" description="Approve device returns at the kiosk with a 6-digit PIN instead of the approval QR." /><PinForm /></>;
}
