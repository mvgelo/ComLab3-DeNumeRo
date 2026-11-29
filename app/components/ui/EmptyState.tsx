export default function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return <div className="ui-empty" role="status"><b>{title}</b>{hint && <span>{hint}</span>}</div>;
}
