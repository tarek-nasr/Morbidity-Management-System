import { useEffect, useState } from 'react';
import type { Morbidit_maiscorings } from '../../generated/models/Morbidit_maiscoringsModel';
import type { Morbidit_morbiditypitfallses } from '../../generated/models/Morbidit_morbiditypitfallsesModel';
import { Morbidit_maiscoringsService } from '../../generated/services/Morbidit_maiscoringsService';
import { Morbidit_morbiditypitfallsesService } from '../../generated/services/Morbidit_morbiditypitfallsesService';
import { computeMAI } from '../../lib/maiEngine';
import { SEVERITY_META, PILLAR4, PHYS_LABELS, PRIOR_LABELS, COMO_LABELS, ERRORTYPE } from '../../lib/optionSets';
import { useToast } from '../../lib/useToast';
import { PitfallModal, type PitfallPayload } from './modals';

interface Props {
  caseId: string;
  mai: Morbidit_maiscorings | null;
  pitfalls: Morbidit_morbiditypitfallses[];
  onSaved: (mai: Morbidit_maiscorings, pitfalls: Morbidit_morbiditypitfallses[]) => void;
}

async function ensureMai(caseId: string, mai: Morbidit_maiscorings | null): Promise<{ id: string; record: Morbidit_maiscorings }> {
  if (mai?.morbidit_maiscoringid) return { id: mai.morbidit_maiscoringid, record: mai };
  const payload = { 'morbidit_MorbidityCase@odata.bind': `/morbidit_morbiditycases(${caseId})`, statecode: 0 };
  const res = await Morbidit_maiscoringsService.create(payload as never);
  const id = res.data?.morbidit_maiscoringid || '';
  const record: Morbidit_maiscorings = res.data ? res.data : ({ morbidit_maiscoringid: id } as Morbidit_maiscorings);
  return { id, record };
}

export default function MaiTab({ caseId, mai, pitfalls, onSaved }: Props) {
  const { toast } = useToast();
  const [local, setLocal] = useState<Morbidit_maiscorings | null>(mai);
  const [localPitfalls, setLocalPitfalls] = useState<Morbidit_morbiditypitfallses[]>(pitfalls);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PitfallPayload | null>(null);

  useEffect(() => {
    setLocal(mai);
    setLocalPitfalls(pitfalls);
  }, [mai, pitfalls]);

  const result = computeMAI(local, localPitfalls);

  async function persist(next: Morbidit_maiscorings) {
    setLocal(next);
    setSaveStatus('saving');
    try {
      const { id, record } = await ensureMai(caseId, next.morbidit_maiscoringid ? next : local);
      const merged = { ...record, ...next, morbidit_maiscoringid: id };
      const r = computeMAI(merged, localPitfalls);
      const data = {
        morbidit_severityofmorbiditys: merged.morbidit_severityofmorbiditys,
        morbidit_physiologicstatus: merged.morbidit_physiologicstatus,
        morbidit_priorcomplicationstatus: merged.morbidit_priorcomplicationstatus,
        morbidit_comorbidityburden: merged.morbidit_comorbidityburden,
        morbidit_totalsoiscore: r.soiScore ?? undefined,
        morbidit_maitotalscoring: r.mai ?? undefined,
      };
      await Morbidit_maiscoringsService.update(id, data as never);
      const finalRecord: Morbidit_maiscorings = { ...merged, ...data };
      setLocal(finalRecord);
      setSaveStatus('saved');
      onSaved(finalRecord, localPitfalls);
    } catch (e) {
      setSaveStatus('error');
      toast('MAI save failed', e instanceof Error ? e.message : String(e), 'alert');
    }
  }

  function selectField(field: keyof Morbidit_maiscorings, value: number) {
    const cur = local || ({} as Morbidit_maiscorings);
    const next = { ...cur, [field]: cur[field] === value ? undefined : value } as Morbidit_maiscorings;
    persist(next);
  }

  function openAdd() {
    setEditing(null);
    setModalOpen(true);
  }
  function openEdit(p: { morbidit_morbiditypitfallsid: string; morbidit_description?: string; morbidit_errortype?: number | string; morbidit_causality?: number | string; morbidit_responsibledepartment?: string }) {
    setEditing({
      id: p.morbidit_morbiditypitfallsid,
      description: p.morbidit_description || '',
      errortype: p.morbidit_errortype != null ? Number(p.morbidit_errortype) : 415920000,
      causality: p.morbidit_causality != null ? Number(p.morbidit_causality) : 415920000,
      department: p.morbidit_responsibledepartment || '',
    });
    setModalOpen(true);
  }

  async function savePitfall(payload: PitfallPayload) {
    try {
      const data = {
        morbidit_name: payload.description.substring(0, 90),
        morbidit_description: payload.description,
        morbidit_errortype: payload.errortype,
        morbidit_causality: payload.causality,
        morbidit_responsibledepartment: payload.department,
      };
      if (payload.id) {
        await Morbidit_morbiditypitfallsesService.update(payload.id, data as never);
        const next: Morbidit_morbiditypitfallses[] = localPitfalls.map((p) =>
          p.morbidit_morbiditypitfallsid === payload.id ? ({ ...p, ...data } as Morbidit_morbiditypitfallses) : p
        );
        setLocalPitfalls(next);
        onSaved(local || ({} as Morbidit_maiscorings), next);
      } else {
        const { id } = await ensureMai(caseId, local);
        const createPayload = { ...data, 'morbidit_MAIScoring@odata.bind': `/morbidit_maiscorings(${id})`, statecode: 0 };
        const res = await Morbidit_morbiditypitfallsesService.create(createPayload as never);
        const newRow = { ...data, morbidit_morbiditypitfallsid: res.data?.morbidit_morbiditypitfallsid || '' } as unknown as Morbidit_morbiditypitfallses;
        const next: Morbidit_morbiditypitfallses[] = [...localPitfalls, newRow];
        setLocalPitfalls(next);
        onSaved(local || ({} as Morbidit_maiscorings), next);
      }
      setModalOpen(false);
      toast('Pitfall saved', '', 'success');
    } catch (e) {
      toast('Save failed', e instanceof Error ? e.message : String(e), 'alert');
    }
  }

  async function deletePitfall(id: string) {
    if (!confirm('Delete this pitfall?')) return;
    try {
      await Morbidit_morbiditypitfallsesService.delete(id);
      const next = localPitfalls.filter((p) => p.morbidit_morbiditypitfallsid !== id);
      setLocalPitfalls(next);
      onSaved(local || ({} as Morbidit_maiscorings), next);
      toast('Pitfall deleted', '', 'success');
    } catch (e) {
      toast('Delete failed', e instanceof Error ? e.message : String(e), 'alert');
    }
  }

  return (
    <div className="panel active">
      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">
            <i className="fa fa-chart-simple" style={{ fontSize: 14, color: 'var(--gold-dark)', marginRight: 6 }} />
            Severity of Morbidity (S)
          </div>
          <span className={'save-status ' + saveStatus}>
            <span className="save-dot" />
          </span>
        </div>
        <div className="choice-grid g5">
          {SEVERITY_META.map(([v, code, label, pts]) => (
            <div key={v} className={'choice-card' + (local?.morbidit_severityofmorbiditys === v ? ' selected' : '')} onClick={() => selectField('morbidit_severityofmorbiditys', v)}>
              <div className="cc-code">{code}</div>
              <div className="cc-label">{label}</div>
              <div className="cc-pts">{pts} pts</div>
            </div>
          ))}
        </div>
      </div>

      <div className="bento">
        <div className="bento-title">
          <i className="fa fa-stethoscope" style={{ fontSize: 14, color: 'var(--gold-dark)', marginRight: 6 }} />
          Severity of Illness (SOI)
        </div>
        {(
          [
            ['morbidit_physiologicstatus', 'Physiologic Status', PHYS_LABELS, 1],
            ['morbidit_priorcomplicationstatus', 'Prior Complication Status', PRIOR_LABELS, 2],
            ['morbidit_comorbidityburden', 'Comorbidity Burden', COMO_LABELS, 3],
          ] as [keyof Morbidit_maiscorings, string, string[], number][]
        ).map(([field, title, labels, num]) => (
          <div className="pillar" key={field}>
            <div className="pillar-head">
              <span className="pillar-num">{num}</span>
              {title}
            </div>
            <div className="choice-grid g4">
              {PILLAR4.map(([v], i) => (
                <div key={v} className={'choice-card' + (local?.[field] === v ? ' selected' : '')} onClick={() => selectField(field, v)}>
                  <div className="cc-code">{i + 1}</div>
                  <div className="cc-label">{labels[i]}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="soi-result">
          <span className="srl">Total SOI</span>
          <span className="srv">{result.soiTotal ?? '—'}</span>
          <span className="srl">·</span>
          <span className="srl">Mult</span>
          <span className="srv">{result.mult != null ? result.mult.toFixed(1) : '—'}</span>
          <div className="soi-score-group">
            <span className="srl">SOI Score</span>
            <span className="srv">{result.soiScore ?? '—'}</span>
          </div>
        </div>
      </div>

      <div className="bento">
        <div className="bento-head">
          <div className="bento-title">
            <svg className="icon" viewBox="0 0 24 24">
              <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
            Pitfall Register + Causality
          </div>
          <button className="btn btn-primary btn-sm" onClick={openAdd}>
            <svg className="icon" viewBox="0 0 24 24">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add Pitfall
          </button>
        </div>
        <table className="sub-table">
          <thead>
            <tr>
              <th>Description</th>
              <th>Type / PW</th>
              <th>Department</th>
              <th>Causality</th>
              <th style={{ textAlign: 'right' }}>Score</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {result.pitfalls.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="empty">
                    <div className="empty-title">No pitfalls</div>
                    <div className="empty-sub">Add contributing or non-contributing factors.</div>
                  </div>
                </td>
              </tr>
            ) : (
              result.pitfalls.map((p) => {
                const et = ERRORTYPE.find((x) => x[0] === Number(p.morbidit_errortype));
                const typeName = et ? et[1].split(' (')[0] : '—';
                const isContrib = Number(p.morbidit_causality) === 415920000;
                return (
                  <tr key={p.morbidit_morbiditypitfallsid}>
                    <td>{p.morbidit_description || '—'}</td>
                    <td>
                      <span className="badge b-amber">{typeName}</span>
                    </td>
                    <td>{p.morbidit_responsibledepartment || '—'}</td>
                    <td>
                      <span className={'badge ' + (isContrib ? 'b-danger' : 'b-info')}>{isContrib ? 'Contributing' : 'Non-contrib'}</span>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--mono)', fontWeight: 700 }}>{p.score ?? '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="icon-btn" onClick={() => openEdit(p)}>
                        <i className="fa fa-pen" />
                      </button>{' '}
                      <button className="icon-btn del" onClick={() => deletePitfall(p.morbidit_morbiditypitfallsid)}>
                        <i className="fa fa-trash" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div className="mai-bar">
          <div className="mb-part">
            <span className="mb-lbl">Severity (S)</span>
            <span className="mb-val">{result.S ?? '—'}</span>
          </div>
          <span className="mb-op">·</span>
          <div className="mb-part">
            <span className="mb-lbl">SOI Score</span>
            <span className="mb-val">{result.soiScore ?? '—'}</span>
          </div>
          <span className="mb-op">·</span>
          <div className="mb-part">
            <span className="mb-lbl">Pitfalls</span>
            <span className="mb-val">{result.pitfallTotal}</span>
          </div>
          <div className="mb-total">
            <span className="mb-lbl">Total MAI</span>
            <span className="mb-val">{result.mai}</span>
          </div>
        </div>
      </div>

      <PitfallModal open={modalOpen} initial={editing} onCancel={() => setModalOpen(false)} onSave={savePitfall} />
    </div>
  );
}
