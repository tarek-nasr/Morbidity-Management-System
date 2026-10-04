import { Morbidit_morbiditycasesmorbidit_casereviewcriteria } from '../generated/models/Morbidit_morbiditycasesModel';
import { Morbidit_capaactionsesmorbidit_capaactionstatus } from '../generated/models/Morbidit_capaactionsesModel';

export type OptSet = [number, string][];

export const INVITATION: OptSet = [
  [415920000, 'Invited'],
  [415920001, 'Confirmed'],
  [415920002, 'Rejected'],
];

export const OVERALL: OptSet = [
  [415920000, 'Care was appropriate'],
  [415920001, 'Care was suboptimal'],
  [415920002, 'Care was significantly deficient'],
  [415920003, 'Negligent'],
];

export const CAUSALITY_OP: OptSet = [
  [415920000, 'Yes - Pitfalls directly caused morbidity'],
  [415920001, 'Partial - Pitfalls contributed'],
  [415920002, 'No - Morbidity would have occurred regardless'],
];

export const INDICATOR: OptSet = [
  [415920000, 'In Range'],
  [415920001, 'Out of Range'],
];

export const CAPA_TYPE: OptSet = [
  [415920000, 'Corrective'],
  [415920001, 'Preventive'],
];

/** CAPA Action Status, read from the generated model so it stays in sync with the Dataverse choice. */
export const CAPA_STATUS: OptSet = Object.entries(Morbidit_capaactionsesmorbidit_capaactionstatus).map(([v, l]) => [Number(v), l.trim()]);

/** CAPA action statuses that still need work (New, In Progress, Submitted, On Hold, Rejected). Closed and Cancelled are done. */
export const CAPA_OPEN_STATUSES = [415920000, 415920001, 415920002, 415920004, 415920006];

export const DECISION_OUTCOME: OptSet = [
  [415920000, 'No Issues Identified'],
  [415920001, 'Minor Improvement'],
  [415920002, 'Significant Improvement'],
  [415920003, 'System-Level Action'],
  [415920004, 'Education/Training'],
  [415920005, 'Policy/Protocol Revision'],
];

export const DOCTOR_CATEGORY: OptSet = [
  [415920000, 'Exclusive'],
  [415920001, 'Non-Exclusive'],
];

export const ERRORTYPE: OptSet = [
  [415920000, 'Patient Related Factor (PW=0)'],
  [415920001, 'Human Error — First Time (PW=1)'],
  [415920002, 'Human Error — Repeated (PW=3)'],
  [415920003, 'System/Process — First Time (PW=4)'],
  [415920004, 'System/Process — Repeated (PW=5)'],
  [415920005, 'Deviation — First Time (PW=6)'],
  [415920006, 'Deviation — Repeated (PW=8)'],
  [415920007, 'Negligence (PW=10)'],
];

export const TRIGGER_LABEL: Record<number, string> = {
  769380000: 'Unplanned return to critical care unit again within 48 hours',
  769380001: 'Unplanned transfer to critical care unit from OR',
  769380002: 'Unplanned return to OR within same Admission',
  769380003: 'Unplanned participation of a Second Consultant in OR/During Surgery',
  769380004: 'Unplanned re-admission to the Hospital within 30 Days',
  769380005: 'Return to ER within 72 Hours for the Same Clinical Reason',
  769380006: 'Code Blue in the ward',
  769380007: 'Major discrepancy between pre- and post-operative diagnoses',
  769380008: 'Delayed discharge from the recovery room',
  769380009: 'Post-operative DVT or PE',
  769380010: 'Hospital acquired infection',
  769380011: 'Medico-legal cases',
  769380012: 'Readmissions to operation room for the same complaint at any time',
  769380013: 'Uncommon complications during the surgical operation or post-surgical',
  769380014: 'Unanticipated death or major permanent loss of function',
  769380015: 'Patient suicide in hospital',
  769380016: 'Wrong patient, wrong procedure or wrong site surgery',
};

export type TriggerGroup = {
  key: string;
  title: string;
  cls: string;
  items: { v: number; label: string }[];
};

export const TRIGGER_GROUPS: TriggerGroup[] = [
  {
    key: 'cc',
    title: 'Critical Care Escalation',
    cls: 'tg-cc',
    items: [
      { v: 769380000, label: 'Unplanned return to critical care unit again within 48 hours' },
      { v: 769380001, label: 'Unplanned transfer to critical care unit from OR' },
      { v: 769380006, label: 'Code Blue in the ward' },
      { v: 769380008, label: 'Delayed discharge from the recovery room' },
    ],
  },
  {
    key: 'sp',
    title: 'Surgical & Procedural',
    cls: 'tg-sp',
    items: [
      { v: 769380002, label: 'Unplanned return to OR within same admission' },
      { v: 769380012, label: 'Readmission to OR for same complaint' },
      { v: 769380003, label: 'Unplanned participation of a Second Consultant in OR' },
      { v: 769380007, label: 'Major discrepancy between pre- and post-operative diagnoses' },
      { v: 769380013, label: 'Uncommon complications during/post surgery' },
      { v: 769380016, label: 'Wrong patient, wrong procedure, or wrong site surgery' },
    ],
  },
  {
    key: 'rr',
    title: 'Readmission & Return',
    cls: 'tg-rr',
    items: [
      { v: 769380004, label: 'Unplanned re-admission within 30 days' },
      { v: 769380005, label: 'Return to ER within 72 hours for same clinical reason' },
    ],
  },
  {
    key: 'ip',
    title: 'Infection & Patient Safety',
    cls: 'tg-ip',
    items: [
      { v: 769380009, label: 'Post-operative DVT or PE' },
      { v: 769380010, label: 'Hospital-acquired infection' },
    ],
  },
  {
    key: 'ml',
    title: 'Medico-Legal & Mortality',
    cls: 'tg-ml',
    items: [
      { v: 769380011, label: 'Medico-legal cases' },
      { v: 769380014, label: 'Unanticipated death or major permanent loss of function' },
      { v: 769380015, label: 'Patient suicide in hospital' },
    ],
  },
];

// MAI scoring engine constants
export const PW: Record<number, number> = {
  415920000: 0,
  415920001: 1,
  415920002: 3,
  415920003: 4,
  415920004: 5,
  415920005: 6,
  415920006: 8,
  415920007: 10,
};
export const FIRST_TIME = [415920001, 415920003, 415920005];
export const REPEATED_NEG = [415920002, 415920004, 415920006, 415920007];

export const SEVERITY_META: [number, string, string, number][] = [
  [415920000, 'S1', 'No Harm', 1],
  [415920001, 'S2', 'Minor', 2],
  [415920002, 'S3', 'Moderate', 3],
  [415920003, 'S4', 'Major', 4],
  [415920004, 'S5', 'Death', 5],
];
export const SEVERITY_LABEL: Record<number, string> = {
  415920000: 'S1 - No Harm',
  415920001: 'S2 - Minor',
  415920002: 'S3 - Moderate',
  415920003: 'S4 - Major',
  415920004: 'S5 - Death',
};

export const PILLAR4: [number, string][] = [
  [415920000, '1'],
  [415920001, '2'],
  [415920002, '3'],
  [415920003, '4'],
];
export const PHYS_LABELS = ['Stable', 'Mild', 'Severe', 'Profound'];
export const PRIOR_LABELS = ['None', 'Minor', 'Major', 'Catastrophic'];
export const COMO_LABELS = ['None', 'Mild', 'Severe', 'End-stage'];

export function labelOf(arr: OptSet, val: number | null | undefined): string {
  if (val == null) return '—';
  const f = arr.find((o) => String(o[0]) === String(val));
  return f ? f[1] : String(val);
}

export function boolLabel(v: boolean | null | undefined): string {
  return v === true ? 'Yes' : v === false ? 'No' : '—';
}

/** Case Review Criteria (global choice morbidit_casereviewcriteria), required when Type of Investigation is Case Review. */
export const CASE_REVIEW_CRITERIA: { v: number; label: string }[] = Object.entries(Morbidit_morbiditycasesmorbidit_casereviewcriteria).map(([v, label]) => ({
  v: Number(v),
  label,
}));
