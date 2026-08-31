import { Morbidit_morbiditycasesService } from '../generated/services/Morbidit_morbiditycasesService';
import { Morbidit_morbidityattendeesService } from '../generated/services/Morbidit_morbidityattendeesService';
import { Morbidit_casescenariosService } from '../generated/services/Morbidit_casescenariosService';
import { Morbidit_peerreviewsService } from '../generated/services/Morbidit_peerreviewsService';
import { Morbidit_clinicalappraisalsService } from '../generated/services/Morbidit_clinicalappraisalsService';
import { Morbidit_maiscoringsService } from '../generated/services/Morbidit_maiscoringsService';
import { Morbidit_capasService } from '../generated/services/Morbidit_capasService';
import { Morbidit_capaactionsesService } from '../generated/services/Morbidit_capaactionsesService';
import { Morbidit_morbiditypitfallsesService } from '../generated/services/Morbidit_morbiditypitfallsesService';
import { Morbidit_physicianfeedbacksService } from '../generated/services/Morbidit_physicianfeedbacksService';
import { Morbidit_additionalremarksService } from '../generated/services/Morbidit_additionalremarksService';
import type { Morbidit_morbiditycases } from '../generated/models/Morbidit_morbiditycasesModel';
import type { Morbidit_morbidityattendees } from '../generated/models/Morbidit_morbidityattendeesModel';
import type { Morbidit_casescenarios } from '../generated/models/Morbidit_casescenariosModel';
import type { Morbidit_peerreviews } from '../generated/models/Morbidit_peerreviewsModel';
import type { Morbidit_clinicalappraisals } from '../generated/models/Morbidit_clinicalappraisalsModel';
import type { Morbidit_maiscorings } from '../generated/models/Morbidit_maiscoringsModel';
import type { Morbidit_capas } from '../generated/models/Morbidit_capasModel';
import type { Morbidit_capaactionses } from '../generated/models/Morbidit_capaactionsesModel';
import type { Morbidit_morbiditypitfallses } from '../generated/models/Morbidit_morbiditypitfallsesModel';
import type { Morbidit_physicianfeedbacks } from '../generated/models/Morbidit_physicianfeedbacksModel';
import type { Morbidit_additionalremarks } from '../generated/models/Morbidit_additionalremarksModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { getPatientsByIds } from './patients';
import { getUsersByIds } from './users';

export interface CaseBundle {
  case: Morbidit_morbiditycases;
  patient: Ipd_visits | null;
  attendee: Morbidit_morbidityattendees | null;
  scenario: Morbidit_casescenarios | null;
  peer: Morbidit_peerreviews | null;
  appraisal: Morbidit_clinicalappraisals | null;
  mai: Morbidit_maiscorings | null;
  capa: Morbidit_capas | null;
  pitfalls: Morbidit_morbiditypitfallses[];
  capaActions: (Morbidit_capaactionses & { ownerName?: string; managerName?: string })[];
  physicianFeedback: Morbidit_physicianfeedbacks[];
  additionalRemarks: (Morbidit_additionalremarks & { userName?: string })[];
  peerReviewerName: string;
  secondPeerReviewerName: string;
}

function chunkFilter(field: string, ids: string[], chunkSize = 40): string[] {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const chunks: string[] = [];
  for (let i = 0; i < unique.length; i += chunkSize) {
    const slice = unique.slice(i, i + chunkSize);
    chunks.push('(' + slice.map((id) => `${field} eq ${id}`).join(' or ') + ')');
  }
  return chunks;
}

/** Runs every chunked filter request in parallel (rather than one round-trip at a time) so
 * a large case list doesn't visibly stall the loading screen waiting on a serial waterfall. */
async function fetchChunked<T>(getAll: (options: { filter: string; top: number }) => Promise<{ data?: T[] }>, filters: string[]): Promise<T[]> {
  if (!filters.length) return [];
  const pages = await Promise.all(filters.map((filter) => getAll({ filter, top: 5000 })));
  return pages.flatMap((res) => res.data || []);
}

async function fetchAllByCaseIds<T>(
  getAll: (options: { filter: string; top: number }) => Promise<{ data?: T[] }>,
  caseIds: string[]
): Promise<T[]> {
  return fetchChunked(getAll, chunkFilter('_morbidit_morbiditycase_value', caseIds));
}

/** Loads the case list (for Registry / Dashboard) joined to patient + first-peer-reviewer name. */
export async function loadCaseList(): Promise<{ cases: Morbidit_morbiditycases[]; patients: Record<string, Ipd_visits>; peerReviewerNames: Record<string, string> }> {
  const casesRes = await Morbidit_morbiditycasesService.getAll({
    select: [
      'morbidit_morbiditycaseid',
      'morbidit_name',
      'morbidit_typeofinvestigation',
      'morbidit_morbiditytrigger',
      'morbidit_reasonforinvestigation',
      'createdon',
      '_morbidit_patient_value',
    ],
    orderBy: ['createdon desc'],
    top: 500,
  });
  const cases = casesRes.data || [];
  const caseIds = cases.map((c) => c.morbidit_morbiditycaseid);
  const patientIds = cases.map((c) => c._morbidit_patient_value).filter((v): v is string => !!v);

  // Patients are essential (the table shows patient name/specialty for every row) so a
  // failure there should surface as a real error. The peer-reviewer-name annotation is a
  // nice-to-have used only for search matching — if that join fails, degrade quietly rather
  // than blocking the whole registry from rendering.
  const [patients, peerReviewerNames] = await Promise.all([
    getPatientsByIds(patientIds),
    (async () => {
      try {
        const peerRows = await fetchAllByCaseIds<Morbidit_peerreviews>(
          (opts) => Morbidit_peerreviewsService.getAll({ select: ['_morbidit_morbiditycase_value', '_morbidit_firstpeerreviewer_value'], ...opts }),
          caseIds
        );
        const reviewerIds = peerRows.map((p) => p._morbidit_firstpeerreviewer_value).filter((v): v is string => !!v);
        const userNames = await getUsersByIds(reviewerIds);
        const names: Record<string, string> = {};
        peerRows.forEach((p) => {
          const cid = p._morbidit_morbiditycase_value;
          const name = p._morbidit_firstpeerreviewer_value ? userNames[p._morbidit_firstpeerreviewer_value] : '';
          if (cid && name) names[cid] = name;
        });
        return names;
      } catch {
        return {} as Record<string, string>;
      }
    })(),
  ]);

  return { cases, patients, peerReviewerNames };
}

/** Loads the full child-record bundle for one or more cases (used by CaseDetails and the Excel export). */
export async function loadCaseBundles(caseIds: string[]): Promise<Record<string, CaseBundle>> {
  const out: Record<string, CaseBundle> = {};
  if (!caseIds.length) return out;

  const cases = await fetchChunked<Morbidit_morbiditycases>(
    (o) => Morbidit_morbiditycasesService.getAll(o),
    chunkFilter('morbidit_morbiditycaseid', caseIds)
  );

  const [attendees, scenarios, peers, appraisals, mais, capas] = await Promise.all([
    fetchAllByCaseIds<Morbidit_morbidityattendees>((o) => Morbidit_morbidityattendeesService.getAll(o), caseIds),
    fetchAllByCaseIds<Morbidit_casescenarios>((o) => Morbidit_casescenariosService.getAll(o), caseIds),
    fetchAllByCaseIds<Morbidit_peerreviews>((o) => Morbidit_peerreviewsService.getAll(o), caseIds),
    fetchAllByCaseIds<Morbidit_clinicalappraisals>((o) => Morbidit_clinicalappraisalsService.getAll(o), caseIds),
    fetchAllByCaseIds<Morbidit_maiscorings>((o) => Morbidit_maiscoringsService.getAll(o), caseIds),
    fetchAllByCaseIds<Morbidit_capas>((o) => Morbidit_capasService.getAll(o), caseIds),
  ]);

  const appraisalIds = appraisals.map((a) => a.morbidit_clinicalappraisalid);
  const maiIds = mais.map((m) => m.morbidit_maiscoringid);
  const capaIds = capas.map((c) => c.morbidit_capaid);

  const [physicianFeedback, additionalRemarks, pitfalls, capaActions] = await Promise.all([
    fetchChunked<Morbidit_physicianfeedbacks>((o) => Morbidit_physicianfeedbacksService.getAll(o), chunkFilter('_morbidit_clinicalappraisal_value', appraisalIds)),
    fetchChunked<Morbidit_additionalremarks>((o) => Morbidit_additionalremarksService.getAll(o), chunkFilter('_morbidit_clinicalappraisal_value', appraisalIds)),
    fetchChunked<Morbidit_morbiditypitfallses>((o) => Morbidit_morbiditypitfallsesService.getAll(o), chunkFilter('_morbidit_maiscoring_value', maiIds)),
    fetchChunked<Morbidit_capaactionses>((o) => Morbidit_capaactionsesService.getAll(o), chunkFilter('_morbidit_capa_value', capaIds)),
  ]);

  const patientIds = cases.map((c) => c._morbidit_patient_value).filter((v): v is string => !!v);
  const userIds = [
    ...peers.map((p) => p._morbidit_firstpeerreviewer_value),
    ...peers.map((p) => p._morbidit_secondpeerreviewer_value),
    ...capaActions.map((a) => a._morbidit_taskowner_value),
    ...capaActions.map((a) => a._morbidit_directtaskownermanger_value),
    ...additionalRemarks.map((r) => r._morbidit_username_value),
  ].filter((v): v is string => !!v);

  const [patients, userNames] = await Promise.all([getPatientsByIds(patientIds), getUsersByIds(userIds)]);

  for (const c of cases) {
    const cid = c.morbidit_morbiditycaseid;
    const peer = peers.find((p) => p._morbidit_morbiditycase_value === cid) || null;
    const mai = mais.find((m) => m._morbidit_morbiditycase_value === cid) || null;
    const capa = capas.find((c2) => c2._morbidit_morbiditycase_value === cid) || null;
    const appraisal = appraisals.find((a) => a._morbidit_morbiditycase_value === cid) || null;

    out[cid] = {
      case: c,
      patient: c._morbidit_patient_value ? patients[c._morbidit_patient_value] || null : null,
      attendee: attendees.find((a) => a._morbidit_morbiditycase_value === cid) || null,
      scenario: scenarios.find((s) => s._morbidit_morbiditycase_value === cid) || null,
      peer,
      appraisal,
      mai,
      capa,
      pitfalls: mai ? pitfalls.filter((p) => p._morbidit_maiscoring_value === mai.morbidit_maiscoringid) : [],
      capaActions: (capa ? capaActions.filter((a) => a._morbidit_capa_value === capa.morbidit_capaid) : []).map((a) => ({
        ...a,
        ownerName: a._morbidit_taskowner_value ? userNames[a._morbidit_taskowner_value] : '',
        managerName: a._morbidit_directtaskownermanger_value ? userNames[a._morbidit_directtaskownermanger_value] : '',
      })),
      physicianFeedback: appraisal ? physicianFeedback.filter((r) => r._morbidit_clinicalappraisal_value === appraisal.morbidit_clinicalappraisalid) : [],
      additionalRemarks: (appraisal ? additionalRemarks.filter((r) => r._morbidit_clinicalappraisal_value === appraisal.morbidit_clinicalappraisalid) : []).map((r) => ({
        ...r,
        userName: r._morbidit_username_value ? userNames[r._morbidit_username_value] : '',
      })),
      peerReviewerName: peer?._morbidit_firstpeerreviewer_value ? userNames[peer._morbidit_firstpeerreviewer_value] || '' : peer?.morbidit_firstpeerreviewertext || '',
      secondPeerReviewerName: peer?._morbidit_secondpeerreviewer_value ? userNames[peer._morbidit_secondpeerreviewer_value] || '' : peer?.morbidit_secondpeerreviewertext || '',
    };
  }

  return out;
}

export async function loadCaseBundle(caseId: string): Promise<CaseBundle | null> {
  const bundles = await loadCaseBundles([caseId]);
  return bundles[caseId] || null;
}
