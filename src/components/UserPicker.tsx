import { useEffect, useRef, useState } from 'react';
import { searchUsers, type UserLite } from '../lib/users';
import Icon from './Icon';

interface UserPickerProps {
  label: string;
  required?: boolean;
  value: string; // selected user id
  valueName?: string; // display name for the currently selected id (from loaded record)
  onChange: (id: string, name: string) => void;
  placeholder?: string;
  invalid?: boolean; // shows the red "Required" mark
}

export default function UserPicker({ label, required, value, valueName, onChange, placeholder, invalid }: UserPickerProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserLite[]>([]);
  const [open, setOpen] = useState(false);
  const [selectedName, setSelectedName] = useState(valueName || '');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedName(valueName || '');
  }, [valueName, value]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  function handleInput(v: string) {
    setQuery(v);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!v.trim()) {
      setResults([]);
      setOpen(false);
      return;
    }
    timerRef.current = setTimeout(async () => {
      const users = await searchUsers(v);
      setResults(users);
      setOpen(true);
    }, 280);
  }

  function pick(u: UserLite) {
    onChange(u.id, u.fullname);
    setSelectedName(u.fullname);
    setQuery('');
    setResults([]);
    setOpen(false);
  }

  function clear() {
    onChange('', '');
    setSelectedName('');
  }

  const hasSelection = !!value && !!selectedName;

  return (
    <div className={'us-wrap' + (invalid ? ' invalid' : '')} ref={rootRef}>
      <label className="us-label">
        {label} {required ? <span className="nr-required">*</span> : null}
      </label>
      <div className="us-input-row" style={hasSelection ? { display: 'none' } : undefined}>
        <Icon name="search" className="us-icon" />
        <input
          className="us-input"
          type="text"
          maxLength={2000}
          placeholder={placeholder || 'Type to search users…'}
          autoComplete="off"
          value={query}
          onChange={(e) => handleInput(e.target.value)}
        />
      </div>
      <div className={'us-drop' + (open ? ' open' : '')}>
        {results.length === 0 ? (
          <div className="us-item">
            <span className="us-item-name" style={{ color: 'var(--ds-color-text-secondary)' }}>
              No results
            </span>
          </div>
        ) : (
          results.map((u) => (
            <div key={u.id} className="us-item" onMouseDown={(e) => { e.preventDefault(); pick(u); }}>
              <div className="us-item-name">{u.fullname}</div>
              {u.title ? <div className="us-item-role">{u.title}</div> : null}
            </div>
          ))
        )}
      </div>
      <div className={'us-badge' + (hasSelection ? ' visible' : '')}>
        {hasSelection ? (
          <>
            <Icon name="user" />
            <span>{selectedName}</span>
            <button type="button" className="us-badge-clear" title="Remove" onClick={clear}>
              ×
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
