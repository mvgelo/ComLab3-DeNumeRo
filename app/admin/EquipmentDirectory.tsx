"use client";
import { useMemo, useState } from "react";
import DeviceQrCard from "@/app/components/DeviceQrCard";
import EmptyState from "@/app/components/ui/EmptyState";
import ResponsiveTable from "@/app/components/ResponsiveTable";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import Modal from "@/app/components/ui/Modal";
import { useToast } from "@/app/components/ui/Toast";
import TextInput from "@/app/components/TextInput";
import useBulkEdit from "@/app/components/useBulkEdit";
import EditListActions from "@/app/components/EditListActions";
import ToolbarPortal from "@/app/components/ToolbarPortal";
import { EQUIPMENT_TYPES, equipmentAsset } from "@/lib/equipment-validation";
import { matchesSearch } from "@/lib/search";
import type { Equipment } from "./types";
import { sendJson } from "@/lib/http";

export type Availability = "all" | "available" | "unavailable";

export default function EquipmentDirectory({ rows, availability, onAvailability, search, canEdit, onSaved }: {
  rows: Equipment[];
  availability: Availability;
  onAvailability: (value: Availability) => void;
  search: string;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [filter, setFilter] = useState("");
  const [qr, setQr] = useState<Equipment | null>(null);
  const [deleting, setDeleting] = useState<Equipment | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const editor = useBulkEdit(rows, "/api/admin/equipment", onSaved, row => ({
    id: row.id,
    type: row.device_type,
    model: row.model,
    serial: row.manufacturer_serial,
    laboratory: row.laboratory,
    condition: row.condition,
    status: row.status,
  }));
  // Availability follows the saved status, so a row you are editing does not vanish the moment you change it.
  const counts = useMemo(() => {
    const available = rows.filter(row => row.status === "Available").length;
    return { all: rows.length, available, unavailable: rows.length - available };
  }, [rows]);
  const matching = useMemo(
    () => new Set(rows.filter(row => availability === "all" || (row.status === "Available") === (availability === "available")).map(row => row.id)),
    [rows, availability],
  );
  const filtered = editor.rows.filter(row =>
    matching.has(row.id) &&
    (!filter || row.device_type?.toUpperCase() === filter) &&
    matchesSearch(
      [row.asset_code, row.device_type, row.model, row.manufacturer_serial, row.laboratory, row.condition, row.status],
      search,
    ));

  async function remove() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      const response = await sendJson("/api/admin/equipment", "DELETE", { id: deleting.id });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDeleting(null);
      toast("Device deleted.");
      onSaved();
    } catch (error) {
      editor.setError(error instanceof Error ? error.message : "Unable to delete device.");
    } finally {
      setDeletingBusy(false);
    }
  }

  return (
    <>
      <ToolbarPortal slot="filters">
        <label className="filter-select">
          Availability
          <select value={availability} disabled={editor.editing} onChange={event => onAvailability(event.target.value as Availability)}>
            <option value="all">All devices ({counts.all})</option>
            <option value="available">Available ({counts.available})</option>
            <option value="unavailable">Not available ({counts.unavailable})</option>
          </select>
        </label>
        <label className="filter-select">
          Type
          <select value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">All types</option>
            {EQUIPMENT_TYPES.map(type => <option key={type} value={type.toUpperCase()}>{type}</option>)}
          </select>
        </label>
      </ToolbarPortal>
      {canEdit && (
        <ToolbarPortal>
          <EditListActions
            editing={editor.editing}
            busy={editor.busy}
            count={editor.dirty.length}
            onEdit={editor.begin}
            onSave={() => void editor.save()}
            onCancel={editor.cancel}
            label="inventory"
          />
        </ToolbarPortal>
      )}
      {editor.editing && (
        <p className="panel-note">
          Edit any rows, then save the whole list. Changing a batch or device number updates its asset code; print a new QR afterward.
        </p>
      )}
      {editor.error && <p className="form-error" role="alert">{editor.error}</p>}
      <ResponsiveTable
        label="Equipment"
        selectionKey={search + filter + availability}
        bulk={canEdit
          ? {
            kind: "equipment",
            onDone: async () => {
              editor.cancel();
              await onSaved();
            },
            editing: editor.editing,
            disabled: editor.busy || editor.dirty.length > 0,
            omit: rows.filter(row => row.status === "Borrowed").map(row => row.id),
          }
          : undefined}
        headers={["Asset code", "Type", "Batch", "Device number", "Laboratory", "Condition", "Status", "Actions"]}
      >
        {filtered.map(row => (
          <tr key={row.id}>
            <td>
              <code>
                {editor.editing ? equipmentAsset(row.model, row.manufacturer_serial) || "BATCH-01" : row.asset_code}
              </code>
            </td>
            <td>
              {editor.editing ? (
                <select
                  aria-label={`Type for ${row.asset_code}`}
                  value={row.device_type}
                  disabled={editor.busy}
                  onChange={event => editor.change(row.id, { device_type: event.target.value })}
                >
                  {EQUIPMENT_TYPES.map(type => <option key={type} value={type.toUpperCase()}>{type}</option>)}
                </select>
              ) : row.device_type}
            </td>
            <td>
              {editor.editing ? (
                <TextInput
                  aria-label={`Batch for ${row.asset_code}`}
                  value={row.model || ""}
                  disabled={editor.busy}
                  onChange={event => editor.change(row.id, { model: event.target.value })}
                />
              ) : row.model}
            </td>
            <td>
              {editor.editing ? (
                <TextInput
                  aria-label={`Device number for ${row.asset_code}`}
                  inputMode="numeric"
                  maxLength={2}
                  value={row.manufacturer_serial || ""}
                  disabled={editor.busy}
                  onChange={event => editor.change(row.id, {
                    manufacturer_serial: event.target.value.replace(/\D/g, ""),
                  })}
                />
              ) : row.manufacturer_serial}
            </td>
            <td>
              {editor.editing ? (
                <TextInput
                  aria-label={`Laboratory for ${row.asset_code}`}
                  value={row.laboratory}
                  disabled={editor.busy}
                  onChange={event => editor.change(row.id, { laboratory: event.target.value })}
                />
              ) : row.laboratory}
            </td>
            <td>
              {editor.editing ? (
                <select
                  aria-label={`Condition for ${row.asset_code}`}
                  value={row.condition}
                  disabled={editor.busy}
                  onChange={event => editor.change(row.id, { condition: event.target.value })}
                >
                  {["Good", "Fair", "Needs repair"].map(item => <option key={item}>{item}</option>)}
                </select>
              ) : row.condition}
            </td>
            <td>
              {editor.editing ? (
                <select
                  aria-label={`Status for ${row.asset_code}`}
                  value={row.status}
                  disabled={editor.busy || row.status === "Borrowed"}
                  onChange={event => editor.change(row.id, { status: event.target.value })}
                >
                  <option>Available</option>
                  <option>Maintenance</option>
                  {row.status === "Borrowed" && <option>Borrowed</option>}
                </select>
              ) : (
                <span className={`chip ${row.status==="Available"?"ok":row.status==="Borrowed"?"warn":"mute"}`}>
                  {row.status}
                </span>
              )}
            </td>
            <td>
              <div className="row-actions">
                <button disabled={editor.editing} onClick={() => setQr(row)}>QR</button>
                {canEdit && (
                  <button
                    className="danger"
                    disabled={editor.editing || deletingBusy || row.status === "Borrowed"}
                    onClick={() => setDeleting(row)}
                  >
                    Delete
                  </button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </ResponsiveTable>
      {!filtered.length && <EmptyState title="No devices match" hint="Change the availability or type filter, or the search." />}
      {qr && (
        <Modal title={qr.asset_code} onClose={() => setQr(null)}>
          <p>{qr.device_type} · {qr.model}</p>
          <DeviceQrCard code={qr.asset_code} type={qr.device_type || ""} />
        </Modal>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete device?"
        message={`Permanently delete ${deleting?.asset_code||"this device"} and its borrowing records? This cannot be undone.`}
        confirmLabel={deletingBusy ? "Deleting…" : "Delete device"}
        onCancel={() => {
          if (!deletingBusy) setDeleting(null);
        }}
        onConfirm={() => {
          if (!deletingBusy) void remove();
        }}
      />
    </>
  );
}
