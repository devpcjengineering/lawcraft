// ประทับหมายเลข/ชื่อพยานเอกสารบนหัวกระดาษ + ย่อไฟล์ — ส่วนที่ไม่ผูกกับเบราว์เซอร์ (ทดสอบด้วย node ได้)
// ไฟล์ของผู้ใช้ไม่ผ่านโมดูลนี้ไปที่เครือข่าย: ใช้แค่จัดรายการ ตั้งชื่อไฟล์ และประกอบไบต์ PDF จากภาพ JPEG ที่เบราว์เซอร์วาดเอง
import { witnessList, witnessKind, sideOf, caseNoParts } from './model.js';
import { toThaiDigits } from './thai.js';

/** หมายเหตุที่แปลว่า “เอกสารที่ฝ่ายเราอ้างส่งเอง” (อ้างส่ง / นำ…) */
export const isSubmitNote = (note) => /อ้างส่ง|^\s*นำ/.test(String(note ?? ''));

/** อักษรนำหมายเลขพยานเอกสารตามธรรมเนียมศาล: โจทก์ = จ. · จำเลย = ล. */
export const defaultStampPrefix = (c) => (sideOf(c) === 'defendant' ? 'ล.' : 'จ.');

/** รายการพยานเอกสารในบัญชี ให้เลือกประทับ: เอกสารที่อ้างส่งขึ้นก่อน แล้วตามด้วยเอกสารอื่น (ในแต่ละกลุ่มเรียงตามอันดับ) */
export function stampDocRows(c) {
  const rows = witnessList(c).filter((r) => !r.self && witnessKind(r.w) === 'document').map((r) => ({
    id: r.w.id, no: r.no, name: String(r.w.name || '').trim(), holder: String(r.w.holder || '').trim(),
    note: String(r.w.note || '').trim(), submit: isSubmitNote(r.w.note),
  }));
  return [...rows.filter((r) => r.submit), ...rows.filter((r) => !r.submit)];
}

/** หมายเลขที่เติมให้: อักษรนำ + เลขอันดับ (เลขไทย) เช่น ล.๗ */
export const stampNumber = (prefix, no) => `${prefix || ''}${toThaiDigits(no)}`;

/** อักษรนำที่ผู้ใช้พิมพ์ไว้ในช่องหมายเลข (ส่วนก่อนตัวเลขตัวแรก) เช่น “จ.ล.๗” → “จ.ล.” — ใช้จำไว้เติมรายการถัดไป */
export function prefixOf(numberText) {
  const m = /^(.*?)[0-9๐-๙]/.exec(String(numberText ?? '').trim());
  return m ? m[1].trim() : '';
}

/** ข้อความประทับ (หัว = หมายเลข · ท้าย = ชื่อพยาน) — ตอนวาดจะขึ้นบรรทัดใหม่และลดตัวอักษรให้ครบ ไม่ตัดเป็น “…” */
export const stampParts = (number, name) => ({ head: `พยานเอกสารหมายเลข ${String(number ?? '').trim() || '……'}`, tail: `ชื่อพยาน ${String(name ?? '').trim() || '……'}` });

const COMBINING = /[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/;
const LEADING = /[เแโใไ]/;

/** กลุ่มอักขระไทยที่ห้ามตัดกลาง (สระนำ + ตัวอักษร + สระ/วรรณยุกต์) */
export function thaiClusters(s) {
  const chars = Array.from(String(s ?? '')), out = [];
  let i = 0;
  while (i < chars.length) {
    let g = '';
    if (LEADING.test(chars[i])) g += chars[i++];
    if (i < chars.length && !COMBINING.test(chars[i]) && !LEADING.test(chars[i])) g += chars[i++];
    while (i < chars.length && COMBINING.test(chars[i])) g += chars[i++];
    if (!g && i < chars.length) g = chars[i++];
    out.push(g);
  }
  return out;
}

/** ตัดบรรทัดตามความกว้างที่วัดได้ — ขึ้นบรรทัดใหม่ที่ช่องว่างก่อน ถ้าคำเดียวยาวเกินจึงตัดตามกลุ่มอักขระ (ไม่ตัดข้อความทิ้ง) */
export function wrapToWidth(text, maxW, meas) {
  const lines = [];
  const push = (s) => { lines.push(String(s).replace(/\s+$/g, '')); };
  const tokens = String(text ?? '').split(/(\s+)/);
  let line = '';
  const flush = () => { if (line !== '') { push(line); line = ''; } };
  for (const tok of tokens) {
    if (tok === '') continue;
    if (meas(line + tok) <= maxW) { line += tok; continue; }
    if (/^\s+$/.test(tok)) { flush(); continue; }
    if (line && !/^\s+$/.test(line)) flush();
    if (meas(tok) <= maxW) { line = tok; continue; }
    let chunk = '';
    for (const g of thaiClusters(tok)) {
      if (chunk && meas(chunk + g) > maxW) { push(chunk); chunk = g; }
      else chunk += g;
    }
    line = chunk;
  }
  if (line !== '') push(line);
  return lines.length ? lines : [''];
}

/**
 * จัดบรรทัดตราประทับ: แสดงข้อความครบเสมอ ไม่ใส่ “…”
 * ขึ้นบรรทัดใหม่ที่ขนาดตัวอักษรเดิมก่อน (อ่านออก) ลดขนาดเฉพาะเมื่อกลุ่มอักขระเดียวยาวเกินกรอบ ต่ำสุดประมาณ 6 จุด
 * maxBox = ความกว้างกรอบ (รวมขอบใน), meas(text, fs) = ความกว้างข้อความ
 */
export function fitStampLines(head, tail, maxBox, meas, { fs, minFs, padXRatio = 0.6 } = {}) {
  const inner = (s) => Math.max(8, maxBox - 2 * padXRatio * s);
  const layoutAt = (s) => {
    const w = inner(s);
    if (meas(`${head}   ${tail}`, s) <= w) return { lines: [`${head}   ${tail}`], fs: s, overflow: false };
    const lines = [
      ...(meas(head, s) <= w ? [head] : wrapToWidth(head, w, (t) => meas(t, s))),
      ...wrapToWidth(tail, w, (t) => meas(t, s)),
    ];
    return { lines, fs: s, overflow: lines.some((l) => meas(l, s) > w + 0.05) };
  };
  const pref = layoutAt(fs);
  if (!pref.overflow) return pref;
  let lo = minFs, hi = fs, best = null;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2, r = layoutAt(mid);
    if (!r.overflow) { best = r; lo = mid; } else hi = mid;
  }
  return best || layoutAt(minFs);
}

const ILLEGAL = /[\\/:*?"<>|\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/g;
const utf8Len = (s) => new TextEncoder().encode(s).length;
// ตัวที่ไม่ควรเป็นตัวท้ายของชื่อที่ถูกตัด: สระนำ (เ แ โ ใ ไ)
const BAD_END = /[เแโใไ\s\-._]$/;

/** ทำให้ชื่อไฟล์ปลอดภัย: ตัดอักขระต้องห้าม (Windows/macOS/iOS) · ยุบช่องว่าง · NFC · จำกัดความยาวตามไบต์ UTF-8 (ระบบไฟล์จำกัด 255 ไบต์ ไทย 3 ไบต์/ตัว) */
export function safeFileBase(s, maxBytes = 180) {
  let t = String(s ?? '').normalize('NFC').replace(/\s*[\\/]\s*/g, '-').replace(ILLEGAL, ' ').replace(/\s+/g, ' ').trim().replace(/^[.\s]+/, '');
  if (utf8Len(t) > maxBytes) {
    const chars = Array.from(t); // ตัดตามอักขระ (ไม่ตัดกลาง surrogate)
    while (chars.length && utf8Len(chars.join('')) > maxBytes - 3) chars.pop();
    while (chars.length && /[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/.test(chars[chars.length - 1])) chars.pop(); // ไม่ทิ้งสระ/วรรณยุกต์ลอยท้าย
    t = chars.join('').replace(BAD_END, '');
    while (BAD_END.test(t)) t = t.replace(BAD_END, '');
    t += '…';
    t = t.replace(/\s+…$/, '…');
  }
  return t.replace(/[.\s]+$/, '');
}

/** ป้ายเลขคดีสำหรับนำหน้าชื่อไฟล์ เช่น “อ.๑๒๓-๒๕๖๙” (ใช้เลขแดงถ้ามี ไม่เช่นนั้นเลขดำ) — ไม่มีเลขคดี = '' */
export function caseFileLabel(c) {
  const p = caseNoParts(c);
  const [no, yr] = p.red ? [p.red, p.yearRed] : [p.black, p.yearBlack];
  if (!String(no || '').trim()) return '';
  return toThaiDigits([String(no).trim(), String(yr || '').trim()].filter(Boolean).join('-'));
}

/** ชื่อไฟล์ PDF อัตโนมัติ: “[เลขคดี ]พยานเอกสารหมายเลข ล.๒๘.pdf” — ไม่ใส่ชื่อพยาน (ผู้ใช้แก้เองได้) */
export function stampFileName({ caseLabel = '', number = '' } = {}) {
  const head = `พยานเอกสารหมายเลข ${String(number).trim() || 'ไม่ระบุ'}`;
  const base = safeFileBase([caseLabel, head].filter(Boolean).join(' '), 180);
  return `${base || 'พยานเอกสาร'}.pdf`;
}

/** ผู้ใช้แก้ชื่อไฟล์เอง: ตัดนามสกุล .pdf ที่พิมพ์ซ้ำ แล้วทำให้ปลอดภัยและต่อ .pdf ให้ */
export function cleanTypedFileName(s) {
  const base = safeFileBase(String(s ?? '').replace(/\.pdf\s*$/i, ''), 180);
  return `${base || 'พยานเอกสาร'}.pdf`;
}

/** ขนาดไฟล์อ่านง่าย */
export function fmtBytes(n) {
  if (!(n >= 0)) return '';
  if (n < 1024) return `${n} ไบต์`;
  if (n < 1048576) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1048576).toFixed(n < 10485760 ? 2 : 1)} MB`;
}

const enc = new TextEncoder();
const utf16hex = (s) => 'FEFF' + Array.from(s).map((ch) => { const cp = ch.codePointAt(0); if (cp > 0xffff) { const v = cp - 0x10000; return (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0'); } return cp.toString(16).padStart(4, '0'); }).join('').toUpperCase();

/**
 * ประกอบ PDF จากภาพ JPEG (หน้าละภาพเต็มหน้า) — ไม่ใช้ไลบรารี ไม่ส่งข้อมูลออกนอกเบราว์เซอร์
 * pages: [{ w, h (หน่วย pt), jpeg: Uint8Array, iw, ih (พิกเซลของภาพ) }]
 */
export function buildPdfFromJpegs(pages, { title = '' } = {}) {
  const chunks = []; const offsets = []; let len = 0;
  const push = (u8) => { chunks.push(u8); len += u8.length; };
  const text = (s) => push(enc.encode(s));
  const n = pages.length, infoId = 3 + n * 3, firstPage = 3;
  text('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // บรรทัดไบนารีตามธรรมเนียม PDF
  const begin = (id) => { offsets[id] = len; text(`${id} 0 obj\n`); };
  const end = () => text('\nendobj\n');
  begin(1); text(`<< /Type /Catalog /Pages 2 0 R >>`); end();
  begin(2); text(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${firstPage + i * 3} 0 R`).join(' ')}] >>`); end();
  const f = (x) => (Math.round(x * 100) / 100).toString();
  pages.forEach((p, i) => {
    const pid = firstPage + i * 3, cid = pid + 1, iid = pid + 2;
    begin(pid); text(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.w)} ${f(p.h)}] /Resources << /XObject << /Im0 ${iid} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${cid} 0 R >>`); end();
    const content = `q ${f(p.w)} 0 0 ${f(p.h)} 0 0 cm /Im0 Do Q`;
    begin(cid); text(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`); end();
    begin(iid); text(`<< /Type /XObject /Subtype /Image /Width ${p.iw} /Height ${p.ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); push(p.jpeg); text('\nendstream'); end();
  });
  begin(infoId); text(`<< /Title <${utf16hex(String(title))}> /Producer (LawCraft) >>`); end();
  const xref = len, total = infoId + 1;
  text(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let id = 1; id < total; id++) text(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  text(`trailer\n<< /Size ${total} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
