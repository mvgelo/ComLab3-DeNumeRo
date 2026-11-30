"use client";
import TextInput from "@/app/components/TextInput";
import { useEffect, useState, type SelectHTMLAttributes } from "react";

type Options = { sections: { grade: string; section: string }[]; strands: string[] };
const DEFAULTS: Options = { sections: [], strands: [] };
let pending: Promise<Options> | null = null;

export function useSchoolOptions() {
  const [options, setOptions] = useState(DEFAULTS);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    pending ??= fetch("/api/kiosk/options", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Unable to load school options. Retry or ask an administrator for help.");
        return await response.json() as Options;
      })
      .finally(() => {
        pending = null;
      });
    pending.then(data => {
      if (active) {
        setOptions({ sections: data.sections, strands: [...new Set(data.strands)].sort() });
        setError("");
      }
    }).catch(cause => {
      if (active) setError(cause.message);
    });
    const refresh = () => setRetry(value => value + 1);
    window.addEventListener("school-options-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("school-options-changed", refresh);
    };
  }, [retry]);
  return { ...options, error, retry: () => setRetry(value => value + 1) };
}

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  allowCustom?: boolean;
  label: string;
};

export default function AcademicSelect({ value, onChange, options, allowCustom = false, label, ...props }: Props) {
  const [custom, setCustom] = useState(false);
  const choices = [...new Set([...options, ...(value ? [value] : [])])].sort();
  return (
    <span className="academic-select">
      <select
        {...props}
        aria-label={label}
        name={custom ? undefined : props.name}
        required={custom ? false : props.required}
        value={custom ? "__new__" : value}
        onChange={event => {
          if (event.target.value === "__new__") {
            setCustom(true);
            onChange("");
          } else {
            setCustom(false);
            onChange(event.target.value);
          }
        }}
      >
        <option value="">Select {label.toLowerCase()}</option>
        {choices.map(choice => <option key={choice} value={choice}>{choice}</option>)}
        {allowCustom && <option value="__new__">Add a new {label.toLowerCase()}…</option>}
      </select>
      {custom && (
        <TextInput
          name={props.name}
          value={value}
          required={props.required}
          disabled={props.disabled}
          aria-label={"New " + label.toLowerCase()}
          aria-invalid={props["aria-invalid"]}
          aria-describedby={props["aria-describedby"]}
          placeholder={label === "Section" ? "e.g. RIZAL" : "e.g. ICT"}
          onChange={event => onChange(event.target.value.toUpperCase())}
        />
      )}
    </span>
  );
}
