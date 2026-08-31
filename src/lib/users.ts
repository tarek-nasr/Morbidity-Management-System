import { SystemusersService } from '../generated/services/SystemusersService';
import { odataEscape } from './format';

export interface UserLite {
  id: string;
  fullname: string;
  title?: string;
}

export async function searchUsers(query: string): Promise<UserLite[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const qe = odataEscape(q);
  const res = await SystemusersService.getAll({
    select: ['systemuserid', 'fullname', 'title'],
    filter: `contains(fullname,'${qe}') and isdisabled eq false`,
    orderBy: ['fullname'],
    top: 20,
  });
  return (res.data || []).map((u) => ({ id: u.systemuserid, fullname: u.fullname || '', title: u.title }));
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
