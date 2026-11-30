import { Skeleton } from "@/app/components/ui/Skeleton";

// Shown the instant a staff page is requested, before its own data arrives.
export default function PageSkeleton() {
  return <div className="page-skeleton" role="status" aria-label="Loading page">
    <div><Skeleton width={180} height={14} /><div style={{ height: 14 }} /><Skeleton width={280} height={32} /></div>
    <div className="stat-row">{[0, 1, 2, 3].map(index => <Skeleton key={index} height={92} />)}</div>
    <Skeleton height={320} />
  </div>;
}
