import { useEffect, useMemo, useState } from 'react';
import type { Morbidit_morbiditycases } from '../generated/models/Morbidit_morbiditycasesModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { getCachedCaseList, loadCaseList, loadPeerReviewerNames, setCachedCaseList } from '../lib/caseBundle';
import { exportCasesToExcel } from '../lib/excelExport';
import { fmtDate, splitDiagnoses } from '../lib/format';
import { TRIGGER_LABEL } from '../lib/optionSets';
import { useToast } from '../lib/useToast';
import MultiSelect from '../components/MultiSelect';
import Icon from '../components/Icon';

type TypeFilter = 'all' | 'review' | 'full';

interface Props {
  onOpenCase: (id: string) => void;
  onNew: () => void;
}

export default function Registry({ onOpenCase, onNew }: Props) {
  const { toast } = useToast();
  const cached = getCachedCaseList();
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState<string | null>(null);
  const [cases, setCases] = useState<Morbidit_morbiditycases[]>(cached?.cases || []);
  const [patients, setPatients] = useState<Record<string, Ipd_visits>>(cached?.patients || {});
  const [peerNames, setPeerNames] = useState<Record<string, string>>(cached?.peerReviewerNames || {});

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [bu, setBu] = useState<string[]>([]);
  const [specialty, setSpecialty] = useState<string[]>([]);
  const [diagnosis, setDiagnosis] = useState<string[]>([]);
  const [doctor, setDoctor] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState(false);

  /** Loads cases + patients, then fills in peer-reviewer names in the background. When `silent`, cached rows stay on screen meanwhile. */
  async function load(silent = false) {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const { cases: c, patients: p } = await loadCaseList();
      setCases(c);
      setPatients(p);
      setLoading(false);
      const names = await loadPeerReviewerNames(c.map((x) => x.morbidit_morbiditycaseid));
      setPeerNames(names);
      setCachedCaseList({ cases: c, patients: p, peerReviewerNames: names });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load cases');
      toast('Load error', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(!!cached);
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
  const diagnosisOptions = useMemo(() => {
    const seen = new Set<string>();
    Object.values(patients).forEach((p) => splitDiagnoses(p.ipd_diagnosis).forEach((d) => seen.add(d)));
    return Array.from(seen).sort();
  }, [patients]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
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
      if (diagnosis.length) {
        const caseDiags = splitDiagnoses(p?.ipd_diagnosis);
        if (!diagnosis.some((d) => caseDiags.includes(d))) return false;
      }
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
      if (!s) return true;
      const peerName = peerNames[c.morbidit_morbiditycaseid] || '';
      const hay = `${c.morbidit_name || ''} ${p?.sickleav_patientname || ''} ${p?.ipd_patientcode || ''} ${p?.ipd_mainspecialty || ''} ${
        p?.ipd_doctorname || ''
      } ${peerName}`.toLowerCase();
      return hay.includes(s);
    });
  }, [cases, patients, peerNames, typeFilter, bu, specialty, doctor, diagnosis, dateFrom, dateTo, search]);

  const total = cases.length;
  const review = cases.filter((c) => c.morbidit_typeofinvestigation === 415920000).length;
  const full = total - review;

  function triggerCell(c: Morbidit_morbiditycases) {
    const raw = c.morbidit_morbiditytrigger;
    if (!raw || !raw.length) return <span style={{ color: 'var(--dim)' }}>—</span>;
    const vals = raw.map((v) => parseInt(String(v), 10));
    const first = TRIGGER_LABEL[vals[0]] || 'Trigger';
    return (
      <div className="trigger-cell">
        {first}
        {vals.length > 1 ? <div className="trigger-more">+{vals.length - 1} more</div> : null}
      </div>
    );
  }

  function clearFilters() {
    setBu([]);
    setSpecialty([]);
    setDoctor([]);
    setDiagnosis([]);
    setDateFrom('');
    setDateTo('');
  }

  async function handleExport() {
    if (exporting) return;
    if (!filtered.length) {
      toast('Nothing to export', 'No cases match the current filter/search.', 'alert');
      return;
    }
    setExporting(true);
    try {
      const casesWithPatient = filtered.map((c) => ({ ...c, patient: c._morbidit_patient_value ? patients[c._morbidit_patient_value] : null }));
      const n = await exportCasesToExcel(casesWithPatient);
      toast('Export complete', `${n} case${n !== 1 ? 's' : ''} exported.`, 'success');
    } catch (e) {
      toast('Export failed', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="wrap">
      <div className="page-header">
        <div>
          <div className="ph-title">Case Registry</div>
          <div className="ph-sub">
            {loading ? 'Loading cases…' : error ? error : `${total} total · ${full} morbidity review case${full !== 1 ? 's' : ''} · ${review} case review-only`}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="search-wrap">
            <svg className="icon" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input className="search-input" type="text" maxLength={2000} placeholder="Search cases…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button className="btn btn-outline btn-sm" onClick={handleExport} disabled={exporting} title="Export the currently filtered/searched cases to Excel">
            <Icon name={exporting ? 'spinner' : 'export'} spin={exporting} /> {exporting ? 'Exporting…' : 'Export to Excel'}
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => load()} disabled={loading} title="Refresh list">
            <Icon name="refresh" spin={loading} /> {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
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
        <div className="field" style={{ marginBottom: 0, minWidth: 160 }}>
          <label className="field-lbl">Diagnosis</label>
          <MultiSelect placeholder="All Diagnoses" options={diagnosisOptions} selected={diagnosis} onChange={setDiagnosis} searchable />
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
        <button className="btn btn-outline btn-sm" style={{ height: 37 }} onClick={clearFilters}>
          Clear Filters
        </button>
      </div>

      <div className="bento">
        <table className="data-table">
          <thead>
            <tr>
              <th>Case ID</th>
              <th>Patient</th>
              <th>Trigger</th>
              <th>Type</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5}>
                  <div className="loading-full" style={{ height: 'auto', padding: '30px 20px' }}>
                    <div className="spinner" />
                    <div>Loading cases…</div>
                  </div>
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty">
                    <div className="empty-icon">
                      <svg className="icon" viewBox="0 0 24 24">
                        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                      </svg>
                    </div>
                    <div className="empty-title">No cases found</div>
                    <div className="empty-sub">No cases match the current filter. Submit a new case from the New Request tab.</div>
                    <button className="btn btn-primary" onClick={onNew}>
                      <svg className="icon" viewBox="0 0 24 24">
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                      New Request
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const p = c._morbidit_patient_value ? patients[c._morbidit_patient_value] : undefined;
                const isReview = c.morbidit_typeofinvestigation === 415920000;
                return (
                  <tr key={c.morbidit_morbiditycaseid} onClick={() => onOpenCase(c.morbidit_morbiditycaseid)}>
                    <td>
                      <div className="case-id">{c.morbidit_name || '—'}</div>
                      <div className="case-date">{fmtDate(c.createdon)}</div>
                    </td>
                    <td>
                      <div className="patient-name">{p?.sickleav_patientname || c.morbidit_name || '(unnamed)'}</div>
                      <div className="patient-meta">
                        {p?.ipd_mainspecialty || ''}
                        {p?.ipd_mainspecialty && p?.ipd_patientcode ? ' · ' : ''}
                        {p?.ipd_patientcode ? `MRN ${p.ipd_patientcode}` : ''}
                      </div>
                    </td>
                    <td>{triggerCell(c)}</td>
                    <td>
                      <span className={'badge ' + (isReview ? 'b-review' : 'b-amber')}>{isReview ? 'Case Review' : 'Morbidity Review'}</span>
                    </td>
                    <td>
                      <span className="chev">
                        <svg className="icon" viewBox="0 0 24 24">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
