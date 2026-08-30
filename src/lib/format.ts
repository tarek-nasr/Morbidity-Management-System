export function safe(s: unknown): string {
  return s == null ? '' : String(s);
}

export function fmtDate(d?: string | null): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-GB');
  } catch {
    return String(d);
  }
}

export function fmtDateTime(d?: string | null): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString();
  } catch {
    return String(d);
  }
}

export function isoDate(d?: string | null): string {
  if (!d) return '';
  try {
    return new Date(d).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

export function toLocalDateTimeInputValue(d?: string | null): string {
  if (!d) return '';
  try {
    const dt = new Date(d);
    const off = dt.getTimezoneOffset();
    const local = new Date(dt.getTime() - off * 60000);
    return local.toISOString().slice(0, 16);
  } catch {
    return '';
  }
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function minDeadlineDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
  return local.toISOString().slice(0, 10);
}

/**
 * Splits a raw diagnosis field (which can contain the same code repeated many times) into
 * distinct, de-duplicated segments. Used by filter dropdowns and Excel export so a visit
 * with multiple diagnoses can match a filter on any one of them.
 */
export function splitDiagnoses(raw?: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((p) => {
      if (!seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    });
  return out;
}

/** Escapes a value for use inside an OData string literal filter. */
export function odataEscape(v: string): string {
  return v.replace(/'/g, "''");
}

/** Builds `(field eq 'a' or field eq 'b' or ...)` chunked to keep each filter string short. */
export function buildInFilter(field: string, values: string[], chunkSize = 40): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < values.length; i += chunkSize) {
    const slice = values.slice(i, i + chunkSize);
    chunks.push('(' + slice.map((v) => `${field} eq ${v}`).join(' or ') + ')');
  }
  return chunks;
}
