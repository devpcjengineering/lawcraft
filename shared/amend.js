// แก้ไขเพิ่มเติมฟ้อง ครั้งที่ … — เก็บคำฟ้องก่อนแก้ไว้ทุกครั้ง แล้วแก้ต่อในหน้าคำฟ้องเดิม
// c.facts / c.prayers / c.charges … = ฉบับล่าสุดเสมอ ; c.amendments[i] = { id, round, reason, before } (before = คำฟ้องทั้งฉบับก่อนแก้ครั้งนั้น)
//   คำฟ้องเดิม = amendments[0].before · ฉบับแก้ไขครั้งที่ i = amendments[i+1].before หรือฉบับล่าสุด
// คำร้องขอแก้ไขเพิ่มเติมฟ้องคือคำร้องปกติใน c.motions ที่มี amendId — ชื่อเรื่อง/เนื้อหาว่าง = ระบบร่างจากส่วนที่แก้
import { uid, plaintiffs, defendants, partyLabel, partyName, resolveRuns, tailFacts, textToItems, chargeNamesText, chargeSectionsText } from './model.js';
import { addressText, toNum } from './thai.js';

/** เนื้อหาคำฟ้อง (คืนกลับเมื่อยกเลิกการแก้ไข) */
const CONTENT_KEYS = ['facts', 'prayers', 'charges', 'chargeText', 'civilCause', 'amount', 'closing', 'summonKind', 'copies'];
/** ข้อมูลประกอบที่พิมพ์บนคำฟ้อง — เก็บไว้ให้ฉบับเดิมพิมพ์เหมือนวันที่ยื่น แต่ไม่คืนกลับ (อาจแก้ไปใช้กับเอกสารอื่นแล้ว) */
const CONTEXT_KEYS = ['vars', 'parties', 'counsel', 'author', 'date', 'fileDate'];
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export const amendmentsOf = (c) => (Array.isArray(c?.amendments) ? c.amendments.filter((a) => a && a.id && a.before) : []);
export const lastAmendment = (c) => amendmentsOf(c).at(-1) || null;
export const amendMotionOf = (c, a) => (c.motions || []).find((m) => m.amendId === a.id) || null;
const roundText = (a) => String(a?.round ?? '').trim() || '......';
export const amendTitle = (a) => `คำฟ้อง (แก้ไขเพิ่มเติม) ครั้งที่ ${roundText(a)}`;
export const amendMotionTitle = (a) => `ขอแก้ไขเพิ่มเติมฟ้อง ครั้งที่ ${roundText(a)}`;

/** คดีตามคำฟ้องเดิมที่ยื่นไว้ (ยังไม่เคยแก้ไข = คดีปัจจุบัน) */
export const originalView = (c) => { const a = amendmentsOf(c)[0]; return a ? { ...c, ...a.before } : c; };
/** คดีตามคำฟ้องฉบับแก้ไขครั้งนั้น */
export function amendedView(c, a) {
  const list = amendmentsOf(c), next = list[list.findIndex((x) => x.id === a.id) + 1];
  return next ? { ...c, ...next.before } : c;
}

/** เริ่มแก้ไขเพิ่มเติมฟ้องครั้งใหม่ (แก้ c โดยตรง) — dateOf(m) = วันที่ของคำร้องฉบับก่อน ตรึงไว้ไม่ให้เปลี่ยนตามวันที่คำร้องของครั้งใหม่ */
export function startAmendment(c, dateOf) {
  const prev = lastAmendment(c), pm = prev && amendMotionOf(c, prev);
  if (pm && dateOf && !Object.values(pm.date || {}).some((x) => String(x ?? '').trim())) pm.date = { ...dateOf(pm) };
  const before = Object.fromEntries([...CONTENT_KEYS, ...CONTEXT_KEYS].filter((k) => c[k] !== undefined).map((k) => [k, copy(c[k])]));
  const n = toNum(prev?.round);
  const a = { id: uid(), round: String((Number.isFinite(n) && n > 0 ? n : amendmentsOf(c).length) + 1), reason: '', before };
  c.amendments = [...amendmentsOf(c), a];
  addAmendMotion(c, a);
  return a;
}
export function addAmendMotion(c, a) {
  const m = amendMotionOf(c, a) || { id: uid(), kind: 'คำร้อง', title: '', text: '', amendId: a.id };
  if (!(c.motions || []).includes(m)) c.motions = [...(c.motions || []), m];
  return m;
}
/** ยกเลิกการแก้ไขครั้งล่าสุด: เนื้อหาคำฟ้องกลับเป็นฉบับก่อนแก้ และลบคำร้องของครั้งนั้น (คู่ความ/ทนาย/วันที่คงตามปัจจุบัน) */
export function cancelLastAmendment(c) {
  const a = lastAmendment(c);
  if (!a) return false;
  for (const k of CONTENT_KEYS) if (k in a.before) c[k] = copy(a.before[k]);
  c.vars = { ...c.vars, ...copy(a.before.vars) };
  c.amendments = amendmentsOf(c).filter((x) => x.id !== a.id);
  c.motions = (c.motions || []).filter((m) => m.amendId !== a.id);
  return true;
}

// ---------- เทียบสองฉบับ ----------
/** ข้อความที่แทนช่อง {{…}} แล้ว ; ช่องที่ยังว่างคง {{ชื่อ}} ไว้ (ฉบับใหม่ให้ไฮไลต์ ฉบับเดิมเปลี่ยนเป็นจุดไข่ปลาตอนท้ายใน amendChanges) */
const flat = (text, v, idx) => resolveRuns(text, v, idx).map((r) => (r.kind === 'ph' ? `{{${r.text.slice(1, -1)}}}` : r.text)).join('').replace(/\s+/g, ' ').trim();

function entries(v, key, idx) {
  const out = [];
  const add = (id, text) => textToItems(text).forEach((x, j) => out.push({ id: `${id}:${j}`, no: out.length + 1, text: flat(x.replace(/^\s*ข้อ\s*[0-9๐-๙]+\s*[.)]?\s*/, ''), v, idx) }));
  if (key === 'prayers') (v.prayers || []).filter((x) => (x.text || '').trim()).forEach((x) => out.push({ id: x.id, no: out.length + 1, text: flat(x.text, v, idx) }));
  else {
    (v.facts || []).filter((x) => (x.text || '').trim()).forEach((x) => add(x.id, x.text));
    tailFacts(v).forEach((x, i) => add(`tail${i}`, x));
  }
  return out;
}
function diffList(A, B, where) {
  const inB = new Map(B.map((x) => [x.id, x])), inA = new Set(A.map((x) => x.id)), used = new Set(), out = [];
  const added = B.filter((x) => !inA.has(x.id));
  for (const a of A) {
    const b = inB.get(a.id) || added.find((x) => !used.has(x.id) && x.no === a.no); // เขียนทั้งข้อใหม่ในตำแหน่งเดิม = แก้ไขข้อนั้น
    if (!b) { out.push({ kind: 'del', where: `${where}ข้อ ${a.no}`, from: a.text }); continue; }
    used.add(b.id);
    if (a.text !== b.text) out.push({ kind: 'edit', where: `${where}ข้อ ${a.no}`, from: a.text, to: b.text });
  }
  for (const b of added) if (!used.has(b.id)) out.push({ kind: 'add', where: `${where}ข้อ ${b.no}`, to: b.text });
  return out;
}
const amountText = (v) => {
  const b = String(v.amount?.baht ?? '').trim(), s = String(v.amount?.satang ?? '').trim();
  if (!b && !toNum(s)) return '';
  return `${(toNum(b) || 0).toLocaleString('en-US')}${toNum(s) ? '.' + s.padStart(2, '0') : ''} บาท`;
};
const partyText = (p) => [partyName(p), p.kind === 'juristic' ? (p.repName ? `โดย ${p.repName}` : '') : (p.idCard ? `เลขประจำตัวประชาชน ${p.idCard}` : ''), addressText(p.address || {})].filter(Boolean).join(' ');

/** รายการที่ฉบับแก้ไขครั้งนั้นต่างจากฉบับก่อน: [{kind: edit|add|del, where, from?, to?}] */
export function amendChanges(c, a, idx) {
  const A = { ...c, ...a.before }, B = amendedView(c, a), out = [];
  const single = (where, from, to) => { if (from !== to) out.push(!from ? { kind: 'add', where, to } : !to ? { kind: 'del', where, from } : { kind: 'edit', where, from, to }); };
  for (const list of [plaintiffs, defendants]) {
    const pa = list(A), pb = list(B);
    pa.forEach((p) => { const q = pb.find((x) => x.id === p.id); single(`รายละเอียด${partyLabel(A, p)}`, partyText(p), q ? partyText(q) : ''); });
    pb.filter((q) => !pa.some((p) => p.id === q.id)).forEach((q) => single(`รายละเอียด${partyLabel(B, q)}`, '', partyText(q)));
  }
  const charge = (v) => (v.chargeText || '').trim() || chargeNamesText(v, idx) || (v.civilCause || '').trim();
  single('ข้อหาหรือฐานความผิด', charge(A), charge(B));
  single('จำนวนทุนทรัพย์', amountText(A), amountText(B));
  out.push(...diffList(entries(A, 'facts', idx), entries(B, 'facts', idx), 'คำฟ้อง'));
  if (c.type !== 'civil') single('บทมาตราในคำขอท้ายคำฟ้อง', chargeSectionsText(A, idx), chargeSectionsText(B, idx));
  out.push(...diffList(entries(A, 'prayers', idx), entries(B, 'prayers', idx), 'คำขอท้ายคำฟ้อง'));
  return out.map((x) => (x.from ? { ...x, from: x.from.replace(/\{\{[^}]*\}\}/g, '........') } : x));
}

/** เนื้อหาคำร้องขอแก้ไขเพิ่มเติมฟ้อง (แบ่งข้อด้วยบรรทัดว่าง) ร่างจากส่วนที่แก้ */
export function amendMotionText(c, a, idx) {
  const list = amendChanges(c, a, idx), civil = c.type === 'civil', round = roundText(a);
  const nth = amendmentsOf(c).findIndex((x) => x.id === a.id);
  const line = (x, i) => `2.${i + 1} ${x.kind === 'edit' ? `${x.where} เดิมความว่า “${x.from}” ขอแก้ไขเป็น “${x.to}”`
    : x.kind === 'add' ? `ขอเพิ่มเติม${x.where} ความว่า “${x.to}”` : `ขอตัด${x.where} ซึ่งเดิมความว่า “${x.from}” ออก`}`;
  const reason = String(a.reason || '').trim().replace(/\s+/g, ' ').replace(/^เนื่องจาก\s*/, '') || '{{เหตุที่ขอแก้ไขเพิ่มเติมฟ้อง}}';
  return [
    `คดีนี้โจทก์ได้ยื่นฟ้องจำเลยต่อศาลนี้${nth > 0 ? ` และได้ขอแก้ไขเพิ่มเติมฟ้องมาแล้ว ${nth} ครั้ง` : ''} ความละเอียดปรากฏตามสำนวนคดีของศาลแล้วนั้น`,
    [`เนื่องจาก${reason} โจทก์จึงขอแก้ไขเพิ่มเติมฟ้อง ครั้งที่ ${round} ดังต่อไปนี้`, ...(list.length ? list.map(line) : ['2.1 {{รายการที่ขอแก้ไขเพิ่มเติม}}'])].join('\n'),
    civil
      ? 'การแก้ไขเพิ่มเติมฟ้องดังกล่าวเกี่ยวข้องกับคำฟ้องเดิมพอที่จะรวมการพิจารณาและชี้ขาดตัดสินเข้าด้วยกันได้ และไม่ทำให้จำเลยเสียเปรียบในการต่อสู้คดี โจทก์จึงขออนุญาตแก้ไขเพิ่มเติมฟ้องตามประมวลกฎหมายวิธีพิจารณาความแพ่ง มาตรา 179 และมาตรา 180'
      : 'การแก้ไขเพิ่มเติมฟ้องดังกล่าวมีเหตุอันควร และไม่ทำให้จำเลยเสียเปรียบในการต่อสู้คดี โจทก์จึงขออนุญาตแก้ไขเพิ่มเติมฟ้องตามประมวลกฎหมายวิธีพิจารณาความอาญา มาตรา 163 และมาตรา 164',
    `ข้อความอื่นนอกจากที่ขอแก้ไขเพิ่มเติมนี้ ให้เป็นไปตามคำฟ้องเดิมทุกประการ รายละเอียดปรากฏตามคำฟ้อง (แก้ไขเพิ่มเติม) ครั้งที่ ${round} ที่แนบมาพร้อมคำร้องนี้`,
  ].join('\n\n');
}

/** คำร้องพร้อมพิมพ์: คำร้องขอแก้ไขฟ้องที่เว้นชื่อเรื่อง/เนื้อหาไว้ = เติมให้ ; คำร้องอื่นคืนตัวเดิม */
export function fillAmendMotion(c, m, idx) {
  const a = m?.amendId && amendmentsOf(c).find((x) => x.id === m.amendId);
  if (!a) return m;
  return { ...m, title: (m.title || '').trim() ? m.title : amendMotionTitle(a), text: (m.text || '').trim() ? m.text : amendMotionText(c, a, idx) };
}