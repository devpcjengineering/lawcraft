// ผู้ยื่นคำร้อง — ใช้ร่วมกันทั้งฟอร์ม แบบพิมพ์ และ API ร่างคำร้อง
import { partyName, plaintiffs, defendants } from './model.js';

export const FILER_ROLES = [
  'จำเลย',
  'โจทก์',
  'ผู้ร้อง',
  'ผู้รับมอบอำนาจจำเลย',
  'ผู้รับมอบอำนาจโจทก์',
  'ทนายจำเลย',
  'ทนายโจทก์',
  'ผู้ร้องสอด',
  'อื่น ๆ',
];

export const FILER_ROLES_WITH_PRINCIPAL = [
  'ผู้รับมอบอำนาจจำเลย',
  'ผู้รับมอบอำนาจโจทก์',
  'ทนายจำเลย',
  'ทนายโจทก์',
];

export const FILER_LIMITS = { name: 200, roleOther: 80, principal: 200 };

// ชื่อและสถานะเป็นข้อความธรรมดาเท่านั้น (กันคำสั่งแทรกในพรอมต์)
const PLAIN_RE = /^[\u0E00-\u0E7FA-Za-z0-9 .,&/\-()ๆฯ]+$/u;

export function filerNeedsPrincipal(role) {
  return FILER_ROLES_WITH_PRINCIPAL.includes(role);
}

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
  const list = role === 'plaintiff' ? plaintiffs(c || {}) : defendants(c || {});
  return list.map(partyName).filter(Boolean).join(' และ ');
}

export function defaultFilerNameFor(role, c) {
  if (role === 'จำเลย') return filerPartyNames(c, 'defendant');
  if (role === 'โจทก์') return filerPartyNames(c, 'plaintiff');
  return '';
}

export function defaultPrincipalFor(role, c) {
  if (role === 'ผู้รับมอบอำนาจจำเลย' || role === 'ทนายจำเลย') return filerPartyNames(c, 'defendant');
  if (role === 'ผู้รับมอบอำนาจโจทก์' || role === 'ทนายโจทก์') return filerPartyNames(c, 'plaintiff');
  return '';
}

export function defaultFilerFromCase(c = {}) {
  return { name: defaultFilerNameFor('จำเลย', c), role: 'จำเลย', roleOther: '', principal: '' };
}

export function filerStatusLabel(filer) {
  if (!filer) return '';
  if (filer.role === 'อื่น ๆ') return String(filer.roleOther || '').trim();
  return String(filer.role || '').trim();
}

/** บรรทัดคำขึ้นต้น เช่น "ข้าพเจ้า นายก ผู้รับมอบอำนาจจำเลย ของ นายณัฐวัฒน์ จันทร์สว่าง" */
export function filerOpeningText(filer) {
  const name = String(filer?.name || '').trim();
  const status = filerStatusLabel(filer);
  const principal = String(filer?.principal || '').trim();
  if (!name && !status) return '';
  let s = 'ข้าพเจ้า';
  if (name) s += ` ${name}`;
  if (status) s += ` ${status}`;
  if (principal && filerNeedsPrincipal(filer.role)) s += ` ของ ${principal}`;
  return s;
}

function readFilerInput(input) {
  if (!input || typeof input !== 'object') return { name: '', role: '', roleOther: '', principal: '' };
  return {
    name: input.name ?? input.filerName ?? '',
    role: input.role ?? input.filerRole ?? '',
    roleOther: input.roleOther ?? input.filerRoleOther ?? '',
    principal: input.principal ?? input.filerPrincipal ?? '',
  };
}

function filerEmpty(raw) {
  return !String(raw.name || '').trim() && !String(raw.role || '').trim() && !String(raw.roleOther || '').trim() && !String(raw.principal || '').trim();
}

/**
 * อ่านและตรวจช่องผู้ยื่น
 * input รับได้ทั้ง { name, role, roleOther, principal } และฟิลด์แบนบนคำร้อง (filerName …)
 * ถ้าไม่มีข้อมูลเลย คืน filer = null (แบบพิมพ์ใช้พฤติกรรมเดิม)
 */
export function parseFiler(input, c = {}, { required = false } = {}) {
  const raw = readFilerInput(input);
  if (filerEmpty(raw) && !required) return { ok: true, filer: null };

  const role = String(raw.role || '').trim() || (required ? 'จำเลย' : '');
  if (role && !FILER_ROLES.includes(role)) return { ok: false, error: 'สถานะผู้ยื่นไม่ถูกต้อง' };

  let nameCheck = cleanAndCheck(raw.name, FILER_LIMITS.name, 'ชื่อผู้ยื่นมีอักขระที่ใช้ไม่ได้');
  if (!nameCheck.ok) return nameCheck;
  let name = nameCheck.value;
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

  const filer = { name, role, roleOther, principal };
  if (required && !name) return { ok: false, error: 'กรอกชื่อผู้ยื่นคำร้อง' };
  return { ok: true, filer };
}

/** สำหรับ API ร่างคำร้อง: ไม่ได้ส่งผู้ยื่นมา = ใช้พฤติกรรมเดิม (ไม่บังคับค่าเริ่มต้นในพรอมต์) */
export function resolveDraftFiler(input, c) {
  const raw = readFilerInput(input);
  if (filerEmpty(raw)) return { ok: true, filer: null };
  return parseFiler(raw, c, { required: true });
}

export function formatFilerForPrompt(filer) {
  if (!filer) return '';
  const status = filerStatusLabel(filer);
  const rows = [
    `ชื่อ: ${filer.name || '(……)'}`,
    `สถานะ: ${status || '(……)'}`,
  ];
  if (filerNeedsPrincipal(filer.role)) rows.push(`ผู้มอบอำนาจ: ${filer.principal || '(……)'}`);
  rows.push(`คำขึ้นต้นที่ระบบจะใส่: ${filerOpeningText(filer)}`);
  rows.push(`ลงชื่อ: (${filer.name || '……'}) ${status}`.trim());
  return 'ผู้ยื่นคำร้อง (ระบบจะใส่คำขึ้นต้นและลงชื่อให้อยู่แล้ว ห้ามเขียนข้าพเจ้าหรือลงชื่อในเนื้อหา):\n' + rows.map((x) => `- ${x}`).join('\n');
}

export function filerMatchesPartySide(filer, c, role) {
  if (!filer?.name) return true;
  const names = filerPartyNames(c, role);
  const compact = (s) => String(s || '').replace(/\s+/g, '');
  if (names && compact(filer.name) === compact(names)) return true;
  const list = role === 'plaintiff' ? plaintiffs(c || {}) : defendants(c || {});
  return list.some((p) => compact(partyName(p)) === compact(filer.name));
}
