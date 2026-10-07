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
import { Morbidit_morbidityattendee_specialtiesesService } from '../generated/services/Morbidit_morbidityattendee_specialtiesesService';
import { Morbidit_morbidityattendee_departmentsService } from '../generated/services/Morbidit_morbidityattendee_departmentsService';
import { Morbidit_morbidityattendee_usersesService } from '../generated/services/Morbidit_morbidityattendee_usersesService';
import { Morbidit_capaaction_pitfallsesService } from '../generated/services/Morbidit_capaaction_pitfallsesService';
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
import type { Morbidit_morbidityattendee_specialtieses } from '../generated/models/Morbidit_morbidityattendee_specialtiesesModel';
import type { Morbidit_morbidityattendee_departments } from '../generated/models/Morbidit_morbidityattendee_departmentsModel';
import type { Morbidit_morbidityattendee_userses } from '../generated/models/Morbidit_morbidityattendee_usersesModel';
import type { Morbidit_capaaction_pitfallses } from '../generated/models/Morbidit_capaaction_pitfallsesModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { getPatientsByIds } from './patients';
import { getUsersByIds } from './users';
import { loadDepartments, loadSpecialties, type LookupOption } from './lookups';
import { timed } from './timing';

/** A peer review row with its reviewer and specialty display names resolved. */
export type PeerReview = Morbidit_peerreviews & { firstReviewerName: string; secondReviewerName: string; specialtyName: string };

/** A CAPA action with owner/manager names resolved and its Linked Pitfalls (link rows to morbidit_morbiditypitfalls). */
export type CapaAction = Morbidit_capaactionses & { ownerName?: string; managerName?: string; pitfallLinks: Morbidit_capaaction_pitfallses[] };

export interface CaseBundle {
  case: Morbidit_morbiditycases;
  patient: Ipd_visits | null;
  attendee: Morbidit_morbidityattendees | null;
  scenario: Morbidit_casescenarios | null;
  /** One peer review per Meeting Scheduling specialty (linked via morbidit_specialty). */
  peers: PeerReview[];
  appraisal: Morbidit_clinicalappraisals | null;
  mai: Morbidit_maiscorings | null;
  capa: Morbidit_capas | null;
  pitfalls: Morbidit_morbiditypitfallses[];
  capaActions: CapaAction[];
  physicianFeedback: Morbidit_physicianfeedbacks[];
  additionalRemarks: (Morbidit_additionalremarks & { userName?: string })[];
  /** Specialties selected in Meeting Scheduling (linking rows to crd04_specialties). */
  meetingSpecialties: Morbidit_morbidityattendee_specialtieses[];
  /** Departments selected in Meeting Scheduling (linking rows to cr603_chklst_departments). */
  meetingDepartments: Morbidit_morbidityattendee_departments[];
  meetingUsers: Morbidit_morbidityattendee_userses[];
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

export interface CaseList {
  cases: Morbidit_morbiditycases[];
  patients: Record<string, Ipd_visits>;
  peerReviewerNames: Record<string, string>;
}

/** Last successfully loaded case list, kept in memory so revisiting the Registry renders instantly while it re-fetches. */
let cachedCaseList: CaseList | null = null;

export function getCachedCaseList(): CaseList | null {
  return cachedCaseList;
}

export function setCachedCaseList(list: CaseList) {
  cachedCaseList = list;
}

/** Loads the case list (for the Registry) joined to patient. Peer-reviewer names load separately via loadPeerReviewerNames. */
export async function loadCaseList(): Promise<{ cases: Morbidit_morbiditycases[]; patients: Record<string, Ipd_visits> }> {
  const casesRes = await timed('Registry: cases', Morbidit_morbiditycasesService.getAll({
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
  }));
  const cases = casesRes.data || [];
  const patientIds = cases.map((c) => c._morbidit_patient_value).filter((v): v is string => !!v);
  const patients = await timed('Registry: patients', getPatientsByIds(patientIds));
  return { cases, patients };
}

/**
 * Resolves the first peer reviewers' names per case (joined, one per specialty review). Only used for search matching, so it loads
 * after the table has rendered, and failures degrade quietly to an empty map.
 */
export async function loadPeerReviewerNames(caseIds: string[]): Promise<Record<string, string>> {
  try {
    const peerRows = await timed(
      'Registry: peer reviews',
      fetchAllByCaseIds<Morbidit_peerreviews>(
        (opts) => Morbidit_peerreviewsService.getAll({ select: ['_morbidit_morbiditycase_value', '_morbidit_firstpeerreviewer_value'], ...opts }),
        caseIds
      )
    );
    const reviewerIds = peerRows.map((p) => p._morbidit_firstpeerreviewer_value).filter((v): v is string => !!v);
    const userNames = await timed('Registry: reviewer names', getUsersByIds(reviewerIds));
    const names: Record<string, string> = {};
    peerRows.forEach((p) => {
      const cid = p._morbidit_morbiditycase_value;
      const name = p._morbidit_firstpeerreviewer_value ? userNames[p._morbidit_firstpeerreviewer_value] : '';
      if (cid && name) names[cid] = names[cid] ? `${names[cid]}; ${name}` : name;
    });
    return names;
  } catch {
    return {};
  }
}

/** Loads the full child-record bundle for one or more cases (used by CaseDetails and the Excel export). */
export async function loadCaseBundles(caseIds: string[]): Promise<Record<string, CaseBundle>> {
  const out: Record<string, CaseBundle> = {};
  if (!caseIds.length) return out;

  // The case rows (and their patients) and the child tables are all keyed by caseIds,
  // so fetch them together rather than waiting for the case rows first.
  const casesAndPatients = timed(
    'Case bundle: cases + patients',
    fetchChunked<Morbidit_morbiditycases>((o) => Morbidit_morbiditycasesService.getAll(o), chunkFilter('morbidit_morbiditycaseid', caseIds)).then(async (cases) => {
      const patientIds = cases.map((c) => c._morbidit_patient_value).filter((v): v is string => !!v);
      return { cases, patients: await getPatientsByIds(patientIds) };
    })
  );

  const [{ cases, patients }, attendees, scenarios, peers, appraisals, mais, capas] = await Promise.all([
    casesAndPatients,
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
  const attendeeIds = attendees.map((a) => a.morbidit_morbidityattendeeid);

  const [physicianFeedback, additionalRemarks, pitfalls, capaActions, meetingSpecialties, meetingDepartments, meetingUsers] = await timed('Case bundle: feedback / remarks / pitfalls / CAPA actions / meeting links', Promise.all([
    fetchChunked<Morbidit_physicianfeedbacks>((o) => Morbidit_physicianfeedbacksService.getAll(o), chunkFilter('_morbidit_clinicalappraisal_value', appraisalIds)),
    fetchChunked<Morbidit_additionalremarks>((o) => Morbidit_additionalremarksService.getAll(o), chunkFilter('_morbidit_clinicalappraisal_value', appraisalIds)),
    fetchChunked<Morbidit_morbiditypitfallses>((o) => Morbidit_morbiditypitfallsesService.getAll(o), chunkFilter('_morbidit_maiscoring_value', maiIds)),
    fetchChunked<Morbidit_capaactionses>((o) => Morbidit_capaactionsesService.getAll(o), chunkFilter('_morbidit_capa_value', capaIds)),
    fetchChunked<Morbidit_morbidityattendee_specialtieses>(
      (o) => Morbidit_morbidityattendee_specialtiesesService.getAll(o),
      chunkFilter('_morbidit_morbidityattendee_value', attendeeIds)
    ),
    fetchChunked<Morbidit_morbidityattendee_departments>(
      (o) => Morbidit_morbidityattendee_departmentsService.getAll(o),
      chunkFilter('_morbidit_morbidityattendee_value', attendeeIds)
    ),
    fetchChunked<Morbidit_morbidityattendee_userses>(
      (o) => Morbidit_morbidityattendee_usersesService.getAll(o),
      chunkFilter('_morbidit_morbidityattendee_value', attendeeIds)
    ),
  ]));

  const userIds = [
    ...peers.map((p) => p._morbidit_firstpeerreviewer_value),
    ...peers.map((p) => p._morbidit_secondpeerreviewer_value),
    ...capaActions.map((a) => a._morbidit_taskowner_value),
    ...capaActions.map((a) => a._morbidit_directtaskownermanger_value),
    ...additionalRemarks.map((r) => r._morbidit_username_value),
    ...meetingUsers.map((r) => r._morbidit_user_value),
  ].filter((v): v is string => !!v);

  // Pitfall lookup names normally come back on the row; fall back to the cached reference lists if not.
  const needLookupNames = pitfalls.some(
    (p) => (p._morbidit_responsibledepartment_value && !p.morbidit_responsibledepartmentname) || (p._morbidit_responsiblespecialty_value && !p.morbidit_responsiblespecialtyname)
  );
  const toNames = (rows: LookupOption[]) => Object.fromEntries(rows.map((r) => [r.id, r.name])) as Record<string, string>;
  const capaActionIds = capaActions.map((a) => a.morbidit_capaactionsid);
  const [userNames, departmentNames, specialtyNames, capaPitfallLinks] = await Promise.all([
    timed('Case bundle: user names', getUsersByIds(userIds)),
    needLookupNames ? loadDepartments().then(toNames).catch(() => ({} as Record<string, string>)) : Promise.resolve({} as Record<string, string>),
    needLookupNames ? loadSpecialties().then(toNames).catch(() => ({} as Record<string, string>)) : Promise.resolve({} as Record<string, string>),
    timed(
      'Case bundle: CAPA linked pitfalls',
      fetchChunked<Morbidit_capaaction_pitfallses>((o) => Morbidit_capaaction_pitfallsesService.getAll(o), chunkFilter('_morbidit_capaaction_value', capaActionIds))
    ),
  ]);

  for (const c of cases) {
    const cid = c.morbidit_morbiditycaseid;
    const mai = mais.find((m) => m._morbidit_morbiditycase_value === cid) || null;
    const capa = capas.find((c2) => c2._morbidit_morbiditycase_value === cid) || null;
    const appraisal = appraisals.find((a) => a._morbidit_morbiditycase_value === cid) || null;
    const attendee = attendees.find((a) => a._morbidit_morbiditycase_value === cid) || null;
    const attendeeId = attendee?.morbidit_morbidityattendeeid;
    const caseSpecialties = attendeeId ? meetingSpecialties.filter((r) => r._morbidit_morbidityattendee_value === attendeeId) : [];

    out[cid] = {
      case: c,
      patient: c._morbidit_patient_value ? patients[c._morbidit_patient_value] || null : null,
      attendee,
      meetingSpecialties: caseSpecialties,
      meetingDepartments: attendeeId ? meetingDepartments.filter((r) => r._morbidit_morbidityattendee_value === attendeeId) : [],
      // The lookup's display name isn't returned on these rows, so resolve it from systemusers.
      meetingUsers: (attendeeId ? meetingUsers.filter((r) => r._morbidit_morbidityattendee_value === attendeeId) : []).map((r) => ({
        ...r,
        morbidit_username: (r._morbidit_user_value && userNames[r._morbidit_user_value]) || r.morbidit_username || r.morbidit_name,
      })),
      scenario: scenarios.find((s) => s._morbidit_morbiditycase_value === cid) || null,
      peers: peers
        .filter((p) => p._morbidit_morbiditycase_value === cid)
        .map((p) => ({
          ...p,
          firstReviewerName: p._morbidit_firstpeerreviewer_value ? userNames[p._morbidit_firstpeerreviewer_value] || '' : p.morbidit_firstpeerreviewertext || '',
          secondReviewerName: p._morbidit_secondpeerreviewer_value ? userNames[p._morbidit_secondpeerreviewer_value] || '' : p.morbidit_secondpeerreviewertext || '',
          specialtyName:
            caseSpecialties.find((r) => r._morbidit_specialties_value === p._morbidit_specialty_value)?.morbidit_specialtiesname || p.morbidit_specialtyname || '',
        })),
      appraisal,
      mai,
      capa,
      pitfalls: (mai ? pitfalls.filter((p) => p._morbidit_maiscoring_value === mai.morbidit_maiscoringid) : []).map((p) => ({
        ...p,
        morbidit_responsibledepartmentname:
          p.morbidit_responsibledepartmentname || (p._morbidit_responsibledepartment_value ? departmentNames[p._morbidit_responsibledepartment_value] : undefined),
        morbidit_responsiblespecialtyname:
          p.morbidit_responsiblespecialtyname || (p._morbidit_responsiblespecialty_value ? specialtyNames[p._morbidit_responsiblespecialty_value] : undefined),
      })),
      capaActions: (capa ? capaActions.filter((a) => a._morbidit_capa_value === capa.morbidit_capaid) : []).map((a) => ({
        ...a,
        ownerName: a._morbidit_taskowner_value ? userNames[a._morbidit_taskowner_value] : '',
        managerName: a._morbidit_directtaskownermanger_value ? userNames[a._morbidit_directtaskownermanger_value] : '',
        pitfallLinks: capaPitfallLinks.filter((l) => l._morbidit_capaaction_value === a.morbidit_capaactionsid),
      })),
      physicianFeedback: appraisal ? physicianFeedback.filter((r) => r._morbidit_clinicalappraisal_value === appraisal.morbidit_clinicalappraisalid) : [],
      additionalRemarks: (appraisal ? additionalRemarks.filter((r) => r._morbidit_clinicalappraisal_value === appraisal.morbidit_clinicalappraisalid) : []).map((r) => ({
        ...r,
        userName: r._morbidit_username_value ? userNames[r._morbidit_username_value] : '',
      })),
    };
  }

  return out;
}

export async function loadCaseBundle(caseId: string): Promise<CaseBundle | null> {
  const bundles = await loadCaseBundles([caseId]);
  return bundles[caseId] || null;
}
