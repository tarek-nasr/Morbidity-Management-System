import { useEffect, useMemo, useState } from 'react';
import { Morbidit_morbiditycasesService } from '../generated/services/Morbidit_morbiditycasesService';
import { Morbidit_maiscoringsService } from '../generated/services/Morbidit_maiscoringsService';
import { Morbidit_peerreviewsService } from '../generated/services/Morbidit_peerreviewsService';
import { Morbidit_morbidityattendeesService } from '../generated/services/Morbidit_morbidityattendeesService';
import { Morbidit_morbiditypitfallsesService } from '../generated/services/Morbidit_morbiditypitfallsesService';
import { Morbidit_capaactionsesService } from '../generated/services/Morbidit_capaactionsesService';
import { Morbidit_capasService } from '../generated/services/Morbidit_capasService';
import { Morbidit_casescenariosService } from '../generated/services/Morbidit_casescenariosService';
import type { Morbidit_morbiditycases } from '../generated/models/Morbidit_morbiditycasesModel';
import type { Morbidit_maiscorings } from '../generated/models/Morbidit_maiscoringsModel';
import type { Morbidit_peerreviews } from '../generated/models/Morbidit_peerreviewsModel';
import type { Morbidit_morbidityattendees } from '../generated/models/Morbidit_morbidityattendeesModel';
import type { Morbidit_morbiditypitfallses } from '../generated/models/Morbidit_morbiditypitfallsesModel';
import type { Morbidit_capaactionses } from '../generated/models/Morbidit_capaactionsesModel';
import type { Morbidit_capas } from '../generated/models/Morbidit_capasModel';
import type { Morbidit_casescenarios } from '../generated/models/Morbidit_casescenariosModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { getPatientsByIds } from '../lib/patients';
import { timed } from '../lib/timing';
import { round2 } from '../lib/format';
import { RISK_BUCKETS, riskBucketKey } from '../lib/maiEngine';
import { CAPA_OPEN_STATUSES, CAPA_STATUS } from '../lib/optionSets';
import { CAPA_ACTION_CLOSED, OVERDUE_AFTER_WORKING_HOURS, addWorkingHours } from './CaseDetails/caseStatus';
import { useToast } from '../lib/useToast';
import MultiSelect from '../components/MultiSelect';
import Icon, { type IconName } from '../components/Icon';

type TypeFilter = 'all' | 'review' | 'full';

const OVERALL_LABEL: Record<number, string> = {
  415920000: 'Care was appropriate',
  415920001: 'Care was suboptimal',
  415920002: 'Care was significantly deficient',
  415920003: 'Negligent',
};
const ERRORTYPE_LABEL: Record<number, string> = {
  415920000: 'Patient Related Factor',
  415920001: 'Human Error — First Time',
  415920002: 'Human Error — Repeated',
  415920003: 'System/Process — First Time',
  415920004: 'System/Process — Repeated',
  415920005: 'Deviation — First Time',
  415920006: 'Deviation — Repeated',
  415920007: 'Negligence',
};
const CAPA_STATUS_LABEL: Record<number, string> = Object.fromEntries(CAPA_STATUS);

interface DashboardData {
  cases: Morbidit_morbiditycases[];
  patients: Record<string, Ipd_visits>;
  mai: Morbidit_maiscorings[];
  peer: Morbidit_peerreviews[];
  attendee: Morbidit_morbidityattendees[];
  pitfalls: Morbidit_morbiditypitfallses[];
  capaActions: Morbidit_capaactionses[];
  capas: Morbidit_capas[];
  scenarios: Morbidit_casescenarios[];
}

/** Last successfully loaded dashboard data, kept in memory so revisiting the Dashboard renders instantly while it re-fetches. */
let cachedData: DashboardData | null = null;

interface CountRow {
  label: string;
  count: number;
  /** Bar colour; defaults to the primary teal. */
  color?: string;
}

function countBy<T>(arr: T[], field: keyof T, labelMap?: Record<number, string>): CountRow[] {
  const counts: Record<string, number> = {};
  arr.forEach((r) => {
    const v = r[field];
    if (v == null) return;
    const key = String(v);
    counts[key] = (counts[key] || 0) + 1;
  });
  return Object.entries(counts)
    .map(([k, count]) => ({ label: (labelMap && labelMap[Number(k)]) || k, count }))
    .sort((a, b) => b.count - a.count);
}

function KpiCard({ icon, label, value, dim }: { icon: IconName; label: string; value: string | number; dim?: boolean }) {
  return (
    <div className="ov-card kpi">
      <div className="ov-lbl">
        <Icon name={icon} className="icon-inline" />
        {label}
      </div>
      <div className={'ov-val' + (dim ? ' dim' : '')}>{value}</div>
    </div>
  );
}

function BarSection({ title, icon, rows, emptyText }: { title: string; icon: IconName; rows: CountRow[]; emptyText: string }) {
  if (!rows.length) {
    return (
      <div className="bento">
        <div className="bento-title">
          <Icon name={icon} className="icon-inline" />
          {title}
        </div>
        <div className="dash-note">{emptyText}</div>
      </div>
    );
  }
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <div className="bento">
      <div className="bento-title">
        <Icon name={icon} className="icon-inline" />
        {title}
      </div>
      {rows.map((r) => {
        const pct = max > 0 ? Math.round((r.count / max) * 100) : 0;
        return (
          <div className="kpi-bar-row" key={r.label}>
            <div className="kpi-bar-label" title={r.label}>
              {r.label}
            </div>
            <div className="kpi-bar-track">
              <div className="kpi-bar-fill" style={{ width: `${pct}%`, background: r.color || 'var(--ds-color-primary)' }} />
            </div>
            <div className="kpi-bar-count">{r.count}</div>
          </div>
        );
      })}
    </div>
  );
}

export default function Dashboard() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(!cachedData);
  const [cases, setCases] = useState<Morbidit_morbiditycases[]>(cachedData?.cases || []);
  const [patients, setPatients] = useState<Record<string, Ipd_visits>>(cachedData?.patients || {});
  const [mai, setMai] = useState<Morbidit_maiscorings[]>(cachedData?.mai || []);
  const [peer, setPeer] = useState<Morbidit_peerreviews[]>(cachedData?.peer || []);
  const [attendee, setAttendee] = useState<Morbidit_morbidityattendees[]>(cachedData?.attendee || []);
  const [pitfalls, setPitfalls] = useState<Morbidit_morbiditypitfallses[]>(cachedData?.pitfalls || []);
  const [capaActions, setCapaActions] = useState<Morbidit_capaactionses[]>(cachedData?.capaActions || []);
  const [capas, setCapas] = useState<Morbidit_capas[]>(cachedData?.capas || []);
  const [scenarios, setScenarios] = useState<Morbidit_casescenarios[]>(cachedData?.scenarios || []);

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [bu, setBu] = useState<string[]>([]);
  const [specialty, setSpecialty] = useState<string[]>([]);
  const [doctor, setDoctor] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  /** When `silent`, cached numbers stay on screen while fresh data loads. */
  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      // Patients depend only on the case list, so start that lookup as soon as cases arrive
      // instead of waiting for the slowest of the other six tables.
      const casesAndPatients = timed(
        'Dashboard: cases',
        Morbidit_morbiditycasesService.getAll({
          select: ['morbidit_morbiditycaseid', 'morbidit_typeofinvestigation', 'morbidit_delayreason', 'createdon', '_morbidit_patient_value'],
          top: 5000,
        })
      ).then(async (res) => {
        const c = res.data || [];
        const patientIds = c.map((x) => x._morbidit_patient_value).filter((v): v is string => !!v);
        return { c, p: await timed('Dashboard: patients', getPatientsByIds(patientIds)) };
      });
      const [{ c, p }, maiRes, peerRes, attendeeRes, pitfallsRes, capaActionsRes, capasRes, scenariosRes] = await Promise.all([
        casesAndPatients,
        timed('Dashboard: MAI', Morbidit_maiscoringsService.getAll({ select: ['morbidit_maiscoringid', 'morbidit_maitotalscoring', '_morbidit_morbiditycase_value'], top: 5000 })),
        timed('Dashboard: peer reviews', Morbidit_peerreviewsService.getAll({ select: ['morbidit_overallopinion', '_morbidit_morbiditycase_value'], top: 5000 })),
        timed('Dashboard: meetings', Morbidit_morbidityattendeesService.getAll({ select: ['morbidit_schedulemeeting', '_morbidit_morbiditycase_value'], top: 5000 })),
        timed('Dashboard: pitfalls', Morbidit_morbiditypitfallsesService.getAll({ select: ['morbidit_errortype', 'morbidit_causality', '_morbidit_maiscoring_value'], top: 5000 })),
        timed('Dashboard: CAPA actions', Morbidit_capaactionsesService.getAll({ select: ['morbidit_capaactionstatus', 'morbidit_deadline', '_morbidit_capa_value'], top: 5000 })),
        timed('Dashboard: CAPAs', Morbidit_capasService.getAll({ select: ['morbidit_capaid', '_morbidit_morbiditycase_value'], top: 5000 })),
        // Only scenarios with a timeline count as entered (same rule as the Case Scenario tab).
        timed(
          'Dashboard: scenarios',
          Morbidit_casescenariosService.getAll({
            select: ['createdon', '_morbidit_morbiditycase_value'],
            filter: 'morbidit_admissiontimelinechronological ne null',
            top: 5000,
          })
        ),
      ]);
      const data: DashboardData = {
        cases: c,
        patients: p,
        mai: maiRes.data || [],
        peer: peerRes.data || [],
        attendee: attendeeRes.data || [],
        pitfalls: pitfallsRes.data || [],
        capaActions: capaActionsRes.data || [],
        capas: capasRes.data || [],
        scenarios: scenariosRes.data || [],
      };
      setCases(data.cases);
      setPatients(data.patients);
      setMai(data.mai);
      setPeer(data.peer);
      setAttendee(data.attendee);
      setPitfalls(data.pitfalls);
      setCapaActions(data.capaActions);
      setCapas(data.capas);
      setScenarios(data.scenarios);
      cachedData = data;
    } catch (e) {
      toast('Load error', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(!!cachedData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buOptions = useMemo(() => {
    const seen = new Set<string>();
    Object.values(patients).forEach((p) => p.ipd_bu && seen.add(p.ipd_bu));
    return Array.from(seen).sort();
  }, [patients]);
  const specialtyOptions = useMemo(() => {
    const seen = new Set<string>();
    Object.values(patients).forEach((p) => p.ipd_mainspecialty && seen.add(p.ipd_mainspecialty));
    return Array.from(seen).sort();
  }, [patients]);
  const doctorOptions = useMemo(() => {
    const seen = new Set<string>();
    Object.values(patients).forEach((p) => p.ipd_doctorname && seen.add(p.ipd_doctorname));
    return Array.from(seen).sort();
  }, [patients]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      const typeOk =
        typeFilter === 'all' ||
        (typeFilter === 'review' && c.morbidit_typeofinvestigation === 415920000) ||
        (typeFilter === 'full' && c.morbidit_typeofinvestigation === 415920001);
      if (!typeOk) return false;
      const p = c._morbidit_patient_value ? patients[c._morbidit_patient_value] : undefined;
      if (bu.length && !bu.includes(p?.ipd_bu || '')) return false;
      if (specialty.length && !specialty.includes(p?.ipd_mainspecialty || '')) return false;
      if (doctor.length && !doctor.includes(p?.ipd_doctorname || '')) return false;
      if (dateFrom) {
        const fromStart = new Date(dateFrom + 'T00:00:00');
        if (!c.createdon || new Date(c.createdon) < fromStart) return false;
        if (!dateTo) {
          const fromEnd = new Date(dateFrom + 'T23:59:59');
          if (new Date(c.createdon) > fromEnd) return false;
        }
      }
      if (dateTo) {
        if (!c.createdon || new Date(c.createdon) > new Date(dateTo + 'T23:59:59')) return false;
      }
      return true;
    });
  }, [cases, patients, typeFilter, bu, specialty, doctor, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const caseIds = new Set(filteredCases.map((c) => c.morbidit_morbiditycaseid));
    const maiRows = mai.filter((m) => m._morbidit_morbiditycase_value && caseIds.has(m._morbidit_morbiditycase_value));
    const peerRows = peer.filter((p) => p._morbidit_morbiditycase_value && caseIds.has(p._morbidit_morbiditycase_value));
    const attendeeRows = attendee.filter((a) => a._morbidit_morbiditycase_value && caseIds.has(a._morbidit_morbiditycase_value));
    const maiIds = new Set(maiRows.map((m) => m.morbidit_maiscoringid));
    const pitfallRows = pitfalls.filter((p) => p._morbidit_maiscoring_value && maiIds.has(p._morbidit_maiscoring_value));
    const capaIds = new Set(capas.filter((c) => c._morbidit_morbiditycase_value && caseIds.has(c._morbidit_morbiditycase_value)).map((c) => c.morbidit_capaid));
    const capaActionRows = capaActions.filter((a) => a._morbidit_capa_value && capaIds.has(a._morbidit_capa_value));

    const total = filteredCases.length;
    const review = filteredCases.filter((c) => c.morbidit_typeofinvestigation === 415920000).length;
    const full = total - review;
    const now = new Date();
    const thisMonth = filteredCases.filter((c) => c.createdon && new Date(c.createdon).getFullYear() === now.getFullYear() && new Date(c.createdon).getMonth() === now.getMonth()).length;

    const scored = maiRows.filter((m) => m.morbidit_maitotalscoring != null);
    const avgMai = scored.length ? round2(scored.reduce((s, m) => s + (m.morbidit_maitotalscoring || 0), 0) / scored.length) : null;

    const openCapa = capaActionRows.filter((a) => a.morbidit_capaactionstatus != null && CAPA_OPEN_STATUSES.includes(a.morbidit_capaactionstatus)).length;
    const overdueCapa = capaActionRows.filter(
      (a) => a.morbidit_deadline && new Date(a.morbidit_deadline) < now && a.morbidit_capaactionstatus != null && CAPA_OPEN_STATUSES.includes(a.morbidit_capaactionstatus)
    ).length;
    // A meeting is pending until a date/time has been scheduled for the case.
    const scheduledCaseIds = new Set(attendeeRows.filter((a) => a.morbidit_schedulemeeting).map((a) => a._morbidit_morbiditycase_value));
    const meetingsPending = filteredCases.filter((c) => !scheduledCaseIds.has(c.morbidit_morbiditycaseid)).length;

    const riskCounts: Record<string, number> = {};
    scored.forEach((m) => {
      const k = riskBucketKey(m.morbidit_maitotalscoring);
      if (k) riskCounts[k] = (riskCounts[k] || 0) + 1;
    });

    const specCounts: Record<string, number> = {};
    filteredCases.forEach((c) => {
      const p = c._morbidit_patient_value ? patients[c._morbidit_patient_value] : undefined;
      const spec = p?.ipd_mainspecialty;
      if (!spec) return;
      specCounts[spec] = (specCounts[spec] || 0) + 1;
    });
    const specRows: CountRow[] = Object.entries(specCounts)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const overallRows = countBy(peerRows, 'morbidit_overallopinion', OVERALL_LABEL);

    const contributing = pitfallRows.filter((p) => p.morbidit_causality === 415920000).length;
    const nonContributing = pitfallRows.filter((p) => p.morbidit_causality === 415920001).length;
    const causalitySplitRows: CountRow[] = pitfallRows.length ? [{ label: 'Contributing', count: contributing }, { label: 'Non-Contributing', count: nonContributing }] : [];
    const errorTypeRows = countBy(pitfallRows, 'morbidit_errortype', ERRORTYPE_LABEL);

    const capaStatusRows = countBy(capaActionRows, 'morbidit_capaactionstatus', CAPA_STATUS_LABEL);

    // Case status uses the same rules as the case page (caseStatus.ts). It is worked out here
    // because the saved status is only refreshed when someone opens the case.
    // - Closed: at least one CAPA action, and all of them Closed
    // - Overdue: not Closed, Case Scenario not entered within 48 working hours, and no Delay Reason given
    // - Open: everything else
    const capaCase: Record<string, string> = {};
    capas.forEach((c) => {
      if (c._morbidit_morbiditycase_value) capaCase[c.morbidit_capaid] = c._morbidit_morbiditycase_value;
    });
    const actionsByCase: Record<string, (number | undefined)[]> = {};
    capaActionRows.forEach((a) => {
      const caseId = a._morbidit_capa_value ? capaCase[a._morbidit_capa_value] : undefined;
      if (caseId) (actionsByCase[caseId] ||= []).push(a.morbidit_capaactionstatus);
    });
    const scenarioAt: Record<string, Date> = {};
    scenarios.forEach((sc) => {
      if (sc._morbidit_morbiditycase_value && sc.createdon) scenarioAt[sc._morbidit_morbiditycase_value] = new Date(sc.createdon);
    });
    let closedCases = 0;
    let overdueCases = 0;
    filteredCases.forEach((c) => {
      const acts = actionsByCase[c.morbidit_morbiditycaseid] || [];
      if (acts.length && acts.every((st) => st === CAPA_ACTION_CLOSED)) {
        closedCases++;
        return;
      }
      if (!c.createdon || (c.morbidit_delayreason || '').trim()) return;
      const deadline = addWorkingHours(new Date(c.createdon), OVERDUE_AFTER_WORKING_HOURS);
      const enteredAt = scenarioAt[c.morbidit_morbiditycaseid];
      if (enteredAt ? enteredAt > deadline : now > deadline) overdueCases++;
    });
    const caseStatusRows: CountRow[] = [
      { label: 'Open', count: total - closedCases - overdueCases, color: 'var(--ds-tag-active)' },
      { label: 'Overdue', count: overdueCases, color: 'var(--ds-tag-danger)' },
      { label: 'Closed', count: closedCases, color: 'var(--ds-tag-inactive)' },
    ];

    return {
      total,
      review,
      full,
      thisMonth,
      avgMai,
      openCapa,
      overdueCapa,
      meetingsPending,
      riskCounts,
      maiTotal: maiRows.length,
      scoredCount: scored.length,
      specRows,
      overallRows,
      causalitySplitRows,
      errorTypeRows,
      capaStatusRows,
      caseStatusRows,
      hasPitfalls: pitfallRows.length > 0,
    };
  }, [filteredCases, mai, peer, attendee, pitfalls, capaActions, capas, scenarios, patients]);

  function clearFilters() {
    setBu([]);
    setSpecialty([]);
    setDoctor([]);
    setDateFrom('');
    setDateTo('');
  }

  return (
    <div className="wrap">
      <div className="page-header">
        <div>
          <div className="ph-title">Insights Dashboard</div>
          <div className="ph-sub">
            {loading ? 'Loading metrics…' : `${stats.total} total cases · ${stats.full} morbidity review case${stats.full !== 1 ? 's' : ''} · ${stats.review} case review-only`}
          </div>
        </div>
        <button className="btn btn-outline btn-sm" onClick={() => load()} disabled={loading} title="Refresh metrics">
          <Icon name="refresh" spin={loading} /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className="filter-tabs">
        <button className={'ftab' + (typeFilter === 'all' ? ' active' : '')} onClick={() => setTypeFilter('all')}>
          All Cases
        </button>
        <button className={'ftab' + (typeFilter === 'review' ? ' active' : '')} onClick={() => setTypeFilter('review')}>
          Case Review
        </button>
        <button className={'ftab' + (typeFilter === 'full' ? ' active' : '')} onClick={() => setTypeFilter('full')}>
          Morbidity Review
        </button>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 14 }}>
        <div className="field" style={{ marginBottom: 0, minWidth: 160 }}>
          <label className="field-lbl">BU</label>
          <MultiSelect placeholder="All BUs" options={buOptions} selected={bu} onChange={setBu} />
        </div>
        <div className="field" style={{ marginBottom: 0, minWidth: 160 }}>
          <label className="field-lbl">Specialty</label>
          <MultiSelect placeholder="All Specialties" options={specialtyOptions} selected={specialty} onChange={setSpecialty} searchable />
        </div>
        <div className="field" style={{ marginBottom: 0, minWidth: 160 }}>
          <label className="field-lbl">Doctor</label>
          <MultiSelect placeholder="All Doctors" options={doctorOptions} selected={doctor} onChange={setDoctor} searchable />
        </div>
        <div className="field" style={{ marginBottom: 0, minWidth: 150 }}>
          <label className="field-lbl">Created From</label>
          <input
            className="field-input"
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              if (!e.target.value) setDateTo('');
            }}
          />
        </div>
        <div className="field" style={{ marginBottom: 0, minWidth: 150 }}>
          <label className="field-lbl">Created To</label>
          <input
            className="field-input"
            type="date"
            disabled={!dateFrom}
            min={dateFrom}
            max={new Date().toISOString().slice(0, 10)}
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
        <button className="btn btn-ghost" onClick={clearFilters}>
          Clear Filters
        </button>
      </div>

      {loading ? (
        <div className="loading-full" style={{ height: '40vh' }}>
          <div className="spinner" />
          <div>Loading dashboard…</div>
          <div className="empty-sub">Computing metrics from cases, peer reviews, MAI scoring, and CAPA actions.</div>
        </div>
      ) : (
        <>
          <div className="dash-grid">
            <KpiCard icon="folder" label="Total Cases" value={stats.total} />
            <KpiCard icon="fileMedical" label="Morbidity Review Cases" value={stats.full} />
            <KpiCard icon="clipboardCheck" label="Case Review Only" value={stats.review} />
            <KpiCard icon="calendar" label="Cases This Month" value={stats.thisMonth} />
            <KpiCard icon="gauge" label="Average MAI Score" value={stats.avgMai ?? '—'} dim={stats.avgMai == null} />
            <KpiCard icon="listCheck" label="Open CAPA Actions" value={stats.openCapa} />
            <KpiCard icon="alertTriangle" label="Overdue CAPA Actions" value={stats.overdueCapa} dim={stats.overdueCapa === 0} />
            <KpiCard icon="clock" label="Meetings Pending" value={stats.meetingsPending} />
          </div>

          <div className="dash-sub-grid">
            <BarSection title="Case Status" icon="folder" rows={stats.total ? stats.caseStatusRows : []} emptyText="No cases match the current filters." />
            <BarSection title="Overall Clinical Opinion" icon="doctor" rows={stats.overallRows} emptyText="No peer review opinions recorded yet." />
          </div>

          <div className="bento">
            <div className="bento-title">
              <Icon name="chartPie" className="icon-inline" />
              MAI Risk Matrix Distribution
            </div>
            <table className="risk-table">
              <tbody>
                {RISK_BUCKETS.map((b) => {
                  const count = stats.riskCounts[b.key] || 0;
                  return (
                    <tr key={b.key} style={{ background: b.bg }}>
                      <td className="risk-range" style={{ color: b.fg }}>{b.range}</td>
                      <td className="risk-label" style={{ color: b.fg }}>{b.label}</td>
                      <td className="risk-count" style={{ color: b.fg }}>
                        {count} case{count !== 1 ? 's' : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="dash-note">
              {stats.scoredCount} of {stats.maiTotal} MAI records have a completed total score.
            </div>
          </div>

          <BarSection title="Cases by Specialty" icon="hospital" rows={stats.specRows} emptyText="No specialty data available." />

          <div className="dash-sub-grid">
            <BarSection title="Pitfall Causality" icon="alertTriangle" rows={stats.causalitySplitRows} emptyText="No pitfalls recorded yet." />
            <BarSection title="Pitfall Error Types" icon="listOrdered" rows={stats.errorTypeRows} emptyText="No pitfalls recorded yet." />
          </div>

          <BarSection title="CAPA Action Status" icon="clipboardList" rows={stats.capaStatusRows} emptyText="No CAPA actions recorded yet." />
        </>
      )}
    </div>
  );
}
