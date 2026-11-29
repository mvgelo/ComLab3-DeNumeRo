import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/staff";
import ManagementHeader from "../ManagementHeader";
import TimingList from "./TimingList";
export default async function TransactionTimes(){ const auth=await requireAdmin();if(auth.error)redirect("/admin");return <><ManagementHeader title="Transaction times" description="Search, filter by date, and remove measured service timings."/><TimingList/></>;}
