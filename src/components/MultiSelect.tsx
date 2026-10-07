import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';

interface MultiSelectProps {
  placeholder: string;
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
  /** Shows a search box at the top of the dropdown to filter long option lists (e.g. Specialty, Diagnosis). */
  searchable?: boolean;
  /** Display names when option values are record ids (e.g. Dataverse lookups). Values without an entry show as-is. */
  labels?: Record<string, string>;
  /** Single-select: picking an option replaces the selection and closes the list; picking it again clears it. */
  single?: boolean;
}

/** Checkbox multi-select dropdown used for BU/Specialty/Doctor/Diagnosis filters (or a searchable single select with `single`). */
export default function MultiSelect({ placeholder, options, selected, onChange, searchable, labels, single }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery('');
    } else if (searchable) {
      searchRef.current?.focus();
    }
  }, [open, searchable]);

  const nameOf = (v: string) => labels?.[v] ?? v;
  const label = !selected.length ? placeholder : selected.length === 1 ? nameOf(selected[0]) : `${selected.length} selected`;

  function toggle(v: string) {
    if (single) {
      onChange(selected.includes(v) ? [] : [v]);
      setOpen(false);
    } else if (selected.includes(v)) onChange(selected.filter((x) => x !== v));
    else onChange([...selected, v]);
  }

  const q = query.trim().toLowerCase();
  const filteredOptions = q ? options.filter((v) => nameOf(v).toLowerCase().includes(q)) : options;

  return (
    <div className="msel" ref={rootRef}>
      <button type="button" className="msel-btn field-input" onClick={() => setOpen((o) => !o)}>
        <span className="msel-btn-label">{label}</span>
        <span className="sel-arrow">▼</span>
      </button>
      <div className={'msel-panel' + (open ? ' open' : '')}>
        {searchable && (
          <div className="msel-search-row">
            <Icon name="search" className="msel-search-icon" />
            <input
              ref={searchRef}
              type="text"
              className="msel-search-input"
              placeholder="Search…"
              maxLength={200}
              value={query}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
        {options.length === 0 ? (
          <div className="msel-empty">No options</div>
        ) : filteredOptions.length === 0 ? (
          <div className="msel-empty">No matches for "{query.trim()}"</div>
        ) : (
          filteredOptions.map((v) => (
            <label className="msel-item" key={v}>
              <input type={single ? 'radio' : 'checkbox'} checked={selected.includes(v)} onChange={() => toggle(v)} />
              <span>{nameOf(v)}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}
