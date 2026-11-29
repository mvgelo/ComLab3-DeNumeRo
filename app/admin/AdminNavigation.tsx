"use client";
import BrandMarks from "@/app/components/BrandMarks";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Boxes, CalendarCheck, ClipboardCheck, Gauge, KeyRound, Laptop, LogOut, Menu, X, PackageCheck, ShieldCheck, Timer, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function AdminNavigation({ role }: { role: "Admin" | "Teacher" }) {
  const pathname = usePathname(), query = useSearchParams(), router = useRouter();
  const view = query.get("view") || "attendance";
  const [menuOpen, setMenuOpen] = useState(false);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => { navigation.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [pathname, view]);
  const at = (path: string, v?: string) => pathname === path && (v === undefined || view === v);
  type Item = { label: string; href: string; active: boolean; Icon: typeof Gauge };
  const groups: { title: string; items: Item[] }[] = [
    { title: role === "Admin" ? "Overview" : "My work", items: [
      ...(role === "Admin" ? [{ label: "Today", href: "/admin/today", active: at("/admin/today"), Icon: Gauge }] : []),
      { label: role === "Admin" ? "Class sessions" : "My classes", href: "/admin/sessions", active: at("/admin/sessions"), Icon: CalendarCheck },
    ] },
    { title: "Requests", items: [{ label: "Teacher requests", href: "/admin/teacher-requests", active: at("/admin/teacher-requests"), Icon: ClipboardCheck }] },
    { title: "Records", items: [
      { label: "Attendance", href: "/admin?view=attendance", active: at("/admin") && view === "attendance", Icon: ClipboardCheck },
      { label: "Active borrowings", href: "/admin?view=active", active: at("/admin") && view === "active", Icon: Laptop },
      { label: "Available devices", href: "/admin?view=available", active: at("/admin") && view === "available", Icon: PackageCheck },
      { label: "Full inventory", href: "/admin?view=inventory", active: at("/admin") && view === "inventory", Icon: Boxes },
    ] },
    ...(role === "Admin" ? [
      { title: "People", items: [
        { label: "Registered students", href: "/admin/students", active: at("/admin/students"), Icon: Users },
        { label: "Staff accounts", href: "/admin/users", active: at("/admin/users"), Icon: ShieldCheck },
      ] },
      { title: "Setup", items: [
        { label: "School choices", href: "/admin/school-choices", active: at("/admin/school-choices"), Icon: BookOpen },
        { label: "Official subjects", href: "/admin/subjects", active: at("/admin/subjects"), Icon: BookOpen },
        { label: "Transaction times", href: "/admin/transaction-times", active: at("/admin/transaction-times"), Icon: Timer },
        { label: "Approval PIN", href: "/admin/approval-pin", active: at("/admin/approval-pin"), Icon: KeyRound },
      ] },
    ] : []),
  ];
  async function logout() { await createClient().auth.signOut(); router.push("/"); router.refresh(); }
  return <aside className="admin-side" data-menu-open={menuOpen} onKeyDown={event => { if (event.key === "Escape") { setMenuOpen(false); document.getElementById("admin-menu-toggle")?.focus(); } }}><div className="admin-brand"><BrandMarks /><div><b>DiNumeRo</b><small>{role} portal</small></div></div><button id="admin-menu-toggle" className="admin-menu-toggle" aria-expanded={menuOpen} aria-controls="admin-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}{menuOpen ? "Close menu" : "Menu"}</button><nav id="admin-navigation" ref={navigation} aria-label="Dashboard navigation">{groups.map(group => <div key={group.title}><p>{group.title}</p>{group.items.map(({ label, href, active, Icon }) => <button key={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined} onClick={() => { setMenuOpen(false); router.push(href); }}><Icon />{label}</button>)}</div>)}</nav><button className="admin-logout" onClick={logout}><LogOut />Sign out</button></aside>;
}
