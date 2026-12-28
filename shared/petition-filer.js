// ผู้ยื่นคำร้อง — ใช้ร่วมกันทั้งฟอร์ม แบบพิมพ์ และ API ร่างคำร้อง
import { partyName, plaintiffs, defendants, withRoleNo, roleTakesNo, cleanRoleNo, counselOffice } from './model.js';
import { validCitizenId, formatCitizenId, toThaiDigits, toArabicDigits } from './thai.js';

export const FILER_ROLES = [
  'จำเลย',
  'โจทก์',
  'ผู้ร้อง',
  'ผู้รับมอบอำนาจจำเลย',
  'ผู้รับมอบอำนาจโจทก์',
  'ผู้แทนโดยชอบธรรมจำเลย',
  'ผู้แทนโดยชอบธรรมโจทก์',
  'ผู้รับมอบอำนาจ',
  'ผู้แทนโดยชอบธรรม',
  'ทนายจำเลย',
  'ทนายโจทก์',
  'ผู้ร้องสอด',
  'ผู้คัดค้าน',
  'โจทก์ร่วม',
  'จำเลยร่วม',
  'ผู้ต้องหา',
  'ผู้ถูกกล่าวหา',
  'อื่น ๆ',
];

export const FILER_ROLES_WITH_PRINCIPAL = [
  'ผู้รับมอบอำนาจจำเลย',
  'ผู้รับมอบอำนาจโจทก์',
  'ผู้แทนโดยชอบธรรมจำเลย',
  'ผู้แทนโดยชอบธรรมโจทก์',
  'ผู้รับมอบอำนาจ',
  'ผู้แทนโดยชอบธรรม',
  'ทนายจำเลย',
  'ทนายโจทก์',
];

export const FILER_PERSON_KIND = 'filer';

/** ป้ายใต้ช่องลงชื่อผู้ยื่นท้ายคำร้อง — ว่าง = ใช้สถานะผู้ยื่น */
/** ป้ายเมื่อจำเลยเรียงและเขียนหรือพิมพ์เอง — ใช้ทั้งช่องลงชื่อผู้ยื่นและช่องผู้เรียงพิมพ์ */
export const DEFENDANT_SELF_COMPOSER = 'จำเลยผู้เรียงและพิมพ์';
const DEFENDANT_SELF_CHOICE = [DEFENDANT_SELF_COMPOSER, 'จำเลยเรียงและเขียนหรือพิมพ์เอง'];

export const SIG_ROLE_CHOICES = [
  ['', 'ตามผู้ยื่น (อัตโนมัติ)'],
  ['จำเลย', 'จำเลย'],
  ['โจทก์', 'โจทก์'],
  ['ทนายความ', 'ทนายความ'],
  DEFENDANT_SELF_CHOICE,
  ['ผู้รับมอบอำนาจ', 'ผู้รับมอบอำนาจ'],
  ['ผู้แทนโดยชอบธรรม', 'ผู้แทนโดยชอบธรรม'],
  ['ผู้ร้อง', 'ผู้ร้อง / ผู้แถลง / ผู้ขอ (ตามประเภทเอกสาร)'],
  ['ผู้คัดค้าน', 'ผู้คัดค้าน'],
  ['ผู้ร้องสอด', 'ผู้ร้องสอด'],
  ['โจทก์ร่วม', 'โจทก์ร่วม'],
];

/** ผู้เรียงและเขียนหรือพิมพ์ท้ายคำร้อง — ว่าง = มีทนายใช้ทนายความ ไม่มีใช้ฝั่งยื่น */
export const TYPIST_ROLE_CHOICES = [
  ['', 'อัตโนมัติ (มีทนาย = ทนายความ)'],
  ['ทนายความ', 'ทนายความ'],
  ['จำเลย', 'จำเลย'],
  ['โจทก์', 'โจทก์'],
  DEFENDANT_SELF_CHOICE,
  ['ผู้ร้อง', 'ผู้ร้อง (ผู้ยื่นคำร้องฉบับนี้)'],
  ['ผู้รับมอบอำนาจ', 'ผู้รับมอบอำนาจจำเลย / โจทก์ (ตามฝั่งคดี)'],
  ['ผู้แทนโดยชอบธรรม', 'ผู้แทนโดยชอบธรรม'],
  ['โจทก์ร่วม', 'โจทก์ร่วม'],
  ['จำเลยร่วม', 'จำเลยร่วม'],
  ['ผู้ร้องสอด', 'ผู้ร้องสอด'],
  ['ผู้คัดค้าน', 'ผู้คัดค้าน'],
];

/** สถานะผู้เรียงพิมพ์ที่ใช้ชื่อคู่ความที่ตั้งฐานะนั้นไว้ (หรือผู้ยื่นที่มีสถานะนั้น) */
export const TYPIST_TITLE_ROLES = ['โจทก์ร่วม', 'จำเลยร่วม', 'ผู้ร้องสอด', 'ผู้คัดค้าน'];

export const FILER_LIMITS = {
  name: 200, roleOther: 80, principal: 200,
  prefix: 40, first: 80, last: 80,
  occupation: 80, phone: 20, email: 80, age: 3,
};

// ชื่อและสถานะเป็นข้อความธรรมดาเท่านั้น (กันคำสั่งแทรกในพรอมต์)
const PLAIN_RE = /^[\u0E00-\u0E7FA-Za-z0-9 .,&/\-()ๆฯ]+$/u;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function filerNeedsPrincipal(role) {
  return FILER_ROLES_WITH_PRINCIPAL.includes(role);
}
/** ผู้แทนโดยชอบธรรม (ของผู้เยาว์/ผู้ไร้ความสามารถ ป.พ.พ. ม.1569) — ช่องตัวการเรียกว่า “ผู้แทนโดยชอบธรรมของ” แทน “ผู้มอบอำนาจ” */
export const isLegalRep = (role) => /^ผู้แทนโดยชอบธรรม/.test(String(role || ''));

export function sanitizePlain(s, max) {
  return String(s || '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/[`#<>{}[\]\\|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function isPlainLabel(s) {
  const t = String(s || '').trim();
  return !!t && PLAIN_RE.test(t);
}

function cleanAndCheck(raw, max, err) {
  const value = String(raw || '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  if (value && !isPlainLabel(value)) return { ok: false, error: err, value: '' };
  return { ok: true, value };
}

export function filerPartyNames(c, role) {
  if (!c || !Array.isArray(c.parties)) return '';
  const list = role === 'plaintiff' ? plaintiffs(c) : defendants(c);
  return list.map(partyName).filter(Boolean).join(' และ ');
}

export function defaultFilerNameFor(role, c) {
  if (role === 'จำเลย') return filerPartyNames(c, 'defendant');
  if (role === 'โจทก์') return filerPartyNames(c, 'plaintiff');
  return '';
}

export function defaultPrincipalFor(role, c) {
  if (role === 'ผู้รับมอบอำนาจจำเลย' || role === 'ผู้แทนโดยชอบธรรมจำเลย' || role === 'ทนายจำเลย') return filerPartyNames(c, 'defendant');
  if (role === 'ผู้รับมอบอำนาจโจทก์' || role === 'ผู้แทนโดยชอบธรรมโจทก์' || role === 'ทนายโจทก์') return filerPartyNames(c, 'plaintiff');
  return '';
}

export function firstPartyForRole(role, c) {
  if (!c || !Array.isArray(c.parties)) return null;
  if (role === 'จำเลย') return defendants(c)[0] || null;
  if (role === 'โจทก์') return plaintiffs(c)[0] || null;
  return null;
}

export function filerFullName(f = {}) {
  const head = [f.prefix, f.first].filter(Boolean).join('');
  const name = [head, f.last].filter(Boolean).join(' ').trim();
  return name || String(f.name || '').trim();
}

/** ผู้ใช้กรอก “-” เอง = ไม่มีข้อมูล (พิมพ์ “-” ในเอกสาร) */
const isDash = (s) => /^[-–—]+$/.test(String(s ?? '').trim());

export function detailsFromParty(p) {
  if (p?.officeSame) p = { ...p, ...counselOffice(p) }; // ทนายความที่ใช้ที่อยู่สำนักงาน = ที่อยู่ปัจจุบัน
  // ทนายความมีช่องติดต่อสองชุด (สำนักงาน / ที่อยู่ปัจจุบัน) — กรอกไว้ชุดเดียวก็ต้องขึ้นในคำร้อง
  else if (p && (p.homePhone || p.homeFax || p.homeEmail)) p = { ...p, phone: p.phone || p.homePhone, fax: p.fax || p.homeFax, email: p.email || p.homeEmail };
  if (!p || p.kind === 'juristic') {
    return {
      prefix: '', first: '', last: '', name: p && p.kind === 'juristic' ? String(p.name || '').trim() : '',
      idCard: '', age: '', occupation: '', phone: String(p?.phone || '').trim(), email: String(p?.email || '').trim(),
    };
  }
  return {
    prefix: String(p.prefix || '').trim(),
    first: String(p.first || '').trim(),
    last: String(p.last || '').trim(),
    name: partyName(p),
    idCard: String(p.idCard || '').replace(/\D/g, ''),
    age: isDash(p.age) ? '-' : String(p.age || '').replace(/\D/g, ''),
    occupation: String(p.occupation || '').trim(),
    phone: usablePhone(p.phone),
    email: String(p.email || '').trim(),
    ethnicity: String(p.ethnicity || '').trim(),
    nationality: String(p.nationality || '').trim(),
    fax: String(p.fax || '').trim(),
    birth: cleanBirth(p.birth),
    address: { ...emptyFilerAddress(), ...(p.address || {}) },
  };
}

/** เบอร์ที่ใช้ได้: เลขไทย → อารบิก ; กรอกหลายเบอร์หรือมี “ต่อ …” ใช้เบอร์แรก ; อ่านไม่ออกคืนค่าเดิม (ให้ตัวตรวจแจ้ง) */
const phoneOk = (s) => { const n = s.replace(/\D/g, '').length; return n >= 8 && n <= 15 && !/[^0-9+()\-.\s]/.test(s); };
function usablePhone(raw) {
  const s = toArabicDigits(String(raw || '')).trim();
  if (!s || (phoneOk(s) && s.length <= FILER_LIMITS.phone)) return s;
  return s.split(/[,;/]|ต่อ|และ|หรือ/).map((x) => x.replace(/[^0-9+()\-.\s]/g, '').replace(/^[.\s]+/, '').trim()).find((x) => phoneOk(x) && x.length <= FILER_LIMITS.phone) || s;
}
const FILL_KEYS = ['idCard', 'birth', 'age', 'occupation', 'phone', 'email', 'ethnicity', 'nationality', 'fax'];
const nameKey = (s) => String(s || '').replace(/\s+โดย\s*\S.*$/, '').replace(/\s+/g, '');
/** บุคคลในรายการที่เป็นคนเดียวกับผู้ยื่น (เลขบัตรตรงกัน หรือชื่อเต็มตรงกันเมื่อไม่มีเลขบัตรขัดกัน) */
export function matchFilerPerson(filer, list = []) {
  if (!filer) return null;
  const id = String(filer.idCard || '').replace(/\D/g, '');
  const nm = nameKey(filerFullName(filer));
  const people = (list || []).filter((p) => p && p.kind !== 'juristic');
  if (id.length === 13) {
    const byId = people.find((p) => String(p.idCard || '').replace(/\D/g, '') === id);
    if (byId) return byId;
  }
  if (!nm) return null;
  return people.find((p) => {
    const pid = String(p.idCard || '').replace(/\D/g, '');
    return nameKey(partyName(p)) === nm && !(id.length === 13 && pid.length === 13 && pid !== id);
  }) || null;
}
/**
 * เติมช่องที่ผู้ยื่นยังว่าง (เลขบัตร อายุ อาชีพ ติดต่อ เชื้อชาติ สัญชาติ ที่อยู่) จากข้อมูลบุคคลเดียวกัน — ช่องที่กรอกไว้แล้วไม่ทับ
 * ที่อยู่ที่กรอกไว้บางส่วน: เติมช่องที่ขาดเฉพาะเมื่อทุกช่องที่กรอกไว้ตรงกับของบุคคลนั้น (ที่อยู่เดียวกัน) — ถ้าต่างกันไม่ผสม
 * ใช้เมื่อคำร้องคัดลอกข้อมูลผู้ยื่นไว้ก่อนที่จะกรอกที่อยู่ในการ์ดคู่ความ/สมุดรายชื่อ
 */
export function fillFilerFrom(filer, person) {
  if (!filer || !person) return filer;
  const d = detailsFromParty(person);
  const out = { ...filer, address: { ...emptyFilerAddress(), ...(filer.address || {}) } };
  if (d.phone && !isDash(d.phone) && !phoneOk(d.phone)) d.phone = ''; // เบอร์ที่อ่านไม่ออกไม่เติม — ไม่งั้นข้อมูลผู้ยื่นทั้งชุดไม่ผ่านการตรวจ
  for (const k of FILL_KEYS) if (!String(out[k] || '').trim() && String(d[k] || '').trim()) out[k] = d[k];
  const src = d.address ? cleanAddress(d.address) : null;
  if (src && ADDR_KEYS.every((k) => !String(out.address[k] || '').trim() || String(out.address[k]).trim() === src[k])) out.address = src;
  return out;
}

export function defaultFilerFromCase(c = {}) {
  const d = detailsFromParty(firstPartyForRole('จำเลย', c));
  return { ...d, name: d.name || defaultFilerNameFor('จำเลย', c), role: 'จำเลย', roleOther: '', principal: '' };
}

/** ข้อความค่าเริ่มต้นในช่องเลือกผู้ยื่น เช่น "ค่าเริ่มต้น: จำเลย — นายณัฐวัฒน์ จันทร์สว่าง" */
export function defaultFilerCaption(c = {}) {
  const name = filerFullName(defaultFilerFromCase(c));
  return name ? `ค่าเริ่มต้น: จำเลย — ${name}` : 'ค่าเริ่มต้น: จำเลย';
}

export function filerStatusLabel(filer) {
  if (!filer) return '';
  if (filer.role === 'อื่น ๆ') return String(filer.roleOther || '').trim();
  const role = String(filer.role || '').trim();
  if (role === 'ทนายจำเลย' || role === 'ทนายโจทก์') return role.replace('ทนาย', 'ทนายความ'); // ในเอกสารพิมพ์คำเต็ม “ทนายความจำเลย / ทนายความโจทก์” (ค่าที่เก็บในตัวเลือกยังเป็นคำสั้น)
  return roleTakesNo(role) ? withRoleNo(role, filer.roleNo) : role; // “จำเลยที่ ๓” เมื่อกรอกลำดับไว้
}

export function filerHasDetails(filer) {
  if (!filer) return false;
  return !!(filer.idCard || filer.age || filer.occupation || filer.phone || filer.email);
}

export function maskFilerId(id) {
  const d = String(id || '').replace(/\D/g, '');
  return d.length === 13 ? `x-xxxx-xxxxx-${d.slice(10, 12)}-${d[12]}` : '';
}

/** จัดเบอร์โทรเป็นเลขไทย: มือถือ 10 หลักเป็น ๐xx-xxx-xxxx นอกนั้นจัดกลุ่มให้พออ่าน */
export function formatFilerPhone(phone) {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  const digits = toArabicDigits(raw).replace(/\D/g, '');
  let grouped = digits;
  if (digits.length === 10 && digits[0] === '0') grouped = `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  else if (digits.length === 9 && digits.startsWith('02')) grouped = `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
  else if (digits.length === 9 && digits[0] === '0') grouped = `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  else if (digits.length === 8) grouped = `${digits.slice(0, 4)}-${digits.slice(4)}`;
  else if (digits.length === 11 && digits.startsWith('66')) grouped = `+66-${digits[2]}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  else if (!digits) return raw;
  return toThaiDigits(grouped);
}

function detailBits(filer, secrets) {
  const bits = [];
  if (filer.age && !isDash(filer.age)) bits.push(['อายุ ', toThaiDigits(String(filer.age)), ' ปี']);
  if (filer.occupation && !isDash(filer.occupation)) bits.push(['อาชีพ ', filer.occupation]);
  if (secrets && filer.idCard && validCitizenId(filer.idCard)) bits.push(['เลขประจำตัวประชาชน ', toThaiDigits(formatCitizenId(filer.idCard))]);
  if (secrets && filer.phone && !isDash(filer.phone)) bits.push(['โทรศัพท์ ', formatFilerPhone(filer.phone)]);
  if (secrets && filer.email && !isDash(filer.email)) bits.push(['ไปรษณีย์อิเล็กทรอนิกส์ ', filer.email]);
  return bits;
}

/** บรรทัดคำขึ้นต้น เช่น "ข้าพเจ้า นายก ใจดี ผู้รับมอบอำนาจจำเลย อายุ ๓๕ ปี อาชีพ ค้าขาย …"
 *  secrets:false = ไม่ใส่เลขบัตร โทรศัพท์ อีเมล (สำหรับส่งให้โมเดล)
 *  ไม่ใส่ "ของ {ผู้มอบอำนาจ}" แม้สถานะเป็นทนายหรือผู้รับมอบอำนาจ
 *  ช่องว่างไม่ใส่ ไม่มีป้ายค้าง ระบบจะต่อด้วย "ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้" ในแบบพิมพ์
 *  ถ้าผู้ยื่นเป็นจำเลย/โจทก์ แบบพิมพ์ใช้บรรทัดเต็มจากสำนวน (sideIntro) ไม่ใช้ข้อความนี้ */
export function filerOpeningText(filer, { secrets = true } = {}) {
  const name = filerFullName(filer);
  const status = filerStatusLabel(filer);
  if (!name && !status) return '';
  let s = 'ข้าพเจ้า';
  if (name) s += ` ${name}`;
  if (status) s += ` ${status}`;
  const of = String(filer?.principal || '').trim();
  if (status && of && GENERIC_REP.includes(filer?.role)) s += `ของ ${of}`;
  for (const parts of detailBits(filer || {}, secrets)) s += ` ${parts.join('')}`;
  return s;
}

export function filerOpeningParts(filer, { secrets = true } = {}) {
  const name = filerFullName(filer);
  const status = filerStatusLabel(filer);
  const principal = String(filer?.principal || '').trim();
  const details = detailBits(filer || {}, secrets).map((p) => ({ label: p[0], value: p[1], tail: p[2] || '' }));
  // needsPrincipal ใช้เฉพาะฟอร์มเลือกผู้มอบอำนาจ ไม่พิมพ์ "ของ …" ในคำขึ้นต้น
  // ยกเว้นสถานะที่ไม่บอกฝ่าย (ผู้รับมอบอำนาจ / ผู้แทนโดยชอบธรรม เฉย ๆ) — ต้องบอกว่าเป็นผู้แทนของใคร: ofPrincipal
  return { name, status, principal, details, needsPrincipal: !!(principal && filerNeedsPrincipal(filer?.role)), ofPrincipal: principal && GENERIC_REP.includes(filer?.role) ? principal : '' };
}
/** สถานะผู้แทนที่ไม่ระบุฝ่าย — คำขึ้นต้นพิมพ์ “…ของ {ผู้มอบอำนาจ/ผู้ที่ตนเป็นผู้แทน}” ต่อท้ายสถานะ */
const GENERIC_REP = ['ผู้รับมอบอำนาจ', 'ผู้แทนโดยชอบธรรม'];

/** วันเกิดเก็บแบบ YYYY-MM-DD (ค.ศ. จากช่องวันที่) — รูปแบบอื่นถือว่าไม่ได้กรอก */
function cleanBirth(v) { const s = String(v || '').trim().slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }

/** ช่องที่อยู่ตามแบบพิมพ์ศาล (บ้านเลขที่ หมู่ ถนน ซอย ตำบล อำเภอ จังหวัด รหัสไปรษณีย์) */
const ADDR_KEYS = ['no', 'moo', 'building', 'soi', 'road', 'sub', 'district', 'province', 'zip'];
export const emptyFilerAddress = () => Object.fromEntries(ADDR_KEYS.map((k) => [k, '']));
const cleanAddress = (a) => Object.fromEntries(ADDR_KEYS.map((k) => [k, sanitizePlain(a && typeof a === 'object' ? a[k] : '', 120)]));

function readFilerInput(input) {
  if (!input || typeof input !== 'object') {
    return { name: '', role: '', roleOther: '', principal: '', prefix: '', first: '', last: '', idCard: '', age: '', occupation: '', phone: '', email: '', ethnicity: '', nationality: '', fax: '', address: null };
  }
  return {
    ethnicity: input.ethnicity ?? input.filerEthnicity ?? '',
    nationality: input.nationality ?? input.filerNationality ?? '',
    fax: input.fax ?? input.filerFax ?? '',
    birth: input.birth ?? input.filerBirth ?? '',
    address: input.address ?? input.filerAddress ?? null,
    name: input.name ?? input.filerName ?? '',
    role: input.role ?? input.filerRole ?? '',
    roleNo: input.roleNo ?? input.filerRoleNo ?? '',
    roleOther: input.roleOther ?? input.filerRoleOther ?? '',
    principal: input.principal ?? input.filerPrincipal ?? '',
    prefix: input.prefix ?? input.filerPrefix ?? '',
    first: input.first ?? input.filerFirst ?? '',
    last: input.last ?? input.filerLast ?? '',
    idCard: input.idCard ?? input.filerIdCard ?? '',
    age: input.age ?? input.filerAge ?? '',
    occupation: input.occupation ?? input.filerOccupation ?? '',
    phone: input.phone ?? input.filerPhone ?? '',
    email: input.email ?? input.filerEmail ?? '',
  };
}

function filerEmpty(raw) {
  return !['name', 'role', 'roleOther', 'principal', 'prefix', 'first', 'last', 'idCard', 'age', 'occupation', 'phone', 'email']
    .some((k) => String(raw[k] || '').trim());
}

function cleanId(raw) {
  return toArabicDigits(String(raw || '')).replace(/\D/g, '').slice(0, 13);
}

function cleanAge(raw) {
  if (isDash(raw)) return '-';
  const n = parseInt(toArabicDigits(String(raw || '')).replace(/\D/g, '').slice(0, 3), 10);
  if (!Number.isFinite(n) || n < 1 || n > 120) return '';
  return String(n);
}

function cleanPhone(raw) {
  if (isDash(raw)) return '-';
  return toArabicDigits(String(raw || '')).replace(/[\u0000-\u001F\u007F-\u009F]/g, '').replace(/\s+/g, ' ').trim().slice(0, FILER_LIMITS.phone);
}

/**
 * อ่านและตรวจช่องผู้ยื่น
 * input รับได้ทั้ง { name, role, … } และฟิลด์แบนบนคำร้อง (filerName …)
 * ถ้าไม่มีข้อมูลเลย คืน filer = null (แบบพิมพ์ใช้พฤติกรรมเดิม)
 */
export function parseFiler(input, c = {}, { required = false } = {}) {
  const raw = readFilerInput(input);
  if (filerEmpty(raw) && !required) return { ok: true, filer: null };

  const role = String(raw.role || '').trim() || (required ? 'จำเลย' : '');
  if (role && !FILER_ROLES.includes(role)) return { ok: false, error: 'สถานะผู้ยื่นไม่ถูกต้อง' };

  const prefixC = cleanAndCheck(raw.prefix, FILER_LIMITS.prefix, 'คำนำหน้ามีอักขระที่ใช้ไม่ได้');
  if (!prefixC.ok) return prefixC;
  const firstC = cleanAndCheck(raw.first, FILER_LIMITS.first, 'ชื่อมีอักขระที่ใช้ไม่ได้');
  if (!firstC.ok) return firstC;
  const lastC = cleanAndCheck(raw.last, FILER_LIMITS.last, 'นามสกุลมีอักขระที่ใช้ไม่ได้');
  if (!lastC.ok) return lastC;

  let nameCheck = cleanAndCheck(raw.name, FILER_LIMITS.name, 'ชื่อผู้ยื่นมีอักขระที่ใช้ไม่ได้');
  if (!nameCheck.ok) return nameCheck;
  let name = filerFullName({ prefix: prefixC.value, first: firstC.value, last: lastC.value, name: nameCheck.value });
  if (!name) {
    nameCheck = cleanAndCheck(defaultFilerNameFor(role, c), FILER_LIMITS.name, 'ชื่อผู้ยื่นมีอักขระที่ใช้ไม่ได้');
    if (!nameCheck.ok) return nameCheck;
    name = nameCheck.value;
  }

  let roleOther = '';
  if (role === 'อื่น ๆ') {
    const otherCheck = cleanAndCheck(raw.roleOther, FILER_LIMITS.roleOther, 'สถานะมีอักขระที่ใช้ไม่ได้');
    if (!otherCheck.ok) return otherCheck;
    roleOther = otherCheck.value;
    if (!roleOther) return { ok: false, error: 'กรอกสถานะเมื่อเลือกอื่น ๆ' };
  }

  let principal = '';
  if (filerNeedsPrincipal(role)) {
    const prinCheck = cleanAndCheck(raw.principal || defaultPrincipalFor(role, c), FILER_LIMITS.principal, 'ชื่อผู้มอบอำนาจมีอักขระที่ใช้ไม่ได้');
    if (!prinCheck.ok) return prinCheck;
    principal = prinCheck.value;
  }

  const occC = cleanAndCheck(raw.occupation, FILER_LIMITS.occupation, 'อาชีพมีอักขระที่ใช้ไม่ได้');
  if (!occC.ok) return occC;

  const idCard = cleanId(raw.idCard);
  if (idCard && idCard.length === 13 && !validCitizenId(idCard)) return { ok: false, error: 'เลขประจำตัวประชาชนไม่ถูกต้อง' };

  const age = cleanAge(raw.age);
  const phone = cleanPhone(raw.phone);
  if (phone && phone !== '-') {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15 || /[^0-9+()\-.\s]/.test(phone)) return { ok: false, error: 'เบอร์โทรศัพท์ไม่ถูกต้อง' };
  }
  const email = isDash(raw.email) ? '-' : String(raw.email || '').replace(/[\u0000-\u001F\u007F-\u009F]/g, '').replace(/\s+/g, '').trim().slice(0, FILER_LIMITS.email);
  if (email && email !== '-' && !EMAIL_RE.test(email)) return { ok: false, error: 'อีเมลไม่ถูกต้อง' };

  // เชื้อชาติ สัญชาติ โทรสาร ที่อยู่ — พิมพ์ในคำขึ้นต้นเต็มรูปแบบตามแบบพิมพ์ศาล (ไม่ส่งให้โมเดล)
  const filer = {
    name, role, roleNo: roleTakesNo(role) ? cleanRoleNo(raw.roleNo) : '', roleOther, principal,
    prefix: prefixC.value, first: firstC.value, last: lastC.value,
    idCard, age, occupation: occC.value, phone, email,
    ethnicity: sanitizePlain(raw.ethnicity, 40), nationality: sanitizePlain(raw.nationality, 40), fax: cleanPhone(raw.fax), birth: cleanBirth(raw.birth),
    address: cleanAddress(raw.address),
  };
  if (required && !name) return { ok: false, error: 'กรอกชื่อผู้ยื่นคำร้อง' };
  return { ok: true, filer };
}

/** สำหรับ API ร่างคำร้อง: ไม่ได้ส่งผู้ยื่นมา = ใช้พฤติกรรมเดิม (ไม่บังคับค่าเริ่มต้นในพรอมต์) */
export function resolveDraftFiler(input, c) {
  const raw = readFilerInput(input);
  if (filerEmpty(raw)) return { ok: true, filer: null };
  return parseFiler(raw, c, { required: true });
}

/** ส่งให้โมเดล — ไม่มีเลขบัตร โทรศัพท์ อีเมล */
export function formatFilerForPrompt(filer) {
  if (!filer) return '';
  const safe = { ...filer, idCard: '', phone: '', email: '' };
  const status = filerStatusLabel(safe);
  const rows = [
    `ชื่อ: ${filerFullName(safe) || '(……)'}`,
    `สถานะ: ${status || '(……)'}`,
  ];
  if (safe.age && !isDash(safe.age)) rows.push(`อายุ: ${safe.age} ปี`);
  if (safe.occupation && !isDash(safe.occupation)) rows.push(`อาชีพ: ${safe.occupation}`);
  rows.push(`คำขึ้นต้นที่ระบบจะใส่: ${filerOpeningText(safe, { secrets: false })}`);
  rows.push(`ลงชื่อ: (${filerFullName(safe) || '……'}) ${status}`.trim());
  rows.push('ระบบจะใส่เลขประจำตัวประชาชน โทรศัพท์ และอีเมลให้อยู่แล้ว ห้ามเขียนเลขเหล่านี้ในเนื้อหา');
  rows.push('ห้ามเขียนประโยค ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้ เพราะระบบจะใส่อยู่แล้ว');
  rows.push('ห้ามเขียนคำว่า ของ ตามด้วยชื่อผู้ใด ต่อท้ายสถานะผู้ยื่น เพราะระบบไม่ใส่ส่วนนี้');
  return 'ผู้ยื่นคำร้อง (ระบบจะใส่คำขึ้นต้นและลงชื่อให้อยู่แล้ว ห้ามเขียนข้าพเจ้า ขอยื่นคำร้อง หรือลงชื่อในเนื้อหา):\n' + rows.map((x) => `- ${x}`).join('\n');
}

export function filerMatchesPartySide(filer, c, role) {
  const name = filerFullName(filer);
  if (!name) return true;
  const names = filerPartyNames(c, role);
  const compact = (s) => String(s || '').replace(/\s+/g, '');
  if (names && compact(name) === compact(names)) return true;
  if (!c || !Array.isArray(c.parties)) return false;
  const list = role === 'plaintiff' ? plaintiffs(c) : defendants(c);
  return list.some((p) => compact(partyName(p)) === compact(name));
}

export function filerToMotionFields(filer) {
  if (!filer) return {};
  return {
    filerName: filer.name || filerFullName(filer),
    filerRole: filer.role || '',
    filerRoleOther: filer.roleOther || '',
    filerPrincipal: filer.principal || '',
    filerPrefix: filer.prefix || '',
    filerFirst: filer.first || '',
    filerLast: filer.last || '',
    filerIdCard: filer.idCard || '',
    filerAge: filer.age || '',
    filerOccupation: filer.occupation || '',
    filerPhone: filer.phone || '',
    filerEmail: filer.email || '',
    filerEthnicity: filer.ethnicity || '',
    filerNationality: filer.nationality || '',
    filerFax: filer.fax || '',
    filerBirth: filer.birth || '',
    filerAddress: { ...emptyFilerAddress(), ...(filer.address || {}) },
  };
}

export function personFromFiler(filer, id) {
  return {
    id,
    kind: FILER_PERSON_KIND,
    label: filerFullName(filer) || 'ผู้ยื่นคำร้อง',
    data: { ...filer },
  };
}

/** สถานะผู้ยื่นจากข้อมูลที่บันทึกไว้: บุคคลจากการ์ดคู่ความเก็บฐานะเป็นค่าภายใน (plaintiff/defendant) → แปลงเป็นโจทก์/จำเลย ;
 *  ค่าที่ไม่รู้จักใช้สถานะที่เลือกอยู่แทน (ไม่ทำให้เลือกบุคคลนั้นไม่ได้) */
function filerRoleOf(raw, fallbackRole) {
  const r = String(raw || '').trim();
  const mapped = r === 'plaintiff' ? 'โจทก์' : r === 'defendant' ? 'จำเลย' : r;
  if (FILER_ROLES.includes(mapped)) return mapped;
  return FILER_ROLES.includes(fallbackRole) ? fallbackRole : '';
}
/** null = ใช้ไม่ได้ — เหตุผลอยู่ที่ filerFromPerson.lastError */
export function filerFromPerson(rec, fallbackRole = '') {
  filerFromPerson.lastError = '';
  if (!rec) return null;
  const d = rec.data || {};
  // บุคคลจากการ์ดคู่ความ: ฐานะในคดีที่บันทึกมา (โจทก์/จำเลยของคดีอื่น) ไม่เกี่ยวกับคำร้องนี้ — ใช้สถานะที่เลือกอยู่ก่อน
  const role = rec.kind === FILER_PERSON_KIND ? filerRoleOf(d.role, fallbackRole) : filerRoleOf(FILER_ROLES.includes(fallbackRole) ? fallbackRole : d.role, fallbackRole);
  const r = rec.kind === FILER_PERSON_KIND
    ? parseFiler({ ...d, role }, {}, { required: false })
    : parseFiler({ ...detailsFromParty(d), role }, {}, { required: false });
  if (!r.ok) filerFromPerson.lastError = r.error || '';
  return r.ok ? r.filer : null;
}

export function listFilerPeople(people = []) {
  const filers = [];
  const book = [];
  for (const x of people || []) {
    if (x.kind === FILER_PERSON_KIND) filers.push(x);
    else if (x.kind === 'party' || x.kind === 'counsel') book.push(x);
  }
  const byLabel = (a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'th');
  filers.sort(byLabel);
  book.sort(byLabel);
  return { filers, book };
}

export function parseExtractedFiler(raw, role = '') {
  const t = String(raw || '').trim();
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return { ok: false, error: 'อ่านผลจากสำนวนไม่สำเร็จ' };
  let obj;
  try { obj = JSON.parse(m[0]); } catch { return { ok: false, error: 'อ่านผลจากสำนวนไม่สำเร็จ' }; }
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'อ่านผลจากสำนวนไม่สำเร็จ' };
  const r = parseFiler({
    prefix: obj.prefix, first: obj.first, last: obj.last, name: obj.name,
    age: obj.age, occupation: obj.occupation, idCard: obj.idCard, phone: obj.phone, email: obj.email,
    role: role || obj.role || 'จำเลย',
  }, {}, { required: false });
  if (!r.ok) return r;
  const f = r.filer;
  if (!f || !(filerFullName(f) || f.idCard || f.age || f.occupation || f.phone || f.email)) {
    return { ok: false, error: 'สำนวนไม่มีข้อมูลบุคคลนี้' };
  }
  return r;
}
