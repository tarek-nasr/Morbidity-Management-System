import { loadCaseBundle } from '../../lib/caseBundle';
import type { CaseState } from './types';

export async function loadCaseState(caseId: string): Promise<CaseState | null> {
  const bundle = await loadCaseBundle(caseId);
  if (!bundle) return null;
  return {
    caseId,
    caseRec: bundle.case,
    patient: bundle.patient,
    attendee: bundle.attendee,
    meetingSpecialties: bundle.meetingSpecialties,
    meetingDepartments: bundle.meetingDepartments,
    meetingUsers: bundle.meetingUsers,
    scenario: bundle.scenario,
    peer: bundle.peer,
    appraisal: bundle.appraisal,
    mai: bundle.mai,
    capa: bundle.capa,
    pitfalls: bundle.pitfalls,
    capaActions: bundle.capaActions,
    physicianFeedback: bundle.physicianFeedback,
    additionalRemarks: bundle.additionalRemarks,
    peerReviewerName: bundle.peerReviewerName,
    secondPeerReviewerName: bundle.secondPeerReviewerName,
  };
}
