import type { IOperationResult } from '@microsoft/power-apps/data';
import type { IGetAllOptions, IGetOptions } from '../generated/models/CommonModels';
import { MicrosoftDataverseService } from '../generated/services/MicrosoftDataverseService';

/**
 * The code app is deployed to one environment (org998df960) but its tables live in another.
 * Per-table generated services always hit the app's home environment, so every read and
 * write goes through the Dataverse connector's "...WithOrganization" operations instead,
 * which take the target environment explicitly.
 */
export const DATAVERSE_ORG_URL = 'https://org19eaa06a.crm4.dynamics.com/';

const FORMATTED = '@OData.Community.Display.V1.FormattedValue';
/** Formatted values give lookup/choice display names; maxpagesize controls paging (never $top for "all rows"). */
const PREFER_READ = 'odata.include-annotations="OData.Community.Display.V1.FormattedValue",odata.maxpagesize=5000';
const PREFER_WRITE = 'return=representation';
const ACCEPT = 'application/json';

/** Multi-select choice columns: the Web API uses "1,2,3" strings; the app (like the Power Apps SDK) uses arrays. */
const MULTI_SELECT = new Set(['morbidit_morbiditytrigger', 'morbidit_casereviewcriteria', 'and_tag']);

type Row = Record<string, unknown>;

export type DataverseErrorKind = 'permission' | 'auth' | 'other';

/** Readable verbs for Dataverse privilege names (prvRead…, prvWrite…). */
const PRIVILEGE_VERB: Record<string, string> = {
  Read: 'view',
  Create: 'create',
  Write: 'edit',
  Delete: 'delete',
  Append: 'link',
  AppendTo: 'link',
  Assign: 'assign',
  Share: 'share',
};

/**
 * A failed Dataverse call. Permission and sign-in failures get a message a user can act on;
 * the raw service response stays on `detail` (and in the console) for support.
 */
export class DataverseError extends Error {
  readonly kind: DataverseErrorKind;
  readonly entitySet: string;
  readonly detail: string;
  readonly status?: number;
  /** Display name of the table, e.g. "Morbidity Case". */
  readonly tableName?: string;
  /** What the user was denied, e.g. "view". */
  readonly action?: string;

  constructor(
    message: string,
    info: { kind: DataverseErrorKind; entitySet: string; detail: string; status?: number; tableName?: string; action?: string }
  ) {
    super(message);
    this.name = 'DataverseError';
    this.kind = info.kind;
    this.entitySet = info.entitySet;
    this.detail = info.detail;
    this.status = info.status;
    this.tableName = info.tableName;
    this.action = info.action;
  }
}

export function isPermissionError(e: unknown): e is DataverseError {
  return e instanceof DataverseError && e.kind === 'permission';
}

/** The connector wraps Dataverse's {"error":{code,message}} JSON as a string inside its own error object. */
function parseServiceError(error: unknown) {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : JSON.stringify(error);
  const outer = (error && typeof error === 'object' ? error : {}) as { message?: unknown; status?: unknown };
  const status = typeof outer.status === 'number' ? outer.status : undefined;
  let text = typeof outer.message === 'string' ? outer.message : raw;
  let code: string | undefined;
  try {
    const inner = JSON.parse(text)?.error;
    if (inner) {
      code = inner.code;
      if (typeof inner.message === 'string') text = inner.message;
    }
  } catch {
    // Not JSON: keep the text as is.
  }
  return { raw, status, code, text };
}

function fail(op: string, entitySet: string, error: unknown): never {
  const { raw, status, code, text } = parseServiceError(error);
  // 0x80040220 = missing privilege; "is missing prv…" names which one.
  const missing = /missing prv(AppendTo|Append|Read|Create|Write|Delete|Assign|Share)/i.exec(text);
  if (missing || code === '0x80040220' || status === 403) {
    const tableName = /LocalizedName='([^']+)'/.exec(text)?.[1] ?? entitySet;
    const action = missing ? PRIVILEGE_VERB[missing[1]] ?? op : op === 'read' ? 'view' : op;
    console.error(`[M&M] Permission denied: ${op} on ${entitySet}`, raw);
    throw new DataverseError(
      `You don't have permission to ${action} ${tableName} records. Ask your Power Platform administrator to add this access to your security role.`,
      { kind: 'permission', entitySet, detail: raw, status, tableName, action }
    );
  }
  if (status === 401) {
    throw new DataverseError('Your session has expired. Reload the app and sign in again.', { kind: 'auth', entitySet, detail: raw, status });
  }
  // Kept in this form: callers match on the service text (e.g. duplicate-key detection).
  throw new DataverseError(`Dataverse ${op} on ${entitySet} failed: ${raw}`, { kind: 'other', entitySet, detail: raw, status });
}

/** Shapes a Web API row the way the Power Apps SDK did: "<column>name" display names and multi-select arrays. */
function fromApi<T>(raw: unknown): T {
  const row = { ...(raw as Row) };
  for (const key of Object.keys(row)) {
    if (key.endsWith(FORMATTED)) {
      const base = key.slice(0, -FORMATTED.length);
      const nameKey = base.startsWith('_') && base.endsWith('_value') ? base.slice(1, -'_value'.length) + 'name' : base + 'name';
      if (row[nameKey] == null) row[nameKey] = row[key];
      delete row[key];
    } else if (key.startsWith('@odata.')) {
      delete row[key];
    }
  }
  for (const col of MULTI_SELECT) {
    const v = row[col];
    if (typeof v === 'string') row[col] = v ? v.split(',').map((s) => s.trim()) : [];
  }
  return row as T;
}

function toApi(record: object): Row {
  const out: Row = {};
  for (const [key, v] of Object.entries(record)) {
    out[key] = MULTI_SELECT.has(key) && Array.isArray(v) ? (v.length ? v.join(',') : null) : v;
  }
  return out;
}

/**
 * The connector's @odata.nextLink points at its own invoke endpoint, with the real Dataverse
 * continuation URL URL-encoded inside a "next" parameter — unwrap it to get the $skiptoken.
 */
function skipTokenFrom(nextLink: unknown): string | undefined {
  if (typeof nextLink !== 'string' || !nextLink) return undefined;
  try {
    const outer = new URL(nextLink);
    const inner = outer.searchParams.get('next') ?? nextLink;
    const q = inner.indexOf('?');
    const params = new URLSearchParams(q >= 0 ? inner.substring(q + 1) : inner);
    return params.get('$skiptoken') ?? outer.searchParams.get('$skiptoken') ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Same interface as the generated per-table services (getAll / get / create / update / delete),
 * so screens keep their existing calls and only the import changes.
 */
export interface DataverseTable<T> {
  getAll(options?: IGetAllOptions): Promise<IOperationResult<T[]>>;
  get(id: string, options?: IGetOptions): Promise<IOperationResult<T>>;
  create(record: Partial<T>): Promise<IOperationResult<T>>;
  update(id: string, changedFields: Partial<T>): Promise<IOperationResult<T>>;
  delete(id: string): Promise<void>;
}

export function dataverseTable<T>(entitySet: string): DataverseTable<T> {
  return {
    async getAll(options = {}) {
      const select = options.select?.join(',');
      const orderBy = options.orderBy?.join(',');
      const rows: T[] = [];
      let skipToken: string | undefined;
      // With $top Dataverse returns that many rows and no nextLink; without it, follow every page.
      do {
        const res = await MicrosoftDataverseService.ListRecordsWithOrganization(
          DATAVERSE_ORG_URL,
          entitySet,
          PREFER_READ,
          ACCEPT,
          undefined,
          undefined,
          select,
          options.filter,
          orderBy,
          undefined,
          undefined,
          options.top,
          skipToken
        );
        if (!res.success) fail('read', entitySet, res.error);
        const value = (res.data?.value as unknown[]) || [];
        value.forEach((r) => rows.push(fromApi<T>(r)));
        const next = options.top == null ? skipTokenFrom(res.data?.['@odata.nextLink']) : undefined;
        // Stop if the connector hands back the same page again rather than looping forever.
        skipToken = next && next !== skipToken ? next : undefined;
      } while (skipToken);
      return { success: true, data: rows };
    },

    async get(id, options = {}) {
      const res = await MicrosoftDataverseService.GetItemWithOrganization(
        PREFER_READ,
        ACCEPT,
        DATAVERSE_ORG_URL,
        entitySet,
        id,
        undefined,
        undefined,
        options.select?.join(',')
      );
      if (!res.success) fail('read', entitySet, res.error);
      return { success: true, data: fromApi<T>(res.data) };
    },

    async create(record) {
      const res = await MicrosoftDataverseService.CreateRecordWithOrganization(PREFER_WRITE, ACCEPT, DATAVERSE_ORG_URL, entitySet, toApi(record));
      if (!res.success) fail('create', entitySet, res.error);
      return { success: true, data: fromApi<T>(res.data) };
    },

    async update(id, changedFields) {
      // UpdateOnly with If-Match "*" never creates a row (UpdateRecordWithOrganization is an upsert).
      const res = await MicrosoftDataverseService.UpdateOnlyRecordWithOrganization(
        PREFER_WRITE,
        ACCEPT,
        '*',
        DATAVERSE_ORG_URL,
        entitySet,
        id,
        toApi(changedFields)
      );
      if (!res.success) fail('update', entitySet, res.error);
      return { success: true, data: fromApi<T>(res.data) };
    },

    async delete(id) {
      const res = await MicrosoftDataverseService.DeleteRecordWithOrganization(DATAVERSE_ORG_URL, entitySet, id);
      if (!res.success) fail('delete', entitySet, res.error);
    },
  };
}

/** Uploads base64 content into a File column of a row in the M&M environment. */
export async function uploadFileColumn(entitySet: string, id: string, column: string, base64: string, fileName: string): Promise<void> {
  const res = await MicrosoftDataverseService.UpdateEntityFileImageFieldContentWithOrganization(
    // The SDK already sends Content-Type: application/octet-stream for binary bodies; passing it
    // here too doubles the header ("application/octet-stream, application/octet-stream") and
    // Dataverse rejects the upload. Undefined header parameters are skipped.
    undefined as unknown as string,
    DATAVERSE_ORG_URL,
    entitySet,
    id,
    column,
    base64,
    fileName
  );
  if (!res.success) fail('file upload', entitySet, res.error);
}
