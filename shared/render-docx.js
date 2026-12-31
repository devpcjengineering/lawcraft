// แปลง blocks → ไฟล์ .docx (แก้ไขต่อใน Word ได้) ใช้ฟอนต์ TH Sarabun IT๙ ขนาด 18 (ปรับได้ที่หน้า "ขนาดตัวหนังสือ & การจัดหน้า") — ชื่อแบบพิมพ์คง 20 pt, บล็อกระหว่างคง 16 pt
// ใช้ร่วมกันทั้งเบราว์เซอร์ (public/js/word-export.js) และ Node (server/render-docx.js) — ห้ามใช้ fs / Buffer / process ในไฟล์นี้
import { resolveLayout, mmToTwip, mmToPx, EMBLEM_ASPECT, FORM_TITLE_PT, formRowLayout, form18Court, form18Cases, FORM18_LINE, FORM18_SIG, ID_BOX_MM, ID_DASH_MM, ID_GROUPS, RULED_TWIP, RULED_MM, RULED_SIG, RULED_SIGN_GAP, ruledExtraRow, textEm } from './layout.js';
import { thaiDigitsDoc as TD, toArabicDigits, toThaiDigits } from './thai.js';
import BRACE_PNG from './brace-fallback.js';
/**
 * สร้างตัวแปลง: docx = ไลบรารี docx (โมดูลทั้งก้อน), getEmblem = () => ไบต์ PNG ตราครุฑ (ไม่มี = null)
 * คืน { buildDocx, fitFactor, estimateFrontMm }
 */
export function createDocxRenderer(docx, getEmblem) {
const {
  Document, Paragraph, XmlComponent, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle,
  ImageRun, TabStopType, HorizontalPositionRelativeFrom, HorizontalPositionAlign, VerticalPositionRelativeFrom, TextWrappingType, LeaderType, PageBreak, VerticalAlign, TableLayoutType,
} = docx;
/** <w:cs/> + ภาษาไทยใน styles = Word ตัดบรรทัดระหว่างคำไทยเหมือน PDF (ไม่มี = ตัดที่ช่องว่างเท่านั้น แล้วยืดตัวอักษรทั้งบรรทัด) */
class ThaiScript extends XmlComponent { constructor() { super('w:cs'); } }
class TextRun extends docx.TextRun { constructor(o) { super(o); this.properties.push(new ThaiScript()); } }

const FONT = 'TH SarabunIT๙';
const cm = (x) => Math.round(x * 567);
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NOBORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const DOT = { style: BorderStyle.DOTTED, size: 6, color: '000000' };
/** แถบเส้นจุด (PNG พื้นโปร่ง) ของแบบ ๗ — วางหลังข้อความทีละบรรทัด */
const DOT_STRIP = 'iVBORw0KGgoAAAANSUhEUgAAB4AAAAAEAQMAAABV6rDFAAAABlBMVEX///8AAABVwtN+AAAAAnRSTlMA/1uRIrUAAAAUSURBVHjaY/gwwgDDqIdHPTy8AADvBoQuv+NrbwAAAABJRU5ErkJggg==';
const FOOT_LINE = 476; // twip — ระยะบรรทัดตายตัวของท้ายหน้าแรกแบบ ๗
const LINE = { style: BorderStyle.SINGLE, size: 6, color: '000000' };

// ค่าจัดหน้าของเอกสารที่กำลังสร้าง (ตั้งใหม่ทุกเอกสารใน renderDocx)
let L = resolveLayout(null, '');
// สัดส่วนย่อของส่วนหน้าที่ยาวเกินแผ่นเดียว (1 = ไม่ย่อ) — ตั้งโดย renderDocx ผ่าน fitFactor(); คูณกับขนาดตัวอักษร/ช่องว่าง/ตราครุฑเท่านั้น
let FIT = 1;
// บล็อกที่กำลังแปลงต้องอยู่แผ่นเดียวกับบล็อกถัดไป (b.grp เดียวกัน เช่น ช่องลงชื่อ + ผู้เรียงพิมพ์) — เหมือน js/paginate.js
let KEEP = false;
const hp = (pt) => Math.round(pt * 2 * FIT);                      // half-points
const fz = () => hp(L['font.size']);
const fzTitle = () => hp(L['font.title']);
const fzSmall = () => hp(L['font.small']);
const fzBetween = () => fz(); // บล็อกระหว่างโจทก์/จำเลยขนาดเท่าเนื้อหา (18 pt)
/** ขนาดชื่อคู่ความในบล็อก “ระหว่าง” (half-points): ชื่อยาวเกินบรรทัดย่อลงให้พอดี (ยิ่งยาวยิ่งเล็ก ไม่ต่ำกว่า 60%) — ประมาณความกว้างจากจำนวนอักขระที่กินที่ (ไม่นับสระบน/ล่าง วรรณยุกต์) */
function fzBetweenName(name, label, availMm) {
  const cols = (s) => String(s || '').replace(/[ัิ-ฺ็-๎]/g, '').length;
  const per = L['font.size'] * FIT * 0.3528 * 0.4; // มม. ต่ออักขระโดยเฉลี่ย (TH Sarabun)
  const need = cols(name) * per, room = availMm - cols(label) * per - 4;
  const k = need > room && need > 0 ? Math.max(0.6, room / need) : 1;
  return Math.round(fz() * k);
}
const fzFormTitle = () => hp(20); // ชื่อแบบพิมพ์และเลขแบบมุมซ้ายบนคง 20 pt ตามแบบเดิม
/** ขนาดเครื่องหมายท้ายย่อหน้า (กำหนดความสูงย่อหน้าว่าง) — ตามขนาดย่อเมื่อกำลังย่อส่วนหน้า; ไม่ย่อ = ไม่ตั้ง (ผลเหมือนเดิม) */
const docLayout = (layout, d) => { const r = resolveLayout(layout, d.id); return d.f18 ? { ...r, 'font.line': Math.min(r['font.line'], FORM18_LINE) } : r; }; // แบบ ๑๘ บรรทัดถี่ตามแบบพิมพ์
const paraMark = () => (FIT < 1 ? { run: { size: fz() } } : {});
// ระยะบรรทัดเท่า CSS line-height: บรรทัดเดี่ยวของ TH SarabunIT๙ ใน Word สูง 1.126 em และ 240 = หนึ่งบรรทัด → 1.32 = 281
const lhSp = (lh) => Math.round((lh * 240) / 1.126);
const lineSp = () => lhSp(L['font.line']);
const em = (n, half = fz()) => Math.round(n * half * 10);      // n em (ขนาดตัวอักษร half-points) → twip
const EM_FEET = 9.6, CASE_TOP = 7.2, CASE_DX = 3.2;             // มม. ตาม css/doc.css: ครุฑยกขึ้น · เลขคดีเลื่อนลง · เลขคดีเลื่อนซ้าย
const textWidthMm = () => 210 - L['page.left'] - L['page.right'];

function run(r, base = {}) {
  if (r.kind === 'dots') return new TextRun({ text: '.'.repeat(Math.round((r.len || 20) * 1.1)), font: FONT, size: fz() });
  return new TextRun({
    text: TD(r.text), font: FONT, size: base.size || fz(), bold: !!(r.b || base.bold), underline: r.kind === 'val' || r.u || base.underline ? { type: r.kind === 'val' ? 'dotted' : 'single' } : undefined,
    highlight: r.kind === 'ph' ? 'yellow' : undefined,
    strike: r.s ? true : undefined,
  });
}

const para = (children, o = {}) => new Paragraph({ children, keepNext: KEEP, spacing: { after: Math.round((o.after ?? 54) * FIT), line: o.line || lineSp() }, ...o.opts });
const txt = (text, extra = {}) => new TextRun({ text: TD(text), font: FONT, size: fz(), ...extra });

function dotted(text, size, emptyLen = 18) {
  return text ? new TextRun({ text: TD(text), font: FONT, size: size || fz(), underline: { type: 'dotted' } }) : new TextRun({ text: '.'.repeat(emptyLen), font: FONT, size: size || fz() });
}

function cell(children, o = {}) {
  return new TableCell({ children, borders: o.borders || { top: NONE, bottom: NONE, left: NONE, right: NONE }, width: o.w ? { size: o.w, type: WidthType.PERCENTAGE } : undefined, verticalAlign: o.v, margins: o.margins, verticalMerge: o.merge });
}

/** ปีกกา “{” แบบเวกเตอร์สูง hMm มม. (ปลายแหลมตรงกลาง หัว/ท้ายโค้งขนาดคงที่) */
function braceSvg(hMm) {
  // ตัดมาจากรูปต้นแบบ: กว้าง 2.3 มม. (23 หน่วย) เส้นตั้งที่ x=9 ปลายแหลมซ้ายสุด x=1 หัว/ท้ายโค้งขวาสูง 1.9 มม. ปลายแหลมกลางสูง 2.6 มม.
  const h = Math.round(hMm * 10), mid = h / 2;
  const d = `M22 3 C14 3 9 6 9 20 L9 ${mid - 13} C9 ${mid - 5} 5 ${mid} 1 ${mid} C5 ${mid} 9 ${mid + 5} 9 ${mid + 13} L9 ${h - 20} C9 ${h - 6} 14 ${h - 3} 22 ${h - 3}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="${h}" viewBox="0 0 24 ${h}"><path d="${d}" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** ช่องว่างแนวตั้งเป็นมิลลิเมตร (ย่อหน้าว่างที่บางมาก) */
const gap = (mm) => new Paragraph({ children: [new TextRun({ text: '', size: 2 })], spacing: { before: mmToTwip(Math.max(0, mm) * FIT), after: 0, line: 20, lineRule: 'exact' } });

/** เลื่อนซ้าย/ขวา (มม.) ด้วยการย่อหน้า: บวก = ขวา ลบ = ซ้าย; centered=true คูณสองเพื่อให้จุดกึ่งกลางขยับตาม */
function shiftIndent(dx, centered = false) {
  const t = mmToTwip(Math.abs(dx)) * (centered ? 2 : 1);
  return dx >= 0 ? { left: t } : { right: t };
}

/** ความกว้างบรรทัดศาล/ความโดยประมาณ เพื่อจัดย่อหน้าซ้ายให้อยู่กึ่งกลางหน้า แต่จุดเริ่ม ศาล กับ ความ ตรงกัน */
function courtSkIndent(b) {
  const comb = /[ัิ-ฺ็-๎]/;
  const fsMm = L['font.size'] * 0.3528 * FIT;
  const cw = fsMm * 0.365;
  const widthMm = (s) => [...String(s)].reduce((n, ch) => n + (comb.test(ch) ? 0 : ch === ' ' || ch === '.' ? 0.55 : 1), 0) * cw;
  const court = b.court ? TD(String(b.court)) : '.'.repeat(18);
  const kind = b.kind ? TD(String(b.kind)) : '.'.repeat(6);
  const pairMm = Math.max(widthMm('ศาล ' + court), widthMm('ความ ' + kind));
  void pairMm;
  // ศาล/ความ เริ่มที่กลางตัวครุฑ (ตราอยู่กึ่งกลางหน้า A4 = 105 มม.) ชื่อยาวต่อไปทางขวา
  const leftMm = Math.max(0, 103.8 - L['page.left'] + (Number(L['court.x']) || 0));
  return { left: mmToTwip(leftMm) };
}


/** แถวเลขประจำตัวประชาชน ๑๓ ช่องตามแบบ ⬜-⬜⬜⬜⬜-⬜⬜⬜⬜⬜-⬜⬜-⬜ */
function idRowDocx(value, loose = false) {
  const digits = toArabicDigits(value || '').replace(/\D/g, '').slice(0, 13);
  const BOX = { style: BorderStyle.SINGLE, size: 8, color: '000000' }, zero = { top: 0, bottom: 0, left: 0, right: 0 };
  const widths = [], cells = [];
  const push = (mm, text, o = {}) => {
    widths.push(mmToTwip(mm));
    cells.push(new TableCell({ width: { size: mmToTwip(mm), type: WidthType.DXA }, margins: zero, verticalAlign: VerticalAlign.CENTER, borders: o.box ? { top: BOX, bottom: BOX, left: BOX, right: BOX } : { top: NONE, bottom: NONE, left: NONE, right: NONE },
      children: [new Paragraph({ alignment: o.center ? AlignmentType.CENTER : undefined, spacing: { before: 0, after: 0, line: 240 }, children: [txt(text)] })] }));
  };
  push(textEm('เลขประจำตัวประชาชน') * L['font.size'] * FIT * 0.3528 + 3, 'เลขประจำตัวประชาชน');
  let i = 0;
  ID_GROUPS.forEach((n, g) => {
    if (g) push(3 * FIT, '-', { center: true });
    for (let k = 0; k < n; k++) push(5.4 * FIT, toThaiDigits(digits[i++] || ' '), { box: true, center: true });
  });
  return [new Table({ width: { size: widths.reduce((a, x) => a + x, 0), type: WidthType.DXA }, columnWidths: widths, borders: NOBORDERS, layout: TableLayoutType.FIXED,
    rows: [new TableRow({ children: cells, cantSplit: true, height: { value: mmToTwip(7.4 * FIT), rule: 'exact' } })] }), gap(loose ? 3.4 : 1.4)];
}

/** ช่องหนึ่งของแถว → run + แท็บ (ตำแหน่งแท็บนับจาก x0 มม.) : จุดนำถึงค่า ค่าอยู่กึ่งกลางช่อง แล้วจุดนำถึงท้ายช่อง */
function formCellRuns(c, x0, size, kids, tabs) {
  const tw = (mm) => mmToTwip(mm - x0);
  const start = c.x + c.labelMm + (c.snug ? 0.3 : 1), stop = c.x + c.w - c.afterMm - (c.last && !c.after ? 0 : c.snug ? 0.3 : 1);
  const tight = c.value && c.slack < 5; // ค่าเกือบเต็มช่อง: ไม่ใส่แท็บจุดนำ (แท็บที่ถูกข้อความเลยไปแล้วจะทำให้ช่องถัดไปเลื่อน/ตกบรรทัด)
  if (c.plain && c.right) { tabs.push({ type: TabStopType.RIGHT, position: tw(c.x + c.w) }); kids.push(txt('\t', { size })); } // ป้ายชิดขวาสุดของช่อง
  kids.push(txt(c.label, { size }));
  if (c.plain) return;
  if (c.value) {
    if (c.join) { /* ปีต่อจาก “๒๕” ที่พิมพ์ไว้ ไม่เว้นวรรค */ } else if (c.left || tight) kids.push(txt(' ', { size })); else { tabs.push({ type: TabStopType.CENTER, position: tw((start + stop) / 2), leader: LeaderType.DOT }); kids.push(txt('\t', { size })); }
    kids.push(txt(c.value, { size: Math.round(size * c.scale), underline: { type: 'dotted' } }));
  }
  if (!tight) { tabs.push({ type: TabStopType.LEFT, position: tw(stop), leader: LeaderType.DOT }); kids.push(txt('\t', { size })); }
  if (c.after) kids.push(txt((c.snug && !tight ? '' : ' ') + c.after, { size }));
}
/** แถวช่องกรอกตำแหน่งคงที่ (รายละเอียดโจทก์/จำเลย) — ตำแหน่งชุดเดียวกับตัวอย่าง/PDF (formRowLayout) */
function formRowDocx(b) {
  const r = formRowLayout(b, L); r.cells.at(-1).last = true; if (b.snug) r.cells.forEach((c) => { c.snug = true; }); const size = Math.round(fz() * r.k);
  const after = (b.snug ? 14 : 40) + mmToTwip(L['body.gap']);
  if (!r.cells.some((c) => c.id !== undefined)) {
    const kids = [], tabs = [];
    r.cells.forEach((c, i) => {
      if (i) { tabs.push({ type: TabStopType.LEFT, position: mmToTwip(c.x) }); kids.push(txt('\t', { size })); }
      formCellRuns(c, 0, size, kids, tabs);
    });
    return [para(kids, { after, opts: { tabStops: tabs, ...(r.indent ? { indent: { firstLine: mmToTwip(r.indent) } } : {}) } })];
  }
  // แถวเลขประจำตัวประชาชน: ตารางไม่มีเส้น ความกว้างคงที่ มีกรอบเฉพาะ ๑๓ ช่อง
  const BOX = { style: BorderStyle.SINGLE, size: 6, color: '000000' }, zero = { top: 0, bottom: 0, left: 0, right: 0 };
  const widths = [], cells = [];
  const push = (mm, kids, o = {}) => {
    widths.push(mmToTwip(mm));
    cells.push(new TableCell({ width: { size: mmToTwip(mm), type: WidthType.DXA }, margins: zero, verticalAlign: VerticalAlign.CENTER, borders: o.box ? { top: BOX, bottom: BOX, left: BOX, right: BOX } : { top: NONE, bottom: NONE, left: NONE, right: NONE },
      children: [new Paragraph({ alignment: o.center ? AlignmentType.CENTER : undefined, tabStops: o.tabs, spacing: { before: 0, after: 0, line: 240 }, children: kids })] }));
  };
  for (const c of r.cells) {
    if (c.id === undefined) { const kids = [], tabs = []; formCellRuns(c, c.x, size, kids, tabs); push(c.w, kids, { tabs }); continue; }
    const s = toArabicDigits(c.id).replace(/\D/g, '').slice(0, 13);
    const boxes = 13 * ID_BOX_MM + 4 * ID_DASH_MM;
    push(c.labelMm + 1.5, [txt(c.label, { size })]);
    let i = 0;
    ID_GROUPS.forEach((n, g) => {
      if (g) push(ID_DASH_MM, [txt('-', { size })], { center: true });
      for (let j = 0; j < n; j++) push(ID_BOX_MM, [txt(toThaiDigits(s[i++] || ' '), { size })], { box: true, center: true });
    });
    push(Math.max(1, c.w - c.labelMm - 1.5 - boxes), []);
  }
  return [new Table({ width: { size: widths.reduce((a, x) => a + x, 0), type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED, borders: NOBORDERS,
    rows: [new TableRow({ cantSplit: true, height: { value: mmToTwip(7 * FIT), rule: 'exact' }, children: cells })] }), gap(2)];
}

/** ระยะของช่องลงชื่อ (มม.) ตาม css .sig / .compact / .tight / กลุ่มท้ายคำร้อง */
const sigGaps = (b) => (b.grp === 'sign' ? { top: 6, row: 1, bottom: 1 } : b.compact ? { top: 3, row: 1, bottom: 1 } : b.tight ? { top: 5, row: 3, bottom: 2 } : { top: 10, row: 3, bottom: 3 });

/** เส้นจุดเต็มความกว้างเนื้อหา n เส้น ห่างเท่าระยะบรรทัด อยู่หลังข้อความ — y0 มม. จากย่อหน้า (page=false) หรือจากขอบบนกระดาษ */
const DOT_DY = 8.9; // มม. จากขอบบนของบรรทัดถึงเส้นจุด
const dotLines = (n, y0, page = false, skip = 0) => Array.from({ length: Math.max(0, n) }, (_, i) => new ImageRun({ type: 'png', data: Uint8Array.from(atob(DOT_STRIP), (ch) => ch.charCodeAt(0)), transformation: { width: mmToPx(textWidthMm() - (i ? 0 : skip)), height: 1.4 }, floating: {
  horizontalPosition: { relative: HorizontalPositionRelativeFrom.MARGIN, offset: Math.round((i ? 0 : skip) * 36000) },
  verticalPosition: { relative: page ? VerticalPositionRelativeFrom.PAGE : VerticalPositionRelativeFrom.PARAGRAPH, offset: Math.round((y0 + i * RULED_MM + DOT_DY) * 36000) },
  allowOverlap: true, behindDocument: true, wrap: { type: TextWrappingType.NONE },
} }));
/** ย่อหน้าหนึ่งบรรทัดบนเส้นจุด (แบบ ๗) */
const ruledPara = (children, opts = {}) => new Paragraph({ children, keepNext: KEEP, widowControl: false, spacing: { before: 0, after: 0, line: RULED_TWIP, lineRule: 'exact' }, ...opts });

function blockToDocx(b) {
  switch (b.t) {
    case 'kindsig': {
      const W = textWidthMm(), lab = textEm(b.all.join(' / ')) * L['font.size'] * 0.3528, x0 = Math.max(0, W - lab - 1 - W * 0.31);
      return [new Paragraph({ spacing: { before: mmToTwip(b.gap ?? RULED_SIGN_GAP), after: 0, line: FOOT_LINE, lineRule: 'exact' }, tabStops: [{ type: TabStopType.LEFT, position: mmToTwip(x0) }, { type: TabStopType.RIGHT, position: mmToTwip(W), leader: LeaderType.DOT }],
        children: [txt('\t'), txt('\t'), ...b.all.flatMap((k, i) => [txt(i ? ' / ' : ' '), txt(k, k === b.on ? {} : { strike: true })])] })];
    }
    case 'formrow': return formRowDocx(b);
    case 'top': {
      const img = getEmblem();
      const wpx = Math.round(mmToPx(L['emblem.width']) * FIT);
      const emH = Math.round(wpx * EMBLEM_ASPECT);
      // คอลัมน์ซ้าย/ขวากว้างเท่ากัน เพื่อให้ตราครุฑอยู่กึ่งกลางความกว้างเนื้อหา แล้วเลื่อนชดเชยขอบหน้าที่ไม่เท่ากันให้กึ่งกลางหน้ากระดาษ
      const midMm = Math.max(30, L['emblem.width'] + 6);
      let midW = Math.max(18, Math.round((midMm / textWidthMm()) * 100));
      const leftW = Math.floor((100 - midW) / 2);
      const rightW = leftW + Math.round((CASE_DX / textWidthMm()) * 100); // เลขคดีเริ่มใกล้ตรากว่าคอลัมน์ซ้าย (คอลัมน์กลางเริ่มที่เดิม ตราครุฑจึงไม่ขยับ)
      midW = 100 - leftW - rightW;
      const emShift = (L['page.right'] - L['page.left']) / 2 + L['emblem.x'];
      const ti = shiftIndent(L['title.dx']);
      const headLine = lhSp(1.15); // ชื่อแบบพิมพ์ line-height 1.15 เหมือน PDF
      const t18 = (s, circle) => new Paragraph({ indent: { left: mmToTwip(L['title.dx'] > 0 ? L['title.dx'] : 0) }, tabStops: [{ type: TabStopType.LEFT, position: mmToTwip(11.6) }], spacing: { before: 0, after: 0, line: lhSp(1.28) }, children: [txt(circle ? ' ○\t' : '\t'), txt(s)] });
      const formPara = b.f18 ? t18(b.formNo, true) : new Paragraph({
        indent: ti,
        alignment: AlignmentType.LEFT, // เลขแบบ ○(๗)/(๔) ชิดซ้ายเสมอ — แถวประเภทและชื่อเรื่องจัดกึ่งกลางต่างหาก
        spacing: { before: mmToTwip(Math.max(0, L['title.dy']) * FIT), after: 0, line: headLine },
        children: [txt(`○  ${b.formNo}`, { size: fzFormTitle() })],
      });
      const titleParas = [];
      if (b.kinds) {
        titleParas.push(para(b.kinds.all.flatMap((k, i) => [...(i ? [txt(' / ', { size: fzFormTitle() })] : []), txt(k, { size: fzFormTitle(), ...(k === b.kinds.on ? {} : { strike: true }) })]), { after: 0, line: headLine, opts: { alignment: AlignmentType.CENTER, indent: ti } }));
      }
      if (b.f18) titleParas.push(...String(b.title).split('\n').map((l) => t18(l)));
      else if (b.title) {
        // มีแถวประเภทเอกสาร (คำร้อง / คำแถลง / คำขอ) — ทั้งแถวประเภทและชื่อเรื่องกึ่งกลางคอลัมน์ซ้าย; ไม่มีแถวประเภท = ชื่อแบบชิดซ้ายเหมือนเดิม
        const titleAlign = b.kinds ? AlignmentType.CENTER : AlignmentType.LEFT;
        for (const l of String(b.title).split('\n')) {
          titleParas.push(para([txt(l, { size: fzFormTitle() })], { after: 0, line: headLine, opts: { alignment: titleAlign, indent: ti } }));
        }
      }
      if (b.copyMark) {
        titleParas.push(new Paragraph({ indent: ti, spacing: { before: b.noEmblem ? mmToTwip(10 * FIT) : 0, after: 0, line: headLine }, children: [txt(String(b.copyMark), { underline: {} })] }));
      }
      const yearCell = (year, plainEmpty = false) => year
        ? para([txt('/' + year)], { after: 0, opts: { alignment: AlignmentType.LEFT } })
        : plainEmpty
          ? para([txt('')], { after: 0, opts: { alignment: AlignmentType.LEFT } })
          : para([txt('/'), dotted('', undefined, 8)], { after: 0, opts: { alignment: AlignmentType.LEFT } });
      // เลขคดียาวกว่าช่อง = ย่อให้อยู่บรรทัดเดียว
      const noRoom = (textWidthMm() * rightW / 100 - Math.abs(L['caseNo.x'])) * 0.34 - 1.8;
      const noSize = (no) => Math.floor(fz() * Math.min(1, Math.max(0.5, noRoom / (textEm(TD(String(no))) * fz() / 2 * 0.3528 || 1))));
      const noCell = (no) => para(no ? [dotted(no, noSize(no), 0)] : [txt('')], { after: 0, opts: { alignment: AlignmentType.RIGHT } });
      const CASE_CM = { top: 0, bottom: 0, left: 0, right: 0 }; // ไม่มีระยะขอบในช่องเลขคดี: เลขคดี เช่น “คพ๑๗ /๒๕๖๙” ไม่ตกบรรทัดใน Word
      const caseRow = (lab, no, year, plainEmpty = false) => new TableRow({ children: [
        cell([para([txt(lab)], { after: 0 })], { w: 45, margins: CASE_CM }),
        cell([noCell(no)], { w: 34, margins: { ...CASE_CM, right: em(0.25) } }),
        cell([yearCell(year, plainEmpty)], { w: 21, margins: CASE_CM }),
      ] });
      const caseRows = [];
      if (!b.noCase && !(b.noEmblem && !b.black && !b.showRed)) {
        caseRows.push(caseRow('คดีหมายเลขดำที่', b.black, b.yearBlack));
        if (b.showRed && !b.noEmblem) caseRows.push(caseRow('คดีหมายเลขแดงที่', b.red, b.yearRed, true));
      }
      const caseTbl = caseRows.length ? new Table({
        width: { size: 100, type: WidthType.PERCENTAGE }, borders: NOBORDERS,
        rows: caseRows,
      }) : null;
      // แบบ ๑๘: ป้าย…… /๒๕…… เส้นจุดถึงท้ายช่องทั้งเลขคดีและปี
      const wR = (textWidthMm() * rightW) / 100, yx = wR - 17;
      const case18 = b.f18 || b.dh ? form18Cases(b).map((x) => { const kids = [], tabs = [], em1 = L['font.size'] * FIT * 0.3528, mk = (label, value, x0, w, o = {}) => { const labelMm = textEm(label) * em1, need = textEm(value) * em1, room = w - labelMm - 1.6, scale = need > room ? Math.max(0.5, room / need) : 1; return { label, value, x: x0, w, labelMm, afterMm: 0, scale, slack: room - need * scale, snug: true, ...o }; };
        formCellRuns(mk(x.label, x.no, 0, yx), 0, fz(), kids, tabs); tabs.push({ type: TabStopType.LEFT, position: mmToTwip(yx + 2) }); kids.push(txt('\t')); formCellRuns(mk(x.yearLabel, x.year, yx + 2, 15, { join: true, last: true }), 0, fz(), kids, tabs);
        return new Paragraph({ tabStops: tabs, spacing: { before: 0, after: 0, line: lineSp() }, children: kids }); }) : null;
      const midKids = [new Paragraph({
        alignment: AlignmentType.CENTER, indent: shiftIndent(emShift, true),
        spacing: { before: 0, after: 0, line: Math.max(200, Math.round((emH - mmToPx(EM_FEET) * FIT) * 15)), lineRule: 'exact' }, // ครุฑถูกยกขึ้น EM_FEET มม. จึงหักออกจากความสูงแถว → “ศาล …” ใกล้ตีนครุฑ
        children: img && !b.noEmblem && L['emblem.show'] ? [new ImageRun({ data: img, type: 'png', transformation: { width: wpx, height: emH }, floating: {
          horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, offset: Math.round((105 - L['page.left'] + L['emblem.x'] - L['emblem.width'] / 2 - (textWidthMm() * leftW) / 100) * 36000) },
          verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: Math.round((L['emblem.y'] - EM_FEET + Math.max(0, L['caseNo.y'])) * FIT * 36000) },
          allowOverlap: true, layoutInCell: true, wrap: { type: TextWrappingType.NONE },
        } })] : [],
      })];
      const rightMargins = {
        top: 0, // ระยะบนใช้ย่อหน้าว่างแทน: Word ใช้ margin บนที่มากสุดของแถวกับทุกช่อง ครุฑและชื่อแบบจะถูกดันลงด้วย
        left: mmToTwip(Math.max(0, L['caseNo.x'])),
        right: mmToTwip(Math.max(0, -L['caseNo.x'])),
        bottom: 0,
      };
      const rows = [
        new TableRow({ children: [
          cell([formPara, ...titleParas], { w: leftW, v: VerticalAlign.TOP }),
          cell(midKids, { w: midW, v: VerticalAlign.TOP }),
          cell(case18 ? [gap(CASE_TOP + L['caseNo.y']), ...case18, gap(1.2)] : caseTbl ? [gap(CASE_TOP + L['caseNo.y']), caseTbl, gap(1.2)] : [gap(0)], { w: rightW, v: VerticalAlign.TOP, margins: rightMargins }),
        ] }),
      ];
      const out = [];
      // “สำหรับศาลใช้” บนสุดมุมขวา ลอยในกรอบเหนือหัวแบบ (ขอบบนของหน้า) — ไม่ดันเลขแบบ/ตราครุฑ/เลขคดีลง
      if (b.courtUse) {
        const fw = 45, fh = 9;
        out.push(new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 0, after: 0 },
          frame: {
            type: 'absolute',
            position: { x: mmToTwip(210 - L['page.right'] - fw), y: mmToTwip(Math.max(4, L['page.top'] - fh)) },
            width: mmToTwip(fw), height: mmToTwip(fh),
            anchor: { horizontal: 'page', vertical: 'page' },
          },
          children: [txt('สำหรับศาลใช้', { underline: {} })],
        }));
      }
      out.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE }, borders: NOBORDERS,
        rows,
      }), gap(0));
      return out;
    }
    case 'subtitle': return [new Paragraph({ alignment: AlignmentType.CENTER, children: [txt(b.text, { bold: true, size: fzTitle() })] })];
    case 'court': {
      if (b.f18 || b.dh) return [gap(L['court.before']), ...form18Court(b).flatMap(formRowDocx), gap(L['court.after'])];
      const ind = shiftIndent(L['court.x'], true);
      const sk = courtSkIndent(b);
      return [
        new Paragraph({ alignment: AlignmentType.LEFT, indent: sk, children: [txt('ศาล '), dotted(b.court)], spacing: { before: mmToTwip(L['court.before'] * FIT), after: 0, line: lineSp() } }),
        new Paragraph({ alignment: AlignmentType.LEFT, indent: { left: mmToTwip(Math.max(0, (210 - L['emblem.width']) / 2 - 3.7 - L['page.left'] + (Number(L['court.x']) || 0))) }, children: [txt('วันที่ '), dotted(b.day, undefined, 4), txt(' เดือน '), dotted(b.month, undefined, 14), txt(' พุทธศักราช '), dotted(b.year, undefined, 8)], spacing: { after: 0, line: lineSp() } }),
        new Paragraph({ alignment: AlignmentType.LEFT, indent: sk, children: [txt('ความ '), dotted(b.kind, undefined, 6)], spacing: { after: mmToTwip(L['court.after'] * FIT), line: lineSp() } }),
      ];
    }
    case 'between': {
      // ตารางเดียว: ระหว่าง | { | ชื่อ (เส้นจุดใต้ช่องชื่อ) | ฐานะชิดขอบขวา — สัดส่วนเดียวกับ css .between ; ป้ายกับปีกกาเป็นช่องผสานแนวตั้งตลอดบล็อก
      const mk = (list, label) => (list.length ? list : [{ name: '', label }]);
      const sides = b.single && !b.df.length ? mk(b.pl, b.plLabel || 'โจทก์') : [...mk(b.pl, b.plLabel || 'โจทก์'), null, ...mk(b.df, b.dfLabel || 'จำเลย')];
      const roleMm = Math.min(70, Math.max(...sides.map((x) => (x ? textEm(x.label) : 0))) * L['font.size'] * FIT * 0.3528 + 1.6);
      const GAP = b.f18 ? 11 : 6, LAB = 17, BR = 5, nameMm = textWidthMm() - LAB - BR - roleMm;
      const lineMm = L['font.size'] * 0.3528 * L['font.line'] * FIT;
      let lines = 0;
      for (const x of sides) if (x) lines += Math.max(1, Math.ceil((textEm(x.name) * fzBetweenName(x.name, '', nameMm) / 2 * 0.3528) / nameMm));
      const total = lines * (lineMm + 0.5) + (sides.includes(null) ? GAP * FIT : 0);
      const braceMm = Math.max(6 * FIT, total - lineMm / 2 - 0.4), zero = { top: 0, bottom: 0, left: 0, right: 0 };
      const labPara = () => new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: mmToTwip(4 * FIT), after: 0, line: lineSp() }, children: [txt('ระหว่าง', { bold: true })] });
      const bracePara = () => new Paragraph({ spacing: { before: Math.round(mmToTwip(lineMm / 2)), after: 0 },
        children: [new ImageRun({ type: 'svg', data: new TextEncoder().encode(braceSvg(braceMm)), fallback: { type: 'png', data: Uint8Array.from(atob(BRACE_PNG), (ch) => ch.charCodeAt(0)) }, transformation: { width: mmToPx(2.4), height: mmToPx(braceMm) } })] });
      const widths = [LAB, BR, nameMm, roleMm].map(mmToTwip);
      const td = (i, children, o = {}) => new TableCell({ children, width: { size: widths[i], type: WidthType.DXA }, margins: o.margins || zero, verticalAlign: o.v, verticalMerge: o.merge, borders: { top: NONE, left: NONE, right: NONE, bottom: o.line ? DOT : NONE } });
      const thin = () => new Paragraph({ children: [], spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' } });
      const rows = sides.map((x, i) => new TableRow({ cantSplit: true, ...(x ? {} : { height: { value: mmToTwip(GAP * FIT), rule: 'exact' } }), children: [
        td(0, i ? [thin()] : [labPara()], { merge: i ? 'continue' : 'restart', v: VerticalAlign.CENTER, margins: { ...zero, right: mmToTwip(1.8) } }),
        td(1, i ? [thin()] : [bracePara()], { merge: i ? 'continue' : 'restart', v: VerticalAlign.TOP }),
        td(2, [x ? new Paragraph({ spacing: { before: 0, after: 0, line: lineSp() }, children: [txt(x.name || '', { size: fzBetweenName(x.name, '', nameMm) })] }) : thin()], { line: !!x }),
        td(3, [x ? new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 0, after: 0, line: lineSp() }, children: [txt(x.label)] }) : thin()]),
      ] }));
      return [gap(L['between.before']), new Table({ width: { size: widths.reduce((a, x) => a + x, 0), type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED, borders: NOBORDERS, rows }), gap(L['between.after'])];
    }
    case 'p': {
      const opts = {};
      if (b.align === 'right') opts.alignment = AlignmentType.RIGHT;
      else if (b.align === 'center') opts.alignment = AlignmentType.CENTER;
      else if (b.justify) opts.alignment = AlignmentType.THAI_DISTRIBUTE;
      if (b.hang) opts.indent = { left: cm(b.indent), hanging: cm(b.hang) };
      else if (b.indent) opts.indent = { firstLine: Math.max(0, cm(b.indent + L['body.indent'])) };
      const base = b.small ? { size: fzSmall() } : {};
      if (b.fit) { const size = b.small ? fzSmall() : fz(), need = textEm(runsText(b.runs)) * size / 2 * 0.3528; base.size = Math.floor(size * Math.min(1, Math.max(0.5, (textWidthMm() * 0.97) / (need || 1)))); delete opts.indent; delete opts.alignment; }
      if (b.rl) return [ruledPara([...(b.anchor ? dotLines(b.anchor, 0, false, (b.indent || 0) * 10 + L['body.indent'] * 10 + textEm(TD(b.runs[0]?.text || '')) * L['font.size'] * 0.3528 + 0.8) : []), ...(b.runs || []).map((r) => (r.kind === 'dots' ? txt('\u00a0'.repeat(Math.round((r.len || 20) * 0.28 / 0.23))) : run(r.kind === 'val' ? { ...r, kind: undefined } : r, base)))], opts)];
      const kids = (b.runs || []).map((r) => run(r, base));
      if (b.foot && b.xl) return [new Paragraph({ children: kids, spacing: { before: b.footNote ? mmToTwip(4) : 0, after: 0, line: FOOT_LINE, lineRule: 'exact' } })];
      // tailFill: แท็บจุดนำไปถึงขอบขวา ต่อจากคำสุดท้าย
      if (b.tailFill) { kids.push(txt('\t', base)); opts.tabStops = [{ type: TabStopType.RIGHT, position: mmToTwip(textWidthMm()), leader: LeaderType.DOT }]; }
      // fillEdge: จุดเฉพาะใต้ข้อความ (ขีดเส้นใต้แบบ dotted ของค่าที่กรอก) — ไม่ยืดจุดท้ายบรรทัดสุดท้ายถึงขอบ และไม่จุดในรอยย่อหน้า
      return [para(kids, { opts, after: em(b.gap ? 0.3 : 0.15, hp(b.small ? L['font.small'] : L['font.size'])) / FIT + mmToTwip(L['body.gap']) })];
    }
    case 'leader': return formRowDocx({ cells: [{ label: b.label, value: '', w: 0 }] });
    case 'amount': return formRowDocx({ cells: [{ label: 'จำนวนทุนทรัพย์', value: String(b.baht || ''), after: 'บาท', w: 0 }, { label: '', value: String(b.satang || ''), after: 'สตางค์', w: 40 }] });
    case 'center':
      return [new Paragraph({ alignment: AlignmentType.CENTER, ...(b.f18 ? { indent: { right: mmToTwip(7) } } : {}), spacing: { after: em(0.15, b.royal ? Math.round(fzTitle() * 1.2) : b.big ? fzTitle() : b.mid ? hp(FORM_TITLE_PT) : fz()), line: lineSp() }, children: [txt(b.text, { size: b.royal ? Math.round(fzTitle() * 1.2) : b.big ? fzTitle() : b.mid ? hp(FORM_TITLE_PT) : fz(), bold: !!b.b, underline: b.u ? {} : undefined })] })];
    case 'sig': {
      // เส้นจุดยาวถึงป้ายที่ชิดขอบขวา (แท็บขวามีจุดนำ) ชื่ออยู่กึ่งกลางใต้เส้น — ระยะเดียวกับ css .sig
      if (b.bare) return b.lines.map((l, i) => new Paragraph({ indent: { left: mmToTwip(textWidthMm() * FORM18_SIG / 100) }, spacing: { before: i ? 0 : mmToTwip(FIT), after: 14, line: lineSp() }, tabStops: [{ type: TabStopType.RIGHT, position: mmToTwip(textWidthMm()), leader: LeaderType.DOT }], children: [txt('\t'), txt(l.label)] })); // แบบ ๑๘: ไม่มีคำว่า “ลงชื่อ”
      if (b.rl) {
        const Wr = textWidthMm(), tabStops = [{ type: TabStopType.LEFT, position: mmToTwip(Wr * RULED_SIG.x / 100) }, { type: TabStopType.CENTER, position: mmToTwip(Wr * (RULED_SIG.from + RULED_SIG.to) / 200) }];
        return b.lines.flatMap((l) => [ruledPara([txt('\t'), txt('ลงชื่อ'), txt('\t'), txt(l.label)], { tabStops }), ...(b.lines.length > 1 && l.name ? [ruledPara([txt('\t\t'), txt(l.name)], { tabStops })] : [])]);
      }
      const out = [], W = textWidthMm(), sign = b.grp === 'sign', S = sigGaps(b);
      const x0 = b.center ? W * 0.19 : W * (sign ? 25 : L['sig.left']) / 100, x1 = b.center ? W * 0.81 : W;
      b.lines.forEach((l, i) => {
        const before = mmToTwip((i ? S.row : S.top) * FIT), last = i === b.lines.length - 1 ? mmToTwip((S.row + S.bottom) * FIT) : 0;
        const dotsEnd = x0 + textEm('ลงชื่อ ') * fz() / 2 * 0.3528 + 55; // กลุ่มลงชื่อท้ายคำร้อง: เส้นยาวคงที่ 55 มม.
        const fixed = sign && dotsEnd + 1.5 + textEm(l.label) * fz() / 2 * 0.3528 < W;
        out.push(new Paragraph({ indent: { left: mmToTwip(x0), right: mmToTwip(W - x1) }, spacing: { before, after: l.name ? 0 : last, line: lineSp() }, keepNext: KEEP || !!l.name || i < b.lines.length - 1,
          tabStops: [{ type: fixed ? TabStopType.LEFT : TabStopType.RIGHT, position: mmToTwip(fixed ? dotsEnd : x1), leader: LeaderType.DOT }],
          children: [txt('ลงชื่อ '), txt('\t'), txt(' ' + l.label)] }));
        if (l.name) out.push(new Paragraph({ keepNext: KEEP || i < b.lines.length - 1, alignment: AlignmentType.CENTER, indent: sigNameIndent(l.name, x0, x1, W, sign), spacing: { before: 0, after: last, line: lineSp() }, children: [txt(l.name)] }));
      });
      return out;
    }
    case 'flip':
      // มี runs = “ศาล …” ชิดซ้าย และ “(พลิก)” ชิดขอบขวาในบรรทัดเดียวกัน (แท็บขวา)
      if (b.runs) return [para([...b.runs.map((r) => run(r, {})), txt('\t'), txt('(พลิก)')], { opts: { tabStops: [{ type: TabStopType.RIGHT, position: mmToTwip(textWidthMm()) }] }, after: 60 + mmToTwip(L['body.gap']) })];
      return [new Paragraph({ alignment: AlignmentType.RIGHT, children: [txt('(พลิก)')] })];
    // ป้ายกำกับหมาย (หมายศาล/หมายนำ · ปิดหมาย/ไปรษณีย์): Word พิมพ์เป็นบรรทัดตัวหนาชิดซ้าย (กินบรรทัด ไม่ลอยเหมือนพรีวิว)
    case 'marks': return [b.kind, b.serve].filter(Boolean).map((s) => para([txt(s, { bold: true })], { after: 0 }));
    case 'rule': return [new Paragraph({ border: { bottom: LINE }, spacing: { before: mmToTwip((b.xl ? 2 : b.tight ? 3 : 6) * FIT), after: mmToTwip((b.xl ? 1 : b.tight ? 2 : 3) * FIT), line: 20, lineRule: 'exact' }, children: [] })];
    case 'lines': {
      const side = b.center ? mmToTwip(textWidthMm() * 0.06) : 0;
      // บรรทัดละ 9 มม. เท่า css .dline ; ใช้แท็บจุดนำ ไม่ใช้เส้นขอบ (Word รวมย่อหน้าที่กรอบเหมือนกันเป็นกล่องเดียว เส้นกลางหายหมด)
      const w0 = textWidthMm();
      return Array.from({ length: b.n }, () => new Paragraph({ indent: side ? { left: side, right: side } : undefined, tabStops: [{ type: TabStopType.RIGHT, position: mmToTwip(w0) - side, leader: LeaderType.DOT }], spacing: { before: 0, after: 0, line: mmToTwip(9 * FIT), lineRule: 'exact' }, children: [txt('\t')] }));
    }
    case 'table': {
      const rows = [...b.rows];
      while (rows.length < (b.minRows || 0)) rows.push(b.head.map(() => ''));
      const bd = { top: LINE, bottom: LINE, left: LINE, right: LINE };
      const mkCell = (t, i, head) => {
        let size = fz();
        let textStr = String(t ?? '');
        if (t && typeof t === 'object' && t.text !== undefined) {
          textStr = String(t.text ?? '');
          if (t.small) size = fzSmall();
        }
        return new TableCell({
          borders: bd, width: { size: b.widths[i], type: WidthType.PERCENTAGE }, verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [txt(textStr, { size, bold: !!head })] })],
        });
      };
      return [gap(2.4), new Table({
        width: { size: 100, type: WidthType.PERCENTAGE }, layout: TableLayoutType.FIXED, margins: { top: mmToTwip(1.2), bottom: mmToTwip(1.2), left: mmToTwip(2), right: mmToTwip(2) },
        rows: [
          new TableRow({ tableHeader: true, children: b.head.map((h, i) => mkCell(h, i, true)) }),
          ...rows.map((r) => new TableRow({ cantSplit: true, height: { value: mmToTwip(10 * FIT), rule: 'atLeast' }, children: r.map((x, i) => mkCell(x, i, false)) })),
        ],
      }), ...(b.tightAfter ? [] : [gap(4.6)])];
    }
    case 'slotrow': {
      const kids = [];
      const slots = b.slots || [];
      const w = mmToTwip(textWidthMm());
      const indentTw = b.indent ? Math.max(0, cm(b.indent + L['body.indent'])) : 0;
      const tabs = [];
      const anyFit = slots.some((s) => s.fit);
      for (let i = 1; i < slots.length && !anyFit; i++) {
        tabs.push({ type: TabStopType.LEFT, position: Math.round(indentTw + (w - indentTw) * (i / slots.length)), leader: LeaderType.DOT });
      }
      tabs.push({ type: TabStopType.RIGHT, position: w, leader: LeaderType.DOT });
      for (const [i, s] of slots.entries()) {
        // แถวที่มีช่อง fit: ต่อช่องถัดไปด้วยช่องว่าง (ไม่ใช้แท็บกึ่งแถว ซึ่งป้ายยาวจะเลยไปจนขึ้นบรรทัดใหม่)
        if (i) kids.push(txt(anyFit ? ' ' : '\t'));
        kids.push(txt((s.label || '') + ' '));
        const dotsN = Math.max(2, Math.round((+s.pad || 1) * 3));
        if (s.value) {
          kids.push(txt(s.fit ? '.'.repeat(dotsN) + ' ' : '...... '));
          kids.push(txt(s.value, { underline: { type: 'dotted' } }));
          if (s.fit) kids.push(txt(' ' + '.'.repeat(dotsN)));
        } else if (s.fit) kids.push(txt('.'.repeat(s.emptyLen || 16)));
      }
      // ช่องเดียวแบบ fit: ไม่ยืดจุดถึงขอบขวา
      if (!(slots.length === 1 && slots[0].fit)) kids.push(txt('\t'));
      const opts = { tabStops: tabs };
      if (b.indent) opts.indent = { firstLine: indentTw };
      return [para(kids, { opts, after: (b.loose ? 160 : 60) + mmToTwip(L['body.gap']) })];
    }
    case 'idrow': return idRowDocx(b.value, !!b.loose);
    // บรรทัดสูง 1pt ตายตัว: ถ้าส่วนหน้าเต็มแผ่นพอดี ย่อหน้าที่มีตัวแบ่งหน้านี้ต้องไม่ถูกดันไปแผ่นถัดไปจนเกิดแผ่นว่าง
    case 'pagebreak': return [new Paragraph({ children: [new PageBreak()], spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' } })];
    default: return [];
  }
}

// ---------- “ด้านหน้าห้ามล้น” (best-effort) ----------
// Word ไม่มีตัววัดบนเซิร์ฟเวอร์ จึง “ประมาณ” ความสูงส่วนหน้า (บล็อกก่อน pagebreak แรก; แบบแผ่นเดียวที่ตั้ง fitFront = ทั้งฉบับ) ด้วยการจำลองการขึ้นบรรทัด
// (ความกว้างตัวอักษรไทย ≈ 0.36 em ไม่นับสระบน-ล่าง/วรรณยุกต์; Word ตัดบรรทัดที่ช่องว่างเท่านั้น — คำไทยยาวไม่มีเว้นวรรคตัดกลางคำไม่ได้ — จึงจำลองแบบเดียวกัน)
// ถ้าเกินหนึ่งแผ่น ให้ลดขนาดตัวอักษร ช่องว่าง และตราครุฑลงเท่ากัน (ครั้งละ 2%) ไม่ต่ำกว่า 50% ; ปรับค่าเทียบกับ Word จริง (แปลงเป็น PDF) แล้ว เผื่อ 4%
// ข้อจำกัด: เป็นการประมาณ — แบบอักษรของเครื่องผู้เปิดไฟล์ ต่างจากที่คาดอาจคลาดเคลื่อนได้ ; ข้อมูลยาวสุดขีดอาจยังเกินแผ่นหน้าเล็กน้อยใน Word (แก้ไขต่อใน Word ได้เสมอ) — ตัวอย่างพรีวิว/PDF ในเว็บเป็นตัววัดจริงและไม่ล้นเด็ดขาด
const COMBINING = /[ัิ-ฺ็-๎]/;
/** จำนวนบรรทัดของข้อความ text ที่ความกว้าง w (มม.) — Word ตัดระหว่างคำไทยได้ จึงคิดจากความกว้างรวม เผื่อท้ายบรรทัด 3% ; pt = ขนาดตัวอักษร, first = ย่อหน้าบรรทัดแรก (มม.) */
const wrapLines = (text, w, pt, first = 0) => Math.max(1, Math.ceil((first + textEm(text) * pt * 0.3528) / (w * 0.97)));
/** ชื่อในวงเล็บใต้ลายเซ็น: กึ่งกลางใต้เส้น — ยาวกว่าเส้นให้ขยายช่องออกสองข้างเท่ากัน ชื่อจึงไม่ตกบรรทัด */
function sigNameIndent(name, x0, x1, W, sign) {
  if (!sign) return { left: mmToTwip(x0 + 12), right: mmToTwip(W - x1) };
  const mid = x0 + 39.5, half = Math.min(mid, W - mid, Math.max(27.5, (textEm(name) * fz() / 2 * 0.3528) / 2 + 2));
  return { left: mmToTwip(mid - half), right: mmToTwip(W - mid - half) };
}
const runsText = (runs) => (runs || []).map((r) => (r.kind === 'dots' ? '.'.repeat(Math.round((r.len || 20) * 1.1)) : TD(r.text || ''))).join('');

/** ความสูง (มม.) โดยประมาณของบล็อกเดียวที่สเกล k */
function estimateBlockMm(b, k) {
  // Word: ระยะบรรทัด = ความสูงบรรทัดเดี่ยวของ TH SarabunIT๙ (≈1.126 em, วัดจาก Word จริง) × lineSp()/240 — สูงกว่า CSS (font-size × line-height) ประมาณ 17%
  const fsMm = L['font.size'] * 0.3528 * k, lineMm = fsMm * 1.126 * lineSp() / 240;
  const titleMm = L['font.title'] * 0.3528 * k * 1.126 * lineSp() / 240;
  const formTitleMm = 20 * 0.3528 * k * 1.126 * lineSp() / 240;
  const betweenMm = L['font.size'] * 0.3528 * k * 1.126 * lineSp() / 240;
  const smallRatio = (L['font.small'] || 16) / (L['font.size'] || 18);
  const W = textWidthMm(), pt = L['font.size'] * k;
  const nl = (text, w = W, first = 0) => wrapLines(text, w, pt, first);
  const sp = (twip) => (twip / 56.693) * k;
  switch (b.t) {
    case 'top': return Math.max((L['emblem.width'] * EMBLEM_ASPECT - EM_FEET + Math.max(0, L['emblem.y'])) * k, 20 * 0.3528 * 1.15 * k * (1 + (b.title ? String(b.title).split('\n').reduce((n, x) => n + wrapLines(x, (W - 33) / 2, 20 * k), 0) : 0) + (b.kinds ? 1 : 0)) + (b.copyMark ? lineMm : 0) + Math.max(0, L['title.dy']) * k, b.noCase || (b.noEmblem && !b.black && !b.showRed) ? 0 : lineMm * (1 + (b.showRed && !b.noEmblem ? 1 : 0)) + (CASE_TOP + 1.5 + Math.max(0, L['caseNo.y'])) * k) + 0.4;
    case 'subtitle': return titleMm + sp(60);
    case 'center': return (b.royal ? titleMm * 1.2 : b.big ? titleMm : b.mid ? formTitleMm : lineMm) * 1.11;
    case 'court': if (b.f18 || b.dh) return 3 * (lineMm + sp(14)) + (L['court.before'] + L['court.after']) * k; return lineMm * (nl('ศาล ' + (b.court || ''), W - Math.abs(L['court.x']) * 2) + 2) + (L['court.before'] + L['court.after']) * k;
    case 'between': {
      const side = (list) => (list.length ? list : [{ name: '' }]).reduce((h, x) => h + Math.max(1, Math.ceil(textEm(x.name) * pt * 0.3528 * 0.6 / (W * 0.7))) * (betweenMm + 0.5), 0);
      return side(b.pl) + (b.single && !b.df.length ? 0 : (b.f18 ? 11 : 6) * k + side(b.df)) + (L['between.before'] + L['between.after']) * k + 0.8;
    }
    case 'p': {
      const hang = b.hang ? b.indent * 10 : 0, first = !b.hang && b.indent ? b.indent * 10 : 0;
      const small = b.small ? smallRatio : 1;
      if (b.fit) return lineMm * small * 1.15;
      return wrapLines(runsText(b.runs), W - hang, pt * small, first) * lineMm * small + fsMm * small * (b.gap ? 0.3 : 0.15) + L['body.gap'] * k;
    }
    case 'sig': { if (b.bare) return k + b.lines.length * (lineMm + sp(14)); const S = sigGaps(b); return b.lines.reduce((h, l) => h + lineMm * (l.name ? 2 : 1) + S.row * k, (S.top + S.bottom) * k); }
    case 'flip': return lineMm + sp(60);
    case 'rule': return (b.tight ? 5 : 9) * k + 0.4;
    case 'leader': case 'amount': return lineMm + sp(60);
    case 'lines': return b.n * 9 * k;
    case 'table': return (Math.max(b.rows.length, b.minRows || 0) + 1) * Math.max(10 * k, lineMm + 2.4) + 7 * k;
    case 'formrow': case 'slotrow': return lineMm + sp(b.snug ? 14 : b.loose ? 160 : 60) + L['body.gap'] * k;
    case 'idrow': return (b.loose ? 11.2 : 9.2) * k;
    case 'pagebreak': return 0;
    default: return 0;
  }
}

/** ตัวคูณย่อ (≤ 1) ที่ทำให้ส่วนหน้า (blocks) พอดีหนึ่งแผ่น A4 ตามที่ประมาณ; พอดีอยู่แล้ว = 1 (ผลไฟล์เหมือนเดิม) */
function fitFactor(blocks, layout = null, docId = '') {
  const keep = L;
  L = docLayout(layout, { id: docId, f18: blocks.some((b) => b.f18) });
  try {
    const avail = (297 - L['page.top'] - L['page.bottom']) * 0.98;
    const est = (k) => blocks.reduce((h, b) => h + estimateBlockMm(b, k), 0);
    let k = 1;
    while (est(k) > avail && k > 0.5) k = Math.round((k - 0.02) * 100) / 100;
    return k;
  } finally { L = keep; }
}

/** ความสูงส่วนหน้า (มม.) โดยประมาณที่สเกล k — ใช้ทดสอบเทียบกับตัววัดจริงของพรีวิว */
function estimateFrontMm(blocks, layout = null, docId = '', k = 1) {
  const keep = L;
  L = docLayout(layout, { id: docId, f18: blocks.some((b) => b.f18) });
  try { return blocks.reduce((h, b) => h + estimateBlockMm(b, k), 0); } finally { L = keep; }
}

/** ส่วนหน้าที่ต้องไม่ล้น: บล็อกก่อน pagebreak ตัวแรก; ไม่มี pagebreak และตั้ง fitFront = ทั้งฉบับ; อย่างอื่น = ไม่จำกัด (null) */
const frontCount = (d) => { const i = d.blocks.findIndex((b) => b.t === 'pagebreak'); return i > 0 ? i : i < 0 && d.fitFront ? d.blocks.length : 0; };

/** แปลงทีละบล็อก โดยผูกบล็อกกลุ่มเดียวกันไว้แผ่นเดียวกัน */
const toDocx = (list) => list.flatMap((b, i) => { KEEP = !!b.grp && list[i + 1]?.grp === b.grp; try { return blockToDocx(b); } finally { KEEP = false; } });

/** แบบ ๗: หัวเอกสารหน้าแรกอยู่ในแถวตารางที่สูงพอดี ให้บรรทัดเส้นจุดที่เหลือของหน้าแรกเป็นจำนวนเต็ม (ระบบจึงรู้จำนวนเส้นแน่นอน) */
function ruledChildren(d, foot) {
  const at = d.blocks.findIndex((b) => b.rl), head = d.blocks.slice(0, at).map((b) => (b.courtUse ? { ...b, courtUse: false } : b)); // “สำหรับศาลใช้” อยู่ในหัวกระดาษหน้าแรก (กรอบลอยในตารางทำให้ Word ลอยทั้งตาราง)
  const footMm = !foot.length ? 0 : 3 + 0.36 + RULED_SIGN_GAP + foot.filter((b) => b.t !== 'rule').length * FOOT_LINE / 56.693 + (foot.some((b) => b.footNote) ? 4 : 0);
  let avail = 297 - L['page.top'] - L['page.bottom'] - footMm, drop = 0;
  const est = head.reduce((h, b) => h + estimateBlockMm(b, 1), 0) + 1;
  let n = Math.max(0, Math.floor((avail - est) / RULED_MM));
  const sign = foot.findIndex((b) => b.t === 'kindsig');
  if (sign >= 0 && avail > est) { // หน้าแรกได้เนื้อหาอีกหนึ่งแถว (เหมือน PDF)
    const x = ruledExtraRow(est + (n + 1) * RULED_MM - avail + 0.5, L['page.bottom']);
    if (x.cut) { n++; avail += x.cut + x.drop; drop = x.drop; foot = foot.map((b, i) => (i === sign ? { ...b, gap: RULED_SIGN_GAP - x.cut } : b)); }
  }
  const table = new Table({ width: { size: mmToTwip(textWidthMm()), type: WidthType.DXA }, columnWidths: [mmToTwip(textWidthMm())], layout: TableLayoutType.FIXED, borders: NOBORDERS,
    rows: [new TableRow({ height: { value: mmToTwip(n ? avail - n * RULED_MM - 0.5 : est), rule: 'atLeast' }, children: [new TableCell({ width: { size: mmToTwip(textWidthMm()), type: WidthType.DXA }, margins: { top: 0, bottom: 0, left: 0, right: 0 }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE }, children: toDocx(head) })] })] });
  const first = { ...d.blocks[at], anchor: n };
  return { children: [table, ...toDocx([first, ...d.blocks.slice(at + 1)])], foot, drop };
}
/** หัวกระดาษหน้า ๒ เป็นต้นไปของแบบ ๗: เลขหน้า -๒- และเส้นจุดเต็มหน้า */
const ruledHeader = () => new docx.Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0, line: 400, lineRule: 'exact' }, children: [
  ...dotLines(Math.floor((297 - L['page.top'] - L['page.bottom']) / RULED_MM), L['page.top'], true), new TextRun({ font: FONT, size: fz(), children: ['-', docx.PageNumber.CURRENT, '-'] })] })] });
const thinPara = () => new Paragraph({ children: [], spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' } });
const thinHeader = () => new docx.Header({ children: [thinPara()] }), thinFooter = () => new docx.Footer({ children: [thinPara()] });

/** layout = ค่าจาก data/layout.json ({all, forms}) — แต่ละเอกสารใช้ค่าของแบบตัวเอง */
function buildDocx(docs, title = 'เอกสารยื่นศาล', layout = null) {
  const hf = docs.length > 1 && docs.some((d) => d.ruled || d.blocks.some((b) => b.foot)); // เอกสารที่ไม่มีหัว/ท้ายกระดาษต้องใส่แบบว่างไว้ ไม่งั้น Word ใช้ของเอกสารก่อนหน้า
  // บัญชีพยาน (oddTop): หน้าคี่ตั้งแต่หน้า ๓ มีหัวแบบ ๑๕ ทวิ + (พลิก) หน้าคู่ไม่มี — Word เปิดหัว/ท้ายกระดาษแยกคี่คู่ทั้งไฟล์ เอกสารอื่นในไฟล์จึงต้องใส่ของหน้าคู่ให้เหมือนหน้าคี่
  const oe = docs.some((d) => d.oddTop);
  const sections = docs.map((d0) => {
    // b.foot = ท้ายกระดาษ (footer) ของ Word พิมพ์ซ้ำทุกหน้า
    let foot = d0.blocks.filter((b) => b.foot).map((b) => (d0.ruled ? { ...b, xl: true } : b)), d = foot.length ? { ...d0, blocks: d0.blocks.filter((b) => !b.foot) } : d0;
    L = docLayout(layout, d);
    const n = frontCount(d);
    let children, drop = 0;
    if (d.ruled) ({ children, foot, drop } = ruledChildren(d, foot));
    else if (n) {
      FIT = fitFactor(d.blocks.slice(0, n), layout, d.id); // ส่วนหน้าย่อให้พอดีแผ่นเดียว; ส่วนหลัง (คำเตือน/รายการ) ขนาดปกติ ต่อกี่แผ่นก็ได้
      try { children = toDocx(d.blocks.slice(0, n)); } finally { FIT = 1; }
      children.push(...toDocx(d.blocks.slice(n)));
    } else children = toDocx(d.blocks);
    const footOf = (keep) => (foot.some(keep) ? new docx.Footer({ children: toDocx(foot.filter(keep)) }) : thinFooter());
    return {
      properties: { ...(foot.length || d.ruled || d.oddTop ? { titlePage: true } : {}), page: { size: { width: 11906, height: 16838 }, margin: { top: mmToTwip(L['page.top']), bottom: mmToTwip(L['page.bottom']), left: mmToTwip(L['page.left']), right: mmToTwip(L['page.right']), ...(foot.length ? { footer: mmToTwip(L['page.bottom'] - drop) } : hf ? { footer: 0 } : {}), ...(d.ruled ? { header: mmToTwip(Math.max(2, L['page.top'] - 9)) } : d.oddTop ? { header: mmToTwip(L['page.top'] - 0.4) } : hf ? { header: 0 } : {}) }, ...(d.ruled || d.oddTop ? { pageNumbers: { start: 1, formatType: docx.NumberFormat.THAI_NUMBERS } } : {}) } },
      ...(d.ruled ? { headers: { first: new docx.Header({ children: [...(d.blocks[0]?.courtUse ? [blockToDocx(d.blocks[0])[0]] : []), thinPara()] }), default: ruledHeader(), ...(oe ? { even: ruledHeader() } : {}) } } : d.oddTop ? { headers: { first: thinHeader(), even: thinHeader(), default: new docx.Header({ children: [...blockToDocx(d.oddTop), thinPara()] }) } } : hf ? { headers: { first: thinHeader(), default: thinHeader(), ...(oe ? { even: thinHeader() } : {}) } } : {}),
      ...(foot.length ? { footers: { first: new docx.Footer({ children: toDocx(foot) }), default: footOf((b) => !b.first || b.odd), ...(oe ? { even: footOf((b) => !b.first) } : {}) } } : hf ? { footers: { first: thinFooter(), default: thinFooter(), ...(oe ? { even: thinFooter() } : {}) } } : {}),
      children,
    };
  });
  L = resolveLayout(layout, '');
  return new Document({
    title,
    creator: 'ระบบสร้างเอกสารยื่นศาล',
    ...(oe ? { evenAndOddHeaderAndFooters: true } : {}),
    styles: { default: { document: { run: { font: FONT, size: fz(), language: { value: 'th-TH', eastAsia: 'th-TH', bidirectional: 'th-TH' } } } } },
    sections,
  });
}

return { buildDocx, fitFactor, estimateFrontMm };
}
