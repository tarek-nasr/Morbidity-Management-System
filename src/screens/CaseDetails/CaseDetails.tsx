import { useEffect, useMemo, useRef, useState } from 'react';
import { Morbidit_additionalremarksService, Morbidit_capaaction_pitfallsesService, Morbidit_capaactionsesService, Morbidit_capasService, Morbidit_casescenariosService, Morbidit_clinicalappraisalsService, Morbidit_morbidityattendee_departmentsService, Morbidit_morbidityattendee_specialtiesesService, Morbidit_morbidityattendee_usersesService, Morbidit_morbidityattendeesService, Morbidit_morbiditycasesService, Morbidit_peerreviewsService, Morbidit_physicianfeedbacksService } from '../../lib/tables';
import type { Morbidit_morbidityattendees } from '../../generated/models/Morbidit_morbidityattendeesModel';
import type { Morbidit_casescenarios } from '../../generated/models/Morbidit_casescenariosModel';
import type { PeerReview } from '../../lib/caseBundle';
import type { Morbidit_clinicalappraisals } from '../../generated/models/Morbidit_clinicalappraisalsModel';
import type { Morbidit_capas } from '../../generated/models/Morbidit_capasModel';
import { Morbidit_morbiditycasesmorbidit_morbiditystatus as MORBIDITY_STATUS } from '../../generated/models/Morbidit_morbiditycasesModel';
import type { Morbidit_capaaction_pitfallses } from '../../generated/models/Morbidit_capaaction_pitfallsesModel';
import { pitfallLabel } from '../../lib/maiEngine';
import type { Morbidit_morbidityattendee_specialtieses } from '../../generated/models/Morbidit_morbidityattendee_specialtiesesModel';
import type { Morbidit_morbidityattendee_departments } from '../../generated/models/Morbidit_morbidityattendee_departmentsModel';
import type { Morbidit_morbidityattendee_userses } from '../../generated/models/Morbidit_morbidityattendee_usersesModel';
import MultiSelect from '../../components/MultiSelect';
import { loadDepartments, loadSpecialties } from '../../lib/lookups';
import { loadCaseState } from './dataLoad';
import { CAPA_ACTION_CLOSED, CAPA_ACTION_NEW, MORBIDITY_STATUS as STATUS_VALUE, OVERDUE_LOCKED_TABS, computeMorbidityStatus, isPeerReviewComplete, isTabComplete } from './caseStatus';
import type { CaseState, TabId } from './types';
import { TABS } from './types';
import { useToast } from '../../lib/useToast';
import { useRequiredMarks } from '../../lib/useRequiredMarks';
import { fmtDate, fmtDateTime, minDeadlineDate, toLocalDateTimeInputValue } from '../../lib/format';
import {
  CAPA_STATUS,
  CAPA_TYPE,
  CAUSALITY_OP,
  DOCTOR_CATEGORY,
  INDICATOR,
  OVERALL,
  SEVERITY_META,
  TRIGGER_LABEL,
} from '../../lib/optionSets';
import UserPicker from '../../components/UserPicker';
import MultiUserPicker from '../../components/MultiUserPicker';
import Icon, { type IconName } from '../../components/Icon';
import MaiTab from './MaiTab';
import ScenarioAttachments from './ScenarioAttachments';
import { CapaActionModal, ConfirmModal, DelayReasonModal, UnsavedChangesModal, PhysicianFeedbackModal, AdditionalRemarkModal, type CapaActionPayload, type PhysicianFeedbackPayload, type AdditionalRemarkPayload } from './modals';
import { buildCaseReport, exportCaseReport } from './pdfExport';
import { getUserEmails, queueReport } from '../../lib/reportDistribution';
import { loadAttachments, type CaseAttachment } from '../../lib/attachments';

/** How often the Overview tab re-fetches the case while it is open and the page is visible. */
const OVERVIEW_REFRESH_MS = 15000;

interface Props {
  caseId: string;
  onBack: () => void;
}

function Select({ value, onChange, options, placeholder = 'Select…' }: { value: string; onChange: (v: string) => void; options: [number, string][]; placeholder?: string }) {
  return (
    <div className="select-wrap">
      <select className="field-input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {options.map(([v, l]) => (
          <option value={v} key={v}>
            {l}
          </option>
        ))}
      </select>
      <span className="sel-arrow">▼</span>
    </div>
  );
}

function BoolToggle({ value, onChange }: { value: boolean | null | undefined; onChange: (v: boolean) => void }) {
  return (
    <div className="toggle-group">
      <button type="button" className={'toggle-btn' + (value === true ? ' on-yes' : '')} onClick={() => onChange(true)}>
        Yes
      </button>
      <button type="button" className={'toggle-btn' + (value === false ? ' on-no' : '')} onClick={() => onChange(false)}>
        No
      </button>
    </div>
  );
}

/** Errors aren't repeated here: missing fields are marked in red on the form and failures are shown as a toast. */
function SaveBar({ dirty, saving, feedback, error, onSave }: { dirty: boolean; saving: boolean; feedback: string; error: boolean; onSave: () => void }) {
  return (
    <div className="panel-save-bar">
      <span className={'save-feedback' + (!error && feedback ? ' saved' : '')}>{error ? '' : feedback}</span>
      <button className="btn btn-primary" disabled={!dirty || saving} onClick={onSave}>
        <Icon name={saving ? 'spinner' : 'save'} spin={saving} /> {saving ? 'Saving…' : 'Save Changes'}
      </button>
    </div>
  );
}

/** Lets the open tab tell CaseDetails it has unsaved changes and how to save them, so leaving the tab can ask first. */
interface LeaveGuard {
  setDirty: (dirty: boolean) => void;
  setSave: (save: (() => Promise<boolean>) | null) => void;
}

/** Registers a tab's unsaved state and save function with CaseDetails while the tab is open. */
function useLeaveGuard(guard: LeaveGuard, dirty: boolean, save: () => Promise<boolean>) {
  useEffect(() => {
    guard.setDirty(dirty);
  }, [guard, dirty]);
  useEffect(() => {
    guard.setSave(save);
  });
  useEffect(
    () => () => {
      guard.setDirty(false);
      guard.setSave(null);
    },
    [guard]
  );
}

export default function CaseDetails({ caseId, onBack }: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<CaseState | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [exporting, setExporting] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlight = useRef(false);

  // Unsaved edits on the open tab: switching tab or going back to the registry asks to save them first.
  const [tabDirty, setTabDirty] = useState(false);
  const tabSave = useRef<(() => Promise<boolean>) | null>(null);
  const leaveGuard = useMemo<LeaveGuard>(
    () => ({
      setDirty: setTabDirty,
      setSave: (save) => {
        tabSave.current = save;
      },
    }),
    []
  );
  const [pendingLeave, setPendingLeave] = useState<{ go: () => void } | null>(null);
  const [leaveSaving, setLeaveSaving] = useState(false);

  function leaveTab(go: () => void) {
    if (tabDirty) setPendingLeave({ go });
    else go();
  }

  async function saveAndLeave() {
    if (!pendingLeave) return;
    setLeaveSaving(true);
    const saved = (await tabSave.current?.()) ?? true;
    setLeaveSaving(false);
    setPendingLeave(null);
    // A failed save (missing fields or an error) keeps the user on the tab, where the problem is shown.
    if (saved) {
      setTabDirty(false);
      pendingLeave.go();
    }
  }

  function discardAndLeave() {
    if (!pendingLeave) return;
    setTabDirty(false);
    setPendingLeave(null);
    pendingLeave.go();
  }

  async function load() {
    setLoading(true);
    try {
      const s = await loadCaseState(caseId);
      setState(s);
      setLastUpdated(new Date());
    } catch (e) {
      toast('Load error', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setLoading(false);
    }
  }

  /** Background re-fetch for the Overview tab: no full-page spinner, and errors are silent unless triggered manually. */
  async function refresh(manual = false) {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    try {
      const s = await loadCaseState(caseId);
      if (s) setState(s);
      setLastUpdated(new Date());
    } catch (e) {
      if (manual) toast('Refresh failed', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      refreshInFlight.current = false;
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  // Keep the Overview tab live: refresh on entering it, poll while it is open, and catch up when the window regains focus.
  // Other tabs are excluded so background updates never clobber in-progress edits.
  useEffect(() => {
    if (activeTab !== 'overview' || loading) return;
    if (!lastUpdated || Date.now() - lastUpdated.getTime() > 5000) refresh();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, OVERVIEW_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, loading, caseId]);

  const isComplete = (tab: TabId) => !!state && isTabComplete(state, tab);
  const statusInfo = state ? computeMorbidityStatus(state) : null;

  // Morbidity Status is assigned automatically: whenever the derived status differs from the
  // stored one (data saved in a tab, or the 48 working-hour deadline passed), write it back.
  const statusWriteInFlight = useRef(false);
  useEffect(() => {
    if (!state?.caseRec || !statusInfo || statusWriteInFlight.current) return;
    if (state.caseRec.morbidit_morbiditystatus === statusInfo.status) return;
    const status = statusInfo.status;
    statusWriteInFlight.current = true;
    Morbidit_morbiditycasesService.update(caseId, { morbidit_morbiditystatus: status } as never)
      .then(() => setState((s) => (s && s.caseRec ? { ...s, caseRec: { ...s.caseRec, morbidit_morbiditystatus: status } as typeof s.caseRec } : s)))
      .catch((e) => console.warn('[M&M] Could not update Morbidity Status', e))
      .finally(() => {
        statusWriteInFlight.current = false;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, statusInfo?.status, caseId]);

  // Overdue cases lock Case Scenario → CAPA until a Delay Reason is entered.
  const overdue = !!statusInfo?.overdue;
  const isLocked = (tab: TabId) => overdue && OVERDUE_LOCKED_TABS.includes(tab);
  useEffect(() => {
    if (overdue && OVERDUE_LOCKED_TABS.includes(activeTab)) setActiveTab('overview');
  }, [overdue, activeTab]);

  async function saveDelayReason(reason: string) {
    try {
      await Morbidit_morbiditycasesService.update(caseId, { morbidit_delayreason: reason, morbidit_morbiditystatus: STATUS_VALUE.open } as never);
      setState((s) =>
        s && s.caseRec ? { ...s, caseRec: { ...s.caseRec, morbidit_delayreason: reason, morbidit_morbiditystatus: STATUS_VALUE.open } as typeof s.caseRec } : s
      );
      toast('Delay reason saved', 'All tabs are unlocked. The case is Open again.', 'success');
    } catch (e) {
      toast('Save failed', e instanceof Error ? e.message : String(e), 'alert');
    }
  }

  // Fetched at export/send time so the report has the latest SharePoint links from the sync flow.
  async function loadReportAttachments(): Promise<{ attachments: CaseAttachment[]; attachmentsFailed: boolean }> {
    const scenarioId = state?.scenario?.morbidit_casescenarioid;
    if (!scenarioId) return { attachments: [], attachmentsFailed: false };
    try {
      return { attachments: await loadAttachments(scenarioId), attachmentsFailed: false };
    } catch {
      return { attachments: [], attachmentsFailed: true };
    }
  }

  async function handleSend() {
    setConfirmSend(false);
    if (!state || sending) return;
    setSending(true);
    try {
      const [{ attachments }, recipients] = await Promise.all([
        loadReportAttachments(),
        getUserEmails(state.meetingUsers.map((u) => u._morbidit_user_value).filter((v): v is string => !!v)),
      ]);
      const { doc, filename } = buildCaseReport(state, attachments);
      await queueReport({ caseId, caseName: state.caseRec?.morbidit_name || 'Case', doc, filename, recipients });
      toast(
        'Report sent',
        recipients.length
          ? `It will be emailed to ${recipients.length} attendee${recipients.length > 1 ? 's' : ''} and posted to the Teams channel shortly.`
          : 'No attendee emails found — it will be posted to the Teams channel only.',
        'success'
      );
    } catch (e) {
      toast('Send failed', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setSending(false);
    }
  }

  async function handleExport() {
    if (!state || exporting) return;
    setExporting(true);
    try {
      const { attachments, attachmentsFailed } = await loadReportAttachments();
      exportCaseReport(state, attachments);
      if (attachmentsFailed) toast('Report exported without attachments', 'The attachment list could not be loaded.', 'alert');
      else toast('Report exported', '', 'success');
    } catch (e) {
      toast('Export failed', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <div className="wrap">
        <div className="loading-full">
          <div className="spinner" />
          <div>Loading case…</div>
        </div>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="wrap">
        <div className="empty">
          <div className="empty-title">Case not found</div>
          <button className="btn btn-outline" onClick={onBack}>
            Back
          </button>
        </div>
      </div>
    );
  }

  const c = state.caseRec;
  const p = state.patient;
  const meta = [p?.sickleav_patientname, p?.ipd_patientcode ? `MRN ${p.ipd_patientcode}` : '', p?.ipd_mainspecialty, p?.ipd_bu ? `BU ${p.ipd_bu}` : '', p?.ipd_accommodationstartdate ? `Accommodation Start Date ${fmtDate(p.ipd_accommodationstartdate)}` : '']
    .filter(Boolean)
    .join(' · ');
  const trig = (c?.morbidit_morbiditytrigger || []).map((v) => TRIGGER_LABEL[parseInt(String(v), 10)]).filter(Boolean).join(' · ');

  return (
    <div className="wrap">
      <div className="case-head">
        <button className="ch-back" onClick={() => leaveTab(onBack)}>
          <Icon name="arrowLeft" />{' '}
          Case Registry
        </button>
        <div className="ch-row">
          <span className="ch-id">{c?.morbidit_name || '—'}</span>
          <div className="ch-actions">
            <button className="btn btn-outline btn-sm ch-export-btn" onClick={() => setConfirmSend(true)} disabled={sending}>
              <Icon name={sending ? 'spinner' : 'send'} spin={sending} /> {sending ? 'Sending…' : 'Send Report'}
            </button>
            <button className="btn btn-outline btn-sm ch-export-btn" onClick={handleExport} disabled={exporting}>
              <Icon name={exporting ? 'spinner' : 'pdf'} spin={exporting} /> {exporting ? 'Generating…' : 'Export Report'}
            </button>
          </div>
        </div>
        <div className="ch-meta">{meta || '—'}</div>
        <div className="ch-trigger">{trig}</div>
      </div>
      <ConfirmModal
        open={confirmSend}
        title="Send report"
        message={`Email the case report PDF to ${state.meetingUsers.length} invited attendee${state.meetingUsers.length === 1 ? '' : 's'} and post it to the ${p?.ipd_bu || 'hospital'} M&M Teams channel?`}
        confirmLabel="Send"
        onConfirm={handleSend}
        onCancel={() => setConfirmSend(false)}
      />

      <div className="tabs">
        {TABS.map((t) => {
          const locked = isLocked(t.id);
          const complete = !locked && t.id !== 'overview' && isComplete(t.id);
          return (
            <button
              key={t.id}
              className={'tab' + (t.id === activeTab ? ' active' : '') + (locked ? ' locked' : '')}
              onClick={() => (locked || t.id === activeTab ? undefined : leaveTab(() => setActiveTab(t.id)))}
              title={locked ? 'Locked: enter the delay reason to continue' : undefined}
            >
              {locked ? (
                <Icon name="lock" />
              ) : null}
              {t.label}
              {complete ? (
                <span className="tab-check" title="Section complete and saved">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <DelayReasonModal open={overdue} onLeave={onBack} onSave={saveDelayReason} />
      <UnsavedChangesModal
        open={!!pendingLeave}
        tabLabel={TABS.find((t) => t.id === activeTab)?.label || 'this tab'}
        saving={leaveSaving}
        onSave={saveAndLeave}
        onDiscard={discardAndLeave}
        onStay={() => setPendingLeave(null)}
      />

      {activeTab === 'overview' && (
        <OverviewPanel state={state} status={statusInfo?.status ?? null} lastUpdated={lastUpdated} refreshing={refreshing} onRefresh={() => refresh(true)} />
      )}
      {activeTab === 'meeting' && (
        <MeetingPanel
          guard={leaveGuard}
          caseId={caseId}
          attendee={state.attendee}
          specialtyLinks={state.meetingSpecialties}
          peers={state.peers}
          departmentLinks={state.meetingDepartments}
          userLinks={state.meetingUsers}
          onSaved={(a, meetingSpecialties, meetingDepartments, meetingUsers) =>
            setState((s) => (s ? { ...s, attendee: a, meetingSpecialties, meetingDepartments, meetingUsers } : s))
          }
        />
      )}
      {activeTab === 'scenario' && (
        <ScenarioPanel guard={leaveGuard} caseId={caseId} scenario={state.scenario} patient={state.patient} onSaved={(sc) => setState((s) => (s ? { ...s, scenario: sc } : s))} />
      )}
      {activeTab === 'peer' && (
        <PeerPanel
          guard={leaveGuard}
          caseId={caseId}
          peers={state.peers}
          meetingSpecialties={state.meetingSpecialties}
          onSaved={(peer) =>
            setState((s) =>
              s
                ? {
                    ...s,
                    peers: s.peers.some((p) => p.morbidit_peerreviewid === peer.morbidit_peerreviewid)
                      ? s.peers.map((p) => (p.morbidit_peerreviewid === peer.morbidit_peerreviewid ? peer : p))
                      : [...s.peers, peer],
                  }
                : s
            )
          }
        />
      )}
      {activeTab === 'appraisal' && <AppraisalPanel guard={leaveGuard} state={state} setState={setState} />}
      {activeTab === 'mai' && (
        <MaiTab caseId={caseId} mai={state.mai} pitfalls={state.pitfalls} onSaved={(mai, pitfalls) => setState((s) => (s ? { ...s, mai, pitfalls } : s))} />
      )}
      {activeTab === 'capa' && <CapaPanel guard={leaveGuard} state={state} setState={setState} />}
    </div>
  );
}

// ============================ OVERVIEW ============================
function OverviewPanel({
  state,
  status,
  lastUpdated,
  refreshing,
  onRefresh,
}: {
  state: CaseState;
  status: number | null;
  lastUpdated: Date | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const p = state.patient;
  const sev = state.mai?.morbidit_severityofmorbiditys != null ? SEVERITY_META.find((m) => m[0] === state.mai!.morbidit_severityofmorbiditys)?.[2] : null;
  const soi = state.mai?.morbidit_totalsoiscore;
  const meetingTxt = state.attendee?.morbidit_schedulemeeting ? fmtDateTime(state.attendee.morbidit_schedulemeeting) : 'Pending';
  const peerNames = state.peers.map((p) => p.firstReviewerName).filter(Boolean).join('; ');
  const statusTxt = status != null ? MORBIDITY_STATUS[status as keyof typeof MORBIDITY_STATUS] : null;
  const delayReason = state.caseRec?.morbidit_delayreason;
  // CAPA Closure % = Closed CAPA actions / all CAPA actions on the case.
  const capaTotal = state.capaActions.length;
  const capaClosed = state.capaActions.filter((a) => a.morbidit_capaactionstatus === CAPA_ACTION_CLOSED).length;
  const capaClosureTxt = capaTotal ? `${Math.round((capaClosed / capaTotal) * 100)}% (${capaClosed}/${capaTotal} closed)` : 'No CAPA actions';
  function card(icon: IconName, label: string, val: string | number, dim?: boolean) {
    return (
      <div className="ov-card">
        <div className="ov-lbl">
          <Icon name={icon} className="icon-inline" />
          {label}
        </div>
        <div className={'ov-val' + (dim ? ' dim' : '')}>{val}</div>
      </div>
    );
  }
  return (
    <div className="panel active">
      <div className="ov-live">
        <span className="ov-live-dot" />
        Live{lastUpdated ? ` · updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}
        <button className="btn btn-outline btn-sm" onClick={onRefresh} disabled={refreshing} title="Refresh now">
          <Icon name="refresh" spin={refreshing} /> {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      <div className="ov-grid">
        {card('listCheck', 'Morbidity Status', statusTxt || 'Not set', !statusTxt)}
        {card('doctor', 'Treating Physician', p?.ipd_doctorname || '—', !p?.ipd_doctorname)}
        {card('eye', 'Peer Reviewer', peerNames || (state.peers.length ? 'Assigned' : 'Not yet assigned'), !peerNames)}
        {card('calendarCheck', 'Meeting Scheduled', meetingTxt, !state.attendee?.morbidit_schedulemeeting)}
        {card('alertTriangle', 'Severity', sev || 'Pending classification', !sev)}
        {card('chart', 'SOI Score', soi != null ? soi : 'Pending', soi == null)}
        {card('checkCircle', 'CAPA Closure Percentage', capaClosureTxt, !capaTotal)}
        {card('clock', 'Case Submitted', state.caseRec?.createdon ? fmtDateTime(state.caseRec.createdon) : '—', false)}
      </div>
      {delayReason ? (
        <div className="ov-card" style={{ marginTop: 12 }}>
          <div className="ov-lbl">
            <Icon name="alertTriangle" className="icon-inline" />
            Delay Reason
          </div>
          <div className="ov-val" style={{ whiteSpace: 'pre-wrap', fontWeight: 500 }}>
            {delayReason}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ============================ MEETING ============================
function MeetingPanel({
  guard,
  caseId,
  attendee,
  specialtyLinks,
  departmentLinks,
  userLinks,
  peers,
  onSaved,
}: {
  guard: LeaveGuard;
  caseId: string;
  attendee: Morbidit_morbidityattendees | null;
  specialtyLinks: Morbidit_morbidityattendee_specialtieses[];
  /** Peer reviews on the case: a specialty that already has one can't be unselected. */
  peers: PeerReview[];
  departmentLinks: Morbidit_morbidityattendee_departments[];
  userLinks: Morbidit_morbidityattendee_userses[];
  onSaved: (
    a: Morbidit_morbidityattendees,
    specialties: Morbidit_morbidityattendee_specialtieses[],
    departments: Morbidit_morbidityattendee_departments[],
    users: Morbidit_morbidityattendee_userses[]
  ) => void;
}) {
  const { toast } = useToast();
  const [specialtyNames, setSpecialtyNames] = useState<Record<string, string>>({});
  const [departmentNames, setDepartmentNames] = useState<Record<string, string>>({});
  const [specialtyIds, setSpecialtyIds] = useState<string[]>([]);
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [specialtyOptions, setSpecialtyOptions] = useState<string[]>([]);
  const [departmentOptions, setDepartmentOptions] = useState<string[]>([]);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [userNames, setUserNames] = useState<Record<string, string>>({});
  const [attended, setAttended] = useState<Record<string, boolean>>({});

  useEffect(() => {
    loadSpecialties()
      .then((rows) => {
        setSpecialtyOptions(rows.map((r) => r.id));
        setSpecialtyNames((cur) => ({ ...cur, ...Object.fromEntries(rows.map((r) => [r.id, r.name])) }));
      })
      .catch((e) => toast('Could not load specialties', e instanceof Error ? e.message : String(e), 'alert'));
    loadDepartments()
      .then((rows) => {
        setDepartmentOptions(rows.map((r) => r.id));
        setDepartmentNames((cur) => ({ ...cur, ...Object.fromEntries(rows.map((r) => [r.id, r.name])) }));
      })
      .catch((e) => toast('Could not load departments', e instanceof Error ? e.message : String(e), 'alert'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setSpecialtyIds(specialtyLinks.map((r) => r._morbidit_specialties_value).filter((v): v is string => !!v));
    setDepartmentIds(departmentLinks.map((r) => r._morbidit_department_value).filter((v): v is string => !!v));
    // Names from the linking rows cover selections whose source record is now inactive (not in the option lists).
    setSpecialtyNames((cur) => ({
      ...Object.fromEntries(specialtyLinks.filter((r) => r._morbidit_specialties_value).map((r) => [r._morbidit_specialties_value!, r.morbidit_specialtiesname || ''])),
      ...cur,
    }));
    setDepartmentNames((cur) => ({
      ...Object.fromEntries(departmentLinks.filter((r) => r._morbidit_department_value).map((r) => [r._morbidit_department_value!, r.morbidit_departmentname || ''])),
      ...cur,
    }));
  }, [specialtyLinks, departmentLinks]);

  useEffect(() => {
    setUserIds(userLinks.map((r) => r._morbidit_user_value).filter((v): v is string => !!v));
    setUserNames((cur) => ({
      ...cur,
      ...Object.fromEntries(userLinks.filter((r) => r._morbidit_user_value && r.morbidit_username).map((r) => [r._morbidit_user_value!, r.morbidit_username!])),
    }));
    setAttended(Object.fromEntries(userLinks.filter((r) => r._morbidit_user_value).map((r) => [r._morbidit_user_value!, !!r.morbidit_attended])));
  }, [userLinks]);

  // Attendance can only be ticked for users already saved as invitees.
  const savedUserLinks = userLinks.filter((r) => r._morbidit_user_value && userIds.includes(r._morbidit_user_value));
  const pendingUserIds = userIds.filter((uid) => !userLinks.some((r) => r._morbidit_user_value === uid));
  const attendedCount = savedUserLinks.filter((r) => attended[r._morbidit_user_value!]).length;
  const [note, setNote] = useState(attendee?.morbidit_schedullingnote || '');
  const [schedule, setSchedule] = useState(toLocalDateTimeInputValue(attendee?.morbidit_schedulemeeting));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);
  const marks = useRequiredMarks();
  useLeaveGuard(guard, dirty, save);

  useEffect(() => {
    setNote(attendee?.morbidit_schedullingnote || '');
    setSchedule(toLocalDateTimeInputValue(attendee?.morbidit_schedulemeeting));
    setDirty(false);
  }, [attendee]);

  function markDirty() {
    setDirty(true);
    setFeedback('');
    setError(false);
  }

  async function save(): Promise<boolean> {
    const missing: string[] = [];
    if (!schedule) missing.push('Schedule Meeting (Date & Time)');
    if (missing.length) {
      toast('Required fields missing', `Please complete: ${missing.join('; ')}.`, 'alert');
      marks.flag();
      return false;
    }
    const reviewedRemoved = specialtyLinks
      .map((r) => r._morbidit_specialties_value)
      .filter((sid): sid is string => !!sid && !specialtyIds.includes(sid) && peers.some((p) => p._morbidit_specialty_value === sid));
    if (reviewedRemoved.length) {
      const names = reviewedRemoved.map((sid) => specialtyNames[sid] || 'Specialty').join('; ');
      toast('Specialty has a peer review', `Can't remove ${names}: a peer review already exists for it.`, 'alert');
      setFeedback(`Can't remove specialties with a peer review: ${names}`);
      setError(true);
      return false;
    }
    setSaving(true);
    try {
      const data: Record<string, unknown> = {
        morbidit_schedullingnote: note.trim() || null,
        morbidit_schedulemeeting: schedule ? new Date(schedule).toISOString() : null,
      };
      let id = attendee?.morbidit_morbidityattendeeid;
      if (!id) {
        const res = await Morbidit_morbidityattendeesService.create({
          'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${caseId})`,
          statecode: 0,
          ...data,
        } as never);
        id = res.data?.morbidit_morbidityattendeeid;
      } else {
        await Morbidit_morbidityattendeesService.update(id, data as never);
      }
      const attendeeBind = `/morbidit_morbidityattendees(${id})`;

      // Sync linking rows: create rows for newly ticked items, delete rows for unticked ones.
      const keptSpecialties = specialtyLinks.filter((r) => r._morbidit_specialties_value && specialtyIds.includes(r._morbidit_specialties_value));
      const removedSpecialties = specialtyLinks.filter((r) => !keptSpecialties.includes(r));
      const addedSpecialtyIds = specialtyIds.filter((sid) => !specialtyLinks.some((r) => r._morbidit_specialties_value === sid));
      const keptDepartments = departmentLinks.filter((r) => r._morbidit_department_value && departmentIds.includes(r._morbidit_department_value));
      const removedDepartments = departmentLinks.filter((r) => !keptDepartments.includes(r));
      const addedDepartmentIds = departmentIds.filter((did) => !departmentLinks.some((r) => r._morbidit_department_value === did));
      const keptUsers = userLinks.filter((r) => r._morbidit_user_value && userIds.includes(r._morbidit_user_value));
      const removedUsers = userLinks.filter((r) => !keptUsers.includes(r));
      const addedUserIds = userIds.filter((uid) => !userLinks.some((r) => r._morbidit_user_value === uid));
      const attendanceChanged = keptUsers.filter((r) => !!r.morbidit_attended !== !!attended[r._morbidit_user_value!]);

      const [newSpecialties, newDepartments, newUsers] = await Promise.all([
        Promise.all(
          addedSpecialtyIds.map(async (sid) => {
            const res = await Morbidit_morbidityattendee_specialtiesesService.create({
              morbidit_name: specialtyNames[sid] || 'Specialty',
              'morbidit_MorbidityAttendee@odata.bind': attendeeBind,
              'morbidit_Specialties@odata.bind': `/crd04_specialtieses(${sid})`,
              statecode: 0,
            } as never);
            return {
              ...(res.data || {}),
              _morbidit_specialties_value: sid,
              morbidit_specialtiesname: specialtyNames[sid],
              _morbidit_morbidityattendee_value: id,
            } as Morbidit_morbidityattendee_specialtieses;
          })
        ),
        Promise.all(
          addedDepartmentIds.map(async (did) => {
            const res = await Morbidit_morbidityattendee_departmentsService.create({
              morbidit_name: departmentNames[did] || 'Department',
              'morbidit_MorbidityAttendee@odata.bind': attendeeBind,
              'morbidit_Department@odata.bind': `/cr603_chklst_departmentses(${did})`,
              statecode: 0,
            } as never);
            return {
              ...(res.data || {}),
              _morbidit_department_value: did,
              morbidit_departmentname: departmentNames[did],
              _morbidit_morbidityattendee_value: id,
            } as Morbidit_morbidityattendee_departments;
          })
        ),
        Promise.all(
          addedUserIds.map(async (uid) => {
            const res = await Morbidit_morbidityattendee_usersesService.create({
              morbidit_name: userNames[uid] || 'User',
              'morbidit_MorbidityAttendee@odata.bind': attendeeBind,
              'morbidit_User@odata.bind': `/systemusers(${uid})`,
              statecode: 0,
            } as never);
            return {
              ...(res.data || {}),
              _morbidit_user_value: uid,
              morbidit_username: userNames[uid],
              _morbidit_morbidityattendee_value: id,
            } as Morbidit_morbidityattendee_userses;
          })
        ),
        Promise.all(removedSpecialties.map((r) => Morbidit_morbidityattendee_specialtiesesService.delete(r.morbidit_morbidityattendee_specialtiesid))),
        Promise.all(removedDepartments.map((r) => Morbidit_morbidityattendee_departmentsService.delete(r.morbidit_morbidityattendee_departmentid))),
        Promise.all(removedUsers.map((r) => Morbidit_morbidityattendee_usersesService.delete(r.morbidit_morbidityattendee_usersid))),
        Promise.all(
          attendanceChanged.map((r) =>
            Morbidit_morbidityattendee_usersesService.update(r.morbidit_morbidityattendee_usersid, { morbidit_attended: !!attended[r._morbidit_user_value!] } as never)
          )
        ),
      ]);
      const savedUsers = keptUsers.map((r) => ({ ...r, morbidit_attended: !!attended[r._morbidit_user_value!] }));

      const merged = { ...(attendee || {}), ...data, morbidit_morbidityattendeeid: id } as Morbidit_morbidityattendees;
      onSaved(merged, [...keptSpecialties, ...newSpecialties], [...keptDepartments, ...newDepartments], [...savedUsers, ...newUsers]);
      setDirty(false);
      setFeedback('Saved');
      setError(false);
      toast('Saved', 'Changes saved successfully.', 'success');
      return true;
    } catch (e) {
      setError(true);
      setFeedback('Error: ' + (e instanceof Error ? e.message : String(e)));
      toast('Save failed', e instanceof Error ? e.message : String(e), 'alert');
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel active">
      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">
            <Icon name="calendar" />
            Meeting Scheduling
          </div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="field-lbl">Specialties</label>
            <MultiSelect
              placeholder="Select specialties…"
              options={specialtyOptions}
              labels={specialtyNames}
              selected={specialtyIds}
              onChange={(v) => {
                setSpecialtyIds(v);
                markDirty();
              }}
              searchable
            />
            {specialtyIds.length ? (
              <div className="meet-chips">
                {specialtyIds.map((sid) => (
                  <span className="meet-chip" key={sid}>
                    {specialtyNames[sid] || '…'}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <div className="field">
            <label className="field-lbl">Departments</label>
            <MultiSelect
              placeholder="Select departments…"
              options={departmentOptions}
              labels={departmentNames}
              selected={departmentIds}
              onChange={(v) => {
                setDepartmentIds(v);
                markDirty();
              }}
              searchable
            />
            {departmentIds.length ? (
              <div className="meet-chips">
                {departmentIds.map((did) => (
                  <span className="meet-chip meet-chip-dept" key={did}>
                    {departmentNames[did] || '…'}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <div className="field full">
            <label className="field-lbl">Attendees (Users)</label>
            <MultiUserPicker
              selected={userIds}
              names={userNames}
              chipIds={pendingUserIds}
              onChange={(ids, names) => {
                setUserIds(ids);
                setUserNames(names);
                markDirty();
              }}
            />
            {pendingUserIds.length && savedUserLinks.length ? <div className="section-sub" style={{ margin: '6px 0 0' }}>Save to add the new users to the attendance list.</div> : null}
            {savedUserLinks.length ? (
              <div className="attend-list">
                <div className="attend-head">
                  <span>Attendance</span>
                  <span className="attend-count">
                    {attendedCount} of {savedUserLinks.length} attended
                  </span>
                </div>
                <div className="attend-grid">
                  {savedUserLinks.map((r) => {
                    const uid = r._morbidit_user_value!;
                    return (
                      <label className={'attend-item' + (attended[uid] ? ' on' : '')} key={uid}>
                        <input
                          type="checkbox"
                          checked={!!attended[uid]}
                          onChange={(e) => {
                            setAttended((cur) => ({ ...cur, [uid]: e.target.checked }));
                            markDirty();
                          }}
                        />
                        <span className="attend-name">{userNames[uid] || r.morbidit_username || '…'}</span>
                        <span className="attend-state">{attended[uid] ? 'Attended' : 'Not attended'}</span>
                        <button
                          type="button"
                          className="meet-chip-x"
                          title="Remove from invitees"
                          onClick={(e) => {
                            e.preventDefault();
                            setUserIds((cur) => cur.filter((x) => x !== uid));
                            markDirty();
                          }}
                        >
                          ×
                        </button>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
        <div style={{ borderTop: '1px solid var(--ds-color-border)', marginTop: 6, paddingTop: 14 }}>
          <div className={'field' + marks.invalid(!schedule)} style={{ maxWidth: 340 }}>
            <label className="field-lbl">
              Schedule Meeting (Date &amp; Time) <span className="nr-required">*</span>
            </label>
            <input
              className="field-input"
              type="datetime-local"
              min={minDeadlineDate() + 'T00:00'}
              value={schedule}
              onChange={(e) => {
                setSchedule(e.target.value);
                markDirty();
              }}
            />
          </div>
          <div className="form-grid">
            <div className="field full">
              <label className="field-lbl">Scheduling Note</label>
              <textarea
                className="field-input"
                rows={2}
                maxLength={2000}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  markDirty();
                }}
              />
            </div>
          </div>
        </div>
        <SaveBar dirty={dirty} saving={saving} feedback={feedback} error={error} onSave={save} />
      </div>
    </div>
  );
}

// ============================ SCENARIO ============================
// Matches the 5000-character limit of the three Case Scenario memo columns in Dataverse.
const SCENARIO_MAX = 5000;

function CharCount({ value, max }: { value: string; max: number }) {
  return (
    <div className={'char-count' + (value.length >= max ? ' full' : '')}>
      {value.length.toLocaleString()} / {max.toLocaleString()}
    </div>
  );
}

function ScenarioPanel({ guard, caseId, scenario, patient, onSaved }: { guard: LeaveGuard; caseId: string; scenario: Morbidit_casescenarios | null; patient: CaseState['patient']; onSaved: (s: Morbidit_casescenarios) => void }) {
  const { toast } = useToast();
  const [timeline, setTimeline] = useState(scenario?.morbidit_admissiontimelinechronological || '');
  const [decisions, setDecisions] = useState(scenario?.morbidit_clinicaldecisionpoints || '');
  const [narrative, setNarrative] = useState(scenario?.morbidit_summarynarrative || '');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);
  const marks = useRequiredMarks();
  useLeaveGuard(guard, dirty, save);

  useEffect(() => {
    setTimeline(scenario?.morbidit_admissiontimelinechronological || '');
    setDecisions(scenario?.morbidit_clinicaldecisionpoints || '');
    setNarrative(scenario?.morbidit_summarynarrative || '');
    setDirty(false);
  }, [scenario]);

  async function save(): Promise<boolean> {
    const missing: string[] = [];
    if (!timeline.trim()) missing.push('Admission Timeline (Chronological)');
    if (missing.length) {
      toast('Required fields missing', `Please complete: ${missing.join('; ')}.`, 'alert');
      marks.flag();
      return false;
    }
    setSaving(true);
    try {
      const data = {
        morbidit_admissiontimelinechronological: timeline.trim(),
        morbidit_clinicaldecisionpoints: decisions.trim() || null,
        morbidit_summarynarrative: narrative.trim() || null,
      };
      let id = scenario?.morbidit_casescenarioid;
      // createdon of the scenario marks when the case moved to Ongoing; keep it locally for new records.
      let createdon = scenario?.createdon;
      if (!id) {
        const res = await Morbidit_casescenariosService.create({ 'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${caseId})`, statecode: 0, ...data } as never);
        id = res.data?.morbidit_casescenarioid;
        createdon = res.data?.createdon || new Date().toISOString();
      } else {
        await Morbidit_casescenariosService.update(id, data as never);
      }
      onSaved({ ...(scenario || {}), ...data, morbidit_casescenarioid: id, createdon } as Morbidit_casescenarios);
      setDirty(false);
      setFeedback('Saved');
      setError(false);
      toast('Saved', 'Changes saved successfully.', 'success');
      return true;
    } catch (e) {
      setError(true);
      setFeedback('Error: ' + (e instanceof Error ? e.message : String(e)));
      toast('Save failed', e instanceof Error ? e.message : String(e), 'alert');
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel active">
      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">
            <Icon name="fileMedical" />
            Case Scenario
          </div>
        </div>
        <div className={'field full' + marks.invalid(!timeline.trim())}>
          <label className="field-lbl">
            Admission Timeline (Chronological) <span className="nr-required">*</span>
          </label>
          <textarea
            className="field-input"
            rows={4}
            maxLength={SCENARIO_MAX}
            value={timeline}
            onChange={(e) => {
              setTimeline(e.target.value);
              setDirty(true);
            }}
          />
          <CharCount value={timeline} max={SCENARIO_MAX} />
        </div>
        <div className="field full">
          <label className="field-lbl">Clinical Decision Points</label>
          <textarea
            className="field-input"
            rows={4}
            maxLength={SCENARIO_MAX}
            value={decisions}
            onChange={(e) => {
              setDecisions(e.target.value);
              setDirty(true);
            }}
          />
          <CharCount value={decisions} max={SCENARIO_MAX} />
        </div>
        <div className="field full">
          <label className="field-lbl">Summary Narrative</label>
          <textarea
            className="field-input"
            rows={4}
            maxLength={SCENARIO_MAX}
            value={narrative}
            onChange={(e) => {
              setNarrative(e.target.value);
              setDirty(true);
            }}
          />
          <CharCount value={narrative} max={SCENARIO_MAX} />
        </div>
        <SaveBar dirty={dirty} saving={saving} feedback={feedback} error={error} onSave={save} />
      </div>
      <ScenarioAttachments caseId={caseId} scenarioId={scenario?.morbidit_casescenarioid} patient={patient} />
    </div>
  );
}

// ============================ PEER REVIEW ============================
/** Key for a peer review with no specialty (saved before reviews were per specialty). */
const LEGACY_KEY_PREFIX = 'legacy:';

/**
 * One peer review per specialty selected in Meeting Scheduling: pick a specialty, then fill in its
 * First Peer Review (and Second, when requested). Reviews saved before the Specialty lookup existed
 * are listed separately so they stay editable.
 */
function PeerPanel({
  guard,
  caseId,
  peers,
  meetingSpecialties,
  onSaved,
}: {
  guard: LeaveGuard;
  caseId: string;
  peers: PeerReview[];
  meetingSpecialties: Morbidit_morbidityattendee_specialtieses[];
  onSaved: (p: PeerReview) => void;
}) {
  const specialties = useMemo(() => {
    const seen = new Set<string>();
    return meetingSpecialties.flatMap((r) => {
      const id = r._morbidit_specialties_value;
      if (!id || seen.has(id)) return [];
      seen.add(id);
      return [{ id, name: r.morbidit_specialtiesname || r.morbidit_name || 'Specialty' }];
    });
  }, [meetingSpecialties]);
  const legacy = peers.filter((p) => !p._morbidit_specialty_value);
  const options: { key: string; label: string; specialtyId: string | null; peer: PeerReview | null }[] = [
    ...specialties.map((sp) => ({ key: sp.id, label: sp.name, specialtyId: sp.id, peer: peers.find((p) => p._morbidit_specialty_value === sp.id) || null })),
    ...legacy.map((p, i) => ({
      key: LEGACY_KEY_PREFIX + p.morbidit_peerreviewid,
      label: legacy.length > 1 ? `Earlier review ${i + 1} (no specialty)` : 'Earlier review (no specialty)',
      specialtyId: null,
      peer: p,
    })),
  ];
  const reviewedCount = specialties.filter((sp) => peers.some((p) => p._morbidit_specialty_value === sp.id && isPeerReviewComplete(p))).length;

  const [selectedKey, setSelectedKey] = useState(options[0]?.key || '');
  const [formDirty, setFormDirty] = useState(false);
  /** Specialty the user clicked while the current form had unsaved changes (awaiting confirmation). */
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const selected = options.find((o) => o.key === selectedKey) || options[0];

  function switchTo(key: string) {
    setFormDirty(false);
    setPendingKey(null);
    setSelectedKey(key);
  }

  function choose(key: string) {
    if (key === selected?.key) return;
    if (formDirty) setPendingKey(key);
    else switchTo(key);
  }

  if (!selected) {
    return (
      <div className="panel active">
        <div className="bento">
          <div className="empty">
            <div className="empty-title">No specialties selected</div>
            <div className="empty-sub">Select the specialties in the Meeting Scheduling tab first. Each selected specialty gets its own peer review here.</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel active">
      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">Specialty</div>
          {specialties.length ? (
            <span className="peer-progress">
              {reviewedCount} of {specialties.length} reviewed
            </span>
          ) : null}
        </div>
        <div className="peer-specialty-tabs">
          {options.map((o) => {
            const status = !o.peer ? null : isPeerReviewComplete(o.peer) ? 'complete' : 'draft';
            return (
              <button key={o.key} type="button" className={'ftab' + (o.key === selected.key ? ' active' : '')} onClick={() => choose(o.key)}>
                {o.label}
                {status === 'complete' ? <span className="badge b-green">Complete</span> : status === 'draft' ? <span className="badge b-amber">In progress</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      <PeerReviewForm
        key={selected.key}
        guard={guard}
        caseId={caseId}
        specialtyId={selected.specialtyId}
        specialtyName={selected.specialtyId ? selected.label : ''}
        peer={selected.peer}
        onDirtyChange={setFormDirty}
        onSaved={onSaved}
      />
      <ConfirmModal
        open={pendingKey != null}
        title="Unsaved changes"
        message={`You have unsaved changes on the ${selected.specialtyId ? selected.label : 'current'} peer review. If you switch to ${
          options.find((o) => o.key === pendingKey)?.label || 'another specialty'
        }, these changes will be lost.`}
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onCancel={() => setPendingKey(null)}
        onConfirm={() => pendingKey && switchTo(pendingKey)}
      />
    </div>
  );
}

function PeerReviewForm({
  guard,
  caseId,
  specialtyId,
  specialtyName,
  peer,
  onDirtyChange,
  onSaved,
}: {
  guard: LeaveGuard;
  caseId: string;
  /** Specialty this review belongs to; null for an earlier review saved without one. */
  specialtyId: string | null;
  specialtyName: string;
  peer: PeerReview | null;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (p: PeerReview) => void;
}) {
  const peerReviewerName = peer?.firstReviewerName || '';
  const secondPeerReviewerName = peer?.secondReviewerName || '';
  const { toast } = useToast();
  const [firstCat, setFirstCat] = useState(String(peer?.morbidit_doctorcategory ?? 415920000));
  const [firstText, setFirstText] = useState(peer?.morbidit_firstpeerreviewertext || '');
  const [firstId, setFirstId] = useState(peer?._morbidit_firstpeerreviewer_value || '');
  const [firstName, setFirstName] = useState(peerReviewerName || '');
  const [cm, setCm] = useState(peer?.morbidit_clinicalmanagementassesment || '');
  const [soc, setSoc] = useState(peer?.morbidit_standardofcareassessment || '');
  const [pit, setPit] = useState(peer?.morbidit_identifiedclinicalpitfalls || '');
  const [preventable, setPreventable] = useState<boolean | null | undefined>(peer?.morbidit_wastheoutcomejudgedtobepreventable);
  const [gap, setGap] = useState<boolean | null | undefined>(peer?.morbidit_isthereagapbetweenproceduresandpractice);
  const [rrs, setRrs] = useState(peer?.morbidit_riskreductionstrategies || '');
  const [co, setCo] = useState(peer?.morbidit_causalityopinion != null ? String(peer.morbidit_causalityopinion) : '');
  const [oo, setOo] = useState(peer?.morbidit_overallopinion != null ? String(peer.morbidit_overallopinion) : '');

  const [second, setSecond] = useState<boolean | null | undefined>(peer?.morbidit_requestsecondpeerreview ?? false);
  const [secondCat, setSecondCat] = useState(String(peer?.morbidit_seconddoctorcategory ?? 415920000));
  const [secondText, setSecondText] = useState(peer?.morbidit_secondpeerreviewertext || '');
  const [secondId, setSecondId] = useState(peer?._morbidit_secondpeerreviewer_value || '');
  const [secondName, setSecondName] = useState(secondPeerReviewerName || '');
  const [cm2, setCm2] = useState(peer?.morbidit_secondclinicalmanagementassessment || '');
  const [soc2, setSoc2] = useState(peer?.morbidit_secondstandardofcareassessment || '');
  const [pit2, setPit2] = useState(peer?.morbidit_secondidentifiedclinicalpitfalls || '');
  const [preventable2, setPreventable2] = useState<boolean | null | undefined>(peer?.morbidit_secondwastheoutcomejudgedtobepreventable);
  const [gap2, setGap2] = useState<boolean | null | undefined>(peer?.morbidit_secondthereagapbetweenprocedureandpractice);
  const [rrs2, setRrs2] = useState(peer?.morbidit_secondriskreductionstrategies || '');
  const [co2, setCo2] = useState(peer?.morbidit_secondcausalityopinion != null ? String(peer.morbidit_secondcausalityopinion) : '');
  const [oo2, setOo2] = useState(peer?.morbidit_secondoverallopinion != null ? String(peer.morbidit_secondoverallopinion) : '');

  const [dirty, setDirtyState] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);
  const marks = useRequiredMarks();
  useLeaveGuard(guard, dirty, save);

  function setDirty(v: boolean) {
    setDirtyState(v);
    onDirtyChange(v);
  }

  function d<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setDirty(true);
      setFeedback('');
      setError(false);
    };
  }

  async function save(): Promise<boolean> {
    const missing: string[] = [];
    if (firstCat === '415920001') {
      if (!firstText.trim()) missing.push('First Peer Reviewer');
    } else if (!firstId) missing.push('Select Peer Reviewer');
    if (!cm.trim()) missing.push('Clinical Management Assessment');
    if (!pit.trim()) missing.push('Identified Clinical Pitfalls');
    if (preventable == null) missing.push('Was the outcome judged to be preventable?');
    if (gap == null) missing.push('Is there a gap between procedures and practice?');
    if (co === '') missing.push('Causality Opinion');
    if (oo === '') missing.push('Overall Opinion');
    if (second === true) {
      if (secondCat === '415920001') {
        if (!secondText.trim()) missing.push('Second Peer Reviewer');
      } else if (!secondId) missing.push('Second Peer Reviewer');
      if (!cm2.trim()) missing.push('Second Clinical Management Assessment');
      if (!pit2.trim()) missing.push('Second Identified Clinical Pitfalls');
      if (preventable2 == null) missing.push('Second: Was the outcome judged to be preventable?');
      if (gap2 == null) missing.push('Second: Is there a gap between procedures and practice?');
      if (co2 === '') missing.push('Second Causality Opinion');
      if (oo2 === '') missing.push('Second Overall Opinion');
    }
    if (missing.length) {
      toast('Required fields missing', `Please complete: ${missing.join('; ')}.`, 'alert');
      marks.flag();
      return false;
    }

    setSaving(true);
    try {
      const data: Record<string, unknown> = {
        morbidit_doctorcategory: parseInt(firstCat, 10),
        morbidit_firstpeerreviewertext: firstCat === '415920001' ? firstText.trim() : null,
        morbidit_clinicalmanagementassesment: cm.trim(),
        morbidit_standardofcareassessment: soc.trim(),
        morbidit_identifiedclinicalpitfalls: pit.trim(),
        morbidit_wastheoutcomejudgedtobepreventable: preventable,
        morbidit_isthereagapbetweenproceduresandpractice: gap,
        morbidit_riskreductionstrategies: rrs.trim(),
        morbidit_causalityopinion: co !== '' ? parseInt(co, 10) : null,
        morbidit_overallopinion: oo !== '' ? parseInt(oo, 10) : null,
        morbidit_requestsecondpeerreview: second ?? false,
      };
      data['morbidit_FirstPeerReviewer@odata.bind'] = firstCat === '415920000' && firstId ? `/systemusers(${firstId})` : null;
      if (second === true) {
        Object.assign(data, {
          morbidit_seconddoctorcategory: parseInt(secondCat, 10),
          morbidit_secondpeerreviewertext: secondCat === '415920001' ? secondText.trim() : null,
          morbidit_secondclinicalmanagementassessment: cm2.trim(),
          morbidit_secondstandardofcareassessment: soc2.trim(),
          morbidit_secondidentifiedclinicalpitfalls: pit2.trim(),
          morbidit_secondwastheoutcomejudgedtobepreventable: preventable2,
          morbidit_secondthereagapbetweenprocedureandpractice: gap2,
          morbidit_secondriskreductionstrategies: rrs2.trim(),
          morbidit_secondcausalityopinion: co2 !== '' ? parseInt(co2, 10) : null,
          morbidit_secondoverallopinion: oo2 !== '' ? parseInt(oo2, 10) : null,
        });
        data['morbidit_SecondPeerReviewer@odata.bind'] = secondCat === '415920000' && secondId ? `/systemusers(${secondId})` : null;
      }

      let id = peer?.morbidit_peerreviewid;
      if (!id) {
        const res = await Morbidit_peerreviewsService.create({
          'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${caseId})`,
          ...(specialtyId ? { 'morbidit_Specialty@odata.bind': `/crd04_specialtieses(${specialtyId})` } : {}),
          statecode: 0,
          ...data,
        } as never);
        id = res.data?.morbidit_peerreviewid;
      } else {
        await Morbidit_peerreviewsService.update(id, data as never);
      }
      const merged = {
        ...(peer || {}),
        ...data,
        morbidit_peerreviewid: id,
        _morbidit_specialty_value: peer ? peer._morbidit_specialty_value : specialtyId || undefined,
        _morbidit_firstpeerreviewer_value: firstCat === '415920000' ? firstId : undefined,
        _morbidit_secondpeerreviewer_value: second === true && secondCat === '415920000' ? secondId : undefined,
        firstReviewerName: firstCat === '415920000' ? firstName : firstText,
        secondReviewerName: second === true && secondCat === '415920000' ? secondName : secondText,
        specialtyName: peer?.specialtyName || specialtyName,
      } as PeerReview;
      onSaved(merged);
      setDirty(false);
      setFeedback('Saved');
      setError(false);
      toast('Saved', 'Changes saved successfully.', 'success');
      return true;
    } catch (e) {
      setError(true);
      setFeedback('Error: ' + (e instanceof Error ? e.message : String(e)));
      toast('Save failed', e instanceof Error ? e.message : String(e), 'alert');
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel active">
      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">First Peer Review{specialtyName ? ` — ${specialtyName}` : ''}</div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="field-lbl">
              Doctor Category <span className="nr-required">*</span>
            </label>
            <Select value={firstCat} onChange={(v) => { d(setFirstCat)(v); }} options={DOCTOR_CATEGORY} />
          </div>
          <div />
        </div>
        {firstCat === '415920000' ? (
          <div className="form-grid">
            <UserPicker label="Select Peer Reviewer" required invalid={marks.show && !firstId} value={firstId} valueName={firstName} onChange={(id, name) => { d(setFirstId)(id); setFirstName(name); }} />
            <div />
          </div>
        ) : (
          <div className={'field full' + marks.invalid(!firstText.trim())}>
            <label className="field-lbl">
              First Peer Reviewer <span className="nr-required">*</span>
            </label>
            <input className="field-input" maxLength={100} value={firstText} onChange={(e) => d(setFirstText)(e.target.value)} />
          </div>
        )}
        <div className={'field full' + marks.invalid(!cm.trim())}>
          <label className="field-lbl">
            Clinical Management Assessment <span className="nr-required">*</span>
          </label>
          <textarea className="field-input" rows={3} maxLength={2000} value={cm} onChange={(e) => d(setCm)(e.target.value)} />
        </div>
        <div className="field full">
          <label className="field-lbl">
            Standard of Care Assessment
          </label>
          <textarea className="field-input" rows={3} maxLength={2000} value={soc} onChange={(e) => d(setSoc)(e.target.value)} />
        </div>
        <div className={'field full' + marks.invalid(!pit.trim())}>
          <label className="field-lbl">
            Identified Clinical Pitfalls <span className="nr-required">*</span>
          </label>
          <textarea className="field-input" rows={3} maxLength={2000} value={pit} onChange={(e) => d(setPit)(e.target.value)} />
        </div>
        <div className="section-sub" style={{ marginTop: 6 }}>
          Clinical Judgement Checklist <span className="nr-required">*</span>
        </div>
        <div className="checklist">
          <div className={'check-card' + marks.invalid(preventable == null)}>
            <div className="check-q">Was the outcome judged to be preventable?</div>
            <BoolToggle value={preventable} onChange={d(setPreventable)} />
          </div>
          <div className={'check-card' + marks.invalid(gap == null)}>
            <div className="check-q">Is there a gap between procedures and practice?</div>
            <BoolToggle value={gap} onChange={d(setGap)} />
          </div>
        </div>
        <div className="field full">
          <label className="field-lbl">
            Possible Clinical Preventive Action
          </label>
          <textarea className="field-input" rows={3} maxLength={2000} value={rrs} onChange={(e) => d(setRrs)(e.target.value)} />
        </div>
        <div className="form-grid">
          <div className={'field' + marks.invalid(co === '')}>
            <label className="field-lbl">
              Causality Opinion <span className="nr-required">*</span>
            </label>
            <Select value={co} onChange={d(setCo)} options={CAUSALITY_OP} />
          </div>
          <div className={'field' + marks.invalid(oo === '')}>
            <label className="field-lbl">
              Overall Opinion <span className="nr-required">*</span>
            </label>
            <Select value={oo} onChange={d(setOo)} options={OVERALL} />
          </div>
        </div>
      </div>

      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">Request Second Peer Review</div>
        </div>
        <BoolToggle value={second} onChange={d(setSecond)} />
        {second === true && (
          <div style={{ marginTop: 14, borderTop: '1px solid var(--ds-color-border)', paddingTop: 14 }}>
            <div className="form-grid">
              <div className="field">
                <label className="field-lbl">
                  Doctor Category <span className="nr-required">*</span>
                </label>
                <Select value={secondCat} onChange={d(setSecondCat)} options={DOCTOR_CATEGORY} />
              </div>
              <div />
            </div>
            {secondCat === '415920000' ? (
              <div className="form-grid">
                <UserPicker label="Second Peer Reviewer" required invalid={marks.show && !secondId} value={secondId} valueName={secondName} onChange={(id, name) => { d(setSecondId)(id); setSecondName(name); }} />
                <div />
              </div>
            ) : (
              <div className={'field full' + marks.invalid(!secondText.trim())}>
                <label className="field-lbl">
                  Second Peer Reviewer <span className="nr-required">*</span>
                </label>
                <input className="field-input" maxLength={100} value={secondText} onChange={(e) => d(setSecondText)(e.target.value)} />
              </div>
            )}
            <div className={'field full' + marks.invalid(!cm2.trim())}>
              <label className="field-lbl">
                Clinical Management Assessment <span className="nr-required">*</span>
              </label>
              <textarea className="field-input" rows={3} maxLength={2000} value={cm2} onChange={(e) => d(setCm2)(e.target.value)} />
            </div>
            <div className="field full">
              <label className="field-lbl">
                Standard of Care Assessment
              </label>
              <textarea className="field-input" rows={3} maxLength={2000} value={soc2} onChange={(e) => d(setSoc2)(e.target.value)} />
            </div>
            <div className={'field full' + marks.invalid(!pit2.trim())}>
              <label className="field-lbl">
                Identified Clinical Pitfalls <span className="nr-required">*</span>
              </label>
              <textarea className="field-input" rows={3} maxLength={2000} value={pit2} onChange={(e) => d(setPit2)(e.target.value)} />
            </div>
            <div className="section-sub" style={{ marginTop: 6 }}>
              Clinical Judgement Checklist <span className="nr-required">*</span>
            </div>
            <div className="checklist">
              <div className={'check-card' + marks.invalid(preventable2 == null)}>
                <div className="check-q">Was the outcome judged to be preventable?</div>
                <BoolToggle value={preventable2} onChange={d(setPreventable2)} />
              </div>
              <div className={'check-card' + marks.invalid(gap2 == null)}>
                <div className="check-q">Is there a gap between procedures and practice?</div>
                <BoolToggle value={gap2} onChange={d(setGap2)} />
              </div>
            </div>
            <div className="field full">
              <label className="field-lbl">
                Possible Clinical Preventive Action
              </label>
              <textarea className="field-input" rows={3} maxLength={2000} value={rrs2} onChange={(e) => d(setRrs2)(e.target.value)} />
            </div>
            <div className="form-grid">
              <div className={'field' + marks.invalid(co2 === '')}>
                <label className="field-lbl">
                  Causality Opinion <span className="nr-required">*</span>
                </label>
                <Select value={co2} onChange={d(setCo2)} options={CAUSALITY_OP} />
              </div>
              <div className={'field' + marks.invalid(oo2 === '')}>
                <label className="field-lbl">
                  Overall Opinion <span className="nr-required">*</span>
                </label>
                <Select value={oo2} onChange={d(setOo2)} options={OVERALL} />
              </div>
            </div>
          </div>
        )}
        <SaveBar dirty={dirty} saving={saving} feedback={feedback} error={error} onSave={save} />
      </div>
    </div>
  );
}

// ============================ CLINICAL APPRAISAL ============================
interface PfbRow {
  localId: string;
  id?: string;
  physicianName: string;
  specialtyId: string;
  specialtyName: string;
  feedback: string;
  dirty: boolean;
}
interface ArRow {
  localId: string;
  id?: string;
  userId: string;
  userName: string;
  feedback: string;
  dirty: boolean;
}

function toPfbRow(r: CaseState['physicianFeedback'][number]): PfbRow {
  return {
    localId: r.morbidit_physicianfeedbackid,
    id: r.morbidit_physicianfeedbackid,
    physicianName: r.morbidit_physicianname || '',
    specialtyId: r._morbidit_specialty_value || '',
    specialtyName: r.morbidit_specialtyname || '',
    feedback: r.morbidit_treatingphysicianfeedback || '',
    dirty: false,
  };
}
function toArRow(r: CaseState['additionalRemarks'][number]): ArRow {
  return {
    localId: r.morbidit_additionalremarkid,
    id: r.morbidit_additionalremarkid,
    userId: r._morbidit_username_value || '',
    userName: r.userName || '',
    feedback: r.morbidit_userfeedback || '',
    dirty: false,
  };
}
let localRowSeq = 0;
/** A removal waiting for the user to confirm it in the ConfirmModal. */
interface PendingRemove {
  title: string;
  message: string;
  run: () => void;
}

const pfbRowIncomplete = (r: PfbRow) => !r.physicianName.trim() || !r.specialtyId || !r.feedback.trim();
const arRowIncomplete = (r: ArRow) => !r.userId || !r.feedback.trim();
const capaRowIncomplete = (r: CapaRow) => !r.action.trim() || !r.ownerId || !r.managerId || !r.deadline;

function nextLocalId(): string {
  localRowSeq += 1;
  return `local-${Date.now()}-${localRowSeq}`;
}

function AppraisalPanel({ guard, state, setState }: { guard: LeaveGuard; state: CaseState; setState: React.Dispatch<React.SetStateAction<CaseState | null>> }) {
  const { toast } = useToast();
  const ap = state.appraisal;
  const [lit, setLit] = useState(ap?.morbidit_literaturereviewofpublishedevidence || '');
  const [indicator, setIndicator] = useState(ap?.morbidit_indicatorstatus != null ? String(ap.morbidit_indicatorstatus) : '');
  const [justification, setJustification] = useState(ap?.morbidit_justificationcontext || '');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);
  const marks = useRequiredMarks();
  useLeaveGuard(guard, dirty, save);

  // Physician Feedback / Additional Remark rows are staged locally and only written to
  // Dataverse when "Save Changes" is clicked — matching the rest of this tab instead of
  // persisting each row the instant its modal closes.
  const [pfbItems, setPfbItems] = useState<PfbRow[]>(state.physicianFeedback.map(toPfbRow));
  const [pfbDeletedIds, setPfbDeletedIds] = useState<string[]>([]);
  const [arItems, setArItems] = useState<ArRow[]>(state.additionalRemarks.map(toArRow));
  const [arDeletedIds, setArDeletedIds] = useState<string[]>([]);

  const [pfbModalOpen, setPfbModalOpen] = useState(false);
  const [pfbEditing, setPfbEditing] = useState<PhysicianFeedbackPayload | null>(null);
  const [arModalOpen, setArModalOpen] = useState(false);
  const [arEditing, setArEditing] = useState<AdditionalRemarkPayload | null>(null);
  const [pendingRemove, setPendingRemove] = useState<PendingRemove | null>(null);

  useEffect(() => {
    setLit(ap?.morbidit_literaturereviewofpublishedevidence || '');
    setIndicator(ap?.morbidit_indicatorstatus != null ? String(ap.morbidit_indicatorstatus) : '');
    setJustification(ap?.morbidit_justificationcontext || '');
    setDirty(false);
  }, [ap]);

  useEffect(() => {
    setPfbItems(state.physicianFeedback.map(toPfbRow));
    setPfbDeletedIds([]);
  }, [state.physicianFeedback]);

  useEffect(() => {
    setArItems(state.additionalRemarks.map(toArRow));
    setArDeletedIds([]);
  }, [state.additionalRemarks]);

  async function ensureAppraisalId(): Promise<string> {
    if (ap?.morbidit_clinicalappraisalid) return ap.morbidit_clinicalappraisalid;
    const res = await Morbidit_clinicalappraisalsService.create({ 'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${state.caseId})`, statecode: 0 } as never);
    return res.data?.morbidit_clinicalappraisalid || '';
  }

  async function stagePhysicianFeedback(payload: PhysicianFeedbackPayload) {
    setPfbItems((items) => {
      const key = payload.id;
      if (key && items.some((it) => (it.id ?? it.localId) === key)) {
        return items.map((it) =>
          (it.id ?? it.localId) === key ? { ...it, physicianName: payload.physicianName, specialtyId: payload.specialtyId, specialtyName: payload.specialtyName, feedback: payload.feedback, dirty: true } : it
        );
      }
      return [...items, { localId: nextLocalId(), physicianName: payload.physicianName, specialtyId: payload.specialtyId, specialtyName: payload.specialtyName, feedback: payload.feedback, dirty: true }];
    });
    setPfbModalOpen(false);
    setDirty(true);
  }
  function removePhysicianFeedback(row: PfbRow) {
    if (row.id) setPfbDeletedIds((ids) => [...ids, row.id!]);
    setPfbItems((items) => items.filter((it) => it.localId !== row.localId));
    setDirty(true);
  }

  async function stageAdditionalRemark(payload: AdditionalRemarkPayload) {
    setArItems((items) => {
      const key = payload.id;
      if (key && items.some((it) => (it.id ?? it.localId) === key)) {
        return items.map((it) => ((it.id ?? it.localId) === key ? { ...it, userId: payload.userId, userName: payload.userName, feedback: payload.feedback, dirty: true } : it));
      }
      return [...items, { localId: nextLocalId(), userId: payload.userId, userName: payload.userName, feedback: payload.feedback, dirty: true }];
    });
    setArModalOpen(false);
    setDirty(true);
  }
  function removeAdditionalRemark(row: ArRow) {
    if (row.id) setArDeletedIds((ids) => [...ids, row.id!]);
    setArItems((items) => items.filter((it) => it.localId !== row.localId));
    setDirty(true);
  }

  async function save(): Promise<boolean> {
    const missing: string[] = [];
    if (!lit.trim()) missing.push('Literature Review of Published Evidence');
    const pfbMissing = pfbItems.some(pfbRowIncomplete);
    if (pfbMissing) missing.push('Physician Feedback: all fields on every row');
    const arMissing = arItems.some(arRowIncomplete);
    if (arMissing) missing.push('Additional Remark: user and feedback on every row');
    if (missing.length) {
      toast('Required fields missing', `Please complete: ${missing.join('; ')}.`, 'alert');
      marks.flag();
      return false;
    }
    setSaving(true);
    try {
      const apData = {
        morbidit_literaturereviewofpublishedevidence: lit.trim(),
        morbidit_indicatorstatus: indicator !== '' ? parseInt(indicator, 10) : null,
        morbidit_justificationcontext: justification.trim() || null,
      };
      const appraisalId = await ensureAppraisalId();
      await Morbidit_clinicalappraisalsService.update(appraisalId, apData as never);

      const originalPfbById = new Map(state.physicianFeedback.map((r) => [r.morbidit_physicianfeedbackid, r]));
      const finalPfb: CaseState['physicianFeedback'] = [];
      for (const row of pfbItems) {
        if (row.id && !row.dirty) {
          const original = originalPfbById.get(row.id);
          if (original) finalPfb.push(original);
          continue;
        }
        const data = {
          morbidit_physicianname: row.physicianName,
          'morbidit_Specialty@odata.bind': `/crd04_specialtieses(${row.specialtyId})`,
          morbidit_treatingphysicianfeedback: row.feedback,
        };
        // Local copy in the shape a reload returns (lookup id + formatted name).
        const local = {
          morbidit_physicianname: row.physicianName,
          _morbidit_specialty_value: row.specialtyId,
          morbidit_specialtyname: row.specialtyName,
          morbidit_treatingphysicianfeedback: row.feedback,
        };
        if (row.id) {
          await Morbidit_physicianfeedbacksService.update(row.id, data as never);
          finalPfb.push({ ...local, morbidit_physicianfeedbackid: row.id } as CaseState['physicianFeedback'][number]);
        } else {
          const res = await Morbidit_physicianfeedbacksService.create({ 'morbidit_ClinicalAppraisal@odata.bind': `/morbidit_clinicalappraisals(${appraisalId})`, statecode: 0, ...data } as never);
          finalPfb.push({ ...local, morbidit_physicianfeedbackid: res.data?.morbidit_physicianfeedbackid || '' } as CaseState['physicianFeedback'][number]);
        }
      }
      for (const id of pfbDeletedIds) {
        await Morbidit_physicianfeedbacksService.delete(id);
      }

      const originalArById = new Map(state.additionalRemarks.map((r) => [r.morbidit_additionalremarkid, r]));
      const finalAr: CaseState['additionalRemarks'] = [];
      for (const row of arItems) {
        if (row.id && !row.dirty) {
          const original = originalArById.get(row.id);
          if (original) finalAr.push(original);
          continue;
        }
        const data = { morbidit_userfeedback: row.feedback };
        if (row.id) {
          await Morbidit_additionalremarksService.update(row.id, { ...data, 'morbidit_UserName@odata.bind': `/systemusers(${row.userId})` } as never);
          finalAr.push({ ...data, morbidit_additionalremarkid: row.id, userName: row.userName, _morbidit_username_value: row.userId } as CaseState['additionalRemarks'][number]);
        } else {
          const res = await Morbidit_additionalremarksService.create({
            'morbidit_ClinicalAppraisal@odata.bind': `/morbidit_clinicalappraisals(${appraisalId})`,
            'morbidit_UserName@odata.bind': `/systemusers(${row.userId})`,
            statecode: 0,
            ...data,
          } as never);
          finalAr.push({ ...data, morbidit_additionalremarkid: res.data?.morbidit_additionalremarkid || '', userName: row.userName, _morbidit_username_value: row.userId } as CaseState['additionalRemarks'][number]);
        }
      }
      for (const id of arDeletedIds) {
        await Morbidit_additionalremarksService.delete(id);
      }

      setState((s) =>
        s
          ? {
              ...s,
              appraisal: { ...(s.appraisal || {}), ...apData, morbidit_clinicalappraisalid: appraisalId } as Morbidit_clinicalappraisals,
              physicianFeedback: finalPfb,
              additionalRemarks: finalAr,
            }
          : s
      );
      setDirty(false);
      setFeedback('Saved');
      setError(false);
      toast('Saved', 'Changes saved successfully.', 'success');
      return true;
    } catch (e) {
      setError(true);
      setFeedback('Error: ' + (e instanceof Error ? e.message : String(e)));
      toast('Save failed', e instanceof Error ? e.message : String(e), 'alert');
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel active">
      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">Committee Members Opinion</div>
        </div>
        <div className={'field full' + marks.invalid(!lit.trim())}>
          <label className="field-lbl">
            Literature Review of Published Evidence <span className="nr-required">*</span>
          </label>
          <textarea
            className="field-input"
            rows={4}
            maxLength={2000}
            value={lit}
            onChange={(e) => {
              setLit(e.target.value);
              setDirty(true);
            }}
          />
        </div>
        <div className="section-sub" style={{ marginTop: 6 }}>
          Statistical Performance Against Benchmark (if available)
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="field-lbl">
              Indicator Status
            </label>
            <Select
              value={indicator}
              onChange={(v) => {
                setIndicator(v);
                setDirty(true);
              }}
              options={INDICATOR}
            />
          </div>
          <div />
        </div>
        <div className="field full">
          <label className="field-lbl">
            Justification / Context
          </label>
          <textarea
            className="field-input"
            rows={3}
            maxLength={2000}
            value={justification}
            onChange={(e) => {
              setJustification(e.target.value);
              setDirty(true);
            }}
          />
        </div>
      </div>

      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">Physician Feedback</div>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setPfbEditing(null);
              setPfbModalOpen(true);
            }}
          >
            <Icon name="plus" />
            Add Physician Feedback
          </button>
        </div>
        <table className="sub-table">
          <thead>
            <tr>
              <th>Physician Name</th>
              <th>Specialty</th>
              <th>Feedback</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {pfbItems.length === 0 ? (
              <tr>
                <td colSpan={4}>
                  <div className="empty">
                    <div className="empty-title">No physician feedback</div>
                  </div>
                </td>
              </tr>
            ) : (
              pfbItems.map((r) => (
                <tr key={r.localId} className={marks.invalid(pfbRowIncomplete(r)).trim() || undefined}>
                  <td>
                    {r.physicianName || '—'}
                    {r.dirty ? <span className="badge b-amber" style={{ marginLeft: 6 }}>Unsaved</span> : null}
                  </td>
                  <td>{r.specialtyName || '—'}</td>
                  <td>{r.feedback || '—'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button
                      className="icon-btn"
                      onClick={() => {
                        setPfbEditing({ id: r.id ?? r.localId, physicianName: r.physicianName, specialtyId: r.specialtyId, specialtyName: r.specialtyName, feedback: r.feedback });
                        setPfbModalOpen(true);
                      }}
                    >
                      <Icon name="edit" />
                    </button>{' '}
                    <button
                      className="icon-btn del"
                      title="Remove"
                      onClick={() =>
                        setPendingRemove({
                          title: 'Remove physician feedback',
                          message: `Remove the feedback from ${r.physicianName || 'this physician'}? It is deleted when you click Save Changes.`,
                          run: () => removePhysicianFeedback(r),
                        })
                      }
                    >
                      <Icon name="trash" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">Additional Remark</div>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setArEditing(null);
              setArModalOpen(true);
            }}
          >
            <Icon name="plus" />
            Add Additional Remark
          </button>
        </div>
        <table className="sub-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Feedback</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {arItems.length === 0 ? (
              <tr>
                <td colSpan={3}>
                  <div className="empty">
                    <div className="empty-title">No additional remarks</div>
                  </div>
                </td>
              </tr>
            ) : (
              arItems.map((r) => (
                <tr key={r.localId} className={marks.invalid(arRowIncomplete(r)).trim() || undefined}>
                  <td>
                    {r.userName || '—'}
                    {r.dirty ? <span className="badge b-amber" style={{ marginLeft: 6 }}>Unsaved</span> : null}
                  </td>
                  <td>{r.feedback || '—'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button
                      className="icon-btn"
                      onClick={() => {
                        setArEditing({ id: r.id ?? r.localId, userId: r.userId, userName: r.userName, feedback: r.feedback });
                        setArModalOpen(true);
                      }}
                    >
                      <Icon name="edit" />
                    </button>{' '}
                    <button
                      className="icon-btn del"
                      title="Remove"
                      onClick={() =>
                        setPendingRemove({
                          title: 'Remove remark',
                          message: `Remove the remark from ${r.userName || 'this user'}? It is deleted when you click Save Changes.`,
                          run: () => removeAdditionalRemark(r),
                        })
                      }
                    >
                      <Icon name="trash" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <SaveBar dirty={dirty} saving={saving} feedback={feedback} error={error} onSave={save} />

      <PhysicianFeedbackModal open={pfbModalOpen} initial={pfbEditing} onCancel={() => setPfbModalOpen(false)} onSave={stagePhysicianFeedback} />
      <AdditionalRemarkModal open={arModalOpen} initial={arEditing} onCancel={() => setArModalOpen(false)} onSave={stageAdditionalRemark} />
      <ConfirmModal
        open={!!pendingRemove}
        danger
        title={pendingRemove?.title || ''}
        message={pendingRemove?.message || ''}
        confirmLabel="Remove"
        onCancel={() => setPendingRemove(null)}
        onConfirm={() => {
          pendingRemove?.run();
          setPendingRemove(null);
        }}
      />
    </div>
  );
}

// ============================ CAPA ============================
interface CapaRow {
  localId: string;
  id?: string;
  type: number;
  decisionOutcome: number;
  action: string;
  pitfallIds: string[];
  ownerId: string;
  ownerName: string;
  managerId: string;
  managerName: string;
  deadline: string;
  status: number;
  dirty: boolean;
}
/** `pitfallIds` holds the case's current pitfalls, so links to a since-deleted pitfall are dropped. */
function toCapaRow(a: CaseState['capaActions'][number], pitfallIds: Set<string>): CapaRow {
  return {
    localId: a.morbidit_capaactionsid,
    id: a.morbidit_capaactionsid,
    type: a.morbidit_capaactiontype ?? 415920000,
    decisionOutcome: a.morbidit_decisionoutcome ?? 415920000,
    action: a.morbidit_action || '',
    pitfallIds: a.pitfallLinks.map((l) => l._morbidit_pitfall_value).filter((v): v is string => !!v && pitfallIds.has(v)),
    ownerId: a._morbidit_taskowner_value || '',
    ownerName: a.ownerName || '',
    managerId: a._morbidit_directtaskownermanger_value || '',
    managerName: a.managerName || '',
    deadline: a.morbidit_deadline || '',
    status: a.morbidit_capaactionstatus ?? 415920000,
    dirty: false,
  };
}

function CapaPanel({ guard, state, setState }: { guard: LeaveGuard; state: CaseState; setState: React.Dispatch<React.SetStateAction<CaseState | null>> }) {
  const { toast } = useToast();
  const cp = state.capa;
  const [decisions, setDecisions] = useState(cp?.morbidit_committeedecisionsagreedactions || '');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);
  const marks = useRequiredMarks();
  useLeaveGuard(guard, dirty, save);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<CapaActionPayload> | null>(null);
  const [pendingRemove, setPendingRemove] = useState<CapaRow | null>(null);

  // CAPA Actions are staged locally and only written to Dataverse when "Save Changes" is
  // clicked, same as the Committee Decisions field above them.
  const pitfallOptions = useMemo(() => state.pitfalls.map((p) => ({ id: p.morbidit_morbiditypitfallsid, label: pitfallLabel(p) })), [state.pitfalls]);
  const pitfallNames = useMemo(() => Object.fromEntries(pitfallOptions.map((o) => [o.id, o.label])) as Record<string, string>, [pitfallOptions]);
  const [capaItems, setCapaItems] = useState<CapaRow[]>(() => state.capaActions.map((a) => toCapaRow(a, new Set(Object.keys(pitfallNames)))));
  const [capaDeletedIds, setCapaDeletedIds] = useState<string[]>([]);

  useEffect(() => {
    setDecisions(cp?.morbidit_committeedecisionsagreedactions || '');
    setDirty(false);
  }, [cp]);

  useEffect(() => {
    const ids = new Set(Object.keys(pitfallNames));
    setCapaItems(state.capaActions.map((a) => toCapaRow(a, ids)));
    setCapaDeletedIds([]);
  }, [state.capaActions, pitfallNames]);

  async function ensureCapaId(): Promise<string> {
    if (cp?.morbidit_capaid) return cp.morbidit_capaid;
    const res = await Morbidit_capasService.create({ 'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${state.caseId})`, statecode: 0 } as never);
    return res.data?.morbidit_capaid || '';
  }

  async function stageCapaAction(payload: CapaActionPayload) {
    setCapaItems((items) => {
      const key = payload.id;
      if (key && items.some((it) => (it.id ?? it.localId) === key)) {
        return items.map((it) =>
          (it.id ?? it.localId) === key
            ? {
                ...it,
                type: payload.type,
                decisionOutcome: payload.decisionOutcome,
                action: payload.action,
                pitfallIds: payload.pitfallIds,
                ownerId: payload.ownerId,
                ownerName: payload.ownerName,
                managerId: payload.managerId,
                managerName: payload.managerName,
                deadline: payload.deadline,
                status: payload.status,
                dirty: true,
              }
            : it
        );
      }
      return [
        ...items,
        {
          localId: nextLocalId(),
          type: payload.type,
          decisionOutcome: payload.decisionOutcome,
          action: payload.action,
          pitfallIds: payload.pitfallIds,
          ownerId: payload.ownerId,
          ownerName: payload.ownerName,
          managerId: payload.managerId,
          managerName: payload.managerName,
          deadline: payload.deadline,
          status: payload.status,
          dirty: true,
        },
      ];
    });
    setModalOpen(false);
    setDirty(true);
  }
  function removeCapaAction(row: CapaRow) {
    if (row.id) setCapaDeletedIds((ids) => [...ids, row.id!]);
    setCapaItems((items) => items.filter((it) => it.localId !== row.localId));
    setDirty(true);
  }

  /**
   * Makes the action's Linked Pitfalls rows match `selected`: creates rows for newly ticked pitfalls and deletes rows
   * for unticked ones. Links to pitfalls no longer on the case are left alone (Dataverse removes them with the pitfall).
   */
  async function syncCapaPitfallLinks(actionId: string, existing: Morbidit_capaaction_pitfallses[], selected: string[]): Promise<Morbidit_capaaction_pitfallses[]> {
    const kept = existing.filter((l) => l._morbidit_pitfall_value && selected.includes(l._morbidit_pitfall_value));
    const removed = existing.filter((l) => l._morbidit_pitfall_value && !selected.includes(l._morbidit_pitfall_value) && pitfallNames[l._morbidit_pitfall_value]);
    const added = selected.filter((pid) => !existing.some((l) => l._morbidit_pitfall_value === pid));
    const [created] = await Promise.all([
      Promise.all(
        added.map(async (pid) => {
          const res = await Morbidit_capaaction_pitfallsesService.create({
            morbidit_name: (pitfallNames[pid] || 'Pitfall').substring(0, 100),
            'morbidit_CAPAAction@odata.bind': `/morbidit_capaactionses(${actionId})`,
            'morbidit_Pitfall@odata.bind': `/morbidit_morbiditypitfallses(${pid})`,
            statecode: 0,
          } as never);
          return {
            ...res.data,
            morbidit_capaaction_pitfallsid: res.data?.morbidit_capaaction_pitfallsid || '',
            _morbidit_capaaction_value: actionId,
            _morbidit_pitfall_value: pid,
          } as Morbidit_capaaction_pitfallses;
        })
      ),
      Promise.all(removed.map((l) => Morbidit_capaaction_pitfallsesService.delete(l.morbidit_capaaction_pitfallsid))),
    ]);
    return [...kept, ...created];
  }

  async function save(): Promise<boolean> {
    const capaMissing = capaItems.some(capaRowIncomplete);
    if (capaMissing) {
      toast('Required fields missing', 'Please complete: CAPA Actions — action, owner, manager, and deadline on every row.', 'alert');
      marks.flag();
      return false;
    }
    setSaving(true);
    try {
      const data = { morbidit_committeedecisionsagreedactions: decisions.trim() || null };
      const id = await ensureCapaId();
      await Morbidit_capasService.update(id, data as never);

      const originalById = new Map(state.capaActions.map((a) => [a.morbidit_capaactionsid, a]));
      const finalActions: CaseState['capaActions'] = [];
      for (const row of capaItems) {
        if (row.id && !row.dirty) {
          const original = originalById.get(row.id);
          if (original) finalActions.push(original);
          continue;
        }
        const actionData: Record<string, unknown> = {
          morbidit_capaactiontype: row.type,
          morbidit_decisionoutcome: row.decisionOutcome,
          morbidit_action: row.action,
          morbidit_deadline: new Date(row.deadline).toISOString(),
          'morbidit_TaskOwner@odata.bind': `/systemusers(${row.ownerId})`,
          'morbidit_DirectTaskOwnerManger@odata.bind': `/systemusers(${row.managerId})`,
        };
        // Status is read-only in the app: new actions start as New, and Power Automate moves them on.
        // Edits never send it, so they can't overwrite a status the flow has set.
        let actionId = row.id;
        if (actionId) {
          await Morbidit_capaactionsesService.update(actionId, actionData as never);
          actionData.morbidit_capaactionstatus = originalById.get(actionId)?.morbidit_capaactionstatus ?? row.status;
        } else {
          actionData['morbidit_CAPA@odata.bind'] = `/morbidit_capas(${id})`;
          actionData.morbidit_capaactionstatus = CAPA_ACTION_NEW;
          actionData.statecode = 0;
          const res = await Morbidit_capaactionsesService.create(actionData as never);
          actionId = res.data?.morbidit_capaactionsid || '';
        }
        const pitfallLinks = await syncCapaPitfallLinks(actionId, row.id ? originalById.get(row.id)?.pitfallLinks || [] : [], row.pitfallIds);
        finalActions.push({
          ...actionData,
          morbidit_capaactionsid: actionId,
          ownerName: row.ownerName,
          managerName: row.managerName,
          pitfallLinks,
        } as unknown as CaseState['capaActions'][number]);
      }
      for (const delId of capaDeletedIds) {
        // Remove the action's Linked Pitfalls rows first so no link is left pointing at a deleted action.
        const links = originalById.get(delId)?.pitfallLinks || [];
        await Promise.all(links.map((l) => Morbidit_capaaction_pitfallsesService.delete(l.morbidit_capaaction_pitfallsid)));
        await Morbidit_capaactionsesService.delete(delId);
      }

      setState((s) => (s ? { ...s, capa: { ...(s.capa || {}), ...data, morbidit_capaid: id } as Morbidit_capas, capaActions: finalActions } : s));
      setDirty(false);
      setFeedback('Saved');
      setError(false);
      toast('Saved', 'Changes saved successfully.', 'success');
      return true;
    } catch (e) {
      setError(true);
      setFeedback('Error: ' + (e instanceof Error ? e.message : String(e)));
      toast('Save failed', e instanceof Error ? e.message : String(e), 'alert');
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel active">
      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">CAPA</div>
        </div>
        <div className="field full">
          <label className="field-lbl">Committee Decisions &amp; Agreed Actions</label>
          <textarea
            className="field-input"
            rows={3}
            maxLength={2000}
            value={decisions}
            onChange={(e) => {
              setDecisions(e.target.value);
              setDirty(true);
            }}
          />
        </div>
      </div>

      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">CAPA Actions</div>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Icon name="plus" />
            Add CAPA Action
          </button>
        </div>
        <table className="sub-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Action</th>
              <th>Linked Pitfalls</th>
              <th>Owner</th>
              <th>Deadline</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {capaItems.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <div className="empty">
                    <div className="empty-title">No CAPA actions</div>
                  </div>
                </td>
              </tr>
            ) : (
              capaItems.map((a) => {
                const type = CAPA_TYPE.find((x) => x[0] === a.type)?.[1] || '—';
                const status = CAPA_STATUS.find((x) => x[0] === a.status)?.[1] || '—';
                // New = gold, In Progress / On Hold = amber, Submitted = info, Closed = green, Cancelled / Rejected = danger.
                const statusCls =
                  a.status === 415920003
                    ? 'b-green'
                    : a.status === 415920001 || a.status === 415920004
                      ? 'b-amber'
                      : a.status === 415920002
                        ? 'b-info'
                        : a.status === 415920005 || a.status === 415920006
                          ? 'b-danger'
                          : 'b-gold';
                return (
                  <tr key={a.localId} className={marks.invalid(capaRowIncomplete(a)).trim() || undefined}>
                    <td>
                      <span className={'badge ' + (a.type === 415920000 ? 'b-gold' : 'b-green')}>{type}</span>
                    </td>
                    <td>
                      {a.action || '—'}
                      {a.dirty ? <span className="badge b-amber" style={{ marginLeft: 6 }}>Unsaved</span> : null}
                    </td>
                    <td>
                      {a.pitfallIds.length
                        ? a.pitfallIds.map((pid) => (
                            <div key={pid} className="capa-pitfall">
                              {pitfallNames[pid]}
                            </div>
                          ))
                        : '—'}
                    </td>
                    <td>{a.ownerName || '—'}</td>
                    <td className="num">{a.deadline ? fmtDate(a.deadline) : '—'}</td>
                    <td>
                      <span className={'badge ' + statusCls}>{status}</span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        className="icon-btn"
                        onClick={() => {
                          setEditing({
                            id: a.id ?? a.localId,
                            type: a.type,
                            decisionOutcome: a.decisionOutcome,
                            action: a.action,
                            pitfallIds: a.pitfallIds,
                            ownerId: a.ownerId,
                            ownerName: a.ownerName,
                            managerId: a.managerId,
                            managerName: a.managerName,
                            deadline: a.deadline,
                            status: a.status,
                          });
                          setModalOpen(true);
                        }}
                      >
                        <Icon name="edit" />
                      </button>{' '}
                      <button className="icon-btn del" title="Remove" onClick={() => setPendingRemove(a)}>
                        <Icon name="trash" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <SaveBar dirty={dirty} saving={saving} feedback={feedback} error={error} onSave={save} />

      <ConfirmModal
        open={!!pendingRemove}
        danger
        title="Remove CAPA action"
        message={`Remove the CAPA action "${pendingRemove?.action || ''}"? It is deleted when you click Save Changes.`}
        confirmLabel="Remove"
        onCancel={() => setPendingRemove(null)}
        onConfirm={() => {
          if (pendingRemove) removeCapaAction(pendingRemove);
          setPendingRemove(null);
        }}
      />
      <CapaActionModal open={modalOpen} initial={editing} pitfallOptions={pitfallOptions} onCancel={() => setModalOpen(false)} onSave={stageCapaAction} />
    </div>
  );
}
