import { useEffect, useMemo, useState } from 'react';
import type { Morbidit_morbiditycases } from '../generated/models/Morbidit_morbiditycasesModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { getCachedCaseList, loadCaseList, loadPeerReviewerNames, setCachedCaseList } from '../lib/caseBundle';
import { exportCasesToExcel } from '../lib/excelExport';
import { fmtDate, splitDiagnoses } from '../lib/format';
import { TRIGGER_LABEL } from '../lib/optionSets';
import { useToast } from '../lib/useToast';
import { isPermissionError, type DataverseError } from '../lib/dataverse';
import MultiSelect from '../components/MultiSelect';
import Icon from '../components/Icon';

type TypeFilter = 'all' | 'review' | 'full';

const PAGE_SIZES = [20, 50, 100, 150, 200, 300];

interface Props {
  onOpenCase: (id: string) => void;
  onNew: () => void;
}

export default function Registry({ onOpenCase, onNew }: Props) {
  const { toast } = useToast();
  const cached = getCachedCaseList();
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState<DataverseError | null>(null);
  const [showDetail, setShowDetail] = useState(false);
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
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(1);

  /** Loads cases + patients, then fills in peer-reviewer names in the background. When `silent`, cached rows stay on screen meanwhile. */
  async function load(silent = false) {
    if (!silent) setLoading(true);
    setError(null);
    setDenied(null);
    setShowDetail(false);
    try {
      const { cases: c, patients: p } = await loadCaseList();
      setCases(c);
      setPatients(p);
      setLoading(false);
      const names = await loadPeerReviewerNames(c.map((x) => x.morbidit_morbiditycaseid));
      setPeerNames(names);
      setCachedCaseList({ cases: c, patients: p, peerReviewerNames: names });
    } catch (e) {
      if (isPermissionError(e)) {
        // The access panel explains it; don't keep showing rows the user may no longer read.
        setDenied(e);
        setCases([]);
        setPatients({});
        setPeerNames({});
        setCachedCaseList(null);
      } else {
        setError(e instanceof Error ? e.message : 'Failed to load cases');
        toast('Load error', e instanceof Error ? e.message : String(e), 'alert');
      }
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

  // Any filter/search/page-size change returns to page 1.
  useEffect(() => setPage(1), [filtered, pageSize]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageStart = (Math.min(page, pageCount) - 1) * pageSize;
  const pageRows = filtered.slice(pageStart, pageStart + pageSize);

  const total = cases.length;
  const review = cases.filter((c) => c.morbidit_typeofinvestigation === 415920000).length;
  const full = total - review;

  function triggerCell(c: Morbidit_morbiditycases) {
    const raw = c.morbidit_morbiditytrigger;
    if (!raw || !raw.length) return <span className="null-val" aria-label="No data">—</span>;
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
            {loading ? 'Loading cases…' : denied ? 'Access required' : error ? 'Cases could not be loaded' : `${total} total · ${full} morbidity review case${full !== 1 ? 's' : ''} · ${review} case review-only`}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="search-wrap">
            <Icon name="search" />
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

      <div className="filter-bar">
        <div className="field">
          <label className="field-lbl">BU</label>
          <MultiSelect placeholder="All BUs" options={buOptions} selected={bu} onChange={setBu} />
        </div>
        <div className="field">
          <label className="field-lbl">Specialty</label>
          <MultiSelect placeholder="All Specialties" options={specialtyOptions} selected={specialty} onChange={setSpecialty} searchable />
        </div>
        <div className="field">
          <label className="field-lbl">Doctor</label>
          <MultiSelect placeholder="All Doctors" options={doctorOptions} selected={doctor} onChange={setDoctor} searchable />
        </div>
        <div className="field">
          <label className="field-lbl">Diagnosis</label>
          <MultiSelect placeholder="All Diagnoses" options={diagnosisOptions} selected={diagnosis} onChange={setDiagnosis} searchable />
        </div>
        <div className="field">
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
        <div className="field">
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
            ) : denied ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty access-denied" role="alert">
                    <div className="empty-icon">
                      <Icon name="lock" />
                    </div>
                    <div className="empty-title">You don't have access to {denied.tableName || 'these'} records</div>
                    <div className="empty-sub">
                      Your account doesn't have permission to {denied.action || 'view'} {denied.tableName || 'this data'}. Ask your Power Platform
                      administrator to add this access to your security role, then try again.
                    </div>
                    <div className="access-actions">
                      <button className="btn btn-primary" onClick={() => load()}>
                        <Icon name="refresh" /> Try again
                      </button>
                      <button className="btn btn-ghost" onClick={() => setShowDetail((v) => !v)} aria-expanded={showDetail}>
                        {showDetail ? 'Hide details' : 'Details for your administrator'}
                      </button>
                    </div>
                    {showDetail ? (
                      <pre className="access-detail">
                        {`Table: ${denied.tableName} (${denied.entitySet})\nMissing: ${denied.action} privilege\nStatus: ${denied.status ?? 'n/a'}\n\n${denied.detail}`}
                      </pre>
                    ) : null}
                  </div>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty access-denied" role="alert">
                    <div className="empty-icon">
                      <Icon name="alertTriangle" />
                    </div>
                    <div className="empty-title">Cases could not be loaded</div>
                    <div className="empty-sub">Something went wrong while loading the registry. Check your connection and try again.</div>
                    <button className="btn btn-primary" onClick={() => load()}>
                      <Icon name="refresh" /> Try again
                    </button>
                  </div>
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty">
                    <div className="empty-icon">
                      <Icon name="fileMedical" />
                    </div>
                    <div className="empty-title">No cases found</div>
                    <div className="empty-sub">No cases match the current filter. Submit a new case from the New Request tab.</div>
                    <button className="btn btn-primary" onClick={onNew}>
                      <Icon name="plus" />
                      New Request
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              pageRows.map((c) => {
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
                        <Icon name="arrowRight" />
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {!loading && filtered.length > 0 ? (
          <div className="pager">
            <label className="pager-size">
              Rows per page:
              <select className="field-input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button className="pager-btn" disabled={page <= 1} onClick={() => setPage(1)} aria-label="First page" title="First page">
              «
            </button>
            <button className="pager-btn" disabled={page <= 1} onClick={() => setPage((n) => n - 1)} aria-label="Previous page" title="Previous page">
              ‹
            </button>
            <span className="pager-info" title={`${pageStart + 1}–${pageStart + pageRows.length} of ${filtered.length}`}>
              Page {Math.min(page, pageCount)} of {pageCount}
            </span>
            <button className="pager-btn" disabled={page >= pageCount} onClick={() => setPage((n) => n + 1)} aria-label="Next page" title="Next page">
              ›
            </button>
            <button className="pager-btn" disabled={page >= pageCount} onClick={() => setPage(pageCount)} aria-label="Last page" title="Last page">
              »
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
