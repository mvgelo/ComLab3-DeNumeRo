import Link from "next/link";
import { ChevronRight, Home } from "lucide-react";

type BreadcrumbItem = { label: string; href?: string };
const sentence = (label: string) => label.charAt(0).toUpperCase() + label.slice(1);

export default function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav className="page-breadcrumbs" aria-label="Breadcrumb">
      <Link href="/" aria-label="Starting screen"><Home /><span>Home</span></Link>
      {items.map(item => (
        <span className="breadcrumb-part" key={item.label}>
          <ChevronRight aria-hidden="true" />
          {item.href ? <Link href={item.href}>{sentence(item.label)}</Link> : (
            <span aria-current="page">{sentence(item.label)}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
