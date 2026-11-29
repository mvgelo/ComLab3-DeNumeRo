"use client";

export default function SectionToggles({ sections, selected, onChange }: {
  sections: string[];
  selected: string[];
  onChange: (sections: string[]) => void;
}) {
  return <fieldset className="section-checklist">
    <legend>Sections <small>Select all that apply</small></legend>
    {sections.map(section => <label key={section}>
      <input type="checkbox" checked={selected.includes(section)} onChange={event => {
        onChange(event.target.checked ? [...selected, section] : selected.filter(value => value !== section));
      }} />
      <span>{section}</span>
    </label>)}
    {!sections.length && <p>No sections are available for this selection.</p>}
  </fieldset>;
}
