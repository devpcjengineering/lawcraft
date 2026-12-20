// แฟ้มเอกสารของคดี — ส่วนที่ไม่ผูกกับเบราว์เซอร์ (ทดสอบด้วย node ได้)
// ไฟล์จริงเก็บในเบราว์เซอร์ของเครื่องนั้นเท่านั้น (IndexedDB) ; โมดูลนี้จัดรายการ จับคู่ไฟล์กับหมายเลข และตั้งชื่อไฟล์ใน zip
import { witnessList, witnessKind, sideOf } from './model.js';
import { toThaiDigits, toArabicDigits } from './thai.js';
import { safeFileBase, caseFileLabel, stampNumber, isSubmitNote } from './wit-stamp.js';
import { docKey, motionDateOf } from './docs.js';

/**
 * พยานเอกสาร (จ./ล.) และพยานวัตถุ (วจ./วล.) ตามลำดับในบัญชีพยาน — ไม่นับพยานบุคคล
 * เลขแยกชุดตามชนิด: เอกสาร ๑ ๒ ๓ … · วัตถุ ๑ ๒ ๓ … (ไม่ข้ามเลข) · เอกสารมาก่อนวัตถุ
 */
export function evidenceRows(c, all = false) {
  const list = witnessList(c).filter((r) => !r.self);
  const make = (kind) => list.filter((r) => witnessKind(r.w) === kind)
    .map((r, i) => ({ id: r.w.id, no: i + 1, kind, name: String(r.w.name || '').trim(), extra: !!r.w.extra, submit: isSubmitNote(r.w.note) }));
  // อัปโหลด/ประทับได้เฉพาะที่ฝ่ายเรา “อ้างส่ง” (หมายเหตุ อ้างส่ง/นำ…) — เลข no นับจากบัญชีทั้งหมด ให้ตรงกับเลขบนตรา/บัญชีพยาน
  // all = true: คืนทุกแถวรวมที่ขอหมายเรียก (submit: false) ไว้แสดงหมายเลขในแฟ้มเอกสารให้เห็นว่าเลขไม่ได้ข้าม
  const rows = [...make('document'), ...make('object')];
  return all ? rows : rows.filter((r) => r.submit);
}
/** อักษรนำของแถว: เอกสาร = จ./ล. · วัตถุ = วจ./วล. (นำ “ว” หน้าอักษรนำเอกสาร) */
export const rowPrefix = (prefix, row) => (row?.kind === 'object' ? `ว${prefix || ''}` : (prefix || ''));
/** คำนำหน้าบนตรา: พยานเอกสาร / พยานวัตถุ */
export const rowWord = (row) => (row?.kind === 'object' ? 'พยานวัตถุ' : 'พยานเอกสาร');

/** หมายเลขบนตรา: อักษรนำ + เลขบัญชี (+ /เลขย่อย) เช่น จ.๗ · จ.๗/๒ */
export const evidenceNumber = (prefix, no, sub = 0) => stampNumber(prefix, no) + (sub ? `/${toThaiDigits(sub)}` : '');

/** เลขที่อยู่ในชื่อไฟล์ เช่น “จ7 สัญญา.pdf” “ล.๑๒.jpg” “07_ใบเสร็จ.pdf” “หมายเลข 3” → 7 / 12 / 7 / 3 ; ไม่พบ = 0 (ไม่นับเลขยาว เช่น วันที่ IMG_20261203) */
export function numberFromFileName(fileName) {
  const base = toArabicDigits(String(fileName ?? '').replace(/\.[a-z0-9]{1,5}$/i, '')).trim();
  // คำว่า หมายเลข/เลขที่ อยู่ติดคำอื่นได้ (เช่น “เอกสารหมายเลข 3”) ; อักษรย่อ จ./ล. ต้องไม่อยู่กลางคำ
  const word = /(?:หมายเลข|เลขที่|เลข|no\.?)\s*[.\-_#:]?\s*(\d{1,3})(?!\d)/i.exec(base);
  if (word) return +word[1];
  const tagged = /(?:^|[^a-z0-9ก-ฮ])(?:จ\.?\s*ล|จ|ล)\s*[.\-_#:]?\s*(\d{1,3})(?!\d)/i.exec(base);
  if (tagged) return +tagged[1];
  const lead = /^(\d{1,3})(?!\d)(?:[\s._\-)]|$)/.exec(base);
  return lead ? +lead[1] : 0;
}

const norm = (s) => toArabicDigits(String(s ?? '')).toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '').replace(/^(สำเนา|ภาพถ่าย|copy)\s*/u, '').replace(/[\s\-_.,()[\]{}"'“”]+/g, '');
function bigrams(s) { const a = Array.from(s), out = new Map(); for (let i = 0; i < a.length - 1; i++) { const k = a[i] + a[i + 1]; out.set(k, (out.get(k) || 0) + 1); } return out; }
/** ความคล้ายของชื่อ (Dice ของคู่ตัวอักษร) 0–1 */
export function nameSimilarity(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))) return 1;
  const A = bigrams(x), B = bigrams(y); let both = 0, n = 0;
  for (const [k, v] of A) { n += v; if (B.has(k)) both += Math.min(v, B.get(k)); }
  for (const v of B.values()) n += v;
  return n ? (2 * both) / n : 0;
}

const collator = new Intl.Collator('th', { numeric: true, sensitivity: 'base' });
/**
 * จับคู่ไฟล์ที่ลากมาวางพร้อมกันกับพยานเอกสารในบัญชี
 *  1) เลขในชื่อไฟล์ตรงกับเลขในบัญชี  2) ชื่อไฟล์คล้ายชื่อพยาน  3) ที่เหลือเรียงตามชื่อไฟล์ ใส่แถวที่ยังไม่มีไฟล์ตามลำดับ
 * names: ชื่อไฟล์ · rows: evidenceRows · filled: Set ของ id แถวที่มีไฟล์อยู่แล้ว
 * คืน [{ index, rowId|null, why: 'number'|'name'|'order'|null }] ตามลำดับไฟล์ที่ส่งมา
 */
export function matchFiles(names, rows, filled = new Set()) {
  const out = names.map((name, index) => ({ index, name, rowId: null, why: null }));
  const byNo = new Map(rows.map((r) => [`${r.kind === 'object' ? 'o' : 'd'}${r.no}`, r]));
  const isObj = (n) => /(?:^|[^ก-ฮ])ว\s*[จล]/.test(String(n ?? ''));
  for (const o of out) { const r = byNo.get(`${isObj(o.name) ? 'o' : 'd'}${numberFromFileName(o.name)}`); if (r) { o.rowId = r.id; o.why = 'number'; } }
  for (const o of out.filter((x) => !x.rowId)) {
    let best = null, score = 0;
    for (const r of rows) { const s = nameSimilarity(o.name, r.name); if (s > score) { score = s; best = r; } }
    if (best && score >= 0.55) { o.rowId = best.id; o.why = 'name'; }
  }
  const used = new Set([...filled, ...out.filter((x) => x.rowId).map((x) => x.rowId)]);
  const free = rows.filter((r) => !used.has(r.id));
  out.filter((x) => !x.rowId).sort((a, b) => collator.compare(a.name, b.name)).forEach((o) => {
    const r = free.shift();
    if (r) { o.rowId = r.id; o.why = 'order'; }
  });
  return out.map(({ name, ...rest }) => rest);
}

// ---------- ชื่อไฟล์ใน zip ----------
/** เลขนำหน้าชื่อไฟล์ให้เรียงถูก (เติม ๐) เช่น 7 → “๐๗” */
export const padNo = (n, w = 2) => toThaiDigits(String(n).padStart(w, '0'));
/** วันที่ {d,m,y} → “๒๕๖๙-๑๒-๐๔” (เรียงตามวันที่ได้) ; ไม่ครบ = '' */
export function isoThaiDate(dt) {
  const d = +toArabicDigits(dt?.d), m = +toArabicDigits(dt?.m), y = +toArabicDigits(dt?.y);
  if (!d || !m || !y) return '';
  return toThaiDigits(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}
export const zipRoot = (c) => safeFileBase(`${caseFileLabel(c) || String(c?.title || '').trim() || 'คดี'} ชุดเอกสารคดี`, 120);
export const ZIP_DIRS = { toc: '00_สารบัญ', set: '01_ชุดคำฟ้อง', motions: '02_คำร้อง-คำแถลง-คำขอ', evidence: '03_พยานเอกสาร', attach: '04_เอกสารแนบท้าย', court: '05_หมายและคำสั่งศาล', word: '06_Word (แก้ไขได้)', orig: '07_ต้นฉบับก่อนประทับ' };

/**
 * วางชื่อไฟล์เอกสารที่ระบบสร้าง (ตามลำดับในชุด): คำร้อง/คำแถลง/คำขอ แยกโฟลเดอร์ ขึ้นต้นด้วยวันที่ของฉบับนั้น
 * docs: [{ id, title }] ตามลำดับในชุด · คืน [{ id, dir, base }] (base ไม่มีนามสกุล)
 */
export function generatedDocNames(c, docs) {
  let n = 0, k = 0;
  return docs.map((d) => {
    const title = safeFileBase(String(d.title || d.id).replace(/\s*–\s*/g, ' '), 140);
    if (docKey(d) === 'motions') {
      const m = (c.motions || []).find((x) => `motion-${x.id}` === d.id);
      const date = isoThaiDate(motionDateOf(c, m));
      return { id: d.id, dir: ZIP_DIRS.motions, base: `${date ? date + '_' : `${padNo(++k)}_`}${title}` };
    }
    return { id: d.id, dir: ZIP_DIRS.set, base: `${padNo(++n)}_${title}` };
  });
}

/** ชื่อไฟล์พยานเอกสาร (ไม่ใส่ชื่อพยาน — ตามที่ผู้ใช้กำหนด): “๐๗_พยานเอกสารหมายเลข จ.๗” · เลขย่อย “๐๗-๒_พยานเอกสารหมายเลข จ.๗-๒” */
export const evidenceFileBase = (prefix, no, sub = 0, word = 'พยานเอกสาร') => safeFileBase(`${word === 'พยานวัตถุ' ? 'ว_' : ''}${padNo(no)}${sub ? '-' + toThaiDigits(sub) : ''}_${word}หมายเลข ${evidenceNumber(prefix, no, sub)}`);
export const defaultEvidencePrefix = (c) => (sideOf(c) === 'defendant' ? 'ล.' : 'จ.');
