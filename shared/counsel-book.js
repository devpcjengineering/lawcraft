// ทนายความในคดี ↔ สมุดรายชื่อ: กรอกที่ไหนก็ได้ครั้งเดียว อีกที่ได้ข้อมูลด้วย
// กติกา: ไม่เอาค่าว่างไปทับค่าที่มี · ไม่ทับข้อมูลของทนายอีกคน (ชื่อ ใบอนุญาต หรือเลขบัตรขัดกัน = ไม่แตะ)
import { uid } from './model.js';
import { toArabicDigits } from './thai.js';

const txt = (v) => String(v ?? '').trim();
const squash = (v) => txt(v).replace(/\s+/g, '').toLowerCase();
const licOf = (d) => squash(toArabicDigits(txt(d?.license)));
const idOf = (d) => { const x = toArabicDigits(txt(d?.idCard)).replace(/\D/g, ''); return x.length === 13 ? x : ''; };
/** ชื่อ+สกุล ไม่รวมคำนำหน้าและช่องว่าง ; ไม่ครบทั้งสองช่อง = '' */
export const counselKey = (d) => (squash(d?.first) && squash(d?.last) ? `${squash(d.first)}|${squash(d.last)}` : '');
export const counselLabel = (d) => `ทนาย ${[txt(d?.first), txt(d?.last)].filter(Boolean).join(' ')}`.trim();

/** ช่องเฉพาะคดี ไม่เก็บเข้าสมุดเอง: วันที่ใบแต่ง · เปิด/ปิดทนายความ */
const CASE_ONLY = new Set(['enabled', 'date']);
const GROUPS = [['home', 'homePhone', 'homeFax', 'homeEmail'], ['address', 'phone', 'fax', 'email']];
const GROUPED = new Set(GROUPS.flat());
const filled = (v) => (v && typeof v === 'object' ? Object.values(v).some(filled) : typeof v === 'boolean' ? v : txt(v) !== '');
const clone = (v) => JSON.parse(JSON.stringify(v ?? {}));

/** รายการทนายในสมุดที่เป็นคนเดียวกับ cn ; strict = ต้องชื่อตรงกันและเลขไม่ขัดกัน (ใช้กับการบันทึกอัตโนมัติ) */
export function matchCounsel(people, cn, { strict = false } = {}) {
  const list = (people || []).filter((x) => x.kind === 'counsel');
  const id = idOf(cn), lic = licOf(cn), key = counselKey(cn);
  const byId = id && list.find((x) => idOf(x.data) === id);
  const byLic = lic && list.find((x) => licOf(x.data) === lic);
  const names = key ? list.filter((x) => counselKey(x.data) === key) : [];
  if (!strict) return byId || byLic || names[0] || null;
  if ([byId, byLic].some((x) => x && counselKey(x.data) !== key)) return null;
  const clash = (d) => (id && idOf(d) && idOf(d) !== id) || (lic && licOf(d) && licOf(d) !== lic);
  return names.find((x) => !clash(x.data)) || null;
}

/** ข้อมูลสมุด + ข้อมูลจากคดี: ช่องที่คดีกรอกไว้ใช้ค่าของคดี ช่องที่คดีเว้นว่างคงค่าในสมุด */
export function mergeCounsel(book, cn) {
  const out = clone(book);
  for (const [k, v] of Object.entries(cn || {})) {
    if (CASE_ONLY.has(k)) continue;
    if (k === 'home' || k === 'address') { if (filled(v) || !out[k]) out[k] = clone(v); continue; } // ที่อยู่เปลี่ยนทั้งชุด ไม่ปนสองที่อยู่
    if (k === 'powers') { if (!filled(out.powers)) out.powers = v; continue; } // อำนาจที่มอบต่างกันได้ทุกคดี: ไม่ทับของที่ตั้งไว้ในสมุด
    if (k === 'officeSame') { if (v || filled(cn.address)) out[k] = !!v; continue; }
    if (filled(v) || !(k in out)) out[k] = v;
  }
  return out;
}

/** เติมช่องว่างของทนายในคดีจากสมุด (ไม่ทับช่องที่กรอกแล้ว ไม่เติมอำนาจที่มอบ) → true ถ้ามีช่องที่เปลี่ยน */
export function fillCounsel(cn, book) {
  let n = 0;
  if (!filled(cn.home) && !filled(cn.address) && !cn.officeSame && book?.officeSame) { cn.officeSame = true; n++; }
  for (const g of GROUPS) {
    if (g.some((k) => filled(cn[k]))) continue; // กรอกชุดนี้ไว้แล้วบางส่วน: ไม่ปนกับของในสมุด
    for (const k of g) if (filled(book?.[k])) { cn[k] = typeof book[k] === 'object' ? { ...cn[k], ...clone(book[k]) } : book[k]; n++; }
  }
  for (const [k, v] of Object.entries(book || {})) {
    if (CASE_ONLY.has(k) || GROUPED.has(k) || k === 'powers' || typeof v === 'boolean' || filled(cn[k]) || !filled(v)) continue;
    cn[k] = v; n++;
  }
  return n > 0;
}

/**
 * รายการที่ต้องบันทึกลงสมุดจากทนายในคดี → { rec, isNew } หรือ null ถ้าไม่มีอะไรต้องบันทึก
 * manual = กดปุ่มเอง (หาคนเดิมจากเลขบัตร/ใบอนุญาตด้วย และไม่ต้องมีเลขใบอนุญาต) ; อัตโนมัติ = เพิ่มคนใหม่เมื่อมีชื่อ สกุล และใบอนุญาตหรือเลขบัตรครบ
 */
export function counselToSave(people, cn, { manual = false } = {}) {
  if (!cn || !(manual ? txt(cn.first) || txt(cn.last) : counselKey(cn))) return null;
  const old = matchCounsel(people, cn, { strict: !manual });
  if (!old && !manual) {
    if (!licOf(cn) && !idOf(cn)) return null;
    if (matchCounsel(people, cn)) return null; // มีคนอื่นใช้เลขนี้ หรือชื่อเดียวกันแต่เลขขัดกัน → ให้ผู้ใช้ตัดสินใจเอง
  }
  const data = mergeCounsel(old?.data, cn);
  data.enabled = true;
  if (manual && filled(cn.powers)) data.powers = cn.powers;
  const rec = { ...(old || {}), id: old?.id || uid(), kind: 'counsel', label: counselLabel(data), data };
  if (!manual && old && old.label === rec.label && JSON.stringify(old.data) === JSON.stringify(data)) return null;
  return { rec, isNew: !old };
}
