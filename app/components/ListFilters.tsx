"use client";
import { Search } from "lucide-react";

export default function ListFilters({ search, onSearch, from, to, onFrom, onTo }: {
  search: string;
  onSearch: (value: string) => void;
  from?: string;
  to?: string;
  onFrom?: (value: string) => void;
  onTo?: (value: string) => void;
}) {
  return (
    <div className="list-filters">
      <label className="student-search">
        <Search />
        <input
          type="search"
          aria-label="Search this list"
          placeholder="Search this list…"
          value={search}
          onChange={event => onSearch(event.target.value)}
        />
      </label>
      {onFrom && onTo && (
        <>
          <label>
            From
            <input
              type="date"
              value={from || ""}
              max={to || undefined}
              onChange={event => onFrom(event.target.value)}
            />
          </label>
          <label>
            To
            <input type="date" value={to || ""} min={from || undefined} onChange={event => onTo(event.target.value)} />
          </label>
        </>
      )}
      {(search || from || to) && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            onSearch("");
            onFrom?.("");
            onTo?.("");
          }}
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
