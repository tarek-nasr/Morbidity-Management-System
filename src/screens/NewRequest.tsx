import { useEffect, useMemo, useState } from 'react';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { Morbidit_morbiditycasesService } from '../generated/services/Morbidit_morbiditycasesService';
import { getPatientById, searchPatients, type SearchScope } from '../lib/patients';
import { fmtDate } from '../lib/format';
import { CASE_REVIEW_CRITERIA, TRIGGER_GROUPS } from '../lib/optionSets';
import { useToast } from '../lib/useToast';
import Icon from '../components/Icon';

interface Props {
  caseId?: string;
  onDone: () => void;
}

type InvestigationType = 415920000 | 415920001;

export default function NewRequest({ caseId, onDone }: Props) {
  const { toast } = useToast();
  const [scope, setScope] = useState<SearchScope>('all');
  const [term, setTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Ipd_visits[]>([]);
  const [patient, setPatient] = useState<Ipd_visits | null>(null);
  const [investigationType, setInvestigationType] = useState<InvestigationType | null>(null);
  const [triggers, setTriggers] = useState<number[]>([]);
  const [criteria, setCriteria] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [viewingExisting, setViewingExisting] = useState(false);
  const [original, setOriginal] = useState<{ investigationType: number | null; triggers: string; criteria: string; reason: string }>({
    investigationType: null,
    triggers: '',
    criteria: '',
    reason: '',
  });

  useEffect(() => {
    if (!caseId) return;
    (async () => {
      try {
        const res = await Morbidit_morbiditycasesService.get(caseId, {
          select: ['morbidit_typeofinvestigation', 'morbidit_morbiditytrigger', 'morbidit_casereviewcriteria', 'morbidit_reasonforinvestigation', '_morbidit_patient_value'],
        });
        const rec = res.data;
        if (!rec) return;
        if (rec._morbidit_patient_value) {
          const p = await getPatientById(rec._morbidit_patient_value);
          setPatient(p);
        }
        const trig = (rec.morbidit_morbiditytrigger || []).map((v) => parseInt(String(v), 10));
        const crit = (rec.morbidit_casereviewcriteria || []).map((v) => parseInt(String(v), 10));
        setInvestigationType((rec.morbidit_typeofinvestigation as InvestigationType) ?? null);
        setTriggers(trig);
        setCriteria(crit);
        setReason(rec.morbidit_reasonforinvestigation || '');
        const sortedTrig = trig.slice().sort((a, b) => a - b).join(',');
        const sortedCrit = crit.slice().sort((a, b) => a - b).join(',');
        setOriginal({
          investigationType: rec.morbidit_typeofinvestigation ?? null,
          triggers: sortedTrig,
          criteria: sortedCrit,
          reason: (rec.morbidit_reasonforinvestigation || '').trim(),
        });
        setViewingExisting(true);
      } catch (e) {
        toast('Load failed', e instanceof Error ? e.message : String(e), 'alert');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  async function handleSearch() {
    if (!term.trim()) {
      toast('Search', 'Please enter a search term.', 'alert');
      return;
    }
    setSearching(true);
    try {
      const rows = await searchPatients(scope, term);
      setResults(rows);
    } catch (e) {
      toast('Search failed', e instanceof Error ? e.message : String(e), 'alert');
    } finally {
      setSearching(false);
    }
  }

  function pickPatient(p: Ipd_visits) {
    setPatient(p);
    setResults([]);
    setInvestigationType(null);
    setTriggers([]);
    setCriteria([]);
  }

  function clearPatient() {
    setPatient(null);
    setResults([]);
    setTerm('');
    setInvestigationType(null);
    setTriggers([]);
    setCriteria([]);
    setReason('');
    setViewingExisting(false);
  }

  function toggleTrigger(v: number) {
    setTriggers((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  }

  function toggleCriterion(v: number) {
    setCriteria((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  }

  const hasChanged = useMemo(() => {
    if (!viewingExisting) return true;
    if (investigationType !== original.investigationType) return true;
    if (investigationType === 415920001) {
      const cur = triggers.slice().sort((a, b) => a - b).join(',');
      if (cur !== original.triggers) return true;
    }
    if (investigationType === 415920000) {
      const cur = criteria.slice().sort((a, b) => a - b).join(',');
      if (cur !== original.criteria) return true;
    }
    if (reason.trim() !== original.reason) return true;
    return false;
  }, [viewingExisting, investigationType, triggers, criteria, reason, original]);

  const canSubmit = useMemo(() => {
    let ok = !!patient && investigationType !== null;
    if (ok && investigationType === 415920001) ok = triggers.length > 0;
    // Case Review needs criteria and Identified Pitfalls / Reason for Discussion.
    if (ok && investigationType === 415920000) ok = criteria.length > 0 && reason.trim() !== '';
    if (viewingExisting) ok = ok && hasChanged;
    return ok;
  }, [patient, investigationType, triggers, criteria, reason, viewingExisting, hasChanged]);

  async function handleSubmit() {
    if (submitting || !patient || investigationType === null) return;
    if (reason.length > 2000) {
      toast('Validation failed', 'Identified Pitfalls / Reason for Discussion exceeds the 2000 character limit.', 'alert');
      return;
    }
    setSubmitting(true);
    try {
      const data: Record<string, unknown> = {
        morbidit_typeofinvestigation: investigationType,
        morbidit_morbiditytrigger: investigationType === 415920001 && triggers.length ? triggers.map(String) : [],
        morbidit_casereviewcriteria: investigationType === 415920000 && criteria.length ? criteria.map(String) : [],
        morbidit_reasonforinvestigation: reason.trim() || null,
      };

      if (caseId) {
        await Morbidit_morbiditycasesService.update(caseId, data as never);
        toast('Case Updated', 'Case updated successfully.', 'success');
        onDone();
        return;
      }

      const pid = patient.ipd_visitid;
      if (pid) {
        const dup = await Morbidit_morbiditycasesService.getAll({
          select: ['morbidit_morbiditycaseid', 'morbidit_name'],
          filter: `_morbidit_patient_value eq ${pid}`,
          top: 1,
        });
        if (dup.data && dup.data.length) {
          toast('Case already exists', `A morbidity case (${dup.data[0].morbidit_name || 'this visit'}) already exists for this patient visit. Check the Case Registry.`, 'alert');
          setSubmitting(false);
          return;
        }
        data['morbidit_Patient@odata.bind'] = `/ipd_visits(${pid})`;
      }
      data.statecode = 0;
      data.morbidit_morbiditystatus = 415920000; // Open

      await Morbidit_morbiditycasesService.create(data as never);
      toast('Case Created', 'Case request submitted successfully.', 'success');
      onDone();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/duplicate key|unique|already exists|key violation/i.test(msg)) {
        toast('Case already exists', 'A morbidity case has already been submitted for this patient visit. Check the Case Registry.', 'alert');
      } else {
        toast('Submit failed', msg, 'alert');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="wrap">
      <div className="nr-page-header">
        <button className="nr-back-btn" onClick={onDone}>
          <svg className="icon" viewBox="0 0 24 24">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>{' '}
          Back
        </button>
        <div className="nr-title-row">
          <div>
            <h1 className="nr-title">New Morbidity Case Request</h1>
          </div>
        </div>
      </div>

      <div className="nr-card">
        <div className="nr-card-header">
          <Icon name="search" className="nr-card-icon" />
          <span className="nr-card-title">Patient Lookup</span>
        </div>
        <p className="nr-card-desc">Search the IPD Visit table by Visit ID, Patient Code, Patient Name, BU, or Phone. Select and confirm the correct patient before continuing.</p>

        {!patient && (
          <>
            <div className="nr-scope-tabs">
              {(['all', 'mrn', 'code', 'name', 'phone'] as SearchScope[]).map((s) => (
                <button key={s} className={'nr-scope-tab' + (scope === s ? ' active' : '')} onClick={() => setScope(s)}>
                  {s === 'all' ? 'All' : s === 'mrn' ? 'Visit ID' : s === 'code' ? 'Patient Code' : s === 'name' ? 'Patient Name' : 'Phone'}
                </button>
              ))}
            </div>
            <div className="nr-search-row">
              <input
                className="nr-search-input"
                type="text"
                maxLength={2000}
                placeholder="Enter search term…"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              />
              <button className="btn btn-primary" onClick={handleSearch} disabled={searching}>
                <Icon name={searching ? 'spinner' : 'search'} spin={searching} /> Search
              </button>
            </div>
            {searching ? (
              <div className="nr-searching">
                <Icon name="spinner" spin /> Searching…
              </div>
            ) : results.length ? (
              <div className="nr-results-list">
                {results.map((p) => (
                  <div key={p.ipd_visitid} className="nr-result-row" onClick={() => pickPatient(p)}>
                    <div className="nrr-name">{p.sickleav_patientname || p.ipd_name || 'Unknown'}</div>
                    <div className="nrr-meta">
                      {p.ipd_name || '—'}
                      {p.ipd_patientcode ? ` · MRN ${p.ipd_patientcode}` : ''}
                      {p.ipd_mainspecialty ? ` · ${p.ipd_mainspecialty}` : ''}
                      {p.cpg_patientage ? ` · Age ${p.cpg_patientage}` : ''}
                      {p.ipd_bu ? ` · BU ${p.ipd_bu}` : ''}
                      {p.ipd_accommodationstartdate ? ` · Accommodation Start Date ${fmtDate(p.ipd_accommodationstartdate)}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            ) : term && !searching ? (
              <div className="nr-no-results">No patients found. Try a different term.</div>
            ) : null}
          </>
        )}

        {patient && (
          <div className="nr-patient-confirmed">
            <div className="npc-header">
              <div className="npc-check">
                <Icon name="checkCircle" /> Selected Patient
              </div>
              {!viewingExisting && (
                <button className="nr-change-btn" onClick={clearPatient}>
                  Change
                </button>
              )}
            </div>
            <div className="npc-grid">
              <div className="npc-field">
                <div className="npc-label">Patient Name</div>
                <div className="npc-value npc-bold">{patient.sickleav_patientname || '—'}</div>
              </div>
              <div className="npc-field">
                <div className="npc-label">Age</div>
                <div className="npc-value">{patient.cpg_patientage ? `${patient.cpg_patientage} yrs` : '—'}</div>
              </div>
              <div className="npc-field">
                <div className="npc-label">BU</div>
                <div className="npc-value">{patient.ipd_bu || '—'}</div>
              </div>
              <div className="npc-field">
                <div className="npc-label">Accommodation Start Date</div>
                <div className="npc-value">{fmtDate(patient.ipd_accommodationstartdate)}</div>
              </div>
              <div className="npc-field">
                <div className="npc-label">Specialty</div>
                <div className="npc-value">{patient.ipd_mainspecialty || '—'}</div>
              </div>
              <div className="npc-field">
                <div className="npc-label">Doctor</div>
                <div className="npc-value">{patient.ipd_doctorname || '—'}</div>
              </div>
              <div className="npc-field npc-full">
                <div className="npc-label">Diagnosis</div>
                <div className="npc-value">{patient.ipd_diagnosis || '—'}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {patient && (
        <>
          <div className="nr-card">
            <div className="nr-card-header">
              <Icon name="clipboardCheck" className="nr-card-icon" />
              <span className="nr-card-title">Type of Investigation</span>
            </div>
            <p className="nr-card-desc">
              Select the type of investigation for this submission. Case Review requires review criteria; Morbidity Review requires triggers.
            </p>
            <div className="nr-yes-no">
              <button
                className={'nr-yn-btn nr-yn-yes' + (investigationType === 415920000 ? ' active' : '')}
                onClick={() => {
                  setInvestigationType(415920000);
                  setTriggers([]);
                }}
              >
                Case Review
              </button>
              <button
                className={'nr-yn-btn nr-yn-no' + (investigationType === 415920001 ? ' active' : '')}
                onClick={() => {
                  setInvestigationType(415920001);
                  setCriteria([]);
                }}
              >
                Morbidity Review
              </button>
              <span className="nr-yn-hint">{investigationType === 415920000 ? 'Trigger selection is not required for a Case Review.' : ''}</span>
            </div>
          </div>

          {investigationType === 415920000 && (
            <div className="nr-card">
              <div className="nr-card-header">
                <Icon name="clipboardCheck" className="nr-card-icon" />
                <span className="nr-card-title">Case Review Criteria</span>
              </div>
              <p className="nr-card-desc">Select all applicable criteria. At least one is required.</p>
              <div className="tg-group tg-sp">
                <div className="tg-head">
                  <div className="tg-head-left">
                    <span className="tg-dot" />
                    <span className="tg-title">Case Review Criteria</span>
                  </div>
                  <span className="tg-count">
                    {criteria.length}/{CASE_REVIEW_CRITERIA.length} selected
                  </span>
                </div>
                <div className="tg-items">
                  {CASE_REVIEW_CRITERIA.map((it) => (
                    <label className="tg-item" key={it.v}>
                      <input type="checkbox" checked={criteria.includes(it.v)} onChange={() => toggleCriterion(it.v)} />
                      <span className="tg-item-label">{it.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {investigationType === 415920001 && (
            <div className="nr-card">
              <div className="nr-card-header">
                <Icon name="alertTriangle" className="nr-card-icon" />
                <span className="nr-card-title">Trigger Selection</span>
              </div>
              <p className="nr-card-desc">Select all applicable triggers. At least one is required.</p>
              {TRIGGER_GROUPS.map((g) => (
                <div className={'tg-group ' + g.cls} key={g.key}>
                  <div className="tg-head">
                    <div className="tg-head-left">
                      <span className="tg-dot" />
                      <span className="tg-title">{g.title}</span>
                    </div>
                    <span className="tg-count">
                      {g.items.filter((it) => triggers.includes(it.v)).length}/{g.items.length} selected
                    </span>
                  </div>
                  <div className="tg-items">
                    {g.items.map((it) => (
                      <label className="tg-item" key={it.v}>
                        <input type="checkbox" checked={triggers.includes(it.v)} onChange={() => toggleTrigger(it.v)} />
                        <span className="tg-item-label">{it.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="nr-card">
            <div className="nr-card-header">
              <Icon name="edit" className="nr-card-icon" />
              <span className="nr-card-title">Identified Pitfalls / Reason for Discussion</span>
            </div>
            <p className="nr-card-desc">Provide clinical context. This forms part of the permanent case record.</p>
            <div className="nr-field">
              <label className="nr-field-label" htmlFor="reason-input">
                Identified Pitfalls / Reason for Discussion
                {investigationType === 415920000 ? <span className="nr-required"> *</span> : null}
              </label>
              <textarea
                className="nr-textarea"
                id="reason-input"
                rows={5}
                maxLength={2000}
                placeholder="Describe the identified pitfalls or why this case needs discussion — sequence of events, timeline, and the clinical concerns…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>

          <div className="nr-footer">
            <button className="btn btn-outline" onClick={onDone}>
              <Icon name="arrowLeft" /> Back
            </button>
            <button className="btn btn-primary" disabled={!canSubmit || submitting} onClick={handleSubmit}>
              <Icon name={submitting ? 'spinner' : viewingExisting ? 'save' : 'send'} spin={submitting} />{' '}
              {submitting ? (viewingExisting ? 'Updating…' : 'Submitting…') : viewingExisting ? (hasChanged ? 'Update Case Request' : 'Already Submitted') : 'Submit Case Request'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
