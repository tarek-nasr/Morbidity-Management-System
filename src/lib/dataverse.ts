import { getClient, type IOperationResult } from '@microsoft/power-apps/data';
import type { IGetAllOptions, IGetOptions } from '../generated/models/CommonModels';
import { dataSourcesInfo } from '../../.power/schemas/appschemas/dataSourcesInfo';

/**
 * The code app and its tables are in the same Dataverse environment, so every call goes through
 * the app's own Dataverse data sources (power.config.json "databaseReferences"), keyed by entity
 * set name in dataSourcesInfo. This wrapper adds what the generated services lack: readable
 * permission errors, paging through every row, and consistent row shapes.
 */
const client = getClient(dataSourcesInfo);

const FORMATTED = '@OData.Community.Display.V1.FormattedValue';
/** Rows per request when reading every row (the SDK default is 500). */
const PAGE_SIZE = 5000;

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

/** The SDK may wrap Dataverse's {"error":{code,message}} JSON as a string inside its own error object. */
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
      const rows: T[] = [];
      let skipToken: string | undefined;
      // With top the SDK returns that many rows in one page; without it, follow every page.
      do {
        const res = await client.retrieveMultipleRecordsAsync<unknown>(entitySet, {
          ...options,
          maxPageSize: options.top == null ? options.maxPageSize ?? PAGE_SIZE : options.maxPageSize,
          skipToken,
        });
        if (!res.success) fail('read', entitySet, res.error);
        (res.data || []).forEach((r) => rows.push(fromApi<T>(r)));
        const next = options.top == null ? res.skipToken : undefined;
        // Stop if the same page comes back again rather than looping forever.
        skipToken = next && next !== skipToken ? next : undefined;
      } while (skipToken);
      return { success: true, data: rows };
    },

    async get(id, options = {}) {
      const res = await client.retrieveRecordAsync<unknown>(entitySet, id, options);
      if (!res.success) fail('read', entitySet, res.error);
      return { success: true, data: fromApi<T>(res.data) };
    },

    async create(record) {
      const res = await client.createRecordAsync<Row, unknown>(entitySet, toApi(record));
      if (!res.success) fail('create', entitySet, res.error);
      return { success: true, data: fromApi<T>(res.data) };
    },

    async update(id, changedFields) {
      const res = await client.updateRecordAsync<Row, unknown>(entitySet, id, toApi(changedFields));
      if (!res.success) fail('update', entitySet, res.error);
      return { success: true, data: fromApi<T>(res.data) };
    },

    async delete(id) {
      const res = await client.deleteRecordAsync(entitySet, id);
      if (!res.success) fail('delete', entitySet, res.error);
    },
  };
}

function base64ToBytes(base64: string): Uint8Array {
  const bin = window.atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Uploads base64 content into a File column of a row. */
export async function uploadFileColumn(entitySet: string, id: string, column: string, base64: string, fileName: string): Promise<void> {
  const res = await client.uploadFileToRecord(entitySet, id, column, fileName, base64ToBytes(base64));
  if (!res.success) fail('file upload', entitySet, res.error);
}

/** Downloads the content of a File column of a row. */
export async function downloadFileColumn(entitySet: string, id: string, column: string): Promise<Uint8Array> {
  const res = await client.downloadFileFromRecord(entitySet, id, column);
  if (!res.success) fail('file download', entitySet, res.error);
  return res.data;
}
