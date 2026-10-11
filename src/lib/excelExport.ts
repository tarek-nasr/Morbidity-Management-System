import * as XLSX from 'xlsx';
import type { Morbidit_morbiditycases } from '../generated/models/Morbidit_morbiditycasesModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { loadCaseBundles, type PeerReview } from './caseBundle';
import { splitDiagnoses, isoDate, fmtDateTime } from './format';
import {
  CAPA_STATUS,
  CAPA_TYPE,
  CAUSALITY_OP,
  DOCTOR_CATEGORY,
  ERRORTYPE,
  INDICATOR,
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

  const flatRows = cases.map((c) => {
    const b = bundles[c.morbidit_morbiditycaseid];
    const p = c.patient || b?.patient || null;
    const at = b?.attendee || null;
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
      .map((r, i) => `${i + 1}) ${r.morbidit_physicianname || ''} (${r.morbidit_specialty || ''}): ${r.morbidit_treatingphysicianfeedback || ''}`)
      .join(' | ');

    const arList = b?.additionalRemarks || [];
    const additionalRemarksSummary = arList.map((r, i) => `${i + 1}) ${r.userName || ''}: ${r.morbidit_userfeedback || ''}`).join(' | ');

    // One peer review per specialty: each Peer column lists "Specialty: value" for every review on the case.
    const peerCol = (fn: (pr: PeerReview) => string | number | undefined | null) =>
      peers.map((pr) => (pr.specialtyName ? `${pr.specialtyName}: ${fn(pr) || '—'}` : String(fn(pr) ?? ''))).join(' | ');
    const secondCol = (fn: (pr: PeerReview) => string | number | undefined | null) =>
      peerCol((pr) => (pr.morbidit_requestsecondpeerreview === true ? fn(pr) : ''));

    return {
      'Case ID': c.morbidit_name || '',
      'Case Type': c.morbidit_typeofinvestigation === 415920000 ? 'Case Review' : 'Morbidity Review',
      'Patient Name': p?.sickleav_patientname || '',
      MRN: p?.ipd_patientcode || '',
      Age: p?.cpg_patientage ?? '',
      Specialty: p?.ipd_mainspecialty || '',
      'Treating Physician': p?.ipd_doctorname || '',
      Admitted: isoDate(p?.ipd_accommodationstartdate),
      BU: p?.ipd_bu || '',
      Diagnosis: splitDiagnoses(p?.ipd_diagnosis).join(', '),
      'Trigger(s)': triggerArrayToLabels(c.morbidit_morbiditytrigger),
      'Reason for Investigation': c.morbidit_reasonforinvestigation || '',
      'Case Submitted': fmtDateTime(c.createdon),
      'Meeting: Specialties': (b?.meetingSpecialties || []).map((r) => r.morbidit_specialtiesname).filter(Boolean).join('; '),
      'Meeting: Departments': (b?.meetingDepartments || []).map((r) => r.morbidit_departmentname).filter(Boolean).join('; '),
      'Meeting: Attendees': (b?.meetingUsers || []).map((r) => r.morbidit_username).filter(Boolean).join('; '),
      'Meeting: Scheduled Date/Time': fmtDateTime(at?.morbidit_schedulemeeting),
      'Meeting: Scheduling Note': at?.morbidit_schedullingnote || '',
      'Scenario: Admission Timeline': sc?.morbidit_admissiontimelinechronological || '',
      'Scenario: Clinical Decision Points': sc?.morbidit_clinicaldecisionpoints || '',
      'Scenario: Summary Narrative': sc?.morbidit_summarynarrative || '',
      'Peer: Specialty': peers.map((pr) => pr.specialtyName || 'No specialty').join(' | '),
      'Peer: Doctor Category': peerCol((pr) => labelOf(DOCTOR_CATEGORY, Number(pr.morbidit_doctorcategory ?? 415920000))),
      'Peer: First Reviewer': peerCol((pr) => pr.firstReviewerName),
      'Peer: Clinical Management Assessment': peerCol((pr) => pr.morbidit_clinicalmanagementassesment),
      'Peer: Standard of Care Assessment': peerCol((pr) => pr.morbidit_standardofcareassessment),
      'Peer: Identified Clinical Pitfalls': peerCol((pr) => pr.morbidit_identifiedclinicalpitfalls),
      'Peer: Outcome Judged Preventable?': peerCol((pr) => boolLabel(pr.morbidit_wastheoutcomejudgedtobepreventable)),
      'Peer: Gap Between Procedures & Practice?': peerCol((pr) => boolLabel(pr.morbidit_isthereagapbetweenproceduresandpractice)),
      'Peer: Possible Clinical Preventive Action': peerCol((pr) => pr.morbidit_riskreductionstrategies),
      'Peer: Causality Opinion': peerCol((pr) => labelOf(CAUSALITY_OP, Number(pr.morbidit_causalityopinion))),
      'Peer: Overall Opinion': peerCol((pr) => labelOf(OVERALL, Number(pr.morbidit_overallopinion))),
      'Peer: Request Second Review?': peerCol((pr) => boolLabel(pr.morbidit_requestsecondpeerreview)),
      'Peer 2nd: Doctor Category': secondCol((pr) => labelOf(DOCTOR_CATEGORY, Number(pr.morbidit_seconddoctorcategory ?? 415920000))),
      'Peer 2nd: Reviewer': secondCol((pr) => pr.secondReviewerName),
      'Peer 2nd: Clinical Management Assessment': secondCol((pr) => pr.morbidit_secondclinicalmanagementassessment),
      'Peer 2nd: Standard of Care Assessment': secondCol((pr) => pr.morbidit_secondstandardofcareassessment),
      'Peer 2nd: Identified Clinical Pitfalls': secondCol((pr) => pr.morbidit_secondidentifiedclinicalpitfalls),
      'Peer 2nd: Outcome Judged Preventable?': secondCol((pr) => boolLabel(pr.morbidit_secondwastheoutcomejudgedtobepreventable)),
      'Peer 2nd: Gap Between Procedures & Practice?': secondCol((pr) => boolLabel(pr.morbidit_secondthereagapbetweenprocedureandpractice)),
      'Peer 2nd: Possible Clinical Preventive Action': secondCol((pr) => pr.morbidit_secondriskreductionstrategies),
      'Peer 2nd: Causality Opinion': secondCol((pr) => labelOf(CAUSALITY_OP, Number(pr.morbidit_secondcausalityopinion))),
      'Peer 2nd: Overall Opinion': secondCol((pr) => labelOf(OVERALL, Number(pr.morbidit_secondoverallopinion))),
      'Appraisal: Literature Review': ap?.morbidit_literaturereviewofpublishedevidence || '',
      'Appraisal: Indicator Status': labelOf(INDICATOR, Number(ap?.morbidit_indicatorstatus)),
      'Appraisal: Justification / Context': ap?.morbidit_justificationcontext || '',
      'MAI: Severity (S)': m?.morbidit_severityofmorbiditys != null ? SEVERITY_LABEL[m.morbidit_severityofmorbiditys] || '' : '',
      'MAI: Physiologic Status': pillarLabel(m?.morbidit_physiologicstatus, PHYS_LABELS),
      'MAI: Prior Complication Status': pillarLabel(m?.morbidit_priorcomplicationstatus, PRIOR_LABELS),
      'MAI: Comorbidity Burden': pillarLabel(m?.morbidit_comorbidityburden, COMO_LABELS),
      'MAI: Total SOI Score (Mult)': m?.morbidit_totalsoiscore ?? '',
      'MAI: Total MAI Score': m?.morbidit_maitotalscoring ?? '',
      'CAPA: Committee Decisions & Agreed Actions': cp?.morbidit_committeedecisionsagreedactions || '',
      'Pitfalls: Count': pfList.length,
      'Pitfalls: Summary': pitfallsSummary,
      'CAPA Actions: Count': caList.length,
      'CAPA Actions: Summary': capaActionsSummary,
      'Physician Feedback: Count': pfbList.length,
      'Physician Feedback: Summary': physicianFeedbackSummary,
      'Additional Remarks: Count': arList.length,
      'Additional Remarks: Summary': additionalRemarksSummary,
    };
  });

  const ws = XLSX.utils.json_to_sheet(flatRows);
  if (ws['!ref']) {
    ws['!autofilter'] = { ref: ws['!ref'] };
    const headers = Object.keys(flatRows[0] || {});
    ws['!cols'] = headers.map((h) => {
      let maxLen = h.length;
      flatRows.forEach((r) => {
        const v = (r as Record<string, unknown>)[h];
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
