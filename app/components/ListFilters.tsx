"use client";
import { Search } from "lucide-react";

export default function ListFilters({ search, onSearch, from, to, onFrom, onTo, placeholder = "Search…" }: {
  placeholder?: string;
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
          aria-label={placeholder.replace("…", "")}
          placeholder={placeholder}
          value={search}
          onChange={event => onSearch(event.target.value)}
        />
      </label>
      {onFrom && onTo && (
        <>
          <label className="inline-field">
            From
            <input
              type="date"
              value={from || ""}
              max={to || undefined}
              onChange={event => onFrom(event.target.value)}
            />
          </label>
          <label className="inline-field">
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
          Clear
        </button>
      )}
    </div>
  );
}
