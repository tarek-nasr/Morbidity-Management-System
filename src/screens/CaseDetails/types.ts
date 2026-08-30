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

export interface CaseState {
  caseId: string;
  caseRec: Morbidit_morbiditycases | null;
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

export type TabId = 'overview' | 'meeting' | 'scenario' | 'peer' | 'appraisal' | 'mai' | 'capa';

export const TABS: { id: TabId; label: string; gated: boolean }[] = [
  { id: 'overview', label: 'Overview', gated: false },
  { id: 'meeting', label: 'Meeting Scheduling', gated: false },
  { id: 'scenario', label: 'Case Scenario', gated: true },
  { id: 'peer', label: 'Peer Review', gated: true },
  { id: 'appraisal', label: 'Clinical Appraisal', gated: true },
  { id: 'mai', label: 'MAI Scoring', gated: true },
  { id: 'capa', label: 'CAPA', gated: true },
];

export function has(v: unknown): boolean {
  return v != null && String(v).trim() !== '';
}
