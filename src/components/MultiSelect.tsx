import { useEffect, useRef, useState } from 'react';

interface MultiSelectProps {
  placeholder: string;
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
}

/** Checkbox multi-select dropdown used for BU/Specialty/Diagnosis filters. */
export default function MultiSelect({ placeholder, options, selected, onChange }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const label = !selected.length ? placeholder : selected.length === 1 ? selected[0] : `${selected.length} selected`;

  function toggle(v: string) {
    if (selected.includes(v)) onChange(selected.filter((x) => x !== v));
    else onChange([...selected, v]);
  }

  return (
    <div className="msel" ref={rootRef}>
      <button type="button" className="msel-btn field-input" onClick={() => setOpen((o) => !o)}>
        <span className="msel-btn-label">{label}</span>
        <span className="sel-arrow">▼</span>
      </button>
      <div className={'msel-panel' + (open ? ' open' : '')}>
        {options.length === 0 ? (
          <div className="msel-empty">No options</div>
        ) : (
          options.map((v) => (
            <label className="msel-item" key={v}>
              <input type="checkbox" checked={selected.includes(v)} onChange={() => toggle(v)} />
              <span>{v}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}
