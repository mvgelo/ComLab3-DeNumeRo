import { Inbox } from "lucide-react";

export default function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return <div className="ui-empty" role="status"><Inbox aria-hidden="true" /><b>{title}</b>{hint && <span>{hint}</span>}</div>;
}
