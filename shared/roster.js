// บุคคลในคดี: รายชื่อทุกคนในคดีพร้อมตำแหน่ง (โจทก์ จำเลย โจทก์ร่วม ทนายความ ผู้รับมอบอำนาจ …) ในที่เดียว
// ไม่เก็บข้อมูลซ้ำ — คู่ความอยู่ที่ c.parties · ทนายความหลัก c.counsel · ผู้รับมอบอำนาจหลัก c.proxy.holder
// คนที่เกินจากช่องหลัก (ทนายความ/ผู้รับมอบอำนาจคนที่สองขึ้นไป) อยู่ที่ c.team: [{ id, as: 'counsel' | 'proxy', ...ข้อมูลบุคคล }]
import { newParty, newCase, uid, partyName, partyLabel, partyPreset, roleWord, sideOf, cleanRoleNo, roleTakesNo, counselOffice, PARTY_TITLES } from './model.js';
import { FILER_ROLES, detailsFromParty, parseFiler, filerFullName, defaultPrincipalFor } from './petition-filer.js';

const TITLE_SIDE = { 'โจทก์ร่วม': 'plaintiff', 'จำเลยร่วม': 'defendant', 'ผู้ตาย': 'defendant', 'ผู้ต้องหา': 'defendant', 'ผู้ถูกกล่าวหา': 'defendant', 'ผู้คัดค้าน': 'defendant' };
const sideWord = (c) => (sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์');
const shownSide = (c) => roleWord(c, sideOf(c)) || sideWord(c);
const named = (p) => !!(p && (p.kind === 'juristic' ? String(p.name || '').trim() : String(p.first || p.last || '').trim()));
const same = (s) => String(s || '').replace(/\s+/g, '');

/** ตำแหน่งที่เลือกได้ในคดีนี้ [[key, คำที่แสดง]] */
export function rosterRoles(c) {
  const A = roleWord(c, 'plaintiff'), B = roleWord(c, 'defendant'), pd = partyPreset(c).key === 'pd', used = new Set([A, B]);
  const titles = PARTY_TITLES.map(([k]) => k).filter((k) => k && !used.has(k) && (pd || !/ร่วม$/.test(k)));
  const first = titles.filter((k) => k === 'โจทก์ร่วม'), rest = titles.filter((k) => k !== 'โจทก์ร่วม');
  return [['plaintiff', A], ...(B ? [['defendant', B]] : []), ...first.map((k) => ['title:' + k, k]),
    ['counsel', `ทนายความ${shownSide(c)}`], ['proxy', `ผู้รับมอบอำนาจ${shownSide(c)}`], ...rest.map((k) => ['title:' + k, k])];
}

/** ทุกคนในคดีที่มีชื่อแล้ว: key, base (ที่ผูกช่องกรอก), p (ข้อมูล), role (key ตำแหน่ง), label (คำที่พิมพ์ในเอกสาร), filer (สถานะผู้ยื่น) */
export function caseRoster(c) {
  if (!c) return [];
  const out = [], w = sideWord(c), shown = shownSide(c);
  (c.parties || []).forEach((p, i) => {
    if (!named(p)) return;
    const title = String(p.title || '').trim(), label = partyLabel(c, p);
    const base = title || (p.role === 'plaintiff' ? 'โจทก์' : 'จำเลย');
    const known = FILER_ROLES.includes(base);
    out.push({ key: 'party-' + p.id, kind: 'party', base: `parties.${i}`, p, name: partyName(p), role: title ? 'title:' + title : p.role, label,
      filer: { role: known ? base : 'อื่น ๆ', roleOther: known ? '' : base, roleNo: roleTakesNo(base) ? cleanRoleNo((/ที่\s*(\d+)$/.exec(label) || [])[1]) : '' } });
  });
  const add = (key, base, p, as) => named(p) && out.push({ key, kind: as, base, p, name: partyName(p), role: as,
    label: `${as === 'counsel' ? 'ทนายความ' : 'ผู้รับมอบอำนาจ'}${shown}`, filer: { role: `${as === 'counsel' ? 'ทนาย' : 'ผู้รับมอบอำนาจ'}${w}`, roleOther: '', roleNo: '' } });
  if (c.counsel?.enabled) add('counsel', 'counsel', c.counsel, 'counsel');
  add('proxy', 'proxy.holder', c.proxy?.holder, 'proxy');
  (c.team || []).forEach((p, i) => add('team-' + p.id, `team.${i}`, p, p.as === 'proxy' ? 'proxy' : 'counsel'));
  return out;
}
export const rosterPerson = (c, key) => caseRoster(c).find((x) => x.key === key) || null;

/** ข้อมูลบุคคล (ที่อยู่/ติดต่อของทนายความ = สำนักงาน) สำหรับเติมลงช่องอื่น เช่น ผู้รับมอบฉันทะ */
export const rosterData = (e) => (e?.kind === 'counsel' ? { ...e.p, ...counselOffice(e.p) } : e?.p);

/** ผู้ยื่นเอกสารจากบุคคลในคดี — ชื่อ รายละเอียด และตำแหน่งมาพร้อมกัน → { ok, filer, error } */
export function filerFromRoster(c, e) {
  if (!e) return { ok: false, error: 'ไม่พบบุคคลนี้ในคดี' };
  return parseFiler({ ...detailsFromParty(e.p), ...e.filer, principal: defaultPrincipalFor(e.filer.role, c) }, c);
}
/** บุคคลในคดีที่ชื่อ-สกุลตรงกัน (ไม่ดูคำนำหน้า) — ตรงมากกว่าหนึ่งคนถือว่าไม่ชัด คืน null */
export function rosterByName(c, first, last) {
  const f = same(first), l = same(last);
  if (!f || !l) return null;
  const hit = caseRoster(c).filter((e) => e.p.kind !== 'juristic' && same(e.p.first) === f && same(e.p.last) === l);
  return hit.length === 1 ? hit[0] : null;
}
/** บุคคลที่เป็นผู้ยื่นของคำร้องฉบับนี้ (ชื่อและสถานะตรงกัน) */
export function rosterOfFiler(c, m) {
  const nm = same(filerFullName({ prefix: m?.filerPrefix, first: m?.filerFirst, last: m?.filerLast, name: m?.filerName }));
  return nm ? caseRoster(c).find((e) => same(e.name) === nm && e.filer.role === m.filerRole && (!e.filer.roleNo || !cleanRoleNo(m.filerRoleNo) || e.filer.roleNo === cleanRoleNo(m.filerRoleNo))) || null : null;
}

const blankAddr = () => newParty().address;
/** ใส่บุคคลลงตำแหน่ง — เติมช่องว่างที่มีอยู่ก่อน แล้วค่อยเพิ่มใหม่ ; คืน key ของคนนั้น */
export function placePerson(c, data, role) {
  const d = structuredClone(data || {});
  for (const k of ['id', 'role', 'title', 'roleNo', 'as', 'enabled']) delete d[k];
  if (role === 'counsel' || role === 'proxy') {
    const main = role === 'counsel' ? (c.counsel?.enabled && named(c.counsel)) : named(c.proxy?.holder);
    if (!main && role === 'counsel') {
      const b = newCase(c.type).counsel;
      c.counsel = { ...b, ...d, enabled: true, date: { ...b.date, ...(c.counsel?.date || {}) }, address: { ...b.address, ...(d.address || {}) }, home: { ...b.home, ...(d.home || {}) } };
      return 'counsel';
    }
    const full = { ...newParty('proxy'), ethnicity: '', nationality: '', ...d, address: { ...blankAddr(), ...(d.address || {}) } };
    if (!main) { c.proxy = { purpose: '', ...(c.proxy || {}), holder: full }; return 'proxy'; }
    const t = { ...full, id: uid(), as: role }; delete t.role;
    (c.team ||= []).push(t);
    return 'team-' + t.id;
  }
  const title = role.startsWith('title:') ? role.slice(6) : '';
  const side = title ? (TITLE_SIDE[title] || 'plaintiff') : role;
  const off = d.officeSame || d.home ? counselOffice(d) : null; // เดิมเป็นทนายความ: ใช้ที่อยู่สำนักงานเป็นที่อยู่
  const p = { ...newParty(side), ...d, ...(off ? { address: off.address, phone: off.phone || d.phone || '', fax: off.fax || '', email: off.email || '' } : {}), role: side, id: uid(), title };
  p.address = { ...blankAddr(), ...(p.address || {}) };
  const at = title ? -1 : c.parties.findIndex((x) => x.role === side && !named(x) && !String(x.title || '').trim());
  if (at >= 0) { p.id = c.parties[at].id; c.parties[at] = p; } else c.parties.push(p);
  return 'party-' + p.id;
}

/** เอาบุคคลออกจากตำแหน่ง — ช่องหลักว่างแล้วเลื่อนคนถัดไปในทีมขึ้นมา ; ฝ่ายที่ไม่เหลือใครคงการ์ดว่างไว้หนึ่งใบ */
export function removePerson(c, key) {
  const e = rosterPerson(c, key);
  if (!e) return null;
  if (e.kind === 'party') {
    const i = c.parties.indexOf(e.p), side = e.p.role;
    c.parties.splice(i, 1);
    if (!c.parties.some((x) => x.role === side)) c.parties.splice(side === 'plaintiff' ? 0 : c.parties.length, 0, newParty(side));
    return e.p;
  }
  if (key.startsWith('team-')) { c.team = c.team.filter((x) => x !== e.p); return e.p; }
  if (key === 'counsel') c.counsel = { ...newCase(c.type).counsel, date: c.counsel.date }; else c.proxy = { ...c.proxy, holder: newParty('proxy') };
  const next = (c.team || []).find((x) => (x.as === 'proxy' ? 'proxy' : 'counsel') === key);
  if (next) { c.team = c.team.filter((x) => x !== next); placePerson(c, next, key); }
  return e.p;
}

/** เปลี่ยนตำแหน่ง: ย้ายข้อมูลทั้งชุด แล้วแก้สถานะในคำร้องที่ยังไม่ยื่นและบัญชีพยานที่ใช้คนนี้อยู่ ; คืน { key, motions } */
export function moveRole(c, key, role) {
  const e = rosterPerson(c, key);
  if (!e || e.role === role) return { key, motions: 0 };
  if (e.p.kind === 'juristic' && role === 'counsel') return { key, motions: 0, error: 'นิติบุคคลเป็นทนายความไม่ได้' };
  const mine = (c.motions || []).filter((m) => !m.filed && rosterOfFiler(c, m)?.key === key);
  const s = c.witnessSubmitter, sub = s && same(s.name) === same(e.name) && s.role === e.filer.role;
  const data = removePerson(c, key);
  const to = placePerson(c, data, role), now = rosterPerson(c, to);
  for (const m of mine) Object.assign(m, { filerRole: now.filer.role, filerRoleOther: now.filer.roleOther, filerRoleNo: now.filer.roleNo, filerPrincipal: defaultPrincipalFor(now.filer.role, c), filerAutoFrom: '' });
  if (sub) Object.assign(s, { role: now.filer.role, roleOther: now.filer.roleOther, roleNo: now.filer.roleNo });
  return { key: to, motions: mine.length };
}

/** ผู้มอบอำนาจในใบมอบอำนาจ = คู่ความฝั่งที่ยื่น (ไม่รวมฐานะเฉพาะตัว) — ลำดับจากป้าย “ที่ N” */
const grantors = (c) => caseRoster(c).filter((e) => e.kind === 'party' && e.role === sideOf(c));
export function grantorKey(c) {
  const list = grantors(c), no = cleanRoleNo(c.proxy?.grantorNo);
  return ((no && list.find((e) => e.filer.roleNo === no)) || list[0])?.key || '';
}
export const canGrant = (c, key) => grantors(c).some((e) => e.key === key);
export function setGrantor(c, key) {
  const list = grantors(c), e = list.find((x) => x.key === key);
  if (e) c.proxy = { ...(c.proxy || {}), grantorNo: e === list[0] ? '' : e.filer.roleNo };
}
