import { useCallback, useEffect, useRef, useState } from 'react';
import type { Ipd_visits } from '../../generated/models/Ipd_visitsModel';
import Icon from '../../components/Icon';
import { useToast } from '../../lib/useToast';
import { fmtDateTime } from '../../lib/format';
import { MAX_FILE_MB, SYNC_FAILED, SYNC_PENDING, SYNC_UPLOADED, deleteAttachment, downloadAttachment, loadAttachments, uploadAttachment, type CaseAttachment } from '../../lib/attachments';
import { ConfirmModal } from './modals';

/** While any file is still waiting for the SharePoint flow, re-check its status this often. */
const SYNC_POLL_MS = 10000;

interface UploadingItem {
  key: string;
  name: string;
  size: number;
}

function fmtSize(kb?: number | null): string {
  if (!kb) return '—';
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
}

function SyncBadge({ att }: { att: CaseAttachment }) {
  const s = att.morbidit_syncstatus as number | undefined;
  if (s === SYNC_UPLOADED) return <span className="badge b-approved">In SharePoint</span>;
  if (s === SYNC_FAILED)
    return (
      <span className="badge b-danger" title={att.morbidit_syncerror || undefined}>
        Sync failed
      </span>
    );
  return <span className="badge b-amber">Syncing…</span>;
}

export default function ScenarioAttachments({ caseId, scenarioId, patient }: { caseId: string; scenarioId: string | undefined; patient: Ipd_visits | null }) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<CaseAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState<UploadingItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CaseAttachment | null>(null);

  const refresh = useCallback(
    async (silent = false) => {
      if (!scenarioId) return;
      if (!silent) setLoading(true);
      try {
        setItems(await loadAttachments(scenarioId));
      } catch (e) {
        if (!silent) toast('Could not load attachments', e instanceof Error ? e.message : String(e), 'alert');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [scenarioId, toast]
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const hasPending = items.some((a) => a.morbidit_syncstatus === SYNC_PENDING || a.morbidit_syncstatus == null);
  useEffect(() => {
    if (!hasPending) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(true);
    }, SYNC_POLL_MS);
    return () => window.clearInterval(t);
  }, [hasPending, refresh]);

  async function addFiles(list: FileList | File[]) {
    if (!scenarioId) return;
    const files = Array.from(list);
    const tooBig = files.filter((f) => f.size > MAX_FILE_MB * 1024 * 1024);
    const empty = files.filter((f) => f.size === 0);
    const ok = files.filter((f) => !tooBig.includes(f) && !empty.includes(f));
    if (tooBig.length) toast('File too large', `${tooBig.map((f) => f.name).join(', ')} — max ${MAX_FILE_MB} MB per file.`, 'alert');
    if (empty.length) toast('Empty file skipped', empty.map((f) => f.name).join(', '), 'alert');
    if (!ok.length) return;

    const batch = ok.map((f, i) => ({ key: `${Date.now()}-${i}`, name: f.name, size: f.size, file: f }));
    setUploading((u) => [...u, ...batch]);
    const createdOn = new Date();
    let done = 0;
    // One at a time: keeps memory low for large files and avoids connector throttling.
    for (let i = 0; i < batch.length; i++) {
      const b = batch[i];
      try {
        const att = await uploadAttachment({ caseId, scenarioId, patient, file: b.file, createdOn, index: batch.length > 1 ? i + 1 : undefined });
        setItems((cur) => [att, ...cur]);
        done++;
      } catch (e) {
        toast(`Upload failed: ${b.name}`, e instanceof Error ? e.message : String(e), 'alert');
      } finally {
        setUploading((u) => u.filter((x) => x.key !== b.key));
      }
    }
    if (done) toast('Uploaded', `${done} file${done > 1 ? 's' : ''} uploaded. They will appear in SharePoint shortly.`, 'success');
  }

  async function download(att: CaseAttachment) {
    setBusyId(att.morbidit_casescenarioattachmentid);
    try {
      await downloadAttachment(att);
    } catch (e) {
      toast('Download failed', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(att: CaseAttachment) {
    setConfirmDelete(null);
    setBusyId(att.morbidit_casescenarioattachmentid);
    try {
      await deleteAttachment(att.morbidit_casescenarioattachmentid);
      setItems((cur) => cur.filter((x) => x.morbidit_casescenarioattachmentid !== att.morbidit_casescenarioattachmentid));
      toast('Removed', `${att.morbidit_attachment_name || att.morbidit_name} was removed.`, 'success');
    } catch (e) {
      toast('Remove failed', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setBusyId(null);
    }
  }

  const count = items.length + uploading.length;

  return (
    <div className="bento">
      <div className="bento-head">
        <div className="bento-title">
          <Icon name="attach" />
          Attachments
          {count ? <span className="badge b-info">{count}</span> : null}
        </div>
        {scenarioId ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="icon-btn" title="Refresh" aria-label="Refresh attachments" onClick={() => refresh()} disabled={loading}>
              <Icon name="refresh" spin={loading} />
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => inputRef.current?.click()}>
              <Icon name="plus" />
              Add Attachments
            </button>
          </div>
        ) : null}
      </div>

      {!scenarioId ? (
        <div className="field-hint">Save the Case Scenario first, then you can add attachments.</div>
      ) : (
        <>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div
            className={'att-drop' + (dragOver ? ' over' : '')}
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
            }}
          >
            <Icon name="upload" />
            <span>
              Drag files here or <strong>browse</strong> — multiple files allowed, up to {MAX_FILE_MB} MB each
            </span>
          </div>

          <table className="sub-table">
            <thead>
              <tr>
                <th>File</th>
                <th>Size</th>
                <th>Uploaded</th>
                <th>SharePoint</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {uploading.map((u) => (
                <tr key={u.key}>
                  <td>{u.name}</td>
                  <td>{fmtSize(Math.ceil(u.size / 1024))}</td>
                  <td>—</td>
                  <td>
                    <span className="save-status saving">
                      <Icon name="spinner" spin />
                      Uploading…
                    </span>
                  </td>
                  <td></td>
                </tr>
              ))}
              {count === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty">
                      <div className="empty-title">{loading ? 'Loading attachments…' : 'No attachments'}</div>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((a) => {
                  const busy = busyId === a.morbidit_casescenarioattachmentid;
                  return (
                    <tr key={a.morbidit_casescenarioattachmentid}>
                      <td>
                        <div>{a.morbidit_attachment_name || a.morbidit_name}</div>
                        {a.morbidit_attachment_name && a.morbidit_attachment_name !== a.morbidit_name ? <div className="case-date">{a.morbidit_name}</div> : null}
                      </td>
                      <td>{fmtSize(a.morbidit_filesizekb)}</td>
                      <td>
                        <div>{fmtDateTime(a.createdon)}</div>
                        {a.createdbyname ? <div className="case-date">{a.createdbyname}</div> : null}
                      </td>
                      <td>
                        <SyncBadge att={a} />
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {a.morbidit_sharepointurl ? (
                          <a className="icon-btn" href={a.morbidit_sharepointurl} target="_blank" rel="noreferrer" title="Open in SharePoint" aria-label="Open in SharePoint">
                            <Icon name="link" />
                          </a>
                        ) : null}{' '}
                        <button className="icon-btn" title="Download" aria-label="Download" disabled={busy} onClick={() => download(a)}>
                          <Icon name={busy ? 'spinner' : 'download'} spin={busy} />
                        </button>{' '}
                        <button className="icon-btn del" title="Remove" aria-label="Remove" disabled={busy} onClick={() => setConfirmDelete(a)}>
                          <Icon name="trash" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </>
      )}

      <ConfirmModal
        open={!!confirmDelete}
        title="Remove attachment"
        message={`Remove "${confirmDelete?.morbidit_attachment_name || confirmDelete?.morbidit_name || ''}" from this case? A copy already synced to SharePoint is not deleted.`}
        confirmLabel="Remove"
        onConfirm={() => confirmDelete && remove(confirmDelete)}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
