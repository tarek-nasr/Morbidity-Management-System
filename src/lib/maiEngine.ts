import { FIRST_TIME, PW, REPEATED_NEG } from './optionSets';
import { round2 } from './format';

export interface PitfallLike {
  morbidit_morbiditypitfallsid: string;
  morbidit_description?: string;
  morbidit_errortype?: number | string;
  morbidit_causality?: number | string;
  _morbidit_responsibledepartment_value?: string;
  morbidit_responsibledepartmentname?: string;
  _morbidit_responsiblespecialty_value?: string;
  morbidit_responsiblespecialtyname?: string;
}

/** "Description — Contributing / Non-Contributing", used wherever a pitfall is picked or listed (e.g. CAPA Linked Pitfalls). */
export function pitfallLabel(p: PitfallLike): string {
  return `${p.morbidit_description || 'Pitfall'} — ${Number(p.morbidit_causality) === 415920000 ? 'Contributing' : 'Non-Contributing'}`;
}

export interface ScoredPitfall extends PitfallLike {
  score: number | null;
}

export interface MaiResult {
  S: number | null;
  soiTotal: number | null;
  mult: number | null;
  soiScore: number | null;
  complete: boolean;
  pitfalls: ScoredPitfall[];
  pitfallTotal: number;
  mai: number;
}

function toScale(v?: number | null): number | null {
  return v != null ? v - 415920000 + 1 : null;
}

export function pitfallScore(errortype: number | undefined, causality: number | undefined, S: number | null, mult: number | null): number | null {
  if (mult == null || S == null) return null;
  const pw = errortype != null && PW[errortype] != null ? PW[errortype] : 0;
  let score = 0;
  if (causality === 415920000) {
    score = pw * S * mult;
  } else if (causality === 415920001) {
    if (errortype === 415920000) score = 0;
    else if (errortype != null && FIRST_TIME.includes(errortype)) score = pw * 1 * mult;
    else if (errortype != null && REPEATED_NEG.includes(errortype)) score = pw * 2 * mult;
  }
  return round2(score);
}

export function computeMAI(
  mai: { morbidit_severityofmorbiditys?: number; morbidit_physiologicstatus?: number; morbidit_priorcomplicationstatus?: number; morbidit_comorbidityburden?: number } | null,
  pitfalls: PitfallLike[]
): MaiResult {
  const S = toScale(mai?.morbidit_severityofmorbiditys);
  const p1 = toScale(mai?.morbidit_physiologicstatus);
  const p2 = toScale(mai?.morbidit_priorcomplicationstatus);
  const p3 = toScale(mai?.morbidit_comorbidityburden);
  const complete = p1 != null && p2 != null && p3 != null;
  let soiTotal: number | null = null;
  let mult: number | null = null;
  let soiScore: number | null = null;
  if (complete) {
    soiTotal = (p1 as number) + (p2 as number) + (p3 as number);
    mult = soiTotal <= 5 ? 1.0 : soiTotal <= 8 ? 0.6 : 0.4;
    soiScore = mult;
  }

  let pitfallTotal = 0;
  const scored: ScoredPitfall[] = pitfalls.map((p) => {
    const errortype = typeof p.morbidit_errortype === 'string' ? parseInt(p.morbidit_errortype, 10) : p.morbidit_errortype;
    const causality = typeof p.morbidit_causality === 'string' ? parseInt(p.morbidit_causality, 10) : p.morbidit_causality;
    const score = pitfallScore(errortype, causality, S, mult) ?? 0;
    pitfallTotal += score;
    return { ...p, score: round2(score) };
  });
  pitfallTotal = round2(pitfallTotal);

  return { S, soiTotal, mult, soiScore, complete, pitfalls: scored, pitfallTotal, mai: pitfallTotal };
}

export const RISK_BUCKETS = [
  { key: 'minor', label: 'Minor Risk', range: '1 – 10', bg: 'var(--ds-color-status-success-bg)', fg: 'var(--ds-color-status-success)' },
  { key: 'moderate', label: 'Moderate Risk', range: '11 – 30', bg: 'var(--ds-color-status-pending-bg)', fg: 'var(--ds-color-status-pending)' },
  { key: 'high', label: 'High Risk', range: '31 – 60', bg: 'var(--ds-color-status-high-bg)', fg: 'var(--ds-color-status-high)' },
  { key: 'critical', label: 'Critical Risk', range: '61 – 99', bg: 'var(--ds-color-status-urgent-bg)', fg: 'var(--ds-color-status-urgent)' },
  { key: 'extreme', label: 'Extreme Risk', range: '100', bg: 'var(--ds-color-destructive)', fg: '#FFFFFF' },
] as const;

export function riskBucketKey(score: number | null | undefined): string | null {
  if (score == null) return null;
  if (score >= 100) return 'extreme';
  if (score >= 61) return 'critical';
  if (score >= 31) return 'high';
  if (score >= 11) return 'moderate';
  return 'minor';
}
