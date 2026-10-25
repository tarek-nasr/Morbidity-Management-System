import * as XLSX from 'xlsx';
import type { Morbidit_morbiditycases } from '../generated/models/Morbidit_morbiditycasesModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { loadCaseBundles, type PeerReview } from './caseBundle';
import { isoDate } from './format';
import {
  CAPA_STATUS,
  CAPA_TYPE,
  DOCTOR_CATEGORY,
  ERRORTYPE,
  OVERALL,
  SEVERITY_LABEL,
  PHYS_LABELS,
  PRIOR_LABELS,
  COMO_LABELS,
  TRIGGER_LABEL,
  labelOf,
  boolLabel,
} from './optionSets';
import { computeMAI, pitfallLabel } from './maiEngine';

const HEADERS = [
  'Case ID',
  'Case Type',
  'Patient Name',
  'MRN',
  'Age',
  'Specialty',
  'Treating Physician',
  'BU',
  'Trigger(s)',
  'Reason for Investigation',
  'Scenario: Admission Timeline',
  'Scenario: Clinical Decision Points',
  'Scenario: Summary Narrative',
  'Peer: Doctor Category',
  'Peer: First Reviewer',
  'Peer: Clinical Management Assessment',
  'Peer: Identified Clinical Pitfalls',
  'Peer: Outcome Judged Preventable?',
  'Peer: Overall Opinion',
  'Peer 2nd: Doctor Category',
  'Peer 2nd: Reviewer',
  'Peer 2nd: Clinical Management Assessment',
  'Peer 2nd: Identified Clinical Pitfalls',
  'Peer 2nd: Outcome Judged Preventable?',
  'Peer 2nd: Overall Opinion',
  'Physician Feedback: Summary',
  'Appraisal: Literature Review',
  'Additional Remarks: Summary',
  'Pitfalls: Summary',
  'CAPA: Committee Decisions & Agreed Actions',
  'CAPA Actions: Summary',
  'MAI: Severity (S)',
  'MAI: Physiologic Status',
  'MAI: Prior Complication Status',
  'MAI: Comorbidity Burden',
  'MAI: Total SOI Score (Mult)',
  'MAI: Total MAI Score',
];

function pillarLabel(val: number | undefined, labels: string[]): string {
  if (val == null) return '';
  const idx = val - 415920000;
  return labels[idx] ?? String(val);
}

function triggerArrayToLabels(raw: unknown): string {
  if (!raw) return '';
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr
    .map((v) => TRIGGER_LABEL[parseInt(String(v), 10)])
    .filter(Boolean)
    .join('; ');
}

export async function exportCasesToExcel(cases: (Morbidit_morbiditycases & { patient?: Ipd_visits | null })[]): Promise<number> {
  if (!cases.length) return 0;
  const caseIds = cases.map((c) => c.morbidit_morbiditycaseid);
  const bundles = await loadCaseBundles(caseIds);

  const rows: (string | number)[][] = cases.map((c) => {
    const b = bundles[c.morbidit_morbiditycaseid];
    const p = c.patient || b?.patient || null;
    const sc = b?.scenario || null;
    const peers = b?.peers || [];
    const ap = b?.appraisal || null;
    const m = b?.mai || null;
    const cp = b?.capa || null;
    const maiR = computeMAI(m, b?.pitfalls || []);

    const pfList = maiR.pitfalls;
    const pitfallsSummary = pfList
      .map(
        (pf, i) =>
          `${i + 1}) ${pf.morbidit_description || ''} — ${labelOf(ERRORTYPE, Number(pf.morbidit_errortype))} — ${
            Number(pf.morbidit_causality) === 415920000 ? 'Contributing' : 'Non-Contributing'
          } — Score ${pf.score ?? ''}`
      )
      .join(' | ');

    const caList = b?.capaActions || [];
    const capaActionsSummary = caList
      .map(
        (a, i) =>
          `${i + 1}) ${labelOf(CAPA_TYPE, Number(a.morbidit_capaactiontype))} — ${a.morbidit_action || ''} — Owner: ${
            a.ownerName || '—'
          } — Deadline: ${isoDate(a.morbidit_deadline) || '—'} — Status: ${labelOf(CAPA_STATUS, Number(a.morbidit_capaactionstatus))} — Linked Pitfalls: ${
            a.pitfallLinks
              .map((l) => (b?.pitfalls || []).find((p) => p.morbidit_morbiditypitfallsid === l._morbidit_pitfall_value))
              .filter((p): p is NonNullable<typeof p> => !!p)
              .map(pitfallLabel)
              .join('; ') || '—'
          }`
      )
      .join(' | ');

    const pfbList = b?.physicianFeedback || [];
    const physicianFeedbackSummary = pfbList
      .map((r, i) => `${i + 1}) ${r.morbidit_physicianname || ''} (${r.morbidit_specialtyname || ''}): ${r.morbidit_treatingphysicianfeedback || ''}`)
      .join(' | ');

    const arList = b?.additionalRemarks || [];
    const additionalRemarksSummary = arList.map((r, i) => `${i + 1}) ${r.userName || ''}: ${r.morbidit_userfeedback || ''}`).join(' | ');

    // One peer review per specialty: each Peer column lists "Specialty: value" for every review on the case.
    const peerCol = (fn: (pr: PeerReview) => string | number | undefined | null) =>
      peers.map((pr) => (pr.specialtyName ? `${pr.specialtyName}: ${fn(pr) || '—'}` : String(fn(pr) ?? ''))).join(' | ');
    const secondCol = (fn: (pr: PeerReview) => string | number | undefined | null) =>
      peerCol((pr) => (pr.morbidit_requestsecondpeerreview === true ? fn(pr) : ''));

    // Values follow the column order in HEADERS.
    return [
      c.morbidit_name || '',
      c.morbidit_typeofinvestigation === 415920000 ? 'Case Review' : 'Morbidity Review',
      p?.sickleav_patientname || '',
      p?.ipd_patientcode || '',
      p?.cpg_patientage ?? '',
      p?.ipd_mainspecialty || '',
      p?.ipd_doctorname || '',
      p?.ipd_bu || '',
      triggerArrayToLabels(c.morbidit_morbiditytrigger),
      c.morbidit_reasonforinvestigation || '',
      sc?.morbidit_admissiontimelinechronological || '',
      sc?.morbidit_clinicaldecisionpoints || '',
      sc?.morbidit_summarynarrative || '',
      peerCol((pr) => labelOf(DOCTOR_CATEGORY, Number(pr.morbidit_doctorcategory ?? 415920000))),
      peerCol((pr) => pr.firstReviewerName),
      peerCol((pr) => pr.morbidit_clinicalmanagementassesment),
      peerCol((pr) => pr.morbidit_identifiedclinicalpitfalls),
      peerCol((pr) => boolLabel(pr.morbidit_wastheoutcomejudgedtobepreventable)),
      peerCol((pr) => labelOf(OVERALL, Number(pr.morbidit_overallopinion))),
      secondCol((pr) => labelOf(DOCTOR_CATEGORY, Number(pr.morbidit_seconddoctorcategory ?? 415920000))),
      secondCol((pr) => pr.secondReviewerName),
      secondCol((pr) => pr.morbidit_secondclinicalmanagementassessment),
      secondCol((pr) => pr.morbidit_secondidentifiedclinicalpitfalls),
      secondCol((pr) => boolLabel(pr.morbidit_secondwastheoutcomejudgedtobepreventable)),
      secondCol((pr) => labelOf(OVERALL, Number(pr.morbidit_secondoverallopinion))),
      physicianFeedbackSummary,
      ap?.morbidit_literaturereviewofpublishedevidence || '',
      additionalRemarksSummary,
      pitfallsSummary,
      cp?.morbidit_committeedecisionsagreedactions || '',
      capaActionsSummary,
      m?.morbidit_severityofmorbiditys != null ? SEVERITY_LABEL[m.morbidit_severityofmorbiditys] || '' : '',
      pillarLabel(m?.morbidit_physiologicstatus, PHYS_LABELS),
      pillarLabel(m?.morbidit_priorcomplicationstatus, PRIOR_LABELS),
      pillarLabel(m?.morbidit_comorbidityburden, COMO_LABELS),
      m?.morbidit_totalsoiscore ?? '',
      m?.morbidit_maitotalscoring ?? '',
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
  if (ws['!ref']) {
    ws['!autofilter'] = { ref: ws['!ref'] };
    ws['!cols'] = HEADERS.map((h, i) => {
      let maxLen = h.length;
      rows.forEach((r) => {
        const v = r[i];
        if (v != null) {
          const len = String(v).length;
          if (len > maxLen) maxLen = len;
        }
      });
      return { wch: Math.min(Math.max(maxLen + 2, 10), 60) };
    });
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Morbidity Cases');
  const filename = `MM_Export_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, filename);
  return cases.length;
}
