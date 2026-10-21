import type jsPDF from 'jspdf';
import { dataverseTable, uploadFileColumn } from './dataverse';
import { buildInFilter } from './format';
import { SystemusersService } from './tables';

/**
 * "Send Report": the app stores the case report PDF plus the attendee emails in Dataverse; a
 * Power Automate flow running as the service account saves the PDF to the hospital's SharePoint
 * folder, emails it to the attendees and posts the link to the hospital's Teams channel. Users
 * need neither channel membership nor a mailbox connection.
 *
 * Flow contract (same as attachments): it picks up rows whose Distribution Status is Pending,
 * which is set only after the PDF has been uploaded.
 */
const ENTITY_SET = 'morbidit_reportdistributions';
const FILE_COLUMN = 'morbidit_reportpdf';

export const DIST_PENDING = 415920000;
export const DIST_SENT = 415920001;
export const DIST_FAILED = 415920002;

export interface ReportDistribution {
  morbidit_reportdistributionid: string;
  morbidit_name: string;
  morbidit_recipients?: string | null;
  morbidit_distributionstatus?: number | null;
  morbidit_sharepointurl?: string | null;
  morbidit_error?: string | null;
  morbidit_senton?: string | null;
  createdon?: string;
  createdbyname?: string;
  'morbidit_MorbidityCase@odata.bind'?: string;
}

export const ReportDistributionsService = dataverseTable<ReportDistribution>(ENTITY_SET);

/** Email addresses of the given users (disabled users and users without email are skipped). */
export async function getUserEmails(userIds: string[]): Promise<string[]> {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length) return [];
  const pages = await Promise.all(
    buildInFilter('systemuserid', ids).map((filter) =>
      SystemusersService.getAll({ select: ['systemuserid', 'internalemailaddress'], filter: `${filter} and isdisabled eq false` })
    )
  );
  const emails = pages.flatMap((r) => (r.data || []).map((u) => (u.internalemailaddress || '').trim())).filter(Boolean);
  return Array.from(new Set(emails.map((e) => e.toLowerCase())));
}

/** Queues the report: creates the row, uploads the PDF, then flags it Pending for the flow. */
export async function queueReport(opts: { caseId: string; caseName: string; doc: jsPDF; filename: string; recipients: string[] }): Promise<void> {
  const { caseId, caseName, doc, filename, recipients } = opts;
  const created = await ReportDistributionsService.create({
    morbidit_name: `${caseName} – ${new Date().toLocaleString()}`.slice(0, 250),
    'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${caseId})`,
    morbidit_recipients: recipients.join(';'),
    // No status yet: the flow must not pick the row up before its PDF exists.
    morbidit_distributionstatus: null,
  });
  const id = created.data?.morbidit_reportdistributionid;
  if (!id) throw new Error('Report record was not created');
  try {
    const dataUri = doc.output('datauristring');
    await uploadFileColumn(ENTITY_SET, id, FILE_COLUMN, dataUri.slice(dataUri.indexOf(',') + 1), filename);
  } catch (e) {
    await ReportDistributionsService.delete(id).catch(() => undefined);
    throw e;
  }
  await ReportDistributionsService.update(id, { morbidit_distributionstatus: DIST_PENDING });
}
