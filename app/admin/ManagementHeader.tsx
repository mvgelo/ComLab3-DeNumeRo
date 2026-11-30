import Link from "next/link";
import { ExternalLink } from "lucide-react";
import Breadcrumbs from "@/app/components/Breadcrumbs";

export default function ManagementHeader({ title, description }: { title: string; description: string }) {
  return (
    <>
      <Breadcrumbs items={[{ label: "Dashboard", href: "/admin" }, { label: title }]} />
      <header>
        <div><h1>{title}</h1><p className="management-description">{description}</p></div>
        <div className="admin-header-actions">
          <Link className="admin-service-link" href="/user"><ExternalLink />Service portal</Link>
        </div>
      </header>
    </>
  );
}
