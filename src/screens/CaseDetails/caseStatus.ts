import type { Morbidit_peerreviews } from '../../generated/models/Morbidit_peerreviewsModel';
import type { CaseState, TabId } from './types';
import { has } from './types';

/** Morbidity Status choice values (global choice morbidit_morbiditystatus). */
export const MORBIDITY_STATUS = {
  open: 415920000,
  ongoing: 415920001,
  completed: 415920002,
  overdue: 415920003,
  closed: 415920004,
} as const;

/** CAPA Action Status value for "Closed". */
export const CAPA_ACTION_CLOSED = 415920003;

/** A case must be moved to Ongoing (Case Scenario entered) within this many working hours of being raised. */
export const OVERDUE_AFTER_WORKING_HOURS = 48;

/** Friday is the weekend: the working week is Saturday–Thursday, and Friday hours are not counted. */
const WEEKEND_DAY = 5; // Date.getDay(): 0 = Sunday … 5 = Friday

/** Adds working hours to a date, skipping Fridays entirely (local time). */
export function addWorkingHours(start: Date, hours: number): Date {
  let t = new Date(start.getTime());
  let remaining = hours * 3600_000;
  while (remaining > 0) {
    const nextMidnight = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
    if (t.getDay() !== WEEKEND_DAY) {
      const chunk = Math.min(remaining, nextMidnight.getTime() - t.getTime());
      remaining -= chunk;
      if (remaining <= 0) return new Date(t.getTime() + chunk);
    }
    t = nextMidnight;
  }
  return t;
}

/** Whether one peer review has every required First field, and the Second fields when a second review was requested. */
export function isPeerReviewComplete(p: Morbidit_peerreviews): boolean {
  const firstCat = p.morbidit_doctorcategory ?? 415920000;
  if (String(firstCat) === '415920001') {
    if (!has(p.morbidit_firstpeerreviewertext)) return false;
  } else if (!p._morbidit_firstpeerreviewer_value) return false;
  if (!has(p.morbidit_clinicalmanagementassesment)) return false;
  if (!has(p.morbidit_standardofcareassessment)) return false;
  if (!has(p.morbidit_identifiedclinicalpitfalls)) return false;
  if (p.morbidit_wastheoutcomejudgedtobepreventable !== true && p.morbidit_wastheoutcomejudgedtobepreventable !== false) return false;
  if (p.morbidit_isthereagapbetweenproceduresandpractice !== true && p.morbidit_isthereagapbetweenproceduresandpractice !== false) return false;
  if (!has(p.morbidit_riskreductionstrategies)) return false;
  if (p.morbidit_causalityopinion == null) return false;
  if (p.morbidit_overallopinion == null) return false;
  if (p.morbidit_requestsecondpeerreview === true) {
    const secondCat = p.morbidit_seconddoctorcategory ?? 415920000;
    if (String(secondCat) === '415920001') {
      if (!has(p.morbidit_secondpeerreviewertext)) return false;
    } else if (!p._morbidit_secondpeerreviewer_value) return false;
    if (!has(p.morbidit_secondclinicalmanagementassessment)) return false;
    if (!has(p.morbidit_secondstandardofcareassessment)) return false;
    if (!has(p.morbidit_secondidentifiedclinicalpitfalls)) return false;
    if (p.morbidit_secondwastheoutcomejudgedtobepreventable !== true && p.morbidit_secondwastheoutcomejudgedtobepreventable !== false) return false;
    if (p.morbidit_secondthereagapbetweenprocedureandpractice !== true && p.morbidit_secondthereagapbetweenprocedureandpractice !== false) return false;
    if (!has(p.morbidit_secondriskreductionstrategies)) return false;
    if (p.morbidit_secondcausalityopinion == null) return false;
    if (p.morbidit_secondoverallopinion == null) return false;
  }
  return true;
}

/** Whether a Case Details tab has all of its required data entered and saved. */
export function isTabComplete(state: CaseState, tab: TabId): boolean {
  if (tab === 'meeting') {
    const a = state.attendee;
    if (!a) return false;
    return has(a.morbidit_schedulemeeting);
  }
  if (tab === 'scenario') return !!(state.scenario && has(state.scenario.morbidit_admissiontimelinechronological));
  if (tab === 'peer') {
    // Not every specialty needs a review: one complete peer review on any specialty completes the tab.
    return state.peers.some(isPeerReviewComplete);
  }
  if (tab === 'appraisal') {
    const ap = state.appraisal;
    if (!ap) return false;
    return has(ap.morbidit_literaturereviewofpublishedevidence) && ap.morbidit_indicatorstatus != null && has(ap.morbidit_justificationcontext);
  }
  if (tab === 'mai') {
    const m = state.mai;
    if (!m) return false;
    const selectionsComplete = m.morbidit_severityofmorbiditys != null && m.morbidit_physiologicstatus != null && m.morbidit_priorcomplicationstatus != null && m.morbidit_comorbidityburden != null;
    return selectionsComplete && m.morbidit_maitotalscoring != null;
  }
  if (tab === 'capa') {
    return !!(state.capa && has(state.capa.morbidit_committeedecisionsagreedactions));
  }
  return false;
}

const COMPLETION_TABS: TabId[] = ['meeting', 'scenario', 'peer', 'appraisal', 'mai', 'capa'];

/** Tabs locked while a case is Overdue (until a Delay Reason is entered). */
export const OVERDUE_LOCKED_TABS: TabId[] = ['scenario', 'peer', 'appraisal', 'mai', 'capa'];

export interface MorbidityStatusInfo {
  status: number;
  /** When the Case Scenario must be entered by (raised + 48 working hours). */
  deadline: Date | null;
  /** Overdue: the deadline passed without a Case Scenario and no Delay Reason has been given yet. Tabs from Case Scenario to CAPA are locked. */
  overdue: boolean;
}

/**
 * Derives the Morbidity Status from the case data:
 * - Closed: every CAPA action on the case is Closed (at least one action)
 * - Completed: every tab is complete
 * - Overdue: no Case Scenario within 48 working hours of the case being raised, and no Delay Reason entered yet
 * - Ongoing: the Case Scenario has been entered
 * - Open: raised and not yet started (including after a Delay Reason has been entered)
 */
export function computeMorbidityStatus(state: CaseState, now: Date = new Date()): MorbidityStatusInfo {
  const created = state.caseRec?.createdon ? new Date(state.caseRec.createdon) : null;
  const deadline = created ? addWorkingHours(created, OVERDUE_AFTER_WORKING_HOURS) : null;
  const scenarioEntered = isTabComplete(state, 'scenario');
  const scenarioAt = scenarioEntered && state.scenario?.createdon ? new Date(state.scenario.createdon) : null;
  const late = !!deadline && (scenarioEntered ? !!scenarioAt && scenarioAt > deadline : now > deadline);
  const overdue = late && !has(state.caseRec?.morbidit_delayreason);

  const actions = state.capaActions || [];
  if (actions.length > 0 && actions.every((a) => a.morbidit_capaactionstatus === CAPA_ACTION_CLOSED)) {
    return { status: MORBIDITY_STATUS.closed, deadline, overdue: false };
  }
  if (COMPLETION_TABS.every((t) => isTabComplete(state, t))) return { status: MORBIDITY_STATUS.completed, deadline, overdue: false };
  if (overdue) return { status: MORBIDITY_STATUS.overdue, deadline, overdue };
  if (scenarioEntered) return { status: MORBIDITY_STATUS.ongoing, deadline, overdue };
  return { status: MORBIDITY_STATUS.open, deadline, overdue };
}
