"use client";

import Link from "next/link";
import { ChevronRight, Home } from "lucide-react";

export type BreadcrumbItem = { label: string; href?: string };
export default function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return <nav className="page-breadcrumbs" aria-label="Breadcrumb"><Link href="/" aria-label="Starting screen"><Home /><span>Home</span></Link>{items.map((item, index) => <span className="breadcrumb-part" key={`${item.label.charAt(0).toUpperCase() + item.label.slice(1)}-${index}`}><ChevronRight />{item.href ? <Link href={item.href}>{item.label.charAt(0).toUpperCase() + item.label.slice(1)}</Link> : <span aria-current="page">{item.label.charAt(0).toUpperCase() + item.label.slice(1)}</span>}</span>)}</nav>;
}
