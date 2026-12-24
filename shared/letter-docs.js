// หนังสือบอกกล่าว/เอกสารกฎหมายทั่วไป → เอกสาร (blocks) สำหรับพรีวิว/PDF/Word
// เก็บร่วมกับคดี (type: 'letter') แต่ไม่ใช้ข้อมูลคดี
import { letterById, letterDefaults } from './letters.js';
import { fullName, addressText, isBkk, longDate, formatCitizenId, todayParts, THAI_MONTHS, toNum, toBE } from './thai.js';
import { newParty, uid } from './model.js';

export const LETTER_DELIVERY = ['ไปรษณีย์ลงทะเบียนตอบรับ (EMS)', 'ส่งมอบด้วยตนเอง (ให้ผู้รับลงชื่อรับ)', 'ไปรษณีย์ลงทะเบียน', 'อีเมล'];

export function newLetter(tplId) {
  const tpl = letterById(tplId);
  const s = { ...newParty('plaintiff') }, r = { ...newParty('defendant') };
  return {
    id: uid(), type: 'letter', tpl: tpl ? tpl.id : '', title: '', customTitle: '', createdAt: new Date().toISOString(),
    senders: [s], recipients: [r],
    lawyer: { enabled: false, prefix: 'นาย', first: '', last: '', license: '', office: '', address: '', phone: '', email: '' },
    date: todayParts(), refNo: '', subject: '', refTo: '', attach: '', payTo: '', extra: '', cc: '', place: '',
    signer: '', signerTitle: '', delivery: LETTER_DELIVERY[0],
    f: letterDefaults(tpl),
  };
}

/** เติมช่องที่ขาด (ข้อมูลเก่า/นำเข้า) */
export function normLetter(L) {
  const base = newLetter(L?.tpl);
  const x = { ...base, ...L, lawyer: { ...base.lawyer, ...(L?.lawyer || {}) }, f: { ...letterDefaults(letterById(L?.tpl)), ...(L?.f || {}) } };
  const fix = (list, role) => (Array.isArray(list) && list.length ? list : [newParty(role)]).map((p) => ({ ...newParty(role), ...p, address: { ...newParty().address, ...(p.address || {}) } }));
  x.senders = fix(L?.senders, 'plaintiff');
  x.recipients = fix(L?.recipients, 'defendant');
  x.type = 'letter';
  return x;
}

/** ชื่อเต็ม — มีแต่คำนำหน้า (ค่าเริ่มต้น “นาย”) ถือว่ายังไม่กรอก */
export const personName = (p) => {
  if (!p) return '';
  if (p.kind === 'juristic') return String(p.name || '').trim();
  return String(p.first || '').trim() || String(p.last || '').trim() ? fullName(p) : '';
};
const addrOf = (p) => { const a = p?.address || {}; const s = addressText(a, isBkk(a.province)); return s ? `อยู่${s}` : ''; };
const joinNames = (list) => list.map(personName).filter(Boolean).join(' และ ');
const lawyerName = (lw) => `${lw.prefix || ''}${lw.first || ''}${lw.last ? ' ' + lw.last : ''}`.trim();

/** ชื่อที่แสดงในรายการ */
export function letterLabel(L) {
  const tpl = letterById(L?.tpl);
  const who = joinNames((L?.recipients || []).filter((p) => personName(p)));
  return (String(L?.customTitle || '').trim()) || `${tpl ? tpl.title : 'หนังสือ'}${who ? (tpl?.poa ? ' — ให้ ' : ' — ถึง ') + who : ''}`;
}

/** ชื่อฝ่าย [ผู้ส่ง, ผู้รับ] ของแบบ — ใช้ทั้งหัวข้อในหน้ากรอกและคำเตือน */
export const letterRoles = (tpl) => tpl?.roles || (tpl?.group === 'labour' ? ['นายจ้าง', 'ลูกจ้าง'] : ['ผู้ส่ง', 'ผู้รับ']);

/** คำเตือนก่อนส่ง (กำหนดเวลาตามกฎหมาย ฯลฯ) */
export function letterWarnings(L) {
  const tpl = letterById(L?.tpl);
  if (!tpl) return [];
  const out = [...(tpl.warn ? tpl.warn(L.f || {}, L) : [])];
  const [sRole, rRole] = letterRoles(tpl);
  if (!(L.senders || []).some((p) => personName(p))) out.push(`ยังไม่ได้ระบุชื่อ${sRole}`);
  if (!(L.recipients || []).some((p) => personName(p))) out.push(`ยังไม่ได้ระบุชื่อ${rRole}`);
  return out;
}

// ---------- runs ----------
const T = (text, o = {}) => ({ text, ...o });
function toRuns(parts) {
  const out = [];
  const walk = (x) => {
    if (x == null || x === false || x === '') return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (typeof x === 'string') { out.push(T(x)); return; }
    if (typeof x === 'object' && 'text' in x) { out.push(x); return; }
    if (typeof x === 'object' && 'v' in x) { out.push(x.v ? { text: x.v, kind: 'val' } : { text: '', kind: 'dots', len: x.len || 20 }); }
  };
  walk(parts);
  return out;
}
const P = (parts, o = {}) => ({ t: 'p', runs: toRuns(parts), ...o });

/**
 * ช่องว่าง (จุด) ในย่อหน้าชิดขอบ: กล่องจุดยาวที่ตกบรรทัดใหม่ทำให้บรรทัดก่อนหน้าถูกยืดห่างทีละตัวอักษร
 *  - จุดท้ายย่อหน้า → ลากเส้นจุดถึงขอบขวา (tailFill) + ช่องยาวเพิ่มเส้นจุดอีกบรรทัดให้เขียน
 *  - จุดกลางย่อหน้า → สั้นลงพอเขียนได้แต่ไม่ดันบรรทัด
 */
function tidyDots(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.t !== 'p' || !b.runs?.length) { out.push(b); continue; }
    const runs = b.runs.map((r) => (r.kind === 'dots' ? { ...r, len: Math.min(r.len || 20, 14) } : r));
    const last = b.runs[b.runs.length - 1];
    if (last.kind === 'dots' && b.align !== 'right') {
      // ช่องว่างหลายช่องติดกันท้ายย่อหน้า (เช่น วันที่ + เหตุการณ์) รวมเป็นเส้นจุดเดียวถึงขอบ + บรรทัดเพิ่ม
      let tailLen = 0;
      while (runs.length && (runs[runs.length - 1].kind === 'dots' || !String(runs[runs.length - 1].text || '').trim())) {
        const r = runs.pop();
        if (r.kind === 'dots') tailLen += b.runs[runs.length]?.len || 14;
      }
      out.push({ ...b, runs: runs.length ? runs : [{ text: '' }], tailFill: true });
      if (tailLen >= 30) out.push({ t: 'lines', n: 1 });
      continue;
    }
    out.push({ ...b, runs });
  }
  return out;
}
const HANG = { indent: 2.2, hang: 2.2 };

function ctxOf(L, tpl, recipient) {
  const lw = L.lawyer || {};
  const useLawyer = !!lw.enabled && !tpl.noLawyer && tpl.kind === 'notice';
  const senderName = joinNames(L.senders);
  const self = tpl.selfWord || (tpl.group === 'labour' ? 'นายจ้าง' : 'ข้าพเจ้า');
  const client = useLawyer ? 'ลูกความของข้าพเจ้า' : self;
  const days = String(L.f?.days ?? '').trim();
  const s0 = L.senders[0], r0 = recipient || L.recipients[0];
  return {
    useLawyer, lw, senderName,
    client, me: useLawyer ? 'ข้าพเจ้าในฐานะทนายความของลูกความ' : self,
    within: ['ภายใน ', { v: days, len: 4 }, ' วัน นับแต่วันที่ท่านได้รับหนังสือฉบับนี้'],
    payTo: String(L.payTo || '').trim() ? [' โดย', { v: L.payTo.trim() }] : '',
    recipientName: recipient ? personName(recipient) : joinNames(L.recipients),
    recipientAddr: addrOf(r0), recipientId: r0?.idCard ? formatCitizenId(r0.idCard) : '',
    senderAddr: addrOf(s0), senderId: s0?.idCard ? formatCitizenId(s0.idCard) : '',
    date: L.date, sender: s0, recipient: r0,
  };
}

/** “วันที่ 24 เดือน ธันวาคม พ.ศ. 2569” — ส่วนที่ไม่ได้กรอกเว้นเส้นจุด */
const dateWords = (d) => `วันที่ ${d?.d || '..........'} เดือน ${THAI_MONTHS[toNum(d?.m) - 1] || '..........................'} พ.ศ. ${toBE(d?.y) || '..............'}`;
const dateLine = (d) => longDate(d || {}) || '.......... เดือน .................... พ.ศ. ..........';

function signLines(L, tpl, x) {
  const name = (who) => (who === 'r' ? x.recipientName : who === 's' ? (String(L.signer || '').trim() || x.senderName) : '');
  const labels = tpl.sign || [];
  if (tpl.poa) {
    // นิติบุคคล: ผู้ลงชื่อคือผู้มีอำนาจลงนาม · ไม่มีชื่อ = วงเล็บเส้นจุดให้เขียนเอง
    const signer = (p, n) => (p?.kind === 'juristic' ? String(p.repName || '').trim() : n);
    const names = [signer(x.sender, x.senderName), signer(x.recipient, x.recipientName), L.f?.wit1, L.f?.wit2].map((s) => String(s || '').trim());
    return labels.map((label, i) => ({ label, name: `(${names[i] || '.'.repeat(50)})` }));
  }
  const who = tpl.signWho || (tpl.kind === 'deed' ? ['s', 'r'] : ['s', 'r']);
  return labels.map((label, i) => ({ label, name: name(who[i]) ? `(${name(who[i])})` : '' }));
}

function noticeDoc(L, tpl, recipient, i) {
  const f = L.f || {};
  const x = ctxOf(L, tpl, recipient);
  const blocks = [];
  if (tpl.letterTitle) blocks.push({ t: 'center', text: tpl.letterTitle, big: true, b: true });
  // หัวจดหมาย (ขวา): ทนาย = สำนักงาน/ทนาย ; ไม่มีทนาย = ผู้ส่ง
  const head = x.useLawyer
    ? [String(x.lw.office || '').trim() || `${lawyerName(x.lw)} ทนายความ`, x.lw.address, [x.lw.phone ? 'โทร. ' + x.lw.phone : '', x.lw.email].filter(Boolean).join('  ')]
    : [x.senderName, addressTextShort(L.senders[0]), L.senders[0]?.phone ? 'โทร. ' + L.senders[0].phone : ''];
  for (const line of head.map((s) => String(s || '').trim()).filter(Boolean)) blocks.push(P([line], { align: 'right' }));
  if (String(L.refNo || '').trim()) blocks.push(P(['ที่ ', L.refNo.trim()]));
  blocks.push(P([dateLine(L.date)], { align: 'right', gap: true }));
  const subject = String(L.subject || '').trim() || (tpl.subject ? tpl.subject(f) : tpl.title);
  blocks.push(P([T('เรื่อง', { b: true }), '  ', subject], HANG));
  blocks.push(P([T('เรียน', { b: true }), '  ', x.recipientName ? x.recipientName : { v: '', len: 24 }], HANG));
  if (String(L.refTo || '').trim()) blocks.push(P([T('อ้างถึง', { b: true }), '  ', L.refTo.trim()], HANG));
  const att = String(L.attach || '').split('\n').map((s) => s.trim()).filter(Boolean);
  if (att.length) {
    blocks.push(P([T('สิ่งที่ส่งมาด้วย', { b: true }), '  ', att.length > 1 ? `1. ${att[0]}` : att[0]], { indent: 3.2, hang: 3.2 }));
    att.slice(1).forEach((a, j) => blocks.push(P([`${j + 2}. ${a}`], { indent: 3.2, hang: 0.01 })));
  }
  if (x.useLawyer) {
    blocks.push(P(['ข้าพเจ้า ', lawyerName(x.lw) || { v: '', len: 24 }, ' ทนายความ', ...(x.lw.license ? [' ใบอนุญาตเลขที่ ', x.lw.license] : []), ' ได้รับมอบอำนาจจาก ', x.senderName || { v: '', len: 24 },
      ' (ต่อไปในหนังสือนี้เรียกว่า “ลูกความของข้าพเจ้า”) ให้มีหนังสือฉบับนี้ถึงท่าน ดังมีรายละเอียดต่อไปนี้'], { indent: 1.5, justify: true, gap: true }));
  }
  tpl.body(f, x).forEach((parts, j) => blocks.push(P(parts, { indent: 1.5, justify: true, gap: !x.useLawyer && j === 0 })));
  if (String(L.extra || '').trim()) String(L.extra).split('\n').filter((s) => s.trim()).forEach((s) => blocks.push(P([s.trim()], { indent: 1.5, justify: true })));
  if (tpl.demand) {
    blocks.push(P([x.useLawyer
      ? 'หากท่านเพิกเฉยไม่ปฏิบัติตามภายในกำหนดเวลาดังกล่าว ข้าพเจ้าได้รับมอบหมายจากลูกความให้ดำเนินคดีตามกฎหมายแก่ท่านต่อไปโดยไม่ต้องบอกกล่าวอีก ซึ่งท่านอาจต้องรับผิดชดใช้ค่าเสียหาย ดอกเบี้ย ค่าฤชาธรรมเนียม และค่าทนายความเพิ่มขึ้นอีก'
      : `หากท่านเพิกเฉยไม่ปฏิบัติตามภายในกำหนดเวลาดังกล่าว ${x.client}มีความจำเป็นต้องดำเนินคดีตามกฎหมายแก่ท่านต่อไปโดยไม่ต้องบอกกล่าวอีก ซึ่งท่านอาจต้องรับผิดชดใช้ค่าเสียหาย ดอกเบี้ย ค่าฤชาธรรมเนียม และค่าทนายความเพิ่มขึ้นอีก`], { indent: 1.5, justify: true }));
  }
  blocks.push(P([tpl.closing || (tpl.group === 'labour' ? 'จึงแจ้งมาเพื่อทราบและถือปฏิบัติ' : tpl.id === 'reply' ? 'จึงเรียนมาเพื่อทราบ' : 'จึงเรียนมาเพื่อโปรดดำเนินการ')], { indent: 1.5, gap: true }));
  if (tpl.sign) {
    blocks.push({ t: 'sig', lines: signLines(L, tpl, x) });
  } else {
    blocks.push({ t: 'center', text: 'ขอแสดงความนับถือ', mid: true });
    const who = x.useLawyer ? lawyerName(x.lw) : (String(L.signer || '').trim() || x.senderName);
    const label = x.useLawyer ? 'ทนายความผู้รับมอบอำนาจ' : (String(L.signerTitle || '').trim() || tpl.signTitle || 'ผู้ส่ง');
    blocks.push({ t: 'sig', lines: [{ label, name: who ? `(${who})` : '' }] });
  }
  if (String(L.cc || '').trim()) blocks.push(P([T('สำเนาเรียน', { b: true }), '  ', L.cc.trim()], { small: true }));
  return { id: `letter-${i + 1}`, title: `${tpl.letterTitle || 'หนังสือ'}${x.recipientName ? ' ถึง ' + x.recipientName : ''}`, blocks: tidyDots(blocks) };
}

function addressTextShort(p) { const a = p?.address || {}; return addressText(a, isBkk(a.province)); }

function deedDoc(L, tpl) {
  const f = L.f || {};
  const x = ctxOf(L, tpl, null);
  const blocks = [
    { t: 'center', text: tpl.letterTitle || tpl.title, big: true, b: true },
    P([tpl.poa ? 'เขียนที่ ' : 'ทำที่ ', String(L.place || '').trim() || (tpl.poa ? Array.from({ length: 4 }, () => ({ v: '', len: 14 })) : { v: '', len: 30 })], { align: 'right', gap: true }),
    P([tpl.poa ? dateWords(L.date) : ['วันที่ ', dateLine(L.date)]], { align: 'right' }),
  ];
  tpl.body(f, x).forEach((parts, j) => blocks.push(P(parts, { indent: 1.5, justify: true, gap: j === 0 })));
  if (String(L.extra || '').trim()) String(L.extra).split('\n').filter((s) => s.trim()).forEach((s) => blocks.push(P([s.trim()], { indent: 1.5, justify: true })));
  blocks.push({ t: 'sig', lines: signLines(L, tpl, x) });
  if (!tpl.poa) return { id: 'letter-1', title: tpl.letterTitle || tpl.title, blocks: tidyDots(blocks) };
  // ช่องลงชื่อต้องไม่หลุดไปอยู่แผ่นเปล่าแยกจากข้อความที่มอบอำนาจ: ข้อความไม่ยาวมาก = ย่อให้จบในแผ่นเดียว · ยาวมาก = ให้ย่อหน้าสุดท้ายตามไปอยู่แผ่นเดียวกับช่องลงชื่อ
  const size = blocks.reduce((n, b) => n + (b.t === 'p' ? 60 + b.runs.reduce((k, r) => k + (r.text || '').length, 0) : 0), 0);
  for (const b of blocks) if (b.runs?.some((r) => r.kind === 'dots')) b.justify = false; // ย่อหน้าที่มีช่องว่างให้เขียน: ไม่ยืดตัวอักษรจนห่าง
  blocks.slice(-2).forEach((b) => { b.grp = 'poa'; });
  return { id: 'letter-1', title: tpl.letterTitle || tpl.title, fitFront: size < 2400, blocks: tidyDots(blocks) };
}

/** เอกสารของหนังสือ — หนังสือบอกกล่าวที่มีผู้รับหลายคน ออกแยกฉบับละคน */
export function buildLetterDocs(L0) {
  const L = normLetter(L0);
  const tpl = letterById(L.tpl);
  if (!tpl) return [];
  if (tpl.kind === 'deed') return [deedDoc(L, tpl)];
  const rs = L.recipients.filter((p) => personName(p));
  return (rs.length ? rs : [null]).map((r, i) => noticeDoc(L, tpl, r, i));
}
