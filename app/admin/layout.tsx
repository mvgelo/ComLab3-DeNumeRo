import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ToastProvider } from "@/app/components/ui/Toast";
import AdminNavigation from "./AdminNavigation";
import PageSkeleton from "./PageSkeleton";
import "../styles/admin.css";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await client.from("profiles").select("role,full_name").eq("id", user.id).maybeSingle();
  if (profile?.role !== "Admin" && profile?.role !== "Teacher") redirect("/");
  return <ToastProvider><main className="admin-shell">
    <a href="#admin-content" className="skip-link">Skip to content</a>
    <Suspense fallback={<aside className="admin-side" aria-label="Loading navigation" />}><AdminNavigation role={profile.role} name={profile.full_name || "Staff"} /></Suspense>
    <section id="admin-content" className="admin-main" tabIndex={-1}><Suspense fallback={<PageSkeleton />}>{children}</Suspense></section>
  </main></ToastProvider>;
}
