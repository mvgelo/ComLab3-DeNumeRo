"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, GraduationCap, ScanLine, ShieldCheck } from "lucide-react";
import styles from "./RolePortal.module.css";

const roles = [
  {
    title: "Administrator",
    description: "Manage attendance, inventory and laboratory records.",
    action: "Sign in as administrator",
    access: "Password · PIN · QR",
    href: "/login?as=admin",
    icon: ShieldCheck,
  },
  {
    title: "Attendance / Borrowing",
    description: "For students, teachers, parents and visitors.",
    action: "Get started",
    access: "Open access",
    href: "/user",
    icon: ScanLine,
  },
  {
    title: "Teacher",
    description: "Manage your classes, check attendance and request teaching assignments.",
    action: "Sign in as teacher",
    access: "Password · QR",
    href: "/login?as=teacher",
    icon: GraduationCap,
  },
];

export default function RolePortal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.portal}
      aria-labelledby="role-portal-title"
      aria-describedby="role-portal-description"
      onCancel={onClose}
      onClick={event => event.stopPropagation()}
    >
      <div className={styles.shell}>
        <header className={styles.topbar}>
          <button type="button" className={styles.back} onClick={onClose} autoFocus>
            <ArrowLeft aria-hidden="true" />{" "}
            Back to welcome
          </button>
          <span className={styles.brand}>DiNumeRo</span>
          <span className={styles.status}><i /> System online</span>
        </header>
        <section className={styles.content}>
          <div className={styles.heading}>
            <p className={styles.eyebrow}>Dayap National Integrated High School</p>
            <h2 id="role-portal-title">Select your role</h2>
            <p id="role-portal-description">Choose a portal to continue.</p>
          </div>
          <div className={styles.cards}>
            {roles.map((role, index) => (
              <Link
                key={role.title}
                href={role.href}
                className={`${styles.card} ${index === 1 ? styles.featured : ""}`}
              >
                <span className={styles.icon} aria-hidden="true"><role.icon strokeWidth={1.6} /></span>
                <span className={styles.roleTitle}>{role.title}</span>
                <span className={styles.description}>{role.description}</span>
                <span className={styles.access}>{role.access}</span>
                <span className={styles.action}>{role.action}<ArrowRight aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
        </section>
        <footer className={styles.footer}>Computer Laboratory 3: DiNumeRo</footer>
      </div>
    </dialog>
  );
}
