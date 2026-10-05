import { Crd04_specialtiesesService } from '../generated/services/Crd04_specialtiesesService';
import { Cr603_chklst_departmentsesService } from '../generated/services/Cr603_chklst_departmentsesService';
import { timed } from './timing';

export interface LookupOption {
  id: string;
  name: string;
}

// Reference lists rarely change, so load each once per session.
let specialtiesPromise: Promise<LookupOption[]> | null = null;
let departmentsPromise: Promise<LookupOption[]> | null = null;

function sortByName(rows: LookupOption[]): LookupOption[] {
  return rows.filter((r) => r.name).sort((a, b) => a.name.localeCompare(b.name));
}

/** Active rows of the Specialties table (crd04_specialties). */
export function loadSpecialties(): Promise<LookupOption[]> {
  if (!specialtiesPromise) {
    specialtiesPromise = timed(
      'Lookups: specialties',
      Crd04_specialtiesesService.getAll({ select: ['crd04_specialtiesid', 'crd04_title'], filter: 'statecode eq 0', orderBy: ['crd04_title'], top: 5000 })
    )
      .then((res) => sortByName((res.data || []).map((r) => ({ id: r.crd04_specialtiesid, name: r.crd04_title || '' }))))
      .catch((e) => {
        specialtiesPromise = null;
        throw e;
      });
  }
  return specialtiesPromise;
}

/** Active rows of the Departments table (cr603_chklst_departments). */
export function loadDepartments(): Promise<LookupOption[]> {
  if (!departmentsPromise) {
    departmentsPromise = timed(
      'Lookups: departments',
      Cr603_chklst_departmentsesService.getAll({
        select: ['cr603_chklst_departmentsid', 'cr603_department'],
        filter: 'statecode eq 0',
        orderBy: ['cr603_department'],
        top: 5000,
      })
    )
      .then((res) => sortByName((res.data || []).map((r) => ({ id: r.cr603_chklst_departmentsid, name: r.cr603_department || '' }))))
      .catch((e) => {
        departmentsPromise = null;
        throw e;
      });
  }
  return departmentsPromise;
}
