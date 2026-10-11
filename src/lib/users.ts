import { SystemusersService } from '../generated/services/SystemusersService';
import { BusinessunitsService } from '../generated/services/BusinessunitsService';
import { odataEscape } from './format';

export interface UserLite {
  id: string;
  fullname: string;
  title?: string;
  email?: string;
  businessUnit?: string;
}

export async function searchUsers(query: string): Promise<UserLite[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const qe = odataEscape(q);
  const res = await SystemusersService.getAll({
    select: ['systemuserid', 'fullname', 'title', 'jobtitle', 'internalemailaddress', '_businessunitid_value'],
    filter: `(contains(fullname,'${qe}') or contains(internalemailaddress,'${qe}')) and isdisabled eq false`,
    orderBy: ['fullname'],
    top: 20,
  });
  const rows = res.data || [];
  const buNames = await getBusinessUnitNames(rows.map((u) => u._businessunitid_value).filter((v): v is string => !!v));
  return rows.map((u) => ({
    id: u.systemuserid,
    fullname: u.fullname || '',
    title: u.title || u.jobtitle,
    email: u.internalemailaddress,
    businessUnit: (u._businessunitid_value && buNames[u._businessunitid_value]) || u.businessunitidname,
  }));
}

// Business units rarely change, so names are cached for the session.
const buNameCache: Record<string, string> = {};

async function getBusinessUnitNames(ids: string[]): Promise<Record<string, string>> {
  const missing = Array.from(new Set(ids)).filter((id) => !(id in buNameCache));
  if (missing.length) {
    try {
      const res = await BusinessunitsService.getAll({
        select: ['businessunitid', 'name'],
        filter: '(' + missing.map((id) => `businessunitid eq ${id}`).join(' or ') + ')',
        top: missing.length,
      });
      (res.data || []).forEach((b) => { buNameCache[b.businessunitid] = b.name || ''; });
    } catch {
      // BU is display-only; show the user without it rather than failing the search.
    }
  }
  return buNameCache;
}

/** Job title of the signed-in user, looked up by their Entra (Azure AD) object id. */
export async function getJobTitleByObjectId(objectId: string): Promise<string | undefined> {
  const res = await SystemusersService.getAll({
    select: ['systemuserid', 'jobtitle', 'title'],
    filter: `azureactivedirectoryobjectid eq ${objectId}`,
    top: 1,
  });
  const u = res.data?.[0];
  return u?.jobtitle || u?.title || undefined;
}

/** Loads a page of active users (used to hydrate user pickers with a starter list / resolve ids to names). */
export async function loadUsers(top = 200): Promise<UserLite[]> {
  const res = await SystemusersService.getAll({
    select: ['systemuserid', 'fullname'],
    filter: 'isdisabled eq false and accessmode eq 0',
    orderBy: ['fullname'],
    top,
  });
  return (res.data || []).map((u) => ({ id: u.systemuserid, fullname: u.fullname || '' }));
}

export async function getUsersByIds(ids: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map: Record<string, string> = {};
  if (!unique.length) return map;
  const chunkSize = 40;
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += chunkSize) chunks.push(unique.slice(i, i + chunkSize));
  const pages = await Promise.all(
    chunks.map((slice) => {
      const filter = '(' + slice.map((id) => `systemuserid eq ${id}`).join(' or ') + ')';
      return SystemusersService.getAll({ select: ['systemuserid', 'fullname'], filter, top: slice.length });
    })
  );
  pages.forEach((res) => (res.data || []).forEach((u) => { map[u.systemuserid] = u.fullname || ''; }));
  return map;
}
