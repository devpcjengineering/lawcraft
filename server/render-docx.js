// แปลง blocks → ไฟล์ .docx (แก้ไขต่อใน Word ได้) ใช้ฟอนต์ TH Sarabun IT๙ ขนาด 18 (ปรับได้ที่หน้า "ขนาดตัวหนังสือ & การจัดหน้า") — ชื่อแบบพิมพ์คง 20 pt, บล็อกระหว่างคง 16 pt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle,
  ImageRun, TabStopType, HorizontalPositionRelativeFrom, HorizontalPositionAlign, VerticalPositionRelativeFrom, TextWrappingType, LeaderType, PageBreak, VerticalAlign, TableLayoutType,
} from 'docx';
import { resolveLayout, mmToTwip, mmToPx, EMBLEM_ASPECT, FORM_TITLE_PT, formRowLayout, ID_BOX_MM, ID_DASH_MM, ID_GROUPS } from '../shared/layout.js';
import { thaiDigitsDoc as TD, toArabicDigits, toThaiDigits } from '../shared/thai.js';
import BRACE_PNG from './brace-fallback.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT = 'TH SarabunIT๙';
const cm = (x) => Math.round(x * 567);
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NOBORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const DOT = { style: BorderStyle.DOTTED, size: 6, color: '000000' };
const LINE = { style: BorderStyle.SINGLE, size: 6, color: '000000' };

// ค่าจัดหน้าของเอกสารที่กำลังสร้าง (ตั้งใหม่ทุกเอกสารใน renderDocx)
let L = resolveLayout(null, '');
// สัดส่วนย่อของส่วนหน้าที่ยาวเกินแผ่นเดียว (1 = ไม่ย่อ) — ตั้งโดย renderDocx ผ่าน fitFactor(); คูณกับขนาดตัวอักษร/ช่องว่าง/ตราครุฑเท่านั้น
let FIT = 1;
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
const paraMark = () => (FIT < 1 ? { run: { size: fz() } } : {});
const lineSp = () => Math.round(L['font.line'] * 250);        // 1.32 → 330
const textWidthMm = () => 210 - L['page.left'] - L['page.right'];

let emblem;
function getEmblem() {
  if (globalThis.__EMBLEM__) return globalThis.__EMBLEM__; // Edge Function ฉีดตราครุฑมาให้
  if (emblem === undefined) {
    try { emblem = fs.readFileSync(path.join(__dirname, '..', 'public', 'garuda.png')); } catch { emblem = null; }
  }
  return emblem;
}

function run(r, base = {}) {
  if (r.kind === 'dots') return new TextRun({ text: '.'.repeat(Math.round((r.len || 20) * 1.1)), font: FONT, size: fz() });
  return new TextRun({
    text: TD(r.text), font: FONT, size: base.size || fz(), bold: !!(r.b || base.bold), underline: r.kind === 'val' || r.u || base.underline ? { type: r.kind === 'val' ? 'dotted' : 'single' } : undefined,
    highlight: r.kind === 'ph' ? 'yellow' : undefined,
    strike: r.s ? true : undefined,
  });
}

const para = (children, o = {}) => new Paragraph({ children, spacing: { after: Math.round((o.after ?? 60) * FIT), line: lineSp() }, ...o.opts });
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
  const s = toArabicDigits(value || '').replace(/\D/g, '').slice(0, 13);
  const groups = [1, 4, 5, 2, 1];
  const boxW = mmToTwip(5.4 * FIT);
  const dashW = mmToTwip(3.2 * FIT);
  const BOX = { style: BorderStyle.SINGLE, size: 8, color: '000000' };
  const box = (ch) => new TableCell({
    width: { size: boxW, type: WidthType.DXA },
    borders: { top: BOX, bottom: BOX, left: BOX, right: BOX },
    margins: { top: 20, bottom: 20, left: 40, right: 40 },
    verticalAlign: VerticalAlign.CENTER,
    children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0, line: lineSp() }, children: [txt(ch ? String(ch) : ' ')] })],
  });
  const dash = new TableCell({
    width: { size: dashW, type: WidthType.DXA },
    borders: NOBORDERS,
    verticalAlign: VerticalAlign.CENTER,
    children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0, line: lineSp() }, children: [txt('-')] })],
  });
  const label = new TableCell({
    borders: NOBORDERS,
    verticalAlign: VerticalAlign.CENTER,
    children: [new Paragraph({ spacing: { after: 0, line: lineSp() }, children: [txt('เลขประจำตัวประชาชน  ')] })],
  });
  const kids = [label];
  let i = 0;
  groups.forEach((n, gi) => {
    if (gi) kids.push(dash);
    for (let k = 0; k < n; k++) { kids.push(box(s[i] || '')); i += 1; }
  });
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NOBORDERS,
    layout: TableLayoutType.FIXED,
    rows: [new TableRow({ children: kids, cantSplit: true })],
  }), para([], { after: loose ? 160 : 60, opts: paraMark() })];
}

/** ช่องหนึ่งของแถว → run + แท็บ (ตำแหน่งแท็บนับจาก x0 มม.) : จุดนำถึงค่า ค่าอยู่กึ่งกลางช่อง แล้วจุดนำถึงท้ายช่อง */
function formCellRuns(c, x0, size, kids, tabs) {
  const tw = (mm) => mmToTwip(mm - x0);
  const start = c.x + c.labelMm + 1, stop = c.x + c.w - c.afterMm - 1;
  const tight = c.value && c.slack < 5; // ค่าเกือบเต็มช่อง: ไม่ใส่แท็บจุดนำ (แท็บที่ถูกข้อความเลยไปแล้วจะทำให้ช่องถัดไปเลื่อน/ตกบรรทัด)
  if (c.plain && c.right) { tabs.push({ type: TabStopType.RIGHT, position: tw(c.x + c.w) }); kids.push(txt('\t', { size })); } // ป้ายชิดขวาสุดของช่อง
  kids.push(txt(c.label, { size }));
  if (c.plain) return;
  if (c.value) {
    if (c.left || tight) kids.push(txt(' ', { size })); else { tabs.push({ type: TabStopType.CENTER, position: tw((start + stop) / 2), leader: LeaderType.DOT }); kids.push(txt('\t', { size })); }
    kids.push(txt(c.value, { size: Math.round(size * c.scale), underline: { type: 'dotted' } }));
  }
  if (!tight) { tabs.push({ type: TabStopType.LEFT, position: tw(stop), leader: LeaderType.DOT }); kids.push(txt('\t', { size })); }
  if (c.after) kids.push(txt(' ' + c.after, { size }));
}
/** แถวช่องกรอกตำแหน่งคงที่ (รายละเอียดโจทก์/จำเลย) — ตำแหน่งชุดเดียวกับตัวอย่าง/PDF (formRowLayout) */
function formRowDocx(b) {
  const r = formRowLayout(b, L), size = Math.round(fz() * r.k);
  const after = 40 + mmToTwip(L['body.gap']);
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

function blockToDocx(b) {
  switch (b.t) {
    case 'formrow': return formRowDocx(b);
    case 'top': {
      const img = getEmblem();
      const wpx = Math.round(mmToPx(L['emblem.width']) * FIT);
      const emH = Math.round(wpx * EMBLEM_ASPECT);
      // คอลัมน์ซ้าย/ขวากว้างเท่ากัน เพื่อให้ตราครุฑอยู่กึ่งกลางความกว้างเนื้อหา แล้วเลื่อนชดเชยขอบหน้าที่ไม่เท่ากันให้กึ่งกลางหน้ากระดาษ
      let midW = Math.max(25, Math.round(((L['emblem.width'] + 8) / textWidthMm()) * 100));
      const leftW = Math.floor((100 - midW) / 2);
      const rightW = leftW;
      midW = 100 - leftW - rightW;
      const emShift = (L['page.right'] - L['page.left']) / 2 + L['emblem.x'];
      const ti = shiftIndent(L['title.dx']);
      const headLine = lineSp();
      const formPara = new Paragraph({
        indent: ti,
        alignment: AlignmentType.LEFT, // เลขแบบ ○(๗)/(๔) ชิดซ้ายเสมอ — แถวประเภทและชื่อเรื่องจัดกึ่งกลางต่างหาก
        spacing: { before: mmToTwip(Math.max(0, L['title.dy']) * FIT), after: 0, line: headLine },
        children: [txt(`○  ${b.formNo}`, { size: fzFormTitle() })],
      });
      const titleParas = [];
      if (b.kinds) {
        titleParas.push(para(b.kinds.all.flatMap((k, i) => [...(i ? [txt(' / ', { size: fzFormTitle() })] : []), txt(k, { size: fzFormTitle(), ...(k === b.kinds.on ? {} : { strike: true }) })]), { after: 0, opts: { alignment: AlignmentType.CENTER, indent: ti } }));
      }
      if (b.title) {
        // มีแถวประเภทเอกสาร (คำร้อง / คำแถลง / คำขอ) — ทั้งแถวประเภทและชื่อเรื่องกึ่งกลางคอลัมน์ซ้าย; ไม่มีแถวประเภท = ชื่อแบบชิดซ้ายเหมือนเดิม
        const titleAlign = b.kinds ? AlignmentType.CENTER : AlignmentType.LEFT;
        for (const l of String(b.title).split('\n')) {
          titleParas.push(para([txt(l, { size: fzFormTitle() })], { after: 0, opts: { alignment: titleAlign, indent: ti } }));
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
      const noCell = (no) => para(no ? [dotted(no, undefined, 0)] : [txt('')], { after: 0, opts: { alignment: AlignmentType.RIGHT } });
      const CASE_CM = { top: 0, bottom: 0, left: 0, right: 0 }; // ไม่มีระยะขอบในช่องเลขคดี: เลขคดี เช่น “คพ๑๗ /๒๕๖๙” ไม่ตกบรรทัดใน Word
      const caseRow = (lab, no, year, plainEmpty = false) => new TableRow({ children: [
        cell([para([txt(lab)], { after: 0 })], { w: 50, margins: CASE_CM }),
        cell([noCell(no)], { w: 24, margins: CASE_CM }),
        cell([yearCell(year, plainEmpty)], { w: 26, margins: CASE_CM }),
      ] });
      const caseRows = [];
      if (!(b.noEmblem && !b.black && !b.showRed)) {
        caseRows.push(caseRow('คดีหมายเลขดำที่', b.black, b.yearBlack));
        if (b.showRed && !b.noEmblem) caseRows.push(caseRow('คดีหมายเลขแดงที่', b.red, b.yearRed, true));
      }
      const caseTbl = caseRows.length ? new Table({
        width: { size: 100, type: WidthType.PERCENTAGE }, borders: NOBORDERS,
        rows: caseRows,
      }) : null;
      const midKids = [new Paragraph({
        alignment: AlignmentType.CENTER, indent: shiftIndent(emShift, true),
        spacing: { before: 0, after: 0, line: Math.max(200, Math.round((emH - mmToPx(15.5) * FIT) * 15)), lineRule: 'exact' }, // ครุฑถูกยกขึ้น 15.5 มม. จึงหักออกจากความสูงแถว → “ศาล …” ใกล้ตีนครุฑ
        children: img && !b.noEmblem && L['emblem.show'] ? [new ImageRun({ data: img, type: 'png', transformation: { width: wpx, height: emH }, floating: {
          horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, offset: Math.round(((Math.max(25, L['emblem.width'] + 8) - L['emblem.width']) / 2 + emShift + 3.87) * 36000) },
          verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: Math.round((L['emblem.y'] - 15.5 + Math.max(0, L['caseNo.y'])) * FIT * 36000) },
          allowOverlap: true, layoutInCell: true, wrap: { type: TextWrappingType.NONE },
        } })] : [],
      })];
      const rightMargins = {
        top: mmToTwip(Math.max(0, L['caseNo.y']) * FIT),
        left: mmToTwip(Math.max(0, L['caseNo.x'])),
        right: mmToTwip(Math.max(0, -L['caseNo.x'])),
        bottom: 0,
      };
      const rows = [
        new TableRow({ children: [
          cell([formPara, ...titleParas], { w: leftW, v: VerticalAlign.TOP }),
          cell(midKids, { w: midW, v: VerticalAlign.TOP }),
          cell(caseTbl ? [caseTbl] : [new Paragraph({ children: [] })], { w: rightW, v: VerticalAlign.TOP, margins: rightMargins }),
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
      }), para([], { after: 60, opts: paraMark() }));
      return out;
    }
    case 'subtitle': return [new Paragraph({ alignment: AlignmentType.CENTER, children: [txt(b.text, { bold: true, size: fzTitle() })] })];
    case 'court': {
      const ind = shiftIndent(L['court.x'], true);
      const sk = courtSkIndent(b);
      return [
        new Paragraph({ alignment: AlignmentType.LEFT, indent: sk, children: [txt('ศาล '), dotted(b.court)], spacing: { before: mmToTwip((L['court.before'] + 4.4) * FIT), after: 0, line: lineSp() } }), // +4.4 มม. = ส่วนที่เลขคดีแดงยื่นใต้ตีนครุฑในพรีวิว (Word ไม่ได้เลื่อนเลขคดีลง)
        new Paragraph({ alignment: AlignmentType.LEFT, indent: { left: mmToTwip(Math.max(0, (210 - L['emblem.width']) / 2 - 3.7 - L['page.left'] + (Number(L['court.x']) || 0))) }, children: [txt('วันที่ '), dotted(b.day, undefined, 4), txt(' เดือน '), dotted(b.month, undefined, 14), txt(' พุทธศักราช '), dotted(b.year, undefined, 8)], spacing: { after: 0, line: lineSp() } }),
        new Paragraph({ alignment: AlignmentType.LEFT, indent: sk, children: [txt('ความ '), dotted(b.kind, undefined, 6)], spacing: { after: mmToTwip(L['court.after'] * FIT), line: lineSp() } }),
      ];
    }
    case 'between': {
      const rows = [];
      const mk = (list, label) => (list.length ? list : [{ name: '', label }]);
      const wMm = textWidthMm();
      const sides = b.single && !b.df.length ? mk(b.pl, b.plLabel || 'โจทก์') : [...mk(b.pl, b.plLabel || 'โจทก์'), null, ...mk(b.df, b.dfLabel || 'จำเลย')];
      let lines = 0;
      for (const x of sides) {
        if (!x) { rows.push(new Paragraph({ children: [], spacing: { before: 0, after: 0, line: mmToTwip(6 * FIT), lineRule: 'exact' }, ...paraMark() })); continue; }
        lines += Math.max(1, Math.ceil((x.name || '').length / (40 / FIT)));
        rows.push(new Paragraph({
          tabStops: [{ type: TabStopType.RIGHT, position: mmToTwip(wMm * 0.76) }],
          border: { bottom: { ...DOT } },
          children: [dotted(x.name || '', fzBetweenName(x.name, x.label, wMm * 0.76)), txt('\t' + x.label, { size: fzBetween() })], spacing: { after: 40 },
        }));
      }
      // ปีกกา “{” แบบรูปเวกเตอร์ สูงเท่าบล็อกรายชื่อ (ประมาณจากจำนวนบรรทัด) — ขนาดตัวอักษรคงที่ 16 pt
      // ต้นแบบ: ปีกกาสูง = ระยะเส้นฐานโจทก์–จำเลย + 3 มม. ≈ ความสูงบล็อกรายชื่อ − 5.8 มม.
      const braceMm = Math.max(8 * FIT, lines * (L['font.size'] * 0.3528 * L['font.line'] * FIT + 1.5 * FIT) + (sides.includes(null) ? 6 : 0) * FIT - 4.6 * FIT);
      const brace = [new Paragraph({
        alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 },
        children: [new ImageRun({ type: 'svg', data: Buffer.from(braceSvg(braceMm), 'utf8'), fallback: { type: 'png', data: Buffer.from(BRACE_PNG, 'base64') }, transformation: { width: mmToPx(2.4), height: mmToPx(braceMm) } })],
      })];
      return [gap(L['between.before']), new Table({
        width: { size: 100, type: WidthType.PERCENTAGE }, borders: NOBORDERS,
        rows: [new TableRow({ children: [
          cell([para([txt('ระหว่าง', { bold: true, size: fzBetween() })])], { w: 13, v: VerticalAlign.CENTER }),
          cell(brace, { w: 5, v: VerticalAlign.CENTER }),
          cell(rows, { w: 82, v: VerticalAlign.CENTER }),
        ] })],
      }), gap(L['between.after'])];
    }
    case 'p': {
      const opts = {};
      if (b.align === 'right') opts.alignment = AlignmentType.RIGHT;
      else if (b.justify) opts.alignment = AlignmentType.THAI_DISTRIBUTE;
      if (b.hang) opts.indent = { left: cm(b.indent), hanging: cm(b.hang) };
      else if (b.indent) opts.indent = { firstLine: Math.max(0, cm(b.indent + L['body.indent'])) };
      const base = b.small ? { size: fzSmall() } : {};
      const kids = (b.runs || []).map((r) => run(r, base));
      // tailFill: แท็บจุดนำไปถึงขอบขวา ต่อจากคำสุดท้าย
      if (b.tailFill) { kids.push(txt('\t', base)); opts.tabStops = [{ type: TabStopType.RIGHT, position: mmToTwip(textWidthMm()), leader: LeaderType.DOT }]; }
      // fillEdge: จุดเฉพาะใต้ข้อความ (ขีดเส้นใต้แบบ dotted ของค่าที่กรอก) — ไม่ยืดจุดท้ายบรรทัดสุดท้ายถึงขอบ และไม่จุดในรอยย่อหน้า
      return [para(kids, { opts, after: (b.gap ? 120 : 60) + mmToTwip(L['body.gap']) })];
    }
    case 'leader': return formRowDocx({ cells: [{ label: b.label, value: '', w: 0 }] });
    case 'amount': return formRowDocx({ cells: [{ label: 'จำนวนทุนทรัพย์', value: String(b.baht || ''), after: 'บาท', w: 0 }, { label: '', value: String(b.satang || ''), after: 'สตางค์', w: 40 }] });
    case 'center':
      return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: Math.round(100 * FIT) }, children: [txt(b.text, { size: b.royal ? Math.round(fzTitle() * 1.2) : b.big ? fzTitle() : b.mid ? hp(FORM_TITLE_PT) : fz(), bold: !!b.b, underline: b.u ? {} : undefined })] })];
    case 'sig': {
      const out = [];
      const left = mmToTwip(textWidthMm() * (L['sig.left'] / 100));
      for (const l of b.lines) {
        if (b.center) { out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: Math.round((b.tight ? 100 : b.compact ? 120 : 360) * FIT), after: 0 }, children: [txt(`ลงชื่อ ${'.'.repeat(40)} `), txt(l.label)] })); continue; }
        out.push(new Paragraph({ indent: { left }, spacing: { before: Math.round((b.tight ? 100 : b.compact ? 120 : 360) * FIT), after: 0 }, children: [txt(`ลงชื่อ ${'.'.repeat(40)} `), txt(l.label)] }));
        if (l.name) out.push(new Paragraph({ indent: { left: left + cm(1.5) }, spacing: { after: b.compact ? 20 : 60 }, children: [txt(l.name)] }));
      }
      return out;
    }
    case 'flip':
      // มี runs = “ศาล …” ชิดซ้าย และ “(พลิก)” ชิดขอบขวาในบรรทัดเดียวกัน (แท็บขวา)
      if (b.runs) return [para([...b.runs.map((r) => run(r, {})), txt('\t'), txt('(พลิก)')], { opts: { tabStops: [{ type: TabStopType.RIGHT, position: mmToTwip(textWidthMm()) }] }, after: 60 + mmToTwip(L['body.gap']) })];
      return [new Paragraph({ alignment: AlignmentType.RIGHT, children: [txt('(พลิก)')] })];
    // ป้ายกำกับหมาย (หมายศาล/หมายนำ · ปิดหมาย/ไปรษณีย์): Word พิมพ์เป็นบรรทัดตัวหนาชิดซ้าย (กินบรรทัด ไม่ลอยเหมือนพรีวิว)
    case 'marks': return [b.kind, b.serve].filter(Boolean).map((s) => para([txt(s, { bold: true })], { after: 0 }));
    case 'rule': return [new Paragraph({ border: { bottom: LINE }, spacing: { before: Math.round((b.tight ? 60 : 200) * FIT), after: Math.round((b.tight ? 40 : 100) * FIT) }, children: [], ...paraMark() })];
    case 'lines': {
      const side = b.center ? mmToTwip(textWidthMm() * 0.06) : 0;
      return Array.from({ length: b.n }, () => new Paragraph({ alignment: b.center ? AlignmentType.CENTER : undefined, indent: side ? { left: side, right: side } : undefined, border: { bottom: DOT }, spacing: { after: 200 }, children: [] }));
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
      return [new Table({
        width: { size: 100, type: WidthType.PERCENTAGE }, layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({ tableHeader: true, children: b.head.map((h, i) => mkCell(h, i, true)) }),
          ...rows.map((r) => new TableRow({ cantSplit: true, height: { value: 520, rule: 'atLeast' }, children: r.map((x, i) => mkCell(x, i, false)) })),
        ],
      }), ...(b.tightAfter ? [] : [para([], { after: 80, opts: paraMark() })])];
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
/** จำลองการขึ้นบรรทัดของ Word: จำนวนบรรทัดของข้อความ text ที่ความกว้าง w (มม.) ตัดที่ช่องว่างเท่านั้น; cw = ความกว้างพยัญชนะหนึ่งตัว (มม.), first = ย่อหน้าบรรทัดแรก (มม.) */
function wrapLines(text, w, cw, first = 0) {
  const width = (s) => [...s].reduce((n, ch) => n + (COMBINING.test(ch) ? 0 : ch === ' ' || ch === '.' ? 0.55 : 1), 0) * cw;
  const sp = 0.55 * cw;
  let lines = 1, cur = first;
  for (const word of String(text).split(/ +/)) {
    const ww = width(word);
    if (cur > 0 && cur + sp + ww > w) { lines++; cur = 0; }
    if (ww > w) { lines += Math.floor(ww / w); cur = ww % w; } else cur += (cur > 0 ? sp : 0) + ww;
  }
  return lines;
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
  const W = textWidthMm(), cw = fsMm * 0.365;
  const nl = (text, w = W, first = 0) => wrapLines(text, w * 0.985, cw, first);
  const sp = (twip) => (twip / 56.693) * k;
  switch (b.t) {
    case 'top': return Math.max((L['emblem.width'] * EMBLEM_ASPECT - 15.5) * k +Math.max(0, L['emblem.y']) * k, formTitleMm * (1 + (b.title ? String(b.title).split('\n').length : 0) + (b.kinds ? 1 : 0)), lineMm * ((b.courtUse ? 1 : 0) + 1 + (b.showRed && !b.noEmblem ? 1 : 0)) + Math.max(0, L['caseNo.y']) * k) + lineMm + sp(60); // + ย่อหน้าว่างใต้ตาราง
    case 'subtitle': return titleMm + sp(60);
    case 'center': return ((b.big || b.mid) ? (b.big ? titleMm : formTitleMm) : lineMm) + sp(100);
    case 'court': return lineMm * (nl('ศาล ' + (b.court || ''), W - Math.abs(L['court.x']) * 2) + 2) + (L['court.before'] + L['court.after']) * k;
    case 'between': {
      const cwBt = L['font.size'] * 0.3528 * k * 0.365;
      const nlBt = (text, w = W) => wrapLines(text, w * 0.985, cwBt, 0);
      const side = (list) => (list.length ? list : [{ name: '', label: 'โจทก์' }]).reduce((h, x) => h + nlBt(x.name || '', W * 0.68) * (betweenMm + sp(40)), 0);
      return Math.max(16 * k, side(b.pl) + (b.single && !b.df.length ? 0 : sp(120) + side(b.df))) + (L['between.before'] + L['between.after']) * k;
    }
    case 'p': {
      const hang = b.hang ? b.indent * 10 : 0, first = !b.hang && b.indent ? b.indent * 10 : 0;
      const small = b.small ? smallRatio : 1;
      return wrapLines(runsText(b.runs), (W - hang) * 0.985, cw * small, first) * lineMm * small + sp((b.gap ? 120 : 60)) + L['body.gap'] * k;
    }
    case 'sig': return b.lines.reduce((h, l) => h + sp(b.compact ? 120 : 360) + lineMm + (l.name ? lineMm + sp(b.compact ? 20 : 60) : 0), 0);
    case 'flip': return lineMm + sp(60);
    case 'rule': return sp(300);
    case 'leader': case 'amount': return lineMm + sp(60);
    case 'lines': return b.n * (lineMm + sp(200));
    case 'table': return (b.rows.length + 1) * Math.max(9.2, lineMm + 1) * k;
    case 'formrow': case 'slotrow': return lineMm + sp(b.loose ? 160 : 60) + L['body.gap'] * k;
    case 'idrow': return lineMm + 2 * k + sp(b.loose ? 160 : 60);
    case 'pagebreak': return 0;
    default: return 0;
  }
}

/** ตัวคูณย่อ (≤ 1) ที่ทำให้ส่วนหน้า (blocks) พอดีหนึ่งแผ่น A4 ตามที่ประมาณ; พอดีอยู่แล้ว = 1 (ผลไฟล์เหมือนเดิม) */
export function fitFactor(blocks, layout = null, docId = '') {
  const keep = L;
  L = resolveLayout(layout, docId);
  try {
    const avail = (297 - L['page.top'] - L['page.bottom']) * 0.96;
    const est = (k) => blocks.reduce((h, b) => h + estimateBlockMm(b, k), 0);
    let k = 1;
    while (est(k) > avail && k > 0.5) k = Math.round((k - 0.02) * 100) / 100;
    return k;
  } finally { L = keep; }
}

/** ความสูงส่วนหน้า (มม.) โดยประมาณที่สเกล k — ใช้ทดสอบเทียบกับตัววัดจริงของพรีวิว */
export function estimateFrontMm(blocks, layout = null, docId = '', k = 1) {
  const keep = L;
  L = resolveLayout(layout, docId);
  try { return blocks.reduce((h, b) => h + estimateBlockMm(b, k), 0); } finally { L = keep; }
}

/** ส่วนหน้าที่ต้องไม่ล้น: บล็อกก่อน pagebreak ตัวแรก; ไม่มี pagebreak และตั้ง fitFront = ทั้งฉบับ; อย่างอื่น = ไม่จำกัด (null) */
const frontCount = (d) => { const i = d.blocks.findIndex((b) => b.t === 'pagebreak'); return i > 0 ? i : i < 0 && d.fitFront ? d.blocks.length : 0; };

/** layout = ค่าจาก data/layout.json ({all, forms}) — แต่ละเอกสารใช้ค่าของแบบตัวเอง */
export async function renderDocx(docs, title = 'เอกสารยื่นศาล', layout = null) {
  const sections = docs.map((d) => {
    L = resolveLayout(layout, d.id);
    const n = frontCount(d);
    let children;
    if (n) {
      FIT = fitFactor(d.blocks.slice(0, n), layout, d.id); // ส่วนหน้าย่อให้พอดีแผ่นเดียว; ส่วนหลัง (คำเตือน/รายการ) ขนาดปกติ ต่อกี่แผ่นก็ได้
      try { children = d.blocks.slice(0, n).flatMap(blockToDocx); } finally { FIT = 1; }
      children.push(...d.blocks.slice(n).flatMap(blockToDocx));
    } else children = d.blocks.flatMap(blockToDocx);
    return {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: mmToTwip(L['page.top']), bottom: mmToTwip(L['page.bottom']), left: mmToTwip(L['page.left']), right: mmToTwip(L['page.right']) } } },
      children,
    };
  });
  L = resolveLayout(layout, '');
  const doc = new Document({
    title,
    creator: 'ระบบสร้างเอกสารยื่นศาล',
    styles: { default: { document: { run: { font: FONT, size: fz() } } } },
    sections,
  });
  return Packer.toBuffer(doc);
}
