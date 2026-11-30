"use client";
import BrandMarks from "@/app/components/BrandMarks";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  BookOpen,
  Boxes,
  CalendarCheck,
  ClipboardCheck,
  Gauge,
  Inbox,
  KeyRound,
  Laptop,
  ListChecks,
  LogOut,
  Menu,
  X,
  PackageCheck,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const SIDE_KEY = "dinumero-sidebar-width";
const SIDE_MIN = 200;
const SIDE_MAX = 420;
const SIDE_DEFAULT = 248;
const clampWidth = (value: number) => Math.min(SIDE_MAX, Math.max(SIDE_MIN, Math.round(value)));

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
  const aside = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(SIDE_DEFAULT);

  // The sidebar width lives in a CSS variable on the shell so the page grid follows it.
  const applyWidth = useCallback((value: number, save = false) => {
    const next = clampWidth(value);
    aside.current?.closest<HTMLElement>(".admin-shell")?.style.setProperty("--side-w", next + "px");
    setWidth(next);
    if (!save) return;
    try {
      window.localStorage.setItem(SIDE_KEY, String(next));
    } catch {
      /* Private browsing: the width simply is not remembered. */
    }
  }, []);
  useEffect(() => {
    let saved = 0;
    try {
      saved = Number(window.localStorage.getItem(SIDE_KEY));
    } catch {
      /* Storage unavailable. */
    }
    if (!saved) return;
    const timer = window.setTimeout(() => applyWidth(saved), 0);
    return () => window.clearTimeout(timer);
  }, [applyWidth]);

  function startResize(event: PointerEvent<HTMLDivElement>) {
    const element = aside.current;
    const shell = element?.closest<HTMLElement>(".admin-shell");
    if (!element || !shell) return;
    event.preventDefault();
    const left = element.getBoundingClientRect().left;
    let latest = width;
    shell.dataset.resizing = "true";
    const move = (moved: globalThis.PointerEvent) => {
      latest = clampWidth(moved.clientX - left);
      applyWidth(latest);
    };
    const stop = () => {
      delete shell.dataset.resizing;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      applyWidth(latest, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }
  function resizeWithKeys(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 48 : 16;
    if (event.key === "ArrowLeft") applyWidth(width - step, true);
    else if (event.key === "ArrowRight") applyWidth(width + step, true);
    else if (event.key === "Home") applyWidth(SIDE_DEFAULT, true);
    else return;
    event.preventDefault();
  }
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
          Icon: Inbox,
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
                Icon: ListChecks,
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
      ref={aside}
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
                <span>{label}</span>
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
          <span><b title={name}>{name}</b><small>My account</small></span>
        </Link>
        <button className="admin-logout" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut /></button>
      </div>
      <div
        className="admin-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-valuemin={SIDE_MIN}
        aria-valuemax={SIDE_MAX}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={resizeWithKeys}
        onDoubleClick={() => applyWidth(SIDE_DEFAULT, true)}
        title="Drag to resize. Double-click to reset."
      />
    </aside>
  );
}
