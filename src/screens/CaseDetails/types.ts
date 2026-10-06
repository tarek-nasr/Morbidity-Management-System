import type { Morbidit_morbiditycases } from '../../generated/models/Morbidit_morbiditycasesModel';
import type { Morbidit_morbidityattendees } from '../../generated/models/Morbidit_morbidityattendeesModel';
import type { Morbidit_casescenarios } from '../../generated/models/Morbidit_casescenariosModel';
import type { Morbidit_peerreviews } from '../../generated/models/Morbidit_peerreviewsModel';
import type { Morbidit_clinicalappraisals } from '../../generated/models/Morbidit_clinicalappraisalsModel';
import type { Morbidit_maiscorings } from '../../generated/models/Morbidit_maiscoringsModel';
import type { Morbidit_capas } from '../../generated/models/Morbidit_capasModel';
import type { Morbidit_capaactionses } from '../../generated/models/Morbidit_capaactionsesModel';
import type { Morbidit_morbiditypitfallses } from '../../generated/models/Morbidit_morbiditypitfallsesModel';
import type { Morbidit_physicianfeedbacks } from '../../generated/models/Morbidit_physicianfeedbacksModel';
import type { Morbidit_additionalremarks } from '../../generated/models/Morbidit_additionalremarksModel';
import type { Ipd_visits } from '../../generated/models/Ipd_visitsModel';
import type { Morbidit_morbidityattendee_specialtieses } from '../../generated/models/Morbidit_morbidityattendee_specialtiesesModel';
import type { Morbidit_morbidityattendee_departments } from '../../generated/models/Morbidit_morbidityattendee_departmentsModel';
import type { Morbidit_morbidityattendee_userses } from '../../generated/models/Morbidit_morbidityattendee_usersesModel';

export interface CaseState {
  caseId: string;
  caseRec: Morbidit_morbiditycases | null;
  patient: Ipd_visits | null;
  attendee: Morbidit_morbidityattendees | null;
  meetingSpecialties: Morbidit_morbidityattendee_specialtieses[];
  meetingDepartments: Morbidit_morbidityattendee_departments[];
  meetingUsers: Morbidit_morbidityattendee_userses[];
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

export type TabId = 'overview' | 'meeting' | 'scenario' | 'peer' | 'appraisal' | 'mai' | 'capa';

export const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'meeting', label: 'Meeting Scheduling' },
  { id: 'scenario', label: 'Case Scenario' },
  { id: 'peer', label: 'Peer Review' },
  { id: 'appraisal', label: 'Clinical Appraisal' },
  { id: 'mai', label: 'MAI Scoring' },
  { id: 'capa', label: 'CAPA' },
];

export function has(v: unknown): boolean {
  return v != null && String(v).trim() !== '';
}
