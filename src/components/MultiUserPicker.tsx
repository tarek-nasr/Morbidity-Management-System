import { useEffect, useRef, useState } from "react";
import { searchUsers, type UserLite } from "../lib/users";
import Icon from "./Icon";

interface MultiUserPickerProps {
  selected: string[]; // selected user ids
  names: Record<string, string>; // display names for selected ids
  onChange: (ids: string[], names: Record<string, string>) => void;
  placeholder?: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

export default function MultiUserPicker({
  selected,
  names,
  onChange,
  placeholder,
}: MultiUserPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Closing clears the search so the next open starts fresh.
  function close() {
    if (timerRef.current) clearTimeout(timerRef.current);
    setOpen(false);
    setQuery("");
    setResults([]);
    setLoading(false);
    setExpanded(null);
  }

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node))
        close();
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function handleInput(v: string) {
    setQuery(v);
    setExpanded(null);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (v.trim().length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    timerRef.current = setTimeout(async () => {
      try {
        setResults(await searchUsers(v));
      } finally {
        setLoading(false);
      }
    }, 280);
  }

  function toggle(u: UserLite) {
    if (selected.includes(u.id))
      onChange(
        selected.filter((s) => s !== u.id),
        names,
      );
    else onChange([...selected, u.id], { ...names, [u.id]: u.fullname });
  }

  function remove(id: string) {
    onChange(
      selected.filter((s) => s !== id),
      names,
    );
  }

  let body;
  if (query.trim().length < 2)
    body = (
      <div className="msel-empty">Type at least 2 characters to search…</div>
    );
  else if (loading) body = <div className="msel-empty">Searching…</div>;
  else if (!results.length)
    body = <div className="msel-empty">No users match "{query.trim()}"</div>;
  else
    body = results.map((u) => {
      const isSel = selected.includes(u.id);
      const isOpen = expanded === u.id;
      return (
        <div
          key={u.id}
          className={
            "mup-item" +
            (isSel ? " selected" : "") +
            (isOpen ? " expanded" : "")
          }
        >
          <div className="mup-row" onClick={() => toggle(u)}>
            <span className="mup-avatar">
              {isSel ? "✓" : initials(u.fullname)}
            </span>
            <span className="mup-text">
              <span className="mup-name">{u.fullname}</span>
              {u.email ? <span className="mup-email">{u.email}</span> : null}
            </span>
            <button
              type="button"
              className="mup-caret"
              title={isOpen ? "Hide details" : "Show details"}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(isOpen ? null : u.id);
              }}
            >
              {isOpen ? "▲" : "▼"}
            </button>
          </div>
          {isOpen ? (
            <div className="mup-details">
              <div>{u.title || "No job title"}</div>
              {u.businessUnit ? <div>{u.businessUnit}</div> : null}
            </div>
          ) : null}
        </div>
      );
    });

  return (
    <div className="mup" ref={rootRef}>
      <div className="msel">
        <button
          type="button"
          className={"msel-btn field-input" + (open ? " open" : "")}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <span className="msel-btn-label mup-placeholder">
            {placeholder || "Search users…"}
          </span>
          <span className="sel-arrow">{open ? "▲" : "▼"}</span>
        </button>
        <div className={"msel-panel mup-panel" + (open ? " open" : "")}>
          <div className="mup-search">
            <input
              ref={inputRef}
              className="field-input"
              type="text"
              maxLength={200}
              placeholder="Search by name or email…"
              autoComplete="off"
              value={query}
              onChange={(e) => handleInput(e.target.value)}
            />
          </div>
          {body}
        </div>
      </div>
      {selected.length ? (
        <div className="meet-chips">
          {selected.map((id) => (
            <span className="meet-chip meet-chip-user" key={id}>
              <Icon name="user" />
              {names[id] || "…"}
              <button
                type="button"
                className="meet-chip-x"
                title="Remove"
                onClick={() => remove(id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
