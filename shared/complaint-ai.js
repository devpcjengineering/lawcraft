// ร่าง “ข้อเท็จจริงในคำฟ้อง” (บรรยายฟ้อง) ด้วย Typhoon — คดีอาญา: ครบองค์ประกอบความผิดของทุกมาตราที่ฟ้อง · คดีแพ่ง (ท้ายไฟล์): คำบรรยายฟ้อง + คำขอบังคับ
// หลักการ (ป.วิ.อ. ม.158(5)): บรรยายการกระทำทั้งหลายที่อ้างว่าจำเลยกระทำผิด ข้อเท็จจริงและรายละเอียดเกี่ยวกับเวลาและสถานที่
// ตลอดจนบุคคลหรือสิ่งของที่เกี่ยวข้องพอสมควรเท่าที่จะให้จำเลยเข้าใจข้อหาได้ดี — ทุกองค์ประกอบของมาตราต้องปรากฏในคำบรรยาย
// เวลากลางวัน/กลางคืน: ป.อ. ม.1(11) “กลางคืน” = เวลาระหว่างพระอาทิตย์ตกและพระอาทิตย์ขึ้น — คำนวณจากวันที่เกิดเหตุ (ไม่ใช้เวลา 18.00 น. ตายตัว)
// กรรมเดียวผิดกฎหมายหลายบท (ป.อ. ม.90) / หลายกรรมต่างกัน (ป.อ. ม.91) — บรรยายและสรุปท้ายต่างกัน
import { THAI_MONTHS, toArabicDigits } from './thai.js';
// ตัวเรียก Typhoon (petition-ai.js อ่าน process.env) โหลดเฉพาะตอนร่างบนเซิร์ฟเวอร์ — หน้าเว็บ import ไฟล์นี้เพื่อคำนวณวันเวลา/ตรวจผลได้

// ---------- พระอาทิตย์ขึ้น/ตก (สูตร NOAA โดยย่อ แม่นยำราว ±1 นาที) ----------
const RAD = Math.PI / 180;
/** พิกัดอ้างอิง: กรุงเทพมหานคร — ทั่วประเทศเวลาพระอาทิตย์ตกต่างจากนี้ไม่เกินราว ±30 นาที (จึงเตือนเมื่อเวลาเกิดเหตุใกล้ช่วงนั้น) */
export const REF = { lat: 13.7563, lon: 100.5018, tz: 7, name: 'กรุงเทพมหานคร' };
export const NEAR_MIN = 40;

/** เวลาพระอาทิตย์ขึ้น/ตก (นาทีนับจากเที่ยงคืน เวลาท้องถิ่น) ของวันที่ ISO */
export function sunTimes(iso, { lat = REF.lat, lon = REF.lon, tz = REF.tz } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  const y = +m[1] > 2400 ? +m[1] - 543 : +m[1];
  const d0 = Date.UTC(y, +m[2] - 1, +m[3]);
  if (isNaN(d0)) return null;
  const n = Math.round((d0 - Date.UTC(y, 0, 1)) / 86400000) + 1;
  const g = (2 * Math.PI / 365) * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
  const ha = Math.acos(Math.min(1, Math.max(-1, cosH))) / RAD;
  const rise = 720 - 4 * (lon + ha) - eq + tz * 60;
  const set = 720 - 4 * (lon - ha) - eq + tz * 60;
  return { rise: Math.round(rise), set: Math.round(set) };
}
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}.${String(min % 60).padStart(2, '0')} น.`;

/**
 * กลางวันหรือกลางคืน ตามเวลาพระอาทิตย์ขึ้น/ตกของวันเกิดเหตุ
 * @returns {{label:'กลางวัน'|'กลางคืน'|'', rise?:number, set?:number, near?:boolean, note:string}}
 */
export function dayNightOf(iso, time) {
  const t = /^(\d{1,2})[:.](\d{2})$/.exec(String(time || '').trim());
  const sun = sunTimes(iso);
  if (!t || !sun) return { label: '', note: 'ไม่ทราบเวลาเกิดเหตุ — ใช้ “เวลาใดไม่ปรากฏชัด” หรือระบุตามพยานหลักฐาน' };
  const min = +t[1] * 60 + +t[2];
  const day = min >= sun.rise && min < sun.set;
  const near = Math.min(Math.abs(min - sun.rise), Math.abs(min - sun.set)) <= NEAR_MIN;
  return {
    label: day ? 'กลางวัน' : 'กลางคืน', rise: sun.rise, set: sun.set, near,
    note: `วันนั้นพระอาทิตย์ขึ้นราว ${hhmm(sun.rise)} ตกราว ${hhmm(sun.set)} (คำนวณที่${REF.name}) เวลา ${hhmm(min)} จึงเป็นเวลา${day ? 'กลางวัน' : 'กลางคืน'} ตาม ป.อ. ม.1(11)${near ? ' — ใกล้เวลาพระอาทิตย์ขึ้น/ตก ควรตรวจเวลาพระอาทิตย์ของจังหวัดที่เกิดเหตุอีกครั้ง' : ''}`,
  };
}

const beYear = (y) => { const n = +y; return n ? (n < 2400 ? n + 543 : n) : ''; };
const isoParts = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? { y: beYear(m[1]), m: +m[2], d: +m[3] } : null; };
const thLong = (p) => (p ? `${p.d} ${THAI_MONTHS[p.m - 1]} ${p.y}` : '');

/**
 * วลีบอกวันเวลาเกิดเหตุที่ต้องใช้ขึ้นต้นคำบรรยาย
 * when = { mode: 'exact'|'month'|'range'|'unknown', date (ISO), time, month (1-12), year (พ.ศ./ค.ศ.), from (ISO), to (ISO) }
 */
export function whenPhrase(when = {}) {
  const mode = when.mode || 'exact';
  if (mode === 'exact') {
    const p = isoParts(when.date);
    if (!p) return { lead: 'เมื่อวันใดไม่ปรากฏชัด เวลาใดไม่ปรากฏชัด', dn: { label: '', note: 'ไม่ได้ระบุวันที่เกิดเหตุ' } };
    const dn = dayNightOf(when.date, when.time);
    const time = /^(\d{1,2})[:.](\d{2})$/.exec(String(when.time || '').trim());
    const lead = `เมื่อวันที่ ${thLong(p)} ${dn.label ? `เวลา${dn.label}` : 'เวลาใดไม่ปรากฏชัด'}${time ? ` ประมาณ ${time[1].padStart(2, '0')}.${time[2]} นาฬิกา` : ''}`;
    return { lead, dn };
  }
  if (mode === 'month') {
    const y = beYear(when.year), mo = +when.month;
    const lead = `เมื่อวันใดไม่ปรากฏชัด${mo >= 1 && mo <= 12 ? ` ในเดือน${THAI_MONTHS[mo - 1]}` : ''}${y ? ` พ.ศ. ${y}` : ''} เวลาใดไม่ปรากฏชัด`;
    return { lead, dn: { label: '', note: 'ไม่ทราบวันที่แน่ชัด — ระบุว่าเวลาใดไม่ปรากฏชัด' } };
  }
  if (mode === 'range') {
    const a = isoParts(when.from), b = isoParts(when.to);
    const lead = a && b ? `เมื่อระหว่างวันที่ ${thLong(a)} ถึงวันที่ ${thLong(b)} เวลากลางวันและกลางคืนต่อเนื่องกัน` : 'เมื่อวันใดไม่ปรากฏชัด เวลาใดไม่ปรากฏชัด';
    return { lead, dn: { label: '', note: 'เหตุเกิดต่อเนื่องหลายวัน — “เวลากลางวันและกลางคืนต่อเนื่องกัน”' } };
  }
  return { lead: 'เมื่อวันใดไม่ปรากฏชัด เวลาใดไม่ปรากฏชัด', dn: { label: '', note: 'ไม่ทราบวันเวลาเกิดเหตุ' } };
}

// ---------- ข้อมูลมาตราที่ส่งให้โมเดล (ฝั่งเว็บสร้างจากข้อหาที่เลือก — ตัดขนาด/อักขระที่นี่) ----------
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export function cleanCharges(list) {
  return (Array.isArray(list) ? list : []).slice(0, 8).map((x) => ({
    law: clip(x?.law, 120), section: clip(x?.section, 30), name: clip(x?.name, 160),
    elements: (Array.isArray(x?.elements) ? x.elements : []).slice(0, 12).map((e) => clip(e, 240)).filter(Boolean),
    template: (Array.isArray(x?.template) ? x.template : []).slice(0, 8).map((e) => clip(e, 600)).filter(Boolean),
    penalty: clip(x?.penalty, 200),
  })).filter((x) => x.section || x.name);
}

export const COMPLAINT_SYSTEM = `คุณเป็นพนักงานอัยการ/ทนายความผู้เชี่ยวชาญการบรรยายฟ้องคดีอาญาของไทย ร่าง “ข้อเท็จจริงในคำฟ้อง” ให้ระบบ LawCraft
หลักที่ต้องทำตามทุกครั้ง:
1. ป.วิ.อ. ม.158(5): บรรยายการกระทำทั้งหลายที่จำเลยทำ พร้อมเวลา สถานที่ บุคคลและสิ่งของที่เกี่ยวข้อง ให้จำเลยเข้าใจข้อหาได้ดี
2. ทุกองค์ประกอบความผิดของทุกมาตราที่ให้มา ต้องปรากฏในคำบรรยายเป็นข้อเท็จจริง (ไม่ใช่แค่ลอกถ้อยคำกฎหมาย) เช่น “โดยทุจริต” ต้องบรรยายว่าจำเลยประสงค์จะได้ทรัพย์ไปเป็นของตน “หลอกลวง” ต้องระบุข้อความเท็จที่จำเลยแสดงและความจริงเป็นอย่างไร
3. ขึ้นต้นการกระทำด้วยวลีวันเวลาที่ให้มา “ตามตัวอักษร” แล้วตามด้วย “จำเลยได้บังอาจ…” — ห้ามเปลี่ยนวันที่ ห้ามเปลี่ยนกลางวัน/กลางคืนที่ระบบคำนวณให้
4. บรรยายให้เห็นภาพ: ใคร ทำอะไร ที่ไหน อย่างไร ด้วยวิธีใด ต่อใคร ได้ผลอะไร ความเสียหายเท่าใด — ใช้เฉพาะข้อเท็จจริงที่ผู้ใช้เล่า ห้ามแต่งตัวเลข ชื่อ สถานที่ เลขบัญชี หรือข้อความที่ไม่มีในเรื่องเล่า ถ้าขาดให้เว้นเป็น {{ชื่อช่อง}} เช่น {{สถานที่เกิดเหตุ}}
5. กรรมเดียวแต่ผิดกฎหมายหลายบท: บรรยายเป็นการกระทำเดียว แล้วปิดว่า “การกระทำของจำเลยเป็นกรรมเดียวเป็นความผิดต่อกฎหมายหลายบท” (ป.อ. ม.90)
   หลายกรรมต่างกัน: แยกเป็น ก. ข. ค. ทีละกรรม แต่ละกรรมมีวันเวลา สถานที่ และการกระทำของตนเองครบ แล้วปิดว่า “การกระทำของจำเลยเป็นความผิดหลายกรรมต่างกัน” (ป.อ. ม.91)
6. ข้อสุดท้ายของการกระทำสรุปว่า “การกระทำของจำเลยดังกล่าวเป็นความผิดตาม …” อ้างกฎหมายและมาตราที่ให้มา
7. ห้ามใส่หัวคำฟ้อง ชื่อศาล คำขอท้ายฟ้อง ข้อเรื่องเขตอำนาจศาลหรือการร้องทุกข์ (ระบบใส่ให้เอง) และห้ามใส่เลขข้อนำหน้า
8. ใช้ “โจทก์” “จำเลย” ตามบทบาท ภาษากฎหมายไทยทางการ
ตอบเป็น JSON อย่างเดียว ไม่มีข้อความอื่น:
{"acts":"single หรือ multiple","facts":["ข้อความข้อที่ 1","ข้อความข้อที่ 2"],"elements":[{"section":"341","element":"โดยทุจริต","covered":true,"where":"ข้อความสั้นที่บรรยายองค์ประกอบนี้"}],"missing":["ข้อเท็จจริงที่ผู้ใช้ควรเติม"]}`;

/** ข้อความที่ส่งให้โมเดล */
export function buildComplaintUser({ story, charges, acts = 'auto', when = {}, parties = {} }) {
  const w = whenPhrase(when);
  const ch = charges.map((x, i) => [
    `มาตราที่ ${i + 1}: ${x.law} มาตรา ${x.section} (${x.name})${x.penalty ? ` ระวางโทษ ${x.penalty}` : ''}`,
    x.elements.length ? `องค์ประกอบความผิด:\n${x.elements.map((e, j) => `  ${j + 1}) ${e}`).join('\n')}` : 'องค์ประกอบความผิด: (ไม่มีในระบบ — วิเคราะห์จากตัวบทมาตรานี้เอง)',
    x.template.length ? `แนวบรรยายฟ้องของมาตรานี้ (ใช้เป็นแนวทาง เติมด้วยข้อเท็จจริงจริง):\n${x.template.map((t) => `  - ${t}`).join('\n')}` : '',
  ].filter(Boolean).join('\n')).join('\n\n');
  const actsTxt = acts === 'single' ? 'ผู้ใช้ระบุ: กรรมเดียว (ถ้าผิดหลายบท ใช้ ป.อ. ม.90)'
    : acts === 'multiple' ? 'ผู้ใช้ระบุ: หลายกรรมต่างกัน (แยก ก. ข. ค. ใช้ ป.อ. ม.91)'
      : 'ให้พิจารณาเองจากเรื่องเล่าว่าเป็นกรรมเดียวหรือหลายกรรม (การกระทำที่แยกจากกันได้ เจตนาต่างกัน คนละวัน/คนละครั้ง = หลายกรรม)';
  return [
    `คู่ความ: โจทก์ = ${clip(parties.plaintiff, 300) || 'โจทก์'} · จำเลย = ${clip(parties.defendant, 300) || 'จำเลย'}`,
    `วลีวันเวลาที่ต้องใช้ขึ้นต้นการกระทำ (คัดลอกตรงตัว): “${w.lead}”`,
    w.dn.note ? `หมายเหตุเวลา: ${w.dn.note}` : '',
    when.place ? `สถานที่เกิดเหตุ: ${clip(when.place, 300)}` : 'สถานที่เกิดเหตุ: (ไม่ได้ระบุ — ใช้จากเรื่องเล่า หรือเว้นเป็น {{สถานที่เกิดเหตุ}})',
    actsTxt,
    `มาตราที่ฟ้องและองค์ประกอบ:\n${ch}`,
    `เรื่องเล่าข้อเท็จจริงจากผู้ใช้ (ใช้เฉพาะข้อเท็จจริงในนี้):\n${clip(story, 12000)}`,
    'จงร่างข้อเท็จจริงในคำฟ้องให้ครบทุกองค์ประกอบ แล้วตอบเป็น JSON ตามรูปแบบเท่านั้น',
  ].filter(Boolean).join('\n\n');
}

/** อ่าน JSON จากคำตอบของโมเดล (ทนต่อ ```json … ``` และข้อความหน้า/หลัง) */
export function parseComplaintDraft(raw) {
  const s = String(raw || '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let j;
  try { j = JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  const facts = (Array.isArray(j.facts) ? j.facts : []).map((x) => String(x ?? '').replace(/^\s*(?:ข้อ\s*)?[0-9๐-๙]+[.)]\s*/, '').trim()).filter(Boolean).slice(0, 30);
  if (!facts.length) return null;
  return {
    acts: j.acts === 'multiple' ? 'multiple' : 'single',
    facts,
    elements: (Array.isArray(j.elements) ? j.elements : []).slice(0, 80).map((e) => ({ section: clip(e?.section, 30), element: clip(e?.element, 240), covered: e?.covered !== false, where: clip(e?.where, 300) })),
    missing: (Array.isArray(j.missing) ? j.missing : []).map((x) => clip(x, 300)).filter(Boolean).slice(0, 12),
  };
}

const norm = (s) => String(s || '').replace(/\s+/g, '').replace(/[“”"']/g, '');
/**
 * ตรวจฉบับร่างในเครื่อง: วลีวันเวลา · คำว่าบังอาจ · กลางวัน/กลางคืนตรงกับที่คำนวณ · อ้างทุกมาตรา · ทุกองค์ประกอบถูกระบุว่าครบ · บทสรุปกรรมเดียว/หลายกรรม
 * @returns {{item:string, ok:boolean, detail:string}[]}
 */
export function verifyComplaintDraft(draft, { charges, when = {} }) {
  const text = draft.facts.join('\n');
  const flat = norm(text);
  const w = whenPhrase(when);
  const out = [];
  const add = (item, ok, detail) => out.push({ item, ok: !!ok, detail });
  add('ขึ้นต้นด้วยวันเวลาเกิดเหตุ', flat.includes(norm(w.lead).slice(0, 18)), `ต้องมี “${w.lead}”`);
  if (w.dn.label) add(`เวลา${w.dn.label}ตามเวลาพระอาทิตย์`, text.includes(`เวลา${w.dn.label}`) && !text.includes(`เวลา${w.dn.label === 'กลางวัน' ? 'กลางคืน' : 'กลางวัน'}`), w.dn.note);
  add('บรรยายว่าจำเลยได้บังอาจกระทำ', /จำเลย[^\n]{0,40}บังอาจ/.test(text), 'ต้องมี “จำเลยได้บังอาจ…”');
  for (const ch of charges) {
    add(`อ้างมาตรา ${ch.section}`, new RegExp(`มาตรา\\s*${ch.section.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![0-9/])`).test(text), `ต้องสรุปว่าเป็นความผิดตาม ${ch.law} มาตรา ${ch.section}`);
    for (const el of ch.elements) {
      if (el === 'ผู้ใด') continue;
      const e = draft.elements.find((x) => norm(x.element) === norm(el) && (!x.section || norm(x.section) === norm(ch.section)));
      add(`ม.${ch.section} องค์ประกอบ: ${el}`, e ? e.covered && !!e.where : false, e?.where ? `บรรยายไว้ว่า “${e.where}”` : 'ยังไม่พบคำบรรยายองค์ประกอบนี้');
    }
  }
  if (draft.acts === 'multiple') add('สรุปหลายกรรมต่างกัน (ป.อ. ม.91)', /หลายกรรมต่างกัน/.test(text), 'ต้องมี “เป็นความผิดหลายกรรมต่างกัน”');
  else if (charges.length > 1) add('สรุปกรรมเดียวผิดหลายบท (ป.อ. ม.90)', /กรรมเดียว/.test(text) || /หลายกรรมต่างกัน/.test(text), 'มีหลายมาตรา: ต้องระบุว่าเป็นกรรมเดียวเป็นความผิดต่อกฎหมายหลายบท หรือหลายกรรมต่างกัน');
  return out;
}

/** ร่างข้อเท็จจริงในคำฟ้อง (ฝั่งเซิร์ฟเวอร์) — ตรวจแล้วถ้ายังขาดให้โมเดลแก้อีกหนึ่งรอบ */
export async function draftComplaint({ story, charges: rawCharges, acts = 'auto', when = {}, parties = {} } = {}) {
  const charges = cleanCharges(rawCharges);
  if (!charges.length) { const e = new Error('ยังไม่ได้เลือกข้อหา/มาตรา'); e.code = 'BAD_INPUT'; throw e; }
  if (String(story || '').trim().length < 20) { const e = new Error('เล่าข้อเท็จจริงสั้นเกินไป — เล่าว่าใครทำอะไร เมื่อไร ที่ไหน อย่างไร'); e.code = 'BAD_INPUT'; throw e; }
  const actsIn = ['single', 'multiple'].includes(acts) ? acts : 'auto';
  const user = buildComplaintUser({ story, charges, acts: actsIn, when, parties });
  const { typhoonComplete, MAX_COMPLETION } = await import('./petition-ai.js');
  const ask = (msgs) => typhoonComplete(msgs, { maxTokens: MAX_COMPLETION, temperature: 0.15, timeoutMs: 240000, maxContinues: 2 });
  let raw = await ask([{ role: 'system', content: COMPLAINT_SYSTEM }, { role: 'user', content: user }]);
  let draft = parseComplaintDraft(raw);
  if (!draft) {
    raw = await ask([{ role: 'system', content: COMPLAINT_SYSTEM }, { role: 'user', content: `${user}\n\nคำตอบก่อนหน้าไม่ใช่ JSON ตามรูปแบบ จงตอบใหม่เป็น JSON อย่างเดียว` }]);
    draft = parseComplaintDraft(raw);
  }
  if (!draft) { const e = new Error('อ่านผลร่างคำฟ้องไม่สำเร็จ ลองใหม่อีกครั้ง'); e.code = 'BAD_OUTPUT'; throw e; }
  if (actsIn !== 'auto') draft.acts = actsIn;
  let issues = verifyComplaintDraft(draft, { charges, when });
  if (issues.some((x) => !x.ok)) {
    const bullet = issues.filter((x) => !x.ok).map((x) => `- ${x.item}: ${x.detail}`).join('\n');
    const fixRaw = await ask([
      { role: 'system', content: COMPLAINT_SYSTEM },
      { role: 'user', content: `${user}\n\nฉบับร่างก่อนหน้า:\n${JSON.stringify({ acts: draft.acts, facts: draft.facts })}\n\nยังขาด/ผิด:\n${bullet}\n\nจงแก้ทั้งฉบับให้ครบทุกข้อ ใช้ข้อเท็จจริงจากเรื่องเล่าเท่านั้น (ที่ไม่มีให้เว้นเป็น {{ชื่อช่อง}}) แล้วตอบเป็น JSON ตามรูปแบบ` },
    ]);
    const fixed = parseComplaintDraft(fixRaw);
    if (fixed) {
      if (actsIn !== 'auto') fixed.acts = actsIn;
      const again = verifyComplaintDraft(fixed, { charges, when });
      if (again.filter((x) => !x.ok).length <= issues.filter((x) => !x.ok).length) { draft = fixed; issues = again; }
    }
  }
  const w = whenPhrase(when);
  return { facts: draft.facts, acts: draft.acts, missing: draft.missing, issues, when: { lead: w.lead, note: w.dn.note, label: w.dn.label } };
}

// ===================== คดีแพ่ง =====================
// ป.วิ.พ. ม.172 วรรคสอง: คำฟ้องต้องแสดงโดยแจ้งชัดซึ่งสภาพแห่งข้อหา คำขอบังคับ และข้ออ้างที่อาศัยเป็นหลักแห่งข้อหา
export const CIVIL_COMPLAINT_SYSTEM = `คุณเป็นทนายความผู้เชี่ยวชาญการร่างคำฟ้องคดีแพ่งของไทย ร่าง “ข้อเท็จจริงในคำฟ้อง” และ “คำขอท้ายคำฟ้อง” ให้ระบบ LawCraft
หลักที่ต้องทำตามทุกครั้ง:
1. ป.วิ.พ. ม.172 วรรคสอง: แสดงโดยแจ้งชัดซึ่งสภาพแห่งข้อหา ข้ออ้างที่อาศัยเป็นหลักแห่งข้อหา และคำขอบังคับ ให้จำเลยเข้าใจและต่อสู้คดีได้
2. เรียงข้อเท็จจริงเป็นข้อ ๆ ตามลำดับเหตุการณ์ เท่าที่มีในเรื่องเล่า: นิติสัมพันธ์หรือเหตุที่เกิดหนี้ (สัญญา วันที่ จำนวนเงิน กำหนดชำระ) → การผิดสัญญา/ผิดนัด/การกระทำละเมิด → การทวงถามหรือบอกเลิก → ความเสียหายและยอดที่เรียกร้องแยกรายการ → ข้อสรุปว่าจำเลยต้องรับผิดและโจทก์ไม่มีทางอื่นจะบังคับได้จึงต้องนำคดีมาฟ้อง
3. ทุกองค์ประกอบของมูลคดีที่ให้มา ต้องปรากฏเป็นข้อเท็จจริง ไม่ใช่แค่ลอกถ้อยคำกฎหมาย
4. ใช้เฉพาะข้อเท็จจริงที่ผู้ใช้เล่า ห้ามแต่งวันที่ จำนวนเงิน อัตราดอกเบี้ย ชื่อ สถานที่ เลขที่สัญญา หรือเหตุการณ์ (เช่น การทวงถาม) ที่ไม่มีในเรื่องเล่า ถ้าขาดให้เว้นเป็น {{ชื่อช่อง}} เช่น {{วันที่ทำสัญญา}} แล้วบอกไว้ใน missing
5. ห้ามคำนวณยอดดอกเบี้ยหรือค่าเสียหายเอง ถ้าผู้ใช้ไม่ได้ให้ตัวเลขมา ให้เว้นเป็น {{ชื่อช่อง}}
6. คำขอ (prayers) ต้องบังคับได้จริงและตรงกับข้อเท็จจริง แต่ละข้อขึ้นต้นด้วย “ให้จำเลย…” ห้ามขอเกินกว่าที่บรรยาย ห้ามใส่คำขอค่าฤชาธรรมเนียม/ค่าทนายความ (ระบบใส่ให้เอง)
7. ห้ามใส่หัวคำฟ้อง ชื่อศาล ชื่อที่อยู่คู่ความซ้ำ และข้อเรื่องเขตอำนาจศาล (ระบบใส่ให้เอง) และห้ามใส่เลขข้อนำหน้า
8. คดีแพ่งห้ามใช้ถ้อยคำคดีอาญา เช่น “ได้บังอาจ” “กระทำความผิด” “ขอให้ลงโทษ” ใช้ภาษากฎหมายไทยทางการ และใช้คำเรียกคู่ความตามที่ให้มา
ตอบเป็น JSON อย่างเดียว ไม่มีข้อความอื่น:
{"facts":["ข้อความข้อที่ 1","ข้อความข้อที่ 2"],"prayers":["ให้จำเลย…"],"elements":[{"section":"653","element":"มีการกู้ยืมเงินกัน","covered":true,"where":"ข้อความสั้นที่บรรยายองค์ประกอบนี้"}],"missing":["ข้อเท็จจริงที่ผู้ใช้ควรเติม"]}`;

export function buildCivilUser({ story, charges = [], cause = '', amount = '', parties = {} }) {
  const ch = charges.map((x, i) => [
    `มูลคดีที่ ${i + 1}: ${x.law}${x.section ? ` มาตรา ${x.section}` : ''} (${x.name})`,
    x.elements.length ? `องค์ประกอบ:\n${x.elements.map((e, j) => `  ${j + 1}) ${e}`).join('\n')}` : '',
    x.template.length ? `แนวบรรยายฟ้อง (ใช้เป็นแนวทาง เติมด้วยข้อเท็จจริงจริง):\n${x.template.map((t) => `  - ${t}`).join('\n')}` : '',
  ].filter(Boolean).join('\n')).join('\n\n');
  return [
    `คู่ความ: โจทก์ = ${clip(parties.plaintiff, 300) || 'โจทก์'} · จำเลย = ${clip(parties.defendant, 300) || 'จำเลย'}`,
    cause ? `เรื่อง: ${clip(cause, 300)}` : '',
    amount ? `ทุนทรัพย์ที่ผู้ใช้ระบุ: ${clip(amount, 40)} บาท` : '',
    ch ? `มูลคดีที่ฟ้องและองค์ประกอบ:\n${ch}` : 'มูลคดี: (ผู้ใช้ยังไม่ได้เลือก — วิเคราะห์จากเรื่องเล่าเอง และห้ามอ้างเลขมาตราที่ไม่แน่ใจ)',
    `เรื่องเล่าข้อเท็จจริงจากผู้ใช้ (ใช้เฉพาะข้อเท็จจริงในนี้):\n${clip(story, 12000)}`,
    'จงร่างข้อเท็จจริงและคำขอ แล้วตอบเป็น JSON ตามรูปแบบเท่านั้น',
  ].filter(Boolean).join('\n\n');
}

export function parseCivilDraft(raw) {
  const d = parseComplaintDraft(raw);
  if (!d) return null;
  const s = String(raw), j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
  const prayers = (Array.isArray(j.prayers) ? j.prayers : []).map((x) => String(x ?? '').replace(/^\s*(?:ข้อ\s*)?[0-9๐-๙]+[.)]\s*/, '').trim())
    .filter((x) => x && !/ค่าฤชาธรรมเนียม/.test(x)).slice(0, 12); // ค่าฤชาธรรมเนียม/ค่าทนายความ ระบบใส่เป็นข้อสุดท้ายให้แล้ว
  const { acts, ...rest } = d;
  return { ...rest, prayers };
}

/** ตัวเลขในข้อความ (เลขไทย→อารบิก ตัดจุลภาค) — สตางค์ .00 ไม่นับต่าง */
const numbersIn = (s) => (toArabicDigits(String(s || '')).replace(/(\d),(?=\d)/g, '$1').match(/\d+(?:\.\d+)?/g) || []).map((x) => String(Number(x)));

/** ตรวจฉบับร่างคดีแพ่ง: มีคำขอ · องค์ประกอบครบ · ไม่มีตัวเลขที่ผู้ใช้ไม่ได้ให้ · ไม่มีถ้อยคำคดีอาญา */
export function verifyCivilDraft(draft, { story = '', charges = [], cause = '', amount = '' } = {}) {
  const out = [];
  const add = (item, ok, detail) => out.push({ item, ok: !!ok, detail });
  const text = [...draft.facts, ...draft.prayers].join('\n');
  add('มีคำขอบังคับ', draft.prayers.length > 0, 'ป.วิ.พ. ม.172 วรรคสอง — ต้องมีคำขอว่าให้จำเลยทำอะไร');
  const given = new Set(numbersIn([story, cause, amount, ...charges.map((x) => x.section)].join(' ')));
  const extra = [...new Set(numbersIn(text.replace(/\{\{[^}]*\}\}/g, ' ')))].filter((n) => !given.has(n));
  add('ตัวเลขตรงกับเรื่องเล่า', !extra.length, extra.length ? `ตัวเลขที่ไม่มีในเรื่องเล่า: ${extra.join(', ')} — ถ้าไม่ได้มาจากผู้ใช้ให้เว้นเป็น {{ชื่อช่อง}}` : 'วันที่ จำนวนเงิน และเลขอื่นมาจากที่เล่าไว้ทั้งหมด');
  const crim = text.match(/บังอาจ|กระทำความผิด|ขอให้ลงโทษ/);
  add('ไม่มีถ้อยคำคดีอาญา', !crim, crim ? `พบ “${crim[0]}” — คดีแพ่งไม่ใช้คำนี้` : 'ใช้ถ้อยคำคดีแพ่ง');
  for (const ch of charges) for (const el of ch.elements) {
    const e = draft.elements.find((x) => norm(x.element) === norm(el) && (!x.section || norm(x.section) === norm(ch.section)));
    add(`ม.${ch.section} องค์ประกอบ: ${el}`, e ? e.covered && !!e.where : false, e?.where ? `บรรยายไว้ว่า “${e.where}”` : 'ยังไม่พบคำบรรยายองค์ประกอบนี้');
  }
  return out;
}

/** ร่างคำฟ้องคดีแพ่ง (ฝั่งเซิร์ฟเวอร์) — ไม่ผ่านข้อใดให้โมเดลแก้อีกหนึ่งรอบ แล้วใช้ฉบับที่ผ่านมากกว่า */
export async function draftCivilComplaint({ story, charges: rawCharges, cause = '', amount = '', parties = {} } = {}) {
  const charges = cleanCharges(rawCharges);
  if (String(story || '').trim().length < 20) { const e = new Error('เล่าข้อเท็จจริงสั้นเกินไป — เล่าว่าตกลงอะไรกัน เมื่อไร ผิดนัดอย่างไร เสียหายเท่าไร'); e.code = 'BAD_INPUT'; throw e; }
  const ctx = { story, charges, cause, amount };
  const user = buildCivilUser({ ...ctx, parties });
  const { typhoonComplete, MAX_COMPLETION } = await import('./petition-ai.js');
  const ask = async (extra = '') => parseCivilDraft(await typhoonComplete([{ role: 'system', content: CIVIL_COMPLAINT_SYSTEM }, { role: 'user', content: user + extra }],
    { maxTokens: MAX_COMPLETION, temperature: 0.15, timeoutMs: 240000, maxContinues: 2 }));
  let draft = await ask() || await ask('\n\nคำตอบก่อนหน้าไม่ใช่ JSON ตามรูปแบบ จงตอบใหม่เป็น JSON อย่างเดียว');
  if (!draft) { const e = new Error('อ่านผลร่างคำฟ้องไม่สำเร็จ ลองใหม่อีกครั้ง'); e.code = 'BAD_OUTPUT'; throw e; }
  const bad = (list) => list.filter((x) => !x.ok);
  let issues = verifyCivilDraft(draft, ctx);
  if (bad(issues).length) {
    const fixed = await ask(`\n\nฉบับร่างก่อนหน้า:\n${JSON.stringify({ facts: draft.facts, prayers: draft.prayers })}\n\nยังขาด/ผิด:\n${bad(issues).map((x) => `- ${x.item}: ${x.detail}`).join('\n')}\n\nจงแก้ทั้งฉบับ ใช้ข้อเท็จจริงจากเรื่องเล่าเท่านั้น (ที่ไม่มีให้เว้นเป็น {{ชื่อช่อง}}) แล้วตอบเป็น JSON ตามรูปแบบ`);
    const again = fixed && verifyCivilDraft(fixed, ctx);
    if (again && bad(again).length <= bad(issues).length) { draft = fixed; issues = again; }
  }
  return { facts: draft.facts, prayers: draft.prayers, missing: draft.missing, issues };
}

/** จุดเข้าเดียวของเซิร์ฟเวอร์ (server/index.js และ api/draft-petition.js): เลือกแนวร่างตามประเภทคดี */
export function draftComplaintFor(c, body = {}) {
  const nameOf = (p) => (p.kind === 'juristic' ? p.name : [p.prefix, p.first].filter(Boolean).join('') + (p.last ? ' ' + p.last : '')) || '';
  const names = (role) => c.parties.filter((p) => p.role === role).map(nameOf).filter(Boolean).join(' และ ');
  const common = { story: String(body.story || '').slice(0, 12000), charges: body.charges, parties: { plaintiff: names('plaintiff'), defendant: names('defendant') } };
  if (c.type === 'civil') {
    const a = c.amount || {}, baht = String(a.baht || '').trim(), st = String(a.satang || '').trim();
    return draftCivilComplaint({ ...common, cause: String(c.civilCause || c.chargeText || ''), amount: baht ? baht + (st && st !== '00' ? '.' + st : '') : '' });
  }
  return draftComplaint({ ...common, acts: String(body.acts || 'auto'), when: body.when && typeof body.when === 'object' ? body.when : {} });
}
