// การจัดหน้ากระดาษและขนาดตัวหนังสือ/ตราครุฑของแบบฟอร์มศาล — แก้ได้จากหลังบ้านหน้า "ขนาดตัวหนังสือ & การจัดหน้า"
// ใช้ร่วมกันทั้งตัวอย่างบนหน้าเว็บ (CSS) และไฟล์ Word (docx)
// ค่าที่เก็บ: { all: {...เฉพาะคีย์ที่แก้}, forms: { complaint: {...}, prayer: {...} } }  คีย์ใช้ path แบบ "emblem.width"

export const LAYOUT_DEFAULTS = {
  'page.top': 18, 'page.bottom': 20, 'page.left': 25, 'page.right': 18,
  'font.size': 18, 'font.title': 22, 'font.small': 16, 'font.line': 1.32,
  'body.indent': 0,          // ซม. เพิ่ม/ลดย่อหน้าบรรทัดแรกของเนื้อหา
  'body.gap': 0,             // มม. ระยะห่างระหว่างย่อหน้าที่เพิ่ม
  'emblem.show': 1, 'emblem.width': 27, 'emblem.x': 0, 'emblem.y': 0,
  'title.dx': 0, 'title.dy': 0,
  'caseNo.x': 0, 'caseNo.y': 0,
  'court.x': 0, 'court.before': 0.3, 'court.after': 6,
  'between.before': 4, 'between.after': 5,
  'brand.site': 22,          // px — ความสูงโลโก้ตราชั่งบนเว็บไซต์
  'brand.admin': 28,         // px — ความสูงโลโก้ตราชั่งบนหลังบ้าน
  'sig.left': 38,            // % ของความกว้างหน้ากระดาษ — ตำแหน่งบล็อกลายมือชื่อ
};

/** รายการช่องปรับค่าในหน้าแก้ไข (จัดกลุ่ม) */
export const LAYOUT_GROUPS = [
  { title: 'หน้ากระดาษ (A4)', fields: [
    { k: 'page.top', label: 'ขอบบน', unit: 'มม.', min: 5, max: 50, step: 1 },
    { k: 'page.bottom', label: 'ขอบล่าง', unit: 'มม.', min: 5, max: 50, step: 1 },
    { k: 'page.left', label: 'ขอบซ้าย', unit: 'มม.', min: 5, max: 50, step: 1 },
    { k: 'page.right', label: 'ขอบขวา', unit: 'มม.', min: 5, max: 50, step: 1 },
  ] },
  { title: 'ตัวหนังสือ & เนื้อหา', fields: [
    { k: 'font.size', label: 'ขนาดตัวอักษร (เนื้อหา)', unit: 'pt', min: 12, max: 22, step: 0.5, hint: 'ใช้กับทุกส่วนของแบบพิมพ์ (หัวศาล เลขคดี วันที่ ความ เนื้อหา ข้อ ปิดท้าย หมายเหตุ ลงชื่อ ตาราง) ค่าเริ่มต้น 18 pt (บล็อก “ระหว่าง โจทก์ / จำเลย” ใช้ขนาดนี้ด้วย ชื่อยาวเกินบรรทัดระบบย่อให้พอดี) — ยกเว้นชื่อแบบพิมพ์ (คำฟ้อง, คำร้อง / คำแถลง / คำขอ) ที่คง 20 pt' },
    { k: 'font.title', label: 'ขนาดหัวเรื่อง', unit: 'pt', min: 14, max: 24, step: 0.5, hint: 'ข้อความตัวใหญ่ในเนื้อหา ค่าเริ่มต้น 22 pt — ชื่อแบบพิมพ์มุมซ้ายบนคง 20 pt' },
    { k: 'font.small', label: 'ขนาดตัวเล็ก', unit: 'pt', min: 10, max: 18, step: 0.5, hint: 'เชิงอรรถและช่องตารางที่ระบุว่าตัวเล็ก ค่าเริ่มต้น 16 pt' },
    { k: 'font.line', label: 'ระยะบรรทัด', unit: '×', min: 1, max: 2, step: 0.02 },
    { k: 'body.indent', label: 'ย่อหน้าบรรทัดแรก (ปรับเพิ่ม)', unit: 'ซม.', min: -1.5, max: 2, step: 0.1 },
    { k: 'body.gap', label: 'ระยะห่างระหว่างย่อหน้า (เพิ่ม)', unit: 'มม.', min: 0, max: 10, step: 0.5 },
  ] },
  { title: 'ตราครุฑ', fields: [
    { k: 'emblem.show', label: 'แสดงตราครุฑ', type: 'check' },
    { k: 'emblem.width', label: 'ขนาด (กว้าง)', unit: 'มม.', min: 10, max: 45, step: 0.5 },
    { k: 'emblem.x', label: 'เลื่อนซ้าย-ขวา', unit: 'มม.', min: -40, max: 40, step: 0.5 },
    { k: 'emblem.y', label: 'เลื่อนขึ้น-ลง', unit: 'มม.', min: -15, max: 40, step: 0.5, hint: 'ในไฟล์ Word เลื่อนลงได้เท่านั้น (ค่าติดลบใช้เฉพาะตัวอย่างและ PDF)' },
  ] },
  { title: 'โลโก้ LawCraft (เว็บไซต์ / หลังบ้าน)', scope: 'all', fields: [
    { k: 'brand.site', label: 'ขนาดโลโก้บนเว็บไซต์ (ความสูง)', unit: 'px', min: 14, max: 56, step: 1 },
    { k: 'brand.admin', label: 'ขนาดโลโก้บนหลังบ้าน (ความสูง)', unit: 'px', min: 16, max: 56, step: 1 },
  ] },
  { title: 'หัวเรื่อง & เลขคดี', fields: [
    { k: 'title.dx', label: 'ชื่อแบบ (“(๔) คำฟ้อง”) เลื่อนซ้าย-ขวา', unit: 'มม.', min: -20, max: 40, step: 0.5 },
    { k: 'title.dy', label: 'ชื่อแบบ เลื่อนบน-ล่าง', unit: 'มม.', min: -10, max: 30, step: 0.5 },
    { k: 'caseNo.x', label: 'บล็อกเลขคดี เลื่อนซ้าย-ขวา', unit: 'มม.', min: -40, max: 30, step: 0.5 },
    { k: 'caseNo.y', label: 'บล็อกเลขคดี เลื่อนบน-ล่าง', unit: 'มม.', min: -10, max: 30, step: 0.5 },
  ] },
  { title: 'ศาล / วันที่ / ความ & “ระหว่าง”', fields: [
    { k: 'court.x', label: 'บล็อกศาล-วันที่-ความ เลื่อนซ้าย-ขวา', unit: 'มม.', min: -40, max: 40, step: 0.5 },
    { k: 'court.before', label: 'ระยะก่อนบล็อกศาล', unit: 'มม.', min: 0, max: 30, step: 0.5 },
    { k: 'court.after', label: 'ระยะหลังบล็อกศาล', unit: 'มม.', min: 0, max: 30, step: 0.5 },
    { k: 'between.before', label: 'ระยะก่อน “ระหว่าง”', unit: 'มม.', min: 0, max: 30, step: 0.5 },
    { k: 'between.after', label: 'ระยะหลัง “ระหว่าง”', unit: 'มม.', min: 0, max: 30, step: 0.5 },
  ] },
  { title: 'ลายมือชื่อ', fields: [
    { k: 'sig.left', label: 'ตำแหน่งบล็อกลายมือชื่อ (จากขอบซ้าย)', unit: '%', min: 0, max: 70, step: 1 },
  ] },
];

/** ชื่อหน้า → คีย์สำหรับค่าเฉพาะแบบ (motion-xxxx รวมเป็น motion) */
export const layoutKeyOf = (docId) => String(docId || '').replace(/^complaintAmend-.*?(?:-(prayer|attachment))?$/, (_, part) => part || 'complaint').replace(/^(motion|summons|freeze|witnessSummons|witnessExtra|appeal)-.*$/, '$1').replace(/^(appealReply|supreme|supremeReply)(-.*)?$/, 'appeal'); // คำแก้อุทธรณ์/ฎีกา/คำแก้ฎีกา ใช้ค่าจัดหน้าชุดเดียวกับอุทธรณ์

/** สัดส่วนสูง/กว้างของ public/garuda.png (หลังตัดขอบโปร่ง) */
export const EMBLEM_ASPECT = 1737 / 1587; // สัดส่วนครุฑลายเส้นคม (สูง/กว้าง) หลังตัดพื้นโปร่ง ขยาย 3 เท่า

/** ขนาดชื่อแบบพิมพ์มุมซ้ายบน (คำฟ้อง, คำร้อง / คำแถลง / คำขอ และชื่อเรื่องใต้ชื่อแบบ) — คงตามแบบเดิม ไม่ตามขนาดหัวเรื่อง */
export const FORM_TITLE_PT = 20;

/** ค่าเริ่มต้นเดิมของตัวหนังสือ ถ้าบันทึกไว้เท่านี้และยังไม่มี fontRev ถือว่าใช้ค่าเริ่มต้น ให้ตามค่าใหม่ โดยไม่เขียนฐานข้อมูล */
export const LAYOUT_PREV_FONT_DEFAULTS = { 'font.size': 16, 'font.title': 20, 'font.small': 14 };
export const LAYOUT_FONT_REV = 2;

const HEADER_KEY_RE = /^(emblem|title|caseNo)\./;

/** ค่าที่ใช้จริง: ค่าเริ่มต้น ← ค่าทุกแบบ ← ค่าเฉพาะแบบ
 *  ถ้ายังไม่มี layout.fontRev (>= 2) ค่าตัวหนังสือที่เท่ากับค่าเริ่มต้นเดิมจะไม่ทับค่าเริ่มต้นใหม่ */
export function resolveLayout(layout, docId) {
  const out = { ...LAYOUT_DEFAULTS };
  const migrateFonts = !(Number(layout?.fontRev) >= LAYOUT_FONT_REV);
  const apply = (o, perForm = false) => {
    for (const [k, v] of Object.entries(o || {})) {
      if (!(k in LAYOUT_DEFAULTS) || v === '' || v === null || Number.isNaN(+v)) continue;
      // ตำแหน่งหัวแบบ (ตราครุฑ ชื่อแบบ เลขคดี) ใช้ค่ากลางค่าเดียวทุกแบบฟอร์ม — ค่าที่เคยตั้งเฉพาะแบบไม่มีผล
      if (perForm && HEADER_KEY_RE.test(k)) continue;
      const n = +v;
      if (migrateFonts && k in LAYOUT_PREV_FONT_DEFAULTS && n === LAYOUT_PREV_FONT_DEFAULTS[k]) continue;
      out[k] = n;
    }
  };
  apply(layout?.all);
  // บัญชีพยาน (เพิ่มเติม) ใช้แบบ ๑๕ เดียวกับบัญชีพยาน — ยังไม่เคยตั้งค่าเฉพาะแบบ ให้ใช้ค่าของบัญชีพยานไปก่อน
  const key = layoutKeyOf(docId), forms = layout?.forms;
  apply(forms?.[key] ?? (key === 'witnessExtra' ? forms?.witness : key === 'witnessRequest' ? forms?.motion : undefined), true);
  return out;
}

const mm = (v) => `${v}mm`;

/** ตัวแปร CSS (สตริงสำหรับ style="") ของ .page */
export function layoutCssVars(L) {
  return [
    `--pt:${mm(L['page.top'])}`, `--pb:${mm(L['page.bottom'])}`, `--pl:${mm(L['page.left'])}`, `--pr:${mm(L['page.right'])}`,
    `--fs:${L['font.size']}pt`, `--fs-title:${L['font.title']}pt`, `--fs-small:${L['font.small']}pt`, `--fs-form-title:${FORM_TITLE_PT}pt`, `--lh:${L['font.line']}`,
    `--ind-add:${L['body.indent']}cm`, `--p-gap:${mm(L['body.gap'])}`,
    `--em-w:${mm(L['emblem.width'])}`, `--em-ratio:${EMBLEM_ASPECT}`, `--em-x:${mm(L['emblem.x'])}`, `--em-y:${mm(L['emblem.y'])}`, `--em-show:${L['emblem.show'] ? 'block' : 'none'}`,
    `--ti-x:${mm(L['title.dx'])}`, `--ti-y:${mm(L['title.dy'])}`,
    `--cn-x:${mm(L['caseNo.x'])}`, `--cn-y:${mm(L['caseNo.y'])}`,
    `--ct-x:${mm(L['court.x'])}`, `--ct-b:${mm(L['court.before'])}`, `--ct-a:${mm(L['court.after'])}`,
    `--bt-b:${mm(L['between.before'])}`, `--bt-a:${mm(L['between.after'])}`,
    `--sig-l:${L['sig.left']}%`,
  ].join(';');
}

/** หน่วยสำหรับ docx */
export const mmToTwip = (v) => Math.round(v * 56.693);
export const mmToPx = (v) => Math.round(v * 3.7795);

// ---------- แถวช่องกรอกตำแหน่งคงที่ (formrow) ----------
/** ช่องเลขประจำตัวประชาชนในแถว: ความกว้างช่อง/ขีด (มม.) */
export const ID_BOX_MM = 4.2, ID_DASH_MM = 2.2;
export const ID_GROUPS = [1, 4, 5, 2, 1];
const FORM_BASE_MM = 167;
const MARK_RE = /[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/;
/** ความกว้างตัวอักษร (em) วัดจากฟอนต์ TH Sarabun IT๙ — สระบน/ล่างและวรรณยุกต์ไม่กินที่ ; ไม่อยู่ในตาราง = 0.40 */
const CHAR_EM = Object.entries({ 0.16: '.,:;j|!Ii', 0.2: '"()[]fl{}เๅ', 0.23: ' -rtโใไ', 0.28: 'J*/?s', 0.3: 'ง', 0.34: 'gkxzราำacvyฐธว', 0.36: '$EFLSY_จะ', 0.38: 'BKPRTeกขฃฉชซถผฝยฤลสอฮแ', 0.42: '&+=GXZฎฏนบปภฦห฿', 0.44: '0123456789DHNทพฟษ๐๑๒๓๔๕๖๗๘๙', 0.49: 'UฑฬOQw', 0.54: 'ฌญ@Mฒณ', 0.6: '%Wm' })
  .reduce((m, [w, chars]) => { for (const ch of chars) m.set(ch, Number(w)); return m; }, new Map());
export const textEm = (s) => [...String(s ?? '')].reduce((n, ch) => n + (MARK_RE.test(ch) ? 0 : CHAR_EM.get(ch) ?? 0.4), 0);
/**
 * ตำแหน่งช่องของแถว (มม. จากขอบซ้ายเนื้อหา) ใช้ร่วมกันทั้งตัวอย่าง/PDF และ Word — ตำแหน่งขึ้นกับแบบ ไม่ขึ้นกับความยาวข้อมูล
 * ค่าที่ยาวเกินช่องย่อตัวอักษรลง (ไม่ต่ำกว่า 50%) ; ตัวหนังสือใหญ่กว่า 18 pt ใช้ 18 pt ในแถวนี้ เพื่อให้ป้ายไม่ชนกัน
 * คืน { k, indent, cells: [{...cell, x, w, labelMm, afterMm, scale, slack}] — slack = ที่ว่างที่เหลือในช่อง (มม.) }
 */
export function formRowLayout(b, L) {
  const W = 210 - L['page.left'] - L['page.right'], f = W / FORM_BASE_MM;
  const k = Math.min(1, (18 * f) / L['font.size']), em = L['font.size'] * k * 0.3528;
  const indent = b.indent ? Math.max(0, b.indent * 10 + (Number(L['body.indent']) || 0) * 10) : 0;
  const fixed = b.cells.reduce((n, c) => n + (c.w || 0) * f, 0);
  let x = indent;
  const cells = b.cells.map((src) => {
    const c = src.tail ? { ...src, value: `${src.value} ${src.tail}` } : src; // tail = ฐานะต่อท้ายชื่อบนเส้นจุดเดียวกัน
    const w = c.w ? c.w * f : Math.max(10, W - indent - fixed);
    const labelMm = textEm(c.label) * em;
    const afterMm = c.after ? textEm(c.after) * em + 1 : 0;
    const room = w - labelMm - afterMm - (b.snug ? 1.6 : 3.2); // snug = แบบ ๑๘: จุดชิดป้ายตามแบบพิมพ์
    const need = textEm(c.value) * em;
    const scale = need > room ? Math.max(0.5, Math.floor((room / need) * 100) / 100) : 1;
    const out = { ...c, x, w, labelMm, afterMm, scale, slack: room - need * scale };
    x += w;
    return out;
  });
  return { k, indent, width: W, cells };
}

// ---------- แบบ ๗ คำร้อง / คำแถลง / คำขอ: ข้อความทุกบรรทัดอยู่บนเส้นจุดระยะเท่ากันจนเต็มหน้า ----------
/** ระยะห่างของเส้นจุด (twip / มม.) ≈ 10.2 มม. ตามแบบที่ใช้จริง */
export const RULED_TWIP = 578, RULED_MM = RULED_TWIP / 56.693;
/** แบบ ๗ หน้าแรก: เพิ่มเนื้อหาอีกหนึ่งแถว — ที่ที่ขาด (need มม.) เอาจากช่องไฟเหนือช่องลงชื่อก่อน (ไม่เกิน ๓ มม.) ที่เหลือเลื่อนท้ายหน้าลงไปในขอบล่าง โดยขอบล่างต้องเหลือไม่น้อยกว่า ๙.๕ มม. ; ไม่พอ = คงเดิม */
export const RULED_SIGN_GAP = 7;
export function ruledExtraRow(need, bottom) {
  const cut = Math.min(3, need), drop = need - cut;
  return need > 0 && bottom - drop >= 9.5 ? { cut, drop } : { cut: 0, drop: 0 };
}
/** ช่องลงชื่อบนเส้นจุด (% ของความกว้างเนื้อหา): “ลงชื่อ” เริ่มที่ x · ป้ายอยู่กึ่งกลางช่วง [from, to] */
export const RULED_SIG = { x: 31, from: 52, to: 96 };

// ---------- แบบ ๑๘ คำสั่งเรียกพยานเอกสารหรือพยานวัตถุ (คดีแพ่ง) — ตำแหน่งวัดจากแบบพิมพ์ศาล ----------
/** ปี พ.ศ. ที่แบบพิมพ์มี “๒๕” ไว้ให้แล้ว → [ส่วนที่พิมพ์ไว้, ส่วนที่กรอก] ; ปีที่ไม่ใช่ ๒๕xx = พิมพ์ตามที่กรอกทั้งหมด */
export function splitYear25(y) {
  const s = String(y ?? '').trim();
  if (!s) return ['๒๕', ''];
  const m = /^(?:25|๒๕)([0-9๐-๙]{2})$/.exec(s);
  return m ? ['๒๕', m[1]] : ['', s];
}
/** ระยะบรรทัดของแบบ ๑๘ (แบบพิมพ์ถี่กว่าแบบอื่น เนื้อหาจึงพอดีหน้าเดียวโดยไม่ย่อตัวอักษร) */
export const FORM18_LINE = 1.2;
/** จุดเริ่มเส้นลงชื่อของแบบ ๑๘ (% ของความกว้างเนื้อหา) */
export const FORM18_SIG = 53;
/** ศาล / วันที่ เดือน พุทธศักราช / ความ ของแบบ ๑๘ เป็นแถวเส้นจุดคงที่ (ชื่อศาลยาว = เส้นยืดถึงขอบขวา) */
export function form18Court(b) {
  const row = (indent, cells) => ({ t: 'formrow', snug: true, indent, cells });
  const [pre, yr] = splitYear25(b.year), wide = textEm(b.court) > 6.4;
  return [
    row(7.7, wide ? [{ label: 'ศาล', value: b.court, w: 0, left: true }] : [{ label: 'ศาล', value: b.court || '', w: 50 }, { label: '', w: 0, plain: true }]),
    row(6.1, [{ label: 'วันที่', value: b.day || '', w: 18 }, { label: 'เดือน', value: b.month || '', w: 49.5 }, { label: `พุทธศักราช ${pre}`, value: yr, w: 0, join: !!pre }]),
    b.dh ? row(7.7, [{ label: 'ความ', value: b.kind || '', w: 50 }, { label: '', w: 0, plain: true }]) : row(6.8, [{ label: `ความ${b.kind || ''}`, w: 0, plain: true }]),
  ];
}
/** แถวเลขคดีดำ/แดงของแบบ ๑๘ : ป้าย…… /๒๕…… (ช่องปีกว้าง 15 มม.) */
export function form18Cases(b) {
  return [['คดีหมายเลขดำที่', b.black, b.yearBlack], ...(b.showRed === false ? [] : [['คดีหมายเลขแดงที่', b.red, b.yearRed]])].map(([label, no, year]) => {
    const [pre, yr] = splitYear25(year);
    return { label, no: no || '', yearLabel: `/${pre}`, year: yr };
  });
}
