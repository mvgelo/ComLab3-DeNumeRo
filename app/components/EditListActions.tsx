"use client";

export default function EditListActions({ editing, busy, count, onEdit, onSave, onCancel, label = "list" }: {
  editing: boolean;
  busy: boolean;
  count: number;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  label?: string;
}) {
  return (
    <div className="row-actions directory-toolbar">
      {editing ? (
        <>
          <button className="primary" disabled={busy || !count} onClick={onSave}>
            {busy ? "Saving…" : `Save changes (${count})`}
          </button>
          <button disabled={busy} onClick={onCancel}>Cancel</button>
        </>
      ) : <button onClick={onEdit} aria-label={`Edit ${label}`}>Edit list</button>}
    </div>
  );
}
