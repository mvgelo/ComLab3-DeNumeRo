"use client";
import { useCallback, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Slot = "filters" | "end";

/**
 * Finds the toolbar that belongs to the list containing `from`, so controls that live deeper in the
 * tree (the "Edit list" button, an equipment-type filter) can sit on the toolbar's single row
 * instead of on a row of their own.
 */
export function findToolbarHost(from: Element | null, slot: Slot = "end"): HTMLElement | null {
  const box = from?.closest(".attendance-directory, .panel-split > section, .data-panel");
  const bar = box?.querySelector<HTMLElement>(":scope > :is(.data-tools, .management-toolbar, .records-subheading)");
  if (!bar) return null;
  return bar.querySelector<HTMLElement>(`.toolbar-${slot}`) ?? bar;
}

/** Renders its children inside the nearest list toolbar. Falls back to the place it is written. */
export default function ToolbarPortal({ slot = "end", children }: { slot?: Slot; children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null | undefined>(undefined);
  const anchor = useCallback((node: HTMLSpanElement | null) => {
    if (node) setHost(findToolbarHost(node, slot));
  }, [slot]);
  return (
    <>
      <span ref={anchor} hidden />
      {host === undefined ? null : host ? createPortal(children, host) : children}
    </>
  );
}
