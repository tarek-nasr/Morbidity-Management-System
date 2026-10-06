import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CAPA_STATUS, CAPA_TYPE, CAUSALITY_OP, DECISION_OUTCOME, DOCTOR_CATEGORY, ERRORTYPE, INDICATOR, INVITATION, OVERALL, TRIGGER_LABEL, boolLabel, labelOf } from '../../lib/optionSets';
import { fmtDateTime, isoDate } from '../../lib/format';
import { computeMAI } from '../../lib/maiEngine';
import type { CaseState } from './types';

export function exportCaseReport(state: CaseState): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = margin;

  const c = state.caseRec || ({} as NonNullable<CaseState['caseRec']>);
  const p = state.patient || ({} as NonNullable<CaseState['patient']>);
  const at = state.attendee || ({} as NonNullable<CaseState['attendee']>);
  const sc = state.scenario || ({} as NonNullable<CaseState['scenario']>);
  const pr = state.peer || ({} as NonNullable<CaseState['peer']>);
  const ap = state.appraisal || ({} as NonNullable<CaseState['appraisal']>);
  const cp = state.capa || ({} as NonNullable<CaseState['capa']>);

  function checkPage(need: number) {
    if (y + need > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  }
  function sectionHeader(title: string) {
    checkPage(30);
    doc.setFillColor(165, 132, 91);
    doc.rect(margin, y, pageW - margin * 2, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(title, margin + 8, y + 14);
    doc.setTextColor(30, 25, 20);
    y += 30;
  }
  function kv(label: string, value: unknown) {
    const text = String(value == null || value === '' ? '—' : value);
    checkPage(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 110, 100);
    doc.text(label.toUpperCase(), margin, y);
    y += 11;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 25, 20);
    const lines = doc.splitTextToSize(text, pageW - margin * 2) as string[];
    checkPage(lines.length * 12 + 8);
    doc.text(lines, margin, y);
    y += lines.length * 12 + 10;
  }
  function kvRow(pairs: [string, unknown][]) {
    const colW = (pageW - margin * 2 - 16) / 2;
    checkPage(24);
    const startY = y;
    let maxLines = 1;
    pairs.forEach((pair, i) => {
      const x = margin + i * (colW + 16);
      const val = String(pair[1] == null || pair[1] === '' ? '—' : pair[1]);
      const lines = doc.splitTextToSize(val, colW) as string[];
      maxLines = Math.max(maxLines, lines.length);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(120, 110, 100);
      doc.text(pair[0].toUpperCase(), x, startY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(30, 25, 20);
      doc.text(lines, x, startY + 12);
    });
    y = startY + 12 + maxLines * 12 + 10;
  }
  function subTable(title: string, head: string[], body: (string | number)[][]) {
    if (!body.length) return;
    checkPage(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 25, 20);
    doc.text(title, margin, y);
    y += 8;
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [head],
      body,
      styles: { fontSize: 8.5, cellPadding: 4 },
      headStyles: { fillColor: [165, 132, 91], textColor: 255 },
      theme: 'grid',
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = (doc as any).lastAutoTable.finalY + 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(30, 25, 20);
  doc.text('Morbidity Case Report', margin, y);
  y += 20;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(120, 110, 100);
  doc.text('Generated ' + new Date().toLocaleString(), margin, y);
  y += 6;
  doc.setDrawColor(220, 210, 190);
  doc.line(margin, y + 6, pageW - margin, y + 6);
  y += 20;

  kvRow([
    ['Case ID', c.morbidit_name],
    ['Case Type', c.morbidit_typeofinvestigation === 415920000 ? 'Case Review' : 'Morbidity Review'],
  ]);
  kvRow([
    ['Patient Name', p.sickleav_patientname],
    ['MRN', p.ipd_patientcode],
  ]);
  kvRow([
    ['Specialty', p.ipd_mainspecialty],
    ['Treating Physician', p.ipd_doctorname],
  ]);
  kvRow([
    ['Admitted', isoDate(p.ipd_accommodationstartdate)],
    ['Case Submitted', fmtDateTime(c.createdon)],
  ]);
  const trig = (c.morbidit_morbiditytrigger || []).map((v) => TRIGGER_LABEL[parseInt(String(v), 10)]).filter(Boolean).join('; ') || '—';
  kv('Trigger(s)', trig);
  if (c.morbidit_reasonforinvestigation) kv('Reason for Investigation', c.morbidit_reasonforinvestigation);

  sectionHeader('Meeting Scheduling');
  kv('Specialties', state.meetingSpecialties.map((r) => r.morbidit_specialtiesname).filter(Boolean).join('; ') || '—');
  kv('Departments', state.meetingDepartments.map((r) => r.morbidit_departmentname).filter(Boolean).join('; ') || '—');
  kv('Attendees', state.meetingUsers.map((r) => r.morbidit_username).filter(Boolean).join('; ') || '—');
  kv('Scheduled Meeting', fmtDateTime(at.morbidit_schedulemeeting));
  kvRow([
    ['Medical Director Invitation', labelOf(INVITATION, at.morbidit_medicaldirectorinvitation)],
    ['Clinical Coordinator Invitation', labelOf(INVITATION, at.morbidit_clinicalcoordinatorinvitation)],
  ]);
  kvRow([
    ['Clinical Governance Invitation', labelOf(INVITATION, at.morbidit_clinicalgovernanceinvitation)],
    ['Quality Team Invitation', labelOf(INVITATION, at.morbidit_qualityteeminvitation)],
  ]);
  kv('Treating Physician Invitation', labelOf(INVITATION, at.morbidit_treatingphysicianinvitation));
  if (at.morbidit_schedullingnote) kv('Scheduling Note', at.morbidit_schedullingnote);

  sectionHeader('Case Scenario');
  kv('Admission Timeline (Chronological)', sc.morbidit_admissiontimelinechronological);
  kv('Clinical Decision Points', sc.morbidit_clinicaldecisionpoints);
  kv('Summary Narrative', sc.morbidit_summarynarrative);

  sectionHeader('Peer Review — First');
  const firstCatVal = pr.morbidit_doctorcategory ?? 415920000;
  kv('Doctor Category', labelOf(DOCTOR_CATEGORY, firstCatVal));
  kv('First Peer Reviewer', String(firstCatVal) === '415920001' ? pr.morbidit_firstpeerreviewertext : state.peerReviewerName);
  kv('Clinical Management Assessment', pr.morbidit_clinicalmanagementassesment);
  kv('Standard of Care Assessment', pr.morbidit_standardofcareassessment);
  kv('Identified Clinical Pitfalls', pr.morbidit_identifiedclinicalpitfalls);
  kvRow([
    ['Outcome Judged Preventable?', boolLabel(pr.morbidit_wastheoutcomejudgedtobepreventable)],
    ['Gap Between Procedures & Practice?', boolLabel(pr.morbidit_isthereagapbetweenproceduresandpractice)],
  ]);
  kv('Risk Reduction Strategies', pr.morbidit_riskreductionstrategies);
  kvRow([
    ['Causality Opinion', labelOf(CAUSALITY_OP, pr.morbidit_causalityopinion)],
    ['Overall Opinion', labelOf(OVERALL, pr.morbidit_overallopinion)],
  ]);

  if (pr.morbidit_requestsecondpeerreview === true) {
    sectionHeader('Peer Review — Second');
    const secondCatVal = pr.morbidit_seconddoctorcategory ?? 415920000;
    kv('Doctor Category', labelOf(DOCTOR_CATEGORY, secondCatVal));
    kv('Second Peer Reviewer', String(secondCatVal) === '415920001' ? pr.morbidit_secondpeerreviewertext : state.secondPeerReviewerName);
    kv('Clinical Management Assessment', pr.morbidit_secondclinicalmanagementassessment);
    kv('Standard of Care Assessment', pr.morbidit_secondstandardofcareassessment);
    kv('Identified Clinical Pitfalls', pr.morbidit_secondidentifiedclinicalpitfalls);
    kvRow([
      ['Outcome Judged Preventable?', boolLabel(pr.morbidit_secondwastheoutcomejudgedtobepreventable)],
      ['Gap Between Procedures & Practice?', boolLabel(pr.morbidit_secondthereagapbetweenprocedureandpractice)],
    ]);
    kv('Risk Reduction Strategies', pr.morbidit_secondriskreductionstrategies);
    kvRow([
      ['Causality Opinion', labelOf(CAUSALITY_OP, pr.morbidit_secondcausalityopinion)],
      ['Overall Opinion', labelOf(OVERALL, pr.morbidit_secondoverallopinion)],
    ]);
  }

  sectionHeader('Clinical Appraisal');
  kv('Literature Review of Published Evidence', ap.morbidit_literaturereviewofpublishedevidence);
  kv('Indicator Status', labelOf(INDICATOR, ap.morbidit_indicatorstatus));
  kv('Justification / Context', ap.morbidit_justificationcontext);
  subTable(
    'Physician Feedback',
    ['Physician Name', 'Specialty', 'Feedback'],
    (state.physicianFeedback || []).map((r) => [r.morbidit_physicianname || '—', r.morbidit_specialty || '—', r.morbidit_treatingphysicianfeedback || '—'])
  );
  subTable(
    'Additional Remarks',
    ['User', 'Feedback'],
    (state.additionalRemarks || []).map((r) => [r.userName || '—', r.morbidit_userfeedback || '—'])
  );

  sectionHeader('MAI Scoring');
  const maiR = computeMAI(state.mai, state.pitfalls);
  kvRow([
    ['Severity of Morbidity (S)', maiR.S ?? '—'],
    ['Total SOI Score', maiR.soiScore ?? '—'],
  ]);
  kvRow([
    ['Pitfall Total', maiR.pitfallTotal],
    ['Total MAI Score', maiR.mai],
  ]);
  subTable(
    'Pitfall Register',
    ['Description', 'Error Type', 'Department', 'Causality', 'Score'],
    maiR.pitfalls.map((pf) => [
      pf.morbidit_description || '—',
      labelOf(ERRORTYPE, Number(pf.morbidit_errortype)),
      pf.morbidit_responsibledepartment || '—',
      Number(pf.morbidit_causality) === 415920000 ? 'Contributing' : 'Non-Contributing',
      pf.score ?? '—',
    ])
  );

  sectionHeader('CAPA');
  kv('Committee Decisions & Agreed Actions', cp.morbidit_committeedecisionsagreedactions);
  subTable(
    'CAPA Actions',
    ['Type', 'Decision Outcome', 'Action', 'Linked Pitfall', 'Owner', 'Deadline', 'Status'],
    (state.capaActions || []).map((a) => [
      labelOf(CAPA_TYPE, Number(a.morbidit_capaactiontype)),
      labelOf(DECISION_OUTCOME, Number(a.morbidit_decisionoutcome)),
      a.morbidit_action || '—',
      labelOf(ERRORTYPE, Number(a.morbidit_linkedpitfall)),
      a.ownerName || '—',
      isoDate(a.morbidit_deadline) || '—',
      labelOf(CAPA_STATUS, Number(a.morbidit_capaactionstatus)),
    ])
  );

  const pageCount = (doc.internal as unknown as { getNumberOfPages: () => number }).getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(150, 140, 130);
    doc.text('MorbidityOS · Andalusia Healthcare Group', margin, pageH - 20);
    doc.text(`Page ${i} of ${pageCount}`, pageW - margin - 60, pageH - 20);
  }

  const filename = (c.morbidit_name || 'Case').replace(/[\\/:*?"<>|]/g, '_') + '_Report.pdf';
  doc.save(filename);
}
