import { Ipd_visitsService } from '../generated/services/Ipd_visitsService';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import { odataEscape } from './format';

export type SearchScope = 'all' | 'mrn' | 'code' | 'name' | 'phone';

const SELECT = [
  'ipd_visitid',
  'ipd_name',
  'ipd_patientcode',
  'sickleav_patientname',
  'ipd_bu',
  'cpg_phonenumber',
  'cpg_patientage',
  'ipd_accommodationstartdate',
  'ipd_diagnosis',
  'ipd_mainspecialty',
  'ipd_doctorname',
  'ipd_actualclass',
];

export async function searchPatients(scope: SearchScope, term: string): Promise<Ipd_visits[]> {
  const q = odataEscape(term.trim());
  const filters: string[] = [];
  if (scope === 'mrn' || scope === 'all') filters.push(`contains(ipd_name,'${q}')`);
  if (scope === 'code' || scope === 'all') filters.push(`contains(ipd_patientcode,'${q}')`);
  if (scope === 'name' || scope === 'all') filters.push(`contains(sickleav_patientname,'${q}')`);
  if (scope === 'phone' || scope === 'all') filters.push(`contains(cpg_phonenumber,'${q}')`);
  if (scope === 'all') filters.push(`contains(ipd_bu,'${q}')`);
  if (!filters.length) filters.push(`contains(ipd_name,'${q}')`);

  const res = await Ipd_visitsService.getAll({
    select: SELECT,
    filter: `(${filters.join(' or ')})`,
    top: 10,
  });
  return res.data || [];
}

export async function getPatientById(id: string): Promise<Ipd_visits | null> {
  try {
    const res = await Ipd_visitsService.get(id, { select: SELECT });
    return res.data || null;
  } catch {
    return null;
  }
}

export async function getPatientsByIds(ids: string[]): Promise<Record<string, Ipd_visits>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map: Record<string, Ipd_visits> = {};
  if (!unique.length) return map;
  const chunkSize = 30;
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += chunkSize) chunks.push(unique.slice(i, i + chunkSize));
  const pages = await Promise.all(
    chunks.map((slice) => {
      const filter = '(' + slice.map((id) => `ipd_visitid eq ${id}`).join(' or ') + ')';
      return Ipd_visitsService.getAll({ select: SELECT, filter, top: slice.length });
    })
  );
  pages.forEach((res) => (res.data || []).forEach((p) => { map[p.ipd_visitid] = p; }));
  return map;
}
