"use client";
import type { ChangeEvent, InputHTMLAttributes } from "react";

/** Uppercase descriptive text without altering email addresses, URLs or secrets. */
export default function TextInput({ uppercase, onChange, onCompositionEnd, ...props }: InputHTMLAttributes<HTMLInputElement> & { uppercase?: boolean }) {
  const convert = uppercase ?? ((!props.type || props.type === "text") && !/email|password|facebook|url|token|qr/i.test(props.name || ""));
  return <input {...props} onChange={event => {
    if (convert && !(event.nativeEvent as InputEvent).isComposing) {
      const input = event.currentTarget, start = input.selectionStart, end = input.selectionEnd;
      input.value = input.value.toUpperCase();
      if (start !== null && end !== null) input.setSelectionRange(start, end);
    }
    onChange?.(event);
  }} onCompositionEnd={event => {
    if (convert) {
      event.currentTarget.value = event.currentTarget.value.toUpperCase();
      onChange?.(event as unknown as ChangeEvent<HTMLInputElement>);
    }
    onCompositionEnd?.(event);
  }} />;
}
