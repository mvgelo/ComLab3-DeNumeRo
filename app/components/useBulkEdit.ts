"use client";
import { useState } from "react";
export default function useBulkEdit<T extends { id: string }>(source: T[], endpoint: string, onSaved: () => void | Promise<void>, payload: (row: T) => unknown = row => row) {
  const [draft, setDraft] = useState<T[]>([]), [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [dirty, setDirty] = useState<string[]>([]), [error, setError] = useState("");
  function begin() { setDraft(structuredClone(source)); setDirty([]); setError(""); setEditing(true); }
  function change(id: string, values: Partial<T>) { setDraft(rows => rows.map(row => row.id === id ? { ...row, ...values } : row)); setDirty(ids => [...new Set([...ids, id])]); }
  async function save() {
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records: draft.filter(row => dirty.includes(row.id)).map(payload) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Unable to save changes.");
      await onSaved(); setEditing(false); setDirty([]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save changes. Your edits are kept; try again."); }
    finally { setBusy(false); }
  }
  return { rows: editing ? draft : source, editing, busy, dirty, error, setError, begin, change, save, cancel: () => { setEditing(false); setDirty([]); setError(""); } };
}
