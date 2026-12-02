"use client";

import { Children, cloneElement, isValidElement, useCallback, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { findToolbarHost } from "./ToolbarPortal";
import { sendJson } from "@/lib/http";
import ConfirmDialog from "./ui/ConfirmDialog";

type Props = {
  headers: string[];
  children: ReactNode;
  className?: string;
  label?: string;
  selectionKey?: string;
  pagination?: { page: number; pageSize: number; total: number; onPage: (value: number) => void; onPageSize: (value: number) => void };
  bulk?: { kind: string; onDone: () => void | Promise<void>; endpoint?: string; omit?: string[]; disabled?: boolean; editing?: boolean; message?: string };
};
type RowProps = { children?: ReactNode; "data-row-id"?: string };

export default function ResponsiveTable(props: Props) {
  return <RecordTable key={JSON.stringify([props.selectionKey ?? props.label,props.bulk?.editing])} {...props} />;
}

function RecordTable({ headers, children, className = "admin-table", label = "Records", bulk, pagination }: Props) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [editingRows, setEditingRows] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tableId = useId();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const region = useCallback((node: HTMLDivElement | null) => { setHost(node ? findToolbarHost(node) : null); }, []);
  const nodes = Children.toArray(children);
  const rows = nodes.filter(node => isValidElement<RowProps>(node) && node.type === "tr");
  const aux = nodes.filter(node => !(isValidElement<RowProps>(node) && node.type === "tr"));

  const rowId = (node: ReactNode) => {
    if (!isValidElement<RowProps>(node)) return "";
    if (node.props["data-row-id"]) return node.props["data-row-id"];
    return String(node.key || "").split("$").at(-1) || "";
  };
  const allowed = new Set(rows.map(rowId).filter(id => id && !bulk?.omit?.includes(id)));
  const picked = pagination ? checked : checked.filter(id => allowed.has(id));
  const total = pagination?.total ?? rows.length;
  const size = pagination?.pageSize ?? pageSize;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.min(pagination?.page ?? page, pageCount - 1);
  const visible = pagination ? rows : rows.slice(current * size, (current + 1) * size);
  const visibleIds = visible.map(rowId).filter(id => allowed.has(id));
  const selectable = Boolean(bulk && (bulk.editing ?? editingRows));
  const locked = busy || Boolean(bulk?.disabled);
  const allVisible = visibleIds.length > 0 && visibleIds.every(id => picked.includes(id));

  function choose(ids: string[], select: boolean) {
    setChecked(currentIds => select ? [...new Set([...(pagination ? currentIds : currentIds.filter(id => allowed.has(id))), ...ids])].slice(0,500)
      : currentIds.filter(id => !ids.includes(id)));
  }

  async function remove() {
    if (!bulk || !picked.length || locked) return;
    setBusy(true);
    setError("");
    try {
      const response = await sendJson(bulk.endpoint || "/api/admin/bulk-delete", "DELETE", { kind: bulk.kind, ids: picked });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) await bulk.onDone();
        throw new Error(result.error || "Unable to delete the selected records.");
      }
      setChecked([]);
      setConfirm(false);
      await bulk.onDone();
    } catch (failure) {
      setConfirm(false);
      setError(failure instanceof Error ? failure.message : "Unable to delete records.");
    } finally { setBusy(false); }
  }

  const editButton = bulk && bulk.editing === undefined && (total > 0 || editingRows) && (
    <button type="button" className="table-action" aria-expanded={editingRows} aria-controls={tableId} disabled={locked} onClick={() => {
      setEditingRows(value => !value); setChecked([]); setError("");
    }}>{editingRows ? "Done editing" : "Edit list"}</button>
  );
  return <div className="table-region" ref={region}>
    {editButton && (host ? createPortal(editButton, host) : <div className="table-edit-control">{editButton}</div>)}
    {selectable && rows.length > 0 && <div className="table-selection">
      {bulk?.editing && bulk.disabled && <span role="status">Save or cancel your changes before selecting rows to delete.</span>}
      <label><input type="checkbox" checked={allVisible} disabled={!visibleIds.length || locked} onChange={event => choose(visibleIds,event.target.checked)} />Select this page</label>
      {picked.length > 0 && <>
        <span role="status">{picked.length} selected</span>
        <button type="button" className="text-button" onClick={() => setChecked([])}>Clear selection</button>
        <button type="button" className="delete-selected" disabled={locked} onClick={() => setConfirm(true)}>Delete selected ({picked.length})</button>
      </>}
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className={`${className} mobile-card-table${selectable ? " editing" : ""}`}><table id={tableId} aria-label={label}>
      <thead><tr>{selectable && <th scope="col">Select</th>}{headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{aux}{visible.map((row, index) => {
        if (!isValidElement<RowProps>(row)) return row;
        const id = rowId(row);
        const cells = Children.map(row.props.children, (cell, column) => (
          isValidElement<{ "data-label"?: string }>(cell) ? cloneElement(cell, { "data-label": headers[column] }) : cell
        ));
        return cloneElement(row, {}, selectable ? [
          <td key="selection" className="row-selection" data-label="Select">
            <input type="checkbox" aria-label={`Select ${label} row ${current * size + index + 1}`}
              disabled={locked || !allowed.has(id)} checked={picked.includes(id)} onChange={event => choose([id],event.target.checked)} />
          </td>, ...(cells || []),
        ] : cells);
      })}</tbody>
    </table></div>
    {total > 5 && <div className="table-pagination" aria-label={`${label} pagination`}>
      <label>Rows per page<select value={size} onChange={event => {
        const value = Number(event.target.value);
        if (pagination) pagination.onPageSize(value);
        else { setPageSize(value); setPage(0); }
      }}>
        {[5,10,25,50].map(size => <option key={size}>{size}</option>)}
      </select></label>
      <span role="status">{current * size + 1}–{Math.min(total,(current + 1)*size)} of {total}</span>
      <div className="table-page-controls">
        <button type="button" aria-controls={tableId} disabled={current === 0} onClick={() => (pagination?.onPage ?? setPage)(current - 1)}>Previous</button>
        <span>Page {current + 1} of {pageCount}</span>
        <button type="button" aria-controls={tableId} disabled={current + 1 >= pageCount} onClick={() => (pagination?.onPage ?? setPage)(current + 1)}>Next</button>
      </div>
    </div>}
    {bulk && <ConfirmDialog open={confirm} title={`Delete ${picked.length} selected ${picked.length === 1 ? "row" : "rows"}?`}
      message={bulk.message || "This removes the selected records. Review the selection before confirming."}
      confirmLabel={busy ? "Deleting…" : "Delete selected"} onConfirm={() => void remove()} onCancel={() => { if (!busy) setConfirm(false); }} />}
  </div>;
}
