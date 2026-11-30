"use client";
import TextInput from "@/app/components/TextInput";
import { useEffect, useState } from "react";
import { Skeleton } from "@/app/components/ui/Skeleton";
import type { DeviceTile, LiveSession } from "./types";
import { EQUIPMENT_TYPES } from "@/lib/equipment-validation";

type Listing = {
  devices?: DeviceTile[];
  total?: number | null;
  hasMore?: boolean;
};

async function list(
  status: "Available" | "all",
  signal: AbortSignal,
  page = 0,
  search = "",
  type = "",
): Promise<Listing> {
  const response = await fetch(`/api/equipment?list=true&page=${page}&status=${status}&q=${encodeURIComponent(search)}&type=${encodeURIComponent(type)}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Unable to load devices.");
  return await response.json() as Listing;
}

// "18 of 24" summary for the idle screen.
export function useDeviceCounts(refreshKey: number) {
  const [counts, setCounts] = useState<{ available: number; total: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [free, all] = await Promise.all([list("Available", controller.signal), list("all", controller.signal)]);
        setCounts({ available: free.total ?? 0, total: all.total ?? 0 });
      } catch {
        if (!controller.signal.aborted) setCounts(null);
      }
    }

    void load();
    return () => controller.abort();
  }, [refreshKey]);
  return counts;
}

// Tap-to-pick list of devices that are free right now.
export function AvailableNow({ refreshKey, selected, onPick }: {
  refreshKey: number;
  selected: string;
  onPick: (device: DeviceTile) => void;
}) {
  const [page, setPage] = useState(0);
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const [devices, setDevices] = useState<DeviceTile[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  // Wait for a pause in typing so one search is one request, not one per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        setState("loading");
        const data = await list("Available", controller.signal, page, query, type);
        if (controller.signal.aborted) return;
        setDevices(data.devices ?? []);
        setTotal(data.total ?? null);
        setHasMore(Boolean(data.hasMore));
        setState("ready");
      } catch {
        if (!controller.signal.aborted) setState("error");
      }
    }

    void load();
    return () => controller.abort();
  }, [refreshKey, page, query, type, retry]);
  return (
    <section className="kx-avail" aria-label="Devices available now">
      <div className="kx-avail-head"><h3>Available now</h3>{total !== null && <small>{total} free</small>}</div>
      <label className="kx-field">
        <span>Equipment type</span>
        <select
          value={type}
          onChange={event => {
            setType(event.target.value);
            setPage(0);
          }}
        >
          <option value="">All equipment types</option>
          {EQUIPMENT_TYPES.map(value => <option key={value} value={value.toUpperCase()}>{value}</option>)}
        </select>
      </label>
      <label className="kx-field">
        <span>Find a device</span>
        <TextInput
          type="search"
          placeholder="e.g. CL3-01 or Laptop"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </label>
      {state === "loading" && (
        <ul aria-label="Loading devices" role="status">
          {[0, 1, 2].map(index => <li key={index}><Skeleton height={64} /></li>)}
        </ul>
      )}
      {state === "error" && (
        <p className="kx-error" role="status">
          Device list unavailable.{" "}
          <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
        </p>
      )}
      {state === "ready" && !devices.length && <p className="kx-empty" role="status">No devices are free right now.</p>}
      {state === "ready" && (
        <ul>
          {devices.map(device => (
            <li key={device.assetCode}>
              <button
                type="button"
                className="kx-device"
                aria-pressed={selected === device.assetCode.toUpperCase()}
                onClick={() => onPick(device)}
              >
                <span><b>{device.type || device.name}</b><small>{device.assetCode}</small></span>
                <i>{selected === device.assetCode.toUpperCase() ? "Selected" : "Available"}</i>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="kx-row" aria-label="Device pages">
        <button
          className="kx-btn plain"
          type="button"
          disabled={page === 0 || state === "loading"}
          onClick={() => setPage(value => value - 1)}
        >
          Previous
        </button>
        <span>Page {page + 1}</span>
        <button
          className="kx-btn plain"
          type="button"
          disabled={!hasMore || state !== "ready"}
          onClick={() => setPage(value => value + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}

// Classes teachers have opened (shown as "Now in session" on the idle screen).
export function useLiveSessions(refreshKey: number) {
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/kiosk/sessions", { cache: "no-store", signal: controller.signal });
        const data = await response.json() as { sessions?: LiveSession[] };
        setSessions(response.ok ? data.sessions ?? [] : []);
      } catch {
        if (!controller.signal.aborted) setSessions([]);
      }
    }

    void load();
    return () => controller.abort();
  }, [refreshKey]);
  return sessions;
}
