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

// "Default" option of the multi-select Specialty Tag choice (cr18c_tag).
const SPECIALTY_TAG_DEFAULT = 129990002;

// Multi-select choices may arrive as an array or as a comma-separated string ("1,2").
function hasTag(value: unknown, tag: number): boolean {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : value == null ? [] : [value];
  return values.some((v) => Number(v) === tag);
}

/** Active rows of the Specialties table (crd04_specialties) tagged "Default". */
export function loadSpecialties(): Promise<LookupOption[]> {
  if (!specialtiesPromise) {
    specialtiesPromise = timed(
      'Lookups: specialties',
      Crd04_specialtiesesService.getAll({ select: ['crd04_specialtiesid', 'crd04_title', 'cr18c_tag'], filter: 'statecode eq 0', orderBy: ['crd04_title'], top: 5000 })
    )
      .then((res) =>
        sortByName(
          (res.data || [])
            .filter((r) => hasTag(r.cr18c_tag, SPECIALTY_TAG_DEFAULT))
            .map((r) => ({ id: r.crd04_specialtiesid, name: r.crd04_title || '' }))
        )
      )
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
