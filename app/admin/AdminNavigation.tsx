"use client";
import BrandMarks from "@/app/components/BrandMarks";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Boxes,
  CalendarCheck,
  ClipboardCheck,
  Gauge,
  KeyRound,
  Laptop,
  LogOut,
  Menu,
  X,
  PackageCheck,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Item = { label: string; href: string; active: boolean; Icon: typeof Gauge };
const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "?";

export default function AdminNavigation({ role, name }: { role: "Admin" | "Teacher"; name: string }) {
  const pathname = usePathname();
  const query = useSearchParams();
  const router = useRouter();
  const view = query.get("view") || "attendance";
  const [menuOpen, setMenuOpen] = useState(false);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    navigation.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname, view]);
  const at = (path: string, v?: string) => pathname === path && (v === undefined || view === v);
  const admin = role === "Admin";
  const groups: { title: string; items: Item[] }[] = [
    {
      title: admin ? "Overview" : "My work",
      items: [
        ...(admin ? [{ label: "Today", href: "/admin/today", active: at("/admin/today"), Icon: Gauge }] : []),
        {
          label: admin ? "Class sessions" : "My classes",
          href: "/admin/sessions",
          active: at("/admin/sessions"),
          Icon: CalendarCheck,
        },
        {
          label: "Teacher requests",
          href: "/admin/teacher-requests",
          active: at("/admin/teacher-requests"),
          Icon: ClipboardCheck,
        },
      ],
    },
    {
      title: "Records",
      items: [
        {
          label: "Attendance",
          href: "/admin?view=attendance",
          active: at("/admin", "attendance"),
          Icon: ClipboardCheck,
        },
        { label: "Active borrowings", href: "/admin?view=active", active: at("/admin", "active"), Icon: Laptop },
        {
          label: "Available devices",
          href: "/admin?view=available",
          active: at("/admin", "available"),
          Icon: PackageCheck,
        },
        { label: "Full inventory", href: "/admin?view=inventory", active: at("/admin", "inventory"), Icon: Boxes },
      ],
    },
    ...(
      admin
        ? [
          {
            title: "People",
            items: [
              { label: "Registered students", href: "/admin/students", active: at("/admin/students"), Icon: Users },
              { label: "Staff accounts", href: "/admin/users", active: at("/admin/users"), Icon: ShieldCheck },
            ],
          },
          {
            title: "Setup",
            items: [
              {
                label: "School choices",
                href: "/admin/school-choices",
                active: at("/admin/school-choices"),
                Icon: BookOpen,
              },
              { label: "Official subjects", href: "/admin/subjects", active: at("/admin/subjects"), Icon: BookOpen },
              {
                label: "Transaction times",
                href: "/admin/transaction-times",
                active: at("/admin/transaction-times"),
                Icon: Timer,
              },
              { label: "Approval PIN", href: "/admin/approval-pin", active: at("/admin/approval-pin"), Icon: KeyRound },
            ],
          },
        ]
        : []
    ),
  ];

  async function logout() {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <aside
      className="admin-side"
      data-menu-open={menuOpen}
      onKeyDown={event => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          document.getElementById("admin-menu-toggle")?.focus();
        }
      }}
    >
      <div className="admin-brand"><BrandMarks /><div><b>DiNumeRo</b><small>{role} portal</small></div></div>
      <button
        id="admin-menu-toggle"
        className="admin-menu-toggle"
        aria-expanded={menuOpen}
        aria-controls="admin-navigation"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        {menuOpen ? <X /> : <Menu />}
        {menuOpen ? "Close" : "Menu"}
      </button>
      <nav id="admin-navigation" ref={navigation} aria-label="Dashboard navigation">
        {groups.map(group => (
          <div key={group.title}>
            <p>{group.title}</p>
            {group.items.map(({ label, href, active, Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
              >
                <Icon aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="admin-user">
        <Link
          href="/admin/account"
          aria-label="My account"
          aria-current={pathname === "/admin/account" ? "page" : undefined}
          onClick={() => setMenuOpen(false)}
        >
          <span className="admin-avatar" aria-hidden="true">{initials(name)}</span>
          <span><b>{name}</b><small>My account</small></span>
        </Link>
        <button className="admin-logout" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut /></button>
      </div>
    </aside>
  );
}
