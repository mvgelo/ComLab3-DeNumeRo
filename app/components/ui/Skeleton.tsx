// Placeholder shapes shown while data loads, so layouts do not jump when it arrives.
export const Skeleton = ({ width, height = 14, round = false }: { width?: number | string; height?: number | string; round?: boolean }) =>
  <span className={round ? "ui-skeleton round" : "ui-skeleton"} style={{ width, height }} aria-hidden="true" />;

export const SkeletonLines = ({ lines = 3 }: { lines?: number }) =>
  <div className="skeleton-lines" role="status" aria-label="Loading">{Array.from({ length: lines }, (_, index) => <Skeleton key={index} width={index === lines - 1 ? "60%" : "100%"} />)}</div>;
