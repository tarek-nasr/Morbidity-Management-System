import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import type { Morbidit_casescenarioattachments } from '../generated/models/Morbidit_casescenarioattachmentsModel';
import { downloadFileColumn, uploadFileColumn } from './dataverse';
import { Morbidit_casescenarioattachmentsService } from './tables';

/**
 * Case Scenario attachments. Users upload into the Dataverse file column (their own Dataverse
 * access is enough); a Power Automate flow running as the SharePoint service account then copies
 * each file into the hospital's "Committee discussion" library and writes the URL back. Users
 * therefore never need permissions on the SharePoint library itself.
 *
 * Flow contract: it picks up rows whose Sync Status is Pending. The status is set only after the
 * file content is uploaded, so the flow never sees a row without its file.
 */
const ENTITY_SET = 'morbidit_casescenarioattachments';
const FILE_COLUMN = 'morbidit_attachment';

export const SYNC_PENDING = 415920000;
export const SYNC_UPLOADED = 415920001;
export const SYNC_FAILED = 415920002;

/** Keep below the File column's max size (and the connector's request limit). */
export const MAX_FILE_MB = 25;

export type CaseAttachment = Morbidit_casescenarioattachments;

const SELECT = [
  'morbidit_casescenarioattachmentid',
  'morbidit_name',
  'morbidit_attachment_name',
  'morbidit_filesizekb',
  'morbidit_filetype',
  'morbidit_sharepointurl',
  'morbidit_syncstatus',
  'morbidit_syncerror',
  'morbidit_syncedon',
  'createdon',
  '_createdby_value',
];

export async function loadAttachments(scenarioId: string): Promise<CaseAttachment[]> {
  const res = await Morbidit_casescenarioattachmentsService.getAll({
    select: SELECT,
    filter: `_morbidit_casescenario_value eq ${scenarioId} and statecode eq 0`,
    orderBy: ['createdon desc'],
  });
  return res.data || [];
}

/** Characters SharePoint rejects in file names, plus control characters. */
function sanitize(part: string): string {
  return part
    // eslint-disable-next-line no-control-regex
    .replace(/["*:<>?/\\|#%~&{}\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '');
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

/**
 * SharePoint file name: "Patient Name-Patient Code-BU-CreatedOn[-n].ext". The index keeps names
 * unique when several files are uploaded in the same second.
 */
export function sharePointFileName(patient: Ipd_visits | null, original: string, createdOn: Date, index?: number): string {
  const dot = original.lastIndexOf('.');
  const ext = dot > 0 ? original.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, '') : '';
  const parts = [patient?.sickleav_patientname, patient?.ipd_patientcode, patient?.ipd_bu, stamp(createdOn)]
    .map((v) => sanitize(String(v ?? '')))
    .filter(Boolean);
  const base = parts.join('-') + (index ? `-${index}` : '');
  // SharePoint caps the full path at 400 chars; keep the file name well inside that.
  return base.slice(0, 180) + ext;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

/** Creates the row, uploads the file content, then flags it Pending so the flow copies it to SharePoint. */
export async function uploadAttachment(opts: { caseId: string; scenarioId: string; patient: Ipd_visits | null; file: File; createdOn: Date; index?: number }): Promise<CaseAttachment> {
  const { caseId, scenarioId, patient, file, createdOn, index } = opts;
  const name = sharePointFileName(patient, file.name, createdOn, index);
  const created = await Morbidit_casescenarioattachmentsService.create({
    morbidit_name: name,
    'morbidit_CaseScenario@odata.bind': `/morbidit_casescenarios(${scenarioId})`,
    'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${caseId})`,
    morbidit_filesizekb: Math.max(1, Math.ceil(file.size / 1024)),
    morbidit_filetype: (file.type || 'application/octet-stream').slice(0, 100),
    // No status yet: the flow must not pick the row up before its file exists.
    morbidit_syncstatus: null,
  } as never);
  const id = created.data?.morbidit_casescenarioattachmentid;
  if (!id) throw new Error('Attachment record was not created');

  try {
    const content = await fileToBase64(file);
    await uploadFileColumn(ENTITY_SET, id, FILE_COLUMN, content, file.name);
  } catch (e) {
    // Don't leave an empty row behind.
    await Morbidit_casescenarioattachmentsService.delete(id).catch(() => undefined);
    throw e;
  }

  const updated = await Morbidit_casescenarioattachmentsService.update(id, { morbidit_syncstatus: SYNC_PENDING } as never);
  return { ...created.data, ...updated.data, morbidit_attachment_name: file.name } as CaseAttachment;
}

/** Downloads the copy kept in Dataverse and hands it to the browser as a file. */
export async function downloadAttachment(att: CaseAttachment): Promise<void> {
  const bytes = await downloadFileColumn(ENTITY_SET, att.morbidit_casescenarioattachmentid, FILE_COLUMN);
  const blob = new Blob([bytes as BlobPart], { type: att.morbidit_filetype || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = att.morbidit_attachment_name || att.morbidit_name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function deleteAttachment(id: string): Promise<void> {
  await Morbidit_casescenarioattachmentsService.delete(id);
}
