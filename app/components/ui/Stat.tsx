import type { ReactNode } from "react";
import CountUp from "./CountUp";
import { Skeleton } from "./Skeleton";

type Props = { icon: ReactNode; label: string; value: number | null; alert?: boolean; onOpen?: () => void };

// One dashboard number. Shows a skeleton while value is null; becomes a button when onOpen is given.
export default function Stat({ icon, label, value, alert = false, onOpen }: Props) {
  const body = <><span aria-hidden="true">{icon}</span><small>{label}</small><b>{value === null ? <Skeleton width={44} height={24} /> : <CountUp value={value} />}</b></>;
  const className = alert && value ? "stat stat-alert" : "stat";
  return onOpen ? <button type="button" className={className} onClick={onOpen}>{body}</button> : <article className={className}>{body}</article>;
}
