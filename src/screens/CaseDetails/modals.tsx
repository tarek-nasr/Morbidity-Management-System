import { useEffect, useState } from 'react';
import { ERRORTYPE, CAPA_TYPE, DECISION_OUTCOME, CAPA_STATUS } from '../../lib/optionSets';
import { minDeadlineDate, isoDate } from '../../lib/format';
import UserPicker from '../../components/UserPicker';
import MultiSelect from '../../components/MultiSelect';
import { loadDepartments, loadSpecialties } from '../../lib/lookups';
import Icon from '../../components/Icon';
import { useToast } from '../../lib/useToast';
import { useRequiredMarks } from '../../lib/useRequiredMarks';

/**
 * Required-field check for the dialogs. `check(missing)` reports whether all fields are filled; if not, it shows the
 * "Required fields missing" toast (same as the tabs) and marks the empty fields in red via `invalid` / `show`.
 */
function useRequiredCheck() {
  const { toast } = useToast();
  const marks = useRequiredMarks();
  return {
    ...marks,
    check(missing: string[]) {
      if (!missing.length) return true;
      toast('Required fields missing', `Please complete: ${missing.join('; ')}.`, 'alert');
      marks.flag();
      return false;
    },
  };
}

/** Without `onClose` the dialog is mandatory: no × button. */
function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose?: () => void; children: React.ReactNode }) {
  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <div className={'modal-overlay' + (open ? ' active' : '')}>
      <div className="modal-box" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-hdr">
          <div className="modal-title">{title}</div>
          {onClose ? (
            <button className="modal-close" onClick={onClose} aria-label="Close" title="Close">
              <Icon name="close" />
            </button>
          ) : null}
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export interface PitfallPayload {
  id?: string;
  description: string;
  errortype: number;
  causality: number;
  /** Responsible Department lookup (cr603_chklst_departments). */
  departmentId: string;
  departmentName: string;
  /** Responsible Specialty lookup (crd04_specialties). */
  specialtyId: string;
  specialtyName: string;
}

export function PitfallModal({
  open,
  initial,
  onCancel,
  onSave,
}: {
  open: boolean;
  initial?: PitfallPayload | null;
  onCancel: () => void;
  onSave: (p: PitfallPayload) => Promise<void>;
}) {
  const [description, setDescription] = useState('');
  const [errortype, setErrortype] = useState('');
  const [causality, setCausality] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [specialtyId, setSpecialtyId] = useState('');
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [specialtyIds, setSpecialtyIds] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const req = useRequiredCheck();
  const { reset: resetMarks } = req;

  useEffect(() => {
    loadDepartments()
      .then((rows) => {
        setDepartmentIds(rows.map((r) => r.id));
        setNames((cur) => ({ ...cur, ...Object.fromEntries(rows.map((r) => [r.id, r.name])) }));
      })
      .catch(() => setDepartmentIds([]));
    loadSpecialties()
      .then((rows) => {
        setSpecialtyIds(rows.map((r) => r.id));
        setNames((cur) => ({ ...cur, ...Object.fromEntries(rows.map((r) => [r.id, r.name])) }));
      })
      .catch(() => setSpecialtyIds([]));
  }, []);

  useEffect(() => {
    if (open) {
      resetMarks();
      setDescription(initial?.description || '');
      setErrortype(initial?.errortype != null ? String(initial.errortype) : '');
      setCausality(initial?.causality != null ? String(initial.causality) : '');
      setDepartmentId(initial?.departmentId || '');
      setSpecialtyId(initial?.specialtyId || '');
      // Saved values whose record is now inactive aren't in the option lists, so keep their names.
      setNames((cur) => ({
        ...(initial?.departmentId ? { [initial.departmentId]: initial.departmentName } : {}),
        ...(initial?.specialtyId ? { [initial.specialtyId]: initial.specialtyName } : {}),
        ...cur,
      }));
    }
  }, [open, initial, resetMarks]);

  async function save() {
    const missing: string[] = [];
    if (!description.trim()) missing.push('Description');
    if (errortype === '') missing.push('Error Type (PW)');
    if (causality === '') missing.push('Causality');
    if (!req.check(missing)) return;
    if (description.length > 2000) return;
    setSaving(true);
    try {
      await onSave({
        id: initial?.id,
        description: description.trim(),
        errortype: parseInt(errortype, 10),
        causality: parseInt(causality, 10),
        departmentId,
        departmentName: departmentId ? names[departmentId] || '' : '',
        specialtyId,
        specialtyName: specialtyId ? names[specialtyId] || '' : '',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title={initial?.id ? 'Edit Pitfall' : 'Add Pitfall'} onClose={onCancel}>
      <div className={'field' + req.invalid(!description.trim())}>
        <label className="field-lbl">Description <span className="nr-required">*</span></label>
        <textarea className="field-input" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className={'field' + req.invalid(errortype === '')}>
        <label className="field-lbl">Error Type (PW) <span className="nr-required">*</span></label>
        <div className="select-wrap">
          <select className="field-input" value={errortype} onChange={(e) => setErrortype(e.target.value)}>
            <option value="">Select…</option>
            {ERRORTYPE.map(([v, l]) => (
              <option value={v} key={v}>
                {l}
              </option>
            ))}
          </select>
          <span className="sel-arrow">▼</span>
        </div>
      </div>
      <div className={'field' + req.invalid(causality === '')}>
        <label className="field-lbl">Causality <span className="nr-required">*</span></label>
        <div className="select-wrap">
          <select className="field-input" value={causality} onChange={(e) => setCausality(e.target.value)}>
            <option value="">Select…</option>
            <option value="415920000">Contributing</option>
            <option value="415920001">Non-Contributing</option>
          </select>
          <span className="sel-arrow">▼</span>
        </div>
      </div>
      <div className="field">
        <label className="field-lbl">Responsible Department</label>
        <MultiSelect
          single
          searchable
          placeholder="Select department…"
          options={departmentIds}
          labels={names}
          selected={departmentId ? [departmentId] : []}
          onChange={(v) => setDepartmentId(v[0] || '')}
        />
      </div>
      <div className="field">
        <label className="field-lbl">Responsible Specialty</label>
        <MultiSelect
          single
          searchable
          placeholder="Select specialty…"
          options={specialtyIds}
          labels={names}
          selected={specialtyId ? [specialtyId] : []}
          onChange={(v) => setSpecialtyId(v[0] || '')}
        />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={save} disabled={saving}>
          <Icon name={saving ? 'spinner' : 'save'} spin={saving} /> {saving ? 'Saving…' : 'Save Pitfall'}
        </button>
      </div>
    </Modal>
  );
}

export interface CapaActionPayload {
  id?: string;
  type: number;
  decisionOutcome: number;
  action: string;
  /** Linked Pitfalls: ids of the case's pitfalls (morbidit_morbiditypitfalls) from the MAI Scoring Pitfall Register. */
  pitfallIds: string[];
  ownerId: string;
  ownerName: string;
  managerId: string;
  managerName: string;
  deadline: string;
  status: number;
}

export function CapaActionModal({
  open,
  initial,
  pitfallOptions,
  onCancel,
  onSave,
}: {
  open: boolean;
  initial?: Partial<CapaActionPayload> | null;
  /** The case's pitfalls to link, labelled "Description — Causality". */
  pitfallOptions: { id: string; label: string }[];
  onCancel: () => void;
  onSave: (p: CapaActionPayload) => Promise<void>;
}) {
  const [type, setType] = useState('');
  const [decisionOutcome, setDecisionOutcome] = useState('');
  const [action, setAction] = useState('');
  const [pitfallIds, setPitfallIds] = useState<string[]>([]);
  const [ownerId, setOwnerId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [managerId, setManagerId] = useState('');
  const [managerName, setManagerName] = useState('');
  const [deadline, setDeadline] = useState('');
  const [status, setStatus] = useState('415920000');
  const [saving, setSaving] = useState(false);
  const req = useRequiredCheck();
  const { reset: resetMarks } = req;

  useEffect(() => {
    if (open) {
      resetMarks();
      setType(initial?.type != null ? String(initial.type) : '');
      setDecisionOutcome(initial?.decisionOutcome != null ? String(initial.decisionOutcome) : '');
      setAction(initial?.action || '');
      setPitfallIds(initial?.pitfallIds || []);
      setOwnerId(initial?.ownerId || '');
      setOwnerName(initial?.ownerName || '');
      setManagerId(initial?.managerId || '');
      setManagerName(initial?.managerName || '');
      setDeadline(initial?.deadline ? isoDate(initial.deadline) : '');
      setStatus(initial?.status != null ? String(initial.status) : '415920000');
    }
  }, [open, initial, resetMarks]);

  async function save() {
    // Linked Pitfalls is required once the case has pitfalls to link.
    const pitfallsMissing = pitfallOptions.length > 0 && pitfallIds.length === 0;
    const missing: string[] = [];
    if (type === '') missing.push('CAPA Action Type');
    if (decisionOutcome === '') missing.push('Decision Outcome');
    if (!action.trim()) missing.push('Action');
    if (pitfallsMissing) missing.push('Linked Pitfalls');
    if (!ownerId) missing.push('Task Owner');
    if (!managerId) missing.push('Direct Task Owner Manager');
    if (!deadline) missing.push('Deadline');
    if (!req.check(missing)) return;
    if (action.length > 2000) return;
    setSaving(true);
    try {
      await onSave({
        id: initial?.id,
        type: parseInt(type, 10),
        decisionOutcome: parseInt(decisionOutcome, 10),
        action: action.trim(),
        pitfallIds,
        ownerId,
        ownerName,
        managerId,
        managerName,
        deadline,
        status: parseInt(status, 10),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title={initial?.id ? 'Edit CAPA Action' : 'Add CAPA Action'} onClose={onCancel}>
      <div className={'field' + req.invalid(type === '')}>
        <label className="field-lbl">CAPA Action Type <span className="nr-required">*</span></label>
        <div className="select-wrap">
          <select className="field-input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Select…</option>
            {CAPA_TYPE.map(([v, l]) => (
              <option value={v} key={v}>
                {l}
              </option>
            ))}
          </select>
          <span className="sel-arrow">▼</span>
        </div>
      </div>
      <div className={'field' + req.invalid(decisionOutcome === '')}>
        <label className="field-lbl">Decision Outcome <span className="nr-required">*</span></label>
        <div className="select-wrap">
          <select className="field-input" value={decisionOutcome} onChange={(e) => setDecisionOutcome(e.target.value)}>
            <option value="">Select…</option>
            {DECISION_OUTCOME.map(([v, l]) => (
              <option value={v} key={v}>
                {l}
              </option>
            ))}
          </select>
          <span className="sel-arrow">▼</span>
        </div>
      </div>
      <div className={'field' + req.invalid(!action.trim())}>
        <label className="field-lbl">Action <span className="nr-required">*</span></label>
        <textarea className="field-input" rows={2} maxLength={2000} value={action} onChange={(e) => setAction(e.target.value)} />
      </div>
      <div className={'field' + req.invalid(pitfallOptions.length > 0 && pitfallIds.length === 0)}>
        <label className="field-lbl">
          Linked Pitfalls{pitfallOptions.length ? <> <span className="nr-required">*</span></> : null}
        </label>
        {pitfallOptions.length ? (
          <MultiSelect
            searchable
            placeholder="Select pitfalls…"
            options={pitfallOptions.map((o) => o.id)}
            labels={Object.fromEntries(pitfallOptions.map((o) => [o.id, o.label]))}
            selected={pitfallIds}
            onChange={setPitfallIds}
          />
        ) : (
          <div className="field-hint">No pitfalls on this case yet. Add them in the MAI Scoring tab's Pitfall Register to link them here.</div>
        )}
      </div>
      <UserPicker label="Task Owner" required invalid={req.show && !ownerId} value={ownerId} valueName={ownerName} onChange={(id, name) => { setOwnerId(id); setOwnerName(name); }} />
      <UserPicker label="Direct Task Owner Manager" required invalid={req.show && !managerId} value={managerId} valueName={managerName} onChange={(id, name) => { setManagerId(id); setManagerName(name); }} />
      <div className="form-grid">
        <div className={'field' + req.invalid(!deadline)}>
          <label className="field-lbl">Deadline <span className="nr-required">*</span></label>
          <input className="field-input" type="date" min={minDeadlineDate()} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-lbl">Status</label>
          {/* Read-only: set to New on create and updated by Power Automate. */}
          <input
            className="field-input"
            value={CAPA_STATUS.find(([v]) => v === Number(status))?.[1] || '—'}
            disabled
            title="Status is updated automatically"
          />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={save} disabled={saving}>
          <Icon name={saving ? 'spinner' : 'save'} spin={saving} /> {saving ? 'Saving…' : 'Save Action'}
        </button>
      </div>
    </Modal>
  );
}

export interface PhysicianFeedbackPayload {
  id?: string;
  physicianName: string;
  specialtyId: string;
  specialtyName: string;
  feedback: string;
}

export function PhysicianFeedbackModal({
  open,
  initial,
  onCancel,
  onSave,
}: {
  open: boolean;
  initial?: PhysicianFeedbackPayload | null;
  onCancel: () => void;
  onSave: (p: PhysicianFeedbackPayload) => Promise<void>;
}) {
  const [physicianName, setPhysicianName] = useState('');
  const [specialtyId, setSpecialtyId] = useState('');
  const [specialtyIds, setSpecialtyIds] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const req = useRequiredCheck();
  const { reset: resetMarks } = req;

  // Specialties tagged "Default" only (see loadSpecialties).
  useEffect(() => {
    loadSpecialties()
      .then((rows) => {
        setSpecialtyIds(rows.map((r) => r.id));
        setNames((cur) => ({ ...cur, ...Object.fromEntries(rows.map((r) => [r.id, r.name])) }));
      })
      .catch(() => setSpecialtyIds([]));
  }, []);

  useEffect(() => {
    if (open) {
      resetMarks();
      setPhysicianName(initial?.physicianName || '');
      setSpecialtyId(initial?.specialtyId || '');
      setFeedback(initial?.feedback || '');
      // A saved specialty that is now inactive or untagged isn't in the option list, so keep its name.
      if (initial?.specialtyId) setNames((cur) => ({ [initial.specialtyId]: initial.specialtyName, ...cur }));
    }
  }, [open, initial, resetMarks]);

  async function save() {
    const missing: string[] = [];
    if (!physicianName.trim()) missing.push('Physician Name');
    if (!specialtyId) missing.push('Specialty');
    if (!feedback.trim()) missing.push('Treating Physician Feedback');
    if (!req.check(missing)) return;
    if (physicianName.length > 850 || feedback.length > 2000) return;
    setSaving(true);
    try {
      await onSave({ id: initial?.id, physicianName: physicianName.trim(), specialtyId, specialtyName: names[specialtyId] || '', feedback: feedback.trim() });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title={initial?.id ? 'Edit Physician Feedback' : 'Add Physician Feedback'} onClose={onCancel}>
      <div className={'field' + req.invalid(!physicianName.trim())}>
        <label className="field-lbl">Physician Name <span className="nr-required">*</span></label>
        <input className="field-input" type="text" maxLength={850} value={physicianName} onChange={(e) => setPhysicianName(e.target.value)} />
      </div>
      <div className={'field' + req.invalid(!specialtyId)}>
        <label className="field-lbl">Specialty <span className="nr-required">*</span></label>
        <MultiSelect
          single
          searchable
          placeholder="Select specialty…"
          options={specialtyIds}
          labels={names}
          selected={specialtyId ? [specialtyId] : []}
          onChange={(v) => setSpecialtyId(v[0] || '')}
        />
      </div>
      <div className={'field' + req.invalid(!feedback.trim())}>
        <label className="field-lbl">Treating Physician Feedback <span className="nr-required">*</span></label>
        <textarea className="field-input" rows={3} maxLength={2000} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={save} disabled={saving}>
          <Icon name={saving ? 'spinner' : 'save'} spin={saving} /> {saving ? 'Saving…' : 'Save Feedback'}
        </button>
      </div>
    </Modal>
  );
}

export interface AdditionalRemarkPayload {
  id?: string;
  userId: string;
  userName: string;
  feedback: string;
}

export function AdditionalRemarkModal({
  open,
  initial,
  onCancel,
  onSave,
}: {
  open: boolean;
  initial?: AdditionalRemarkPayload | null;
  onCancel: () => void;
  onSave: (p: AdditionalRemarkPayload) => Promise<void>;
}) {
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const req = useRequiredCheck();
  const { reset: resetMarks } = req;

  useEffect(() => {
    if (open) {
      resetMarks();
      setUserId(initial?.userId || '');
      setUserName(initial?.userName || '');
      setFeedback(initial?.feedback || '');
    }
  }, [open, initial, resetMarks]);

  async function save() {
    const missing: string[] = [];
    if (!userId) missing.push('User');
    if (!feedback.trim()) missing.push('User Feedback');
    if (!req.check(missing)) return;
    if (feedback.length > 2000) return;
    setSaving(true);
    try {
      await onSave({ id: initial?.id, userId, userName, feedback: feedback.trim() });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title={initial?.id ? 'Edit Additional Remark' : 'Add Additional Remark'} onClose={onCancel}>
      <UserPicker label="User" required invalid={req.show && !userId} value={userId} valueName={userName} onChange={(id, name) => { setUserId(id); setUserName(name); }} />
      <div className={'field' + req.invalid(!feedback.trim())} style={{ marginTop: 14 }}>
        <label className="field-lbl">User Feedback <span className="nr-required">*</span></label>
        <textarea className="field-input" rows={3} maxLength={2000} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={save} disabled={saving}>
          <Icon name={saving ? 'spinner' : 'save'} spin={saving} /> {saving ? 'Saving…' : 'Save Remark'}
        </button>
      </div>
    </Modal>
  );
}

/** Mandatory dialog shown when a case is Overdue: the Delay Reason must be entered before work can continue. */
export function DelayReasonModal({ open, onLeave, onSave }: { open: boolean; onLeave: () => void; onSave: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const req = useRequiredCheck();
  const { reset: resetMarks } = req;

  useEffect(() => {
    if (open) {
      setReason('');
      resetMarks();
    }
  }, [open, resetMarks]);

  async function save() {
    if (saving || !req.check(reason.trim() ? [] : ['Delay Reason'])) return;
    setSaving(true);
    try {
      await onSave(reason.trim());
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title="Case Overdue">
      <div className="delay-callout">
        <Icon name="alertTriangle" />
        <span>You are delayed in discussing this case. Kindly mention the reason for the delay so you can follow up.</span>
      </div>
      <div className="field">
        <label className="field-lbl" htmlFor="delay-reason-input">
          Delay Reason <span className="nr-required">*</span>
        </label>
        <textarea
          id="delay-reason-input"
          className="field-input"
          rows={4}
          maxLength={2000}
          placeholder="Write the reason for the delay…"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
        />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={onLeave}>
          Back to Case Registry
        </button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={save} disabled={!reason.trim() || saving}>
          <Icon name={saving ? 'spinner' : 'save'} spin={saving} /> {saving ? 'Saving…' : 'Submit Delay Reason'}
        </button>
      </div>
    </Modal>
  );
}

/** Asks before leaving a tab that has unsaved changes: save them, discard them, or stay on the tab. */
export function UnsavedChangesModal({
  open,
  tabLabel,
  saving,
  onSave,
  onDiscard,
  onStay,
}: {
  open: boolean;
  tabLabel: string;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  return (
    <Modal open={open} title="Unsaved changes" onClose={saving ? undefined : onStay}>
      <div className="delay-callout">
        <Icon name="alertTriangle" />
        <span>You have unsaved changes on {tabLabel}. Do you want to save them before leaving?</span>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={onStay} disabled={saving}>
          Stay
        </button>
        <button className="btn btn-outline btn-sm btn-discard" style={{ flex: 1 }} onClick={onDiscard} disabled={saving}>
          Discard
        </button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={onSave} disabled={saving}>
          <Icon name={saving ? 'spinner' : 'save'} spin={saving} /> {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </Modal>
  );
}

/** In-app replacement for window.confirm, styled like the other Case Details dialogs. */
export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** For removals: red callout and confirm button. */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel}>
      <div className={'delay-callout' + (danger ? ' danger' : '')}>
        <Icon name={danger ? 'trash' : 'alertTriangle'} />
        <span>{message}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} style={{ flex: 1 }} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
