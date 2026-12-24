// ขั้นตอนทีละหน้า: ต้องกรอกข้อมูลที่จำเป็นของหน้าก่อนหน้าให้ครบ จึงไปหน้าถัดไปได้ (ย้อนกลับได้เสมอ)
import { plaintiffs, defendants, partyName, partyLabel, isFiled, sideOf, partyPreset, roleWord, singleSided } from '/shared/model.js';
import { validCitizenId, toNum } from '/shared/thai.js';
import { esc } from './store.js';
import { morphInto } from './morph.js';
import { icon } from './icons.js';

/** ลำดับหน้าหลัก — optional = ข้ามได้ ไม่บังคับ */
export const STEPS = [
  { key: 'case', label: 'ข้อมูลคดี' },
  { key: 'parties', label: 'คู่ความ' },
  { key: 'counsel', label: 'ทนายความ', optional: true },
  { key: 'complaint', label: 'คำฟ้อง' },
  { key: 'prayer', label: 'คำขอท้ายคำฟ้อง' },
  { key: 'service', label: 'คำร้องส่งหมาย', optional: true },
  { key: 'witness', label: 'บัญชีพยาน', optional: true },
  { key: 'summons', label: 'หมายนัดไต่สวน', optional: true }, // คดีแพ่ง = หมายเรียกจำเลย (ดู applicable)
  { key: 'freeze', label: 'หมายอายัด', optional: true, only: 'civil' },
  { key: 'motions', label: 'คำร้อง / คำแถลง', optional: true },
  { key: 'extras', label: 'คำให้การ · สัญญา · อุทธรณ์', optional: true },
  { key: 'export', label: 'ออกเอกสาร' },
];

const filled = (s) => String(s ?? '').trim().length > 0;
const hasText = (list) => (list || []).some((x) => filled(x.text));

/** ข้อมูลที่จำเป็นของหน้านั้นและยังไม่ได้กรอก → ["ชื่อโจทก์", ...] */
export function stepMissing(key, c) {
  const m = [];
  if (!c) return m;
  const crim = c.type !== 'civil';
  if (sideOf(c) === 'defendant') {
    // ฝั่งจำเลย: ต้องการแค่ชื่อโจทก์-จำเลย และศาล (เลขคดีดำ/วันที่รับฟ้องไม่บังคับ) — ที่อยู่/เลขบัตรกรอกเมื่อจำเป็นต้องพิมพ์ในเอกสาร
    if (key === 'case' && !filled(c.court)) m.push('ศาลที่รับฟ้อง');
    if (key === 'parties') {
      for (const p of [...plaintiffs(c), ...defendants(c)]) if (!filled(p.kind === 'juristic' ? p.name : p.first)) m.push(`ชื่อ${partyLabel(c, p)}`);
      if (!plaintiffs(c).length) m.push('โจทก์อย่างน้อย 1 คน');
      if (!defendants(c).length) m.push('จำเลยอย่างน้อย 1 คน');
    }
    if (key === 'counsel' && c.counsel?.enabled && !filled(c.counsel.first)) m.push('ชื่อทนายความ (หรือปิดตัวเลือก “มีทนายความ”)');
    return m;
  }
  const pd = partyPreset(c).key === 'pd';
  if (key === 'case') {
    if (!filled(c.court)) m.push('ศาลที่ยื่นฟ้อง');
    // คดีผู้ร้อง (จัดการมรดก คดีไม่มีข้อพิพาท ฯลฯ) ส่วนใหญ่ไม่มีทุนทรัพย์ — ไม่บังคับ
    if (!crim && pd && !(toNum(c.amount?.baht) > 0)) m.push('ทุนทรัพย์ (คดีแพ่ง)');
  }
  if (key === 'parties') {
    const pl = plaintiffs(c);
    const single = singleSided(c);
    // คดีฝ่ายเดียว: การ์ดฝ่ายที่สองที่ว่างไว้ไม่นับ ; ผู้ตาย (เจ้ามรดก) ระบุชื่อพอ ไม่ต้องมีที่อยู่ส่งหมาย
    const df = defendants(c).filter((p) => !single || filled(p.first) || filled(p.name) || filled(p.title));
    if (!pl.length) m.push(`${roleWord(c, 'plaintiff')}อย่างน้อย 1 คน`);
    if (!df.length && !single) m.push(`${roleWord(c, 'defendant')}อย่างน้อย 1 คน`);
    const deceased = (p) => partyLabel(c, p).startsWith('ผู้ตาย');
    pl.forEach((p) => {
      const tag = partyLabel(c, p);
      if (!filled(p.kind === 'juristic' ? p.name : p.first)) m.push(`ชื่อ${tag}`);
      if (p.kind === 'juristic') { if (!filled(p.regNo)) m.push(`เลขทะเบียนนิติบุคคลของ${tag}`); } else if (!validCitizenId(p.idCard || '')) m.push(`เลขประจำตัวประชาชนของ${tag} (13 หลักให้ถูกต้อง)`);
      const a = p.address || {};
      if (!filled(a.no) || !filled(a.province) || !filled(a.district)) m.push(`ที่อยู่ของ${tag} (เลขที่ จังหวัด อำเภอ/เขต)`);
    });
    df.forEach((p) => {
      const tag = partyLabel(c, p);
      if (!filled(p.kind === 'juristic' ? p.name : p.first)) m.push(`ชื่อ${tag}`);
      const a = p.address || {};
      if (!deceased(p) && (!filled(a.province) || !filled(a.district))) m.push(`ที่อยู่ของ${tag} (จังหวัด อำเภอ/เขต — ใช้กำหนดการส่งหมาย)`);
      if (p.kind !== 'juristic' && filled(p.idCard) && !validCitizenId(p.idCard)) m.push(`เลขประจำตัวประชาชนของ${tag} ไม่ถูกต้อง (หรือเว้นว่างถ้าไม่ทราบ)`);
    });
  }
  if (key === 'counsel' && c.counsel?.enabled) {
    if (!filled(c.counsel.first)) m.push('ชื่อทนายความ (หรือปิดตัวเลือก “มีทนายความ”)');
    if (filled(c.counsel.idCard) && !validCitizenId(c.counsel.idCard)) m.push('เลขประจำตัวประชาชนของทนายความไม่ถูกต้อง');
  }
  if (key === 'complaint') {
    if (crim && !(c.charges || []).length) m.push('ข้อหา/ฐานความผิดอย่างน้อย 1 ข้อ');
    if (!crim && !filled(c.civilCause) && !(c.charges || []).length) m.push('มูลคดีแพ่ง');
    if (!hasText(c.facts)) m.push('ข้อเท็จจริงในคำฟ้องอย่างน้อย 1 ข้อ');
  }
  return m;
}

/** ฝั่งจำเลยไม่มีคำฟ้อง/คำขอท้ายฟ้อง/คำร้องส่งหมาย/หมายนัดไต่สวน (เอกสารของโจทก์) */
export const DEF_HIDDEN_STEPS = new Set(['complaint', 'prayer', 'service', 'summons', 'freeze']);
const applicable = (c) => STEPS.filter((s) => (!s.only || s.only === (c.type === 'civil' ? 'civil' : 'criminal')) && !(sideOf(c) === 'defendant' && DEF_HIDDEN_STEPS.has(s.key)))
  .map((s) => (s.key === 'summons' && c.type === 'civil' ? { ...s, label: 'หมายเรียกจำเลย' } : s));
const keyOf = (k) => k;

/**
 * หน้าเอกสารที่ออกได้เลยเสมอ (หมายเรียกพยาน บัญชีพยานเพิ่มเติม คำร้อง/คำแถลง คำให้การ สัญญา และหน้าออกเอกสาร)
 * — ไม่ล็อกตามข้อมูลฉบับร่างที่ยังไม่ครบ และไม่เกี่ยวกับว่ามีเลขคดีหรือไม่ (เลขคดีเป็นแค่ข้อมูลที่เติมลงหัวเอกสาร)
 */
export const FREE_STEPS = new Set(['witness', 'summons', 'freeze', 'motions', 'extras', 'export']);
const isFree = (key) => FREE_STEPS.has(key);

/** หน้าแรกก่อนหน้า “key” ที่ยังกรอกไม่ครบ (ถ้ามี) → {key,label,missing} */
export function firstBlocked(key, c) {
  if (!c) return null;
  if (isFree(key)) return null;
  if (isFiled(c)) return null; // คดีที่มีเลขคดีแล้ว: เปิดหน้าใดก็ได้ — ข้อมูลที่ขาดยังแจ้งเตือน แต่ไม่ขวาง
  const list = applicable(c);
  const at = list.findIndex((s) => s.key === keyOf(key));
  if (at < 0) return null; // หน้านอกลำดับหลัก (ตำรา ตั้งค่า) เข้าได้เสมอ
  for (let i = 0; i < at; i++) {
    const miss = stepMissing(list[i].key, c);
    if (miss.length) return { key: list[i].key, label: list[i].label, missing: miss };
  }
  return null;
}
export const isLocked = (key, c) => !!firstBlocked(key, c);

/** แถบ ย้อนกลับ / ถัดไป ท้ายแต่ละหน้า (พร้อมตัวบอกความคืบหน้า “ขั้นที่ n จาก N”) */
export function wizardNav(key, c) {
  const list = applicable(c);
  const at = list.findIndex((s) => s.key === key);
  if (at < 0) return '';
  const miss = stepMissing(key, c);
  return `<div class="wiz-nav" id="wiz-nav">${wizardInner(list[at - 1], list[at + 1], miss, at, list.length, isFiled(c))}</div>`;
}
export function wizardInner(prev, next, miss, at = 0, total = 0, filed = false) {
  const pct = total ? Math.round(((at + 1) / total) * 100) : 0;
  const soft = filed || (next && isFree(next.key));
  const lock = miss.length && !soft;
  return `${miss.length ? `<div class="wiz-miss${soft ? ' soft' : ''}" role="status"><div class="wiz-miss-h">${icon('alert', { size: 16 })}<b>${soft ? 'ข้อมูลหน้านี้ยังไม่ครบ (ไปหน้าถัดไปได้ — กรอกเพิ่มทีหลังได้)' : 'กรอกให้ครบก่อนไปหน้าถัดไป'}</b></div><ul>${miss.slice(0, 8).map((x) => `<li>${esc(x)}</li>`).join('')}${miss.length > 8 ? `<li>…และอีก ${miss.length - 8} รายการ</li>` : ''}</ul></div>` : ''}
    <div class="wiz-btns">${prev ? `<button type="button" class="btn" data-act="wizGo" data-tab="${prev.key}">${icon('arrowLeft', { size: 16 })}<span class="wiz-t">${esc(prev.label)}</span></button>` : '<span></span>'}
      ${total ? `<div class="wiz-prog" role="progressbar" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${at + 1}" aria-label="ความคืบหน้า"><span class="wiz-prog-t">ขั้นที่ ${at + 1} จาก ${total}</span><span class="wiz-prog-bar"><i style="width:${pct}%"></i></span></div>` : ''}
      ${next ? `<button type="button" class="btn primary ${lock ? 'is-locked' : ''}" data-act="wizNext" data-tab="${next.key}" ${lock ? 'aria-disabled="true"' : ''}><span class="wiz-t">${esc(next.label)}</span>${icon('arrowRight', { size: 16 })}</button>` : '<span></span>'}</div>`;
}
/** อัปเดตแถบตามข้อมูลล่าสุด (เรียกหลังพิมพ์) โดยไม่วาดหน้าใหม่ */
export function refreshWizard(key, c) {
  const el = document.getElementById('wiz-nav');
  if (!el || !c) return;
  const list = applicable(c);
  const at = list.findIndex((s) => s.key === key);
  if (at < 0) return;
  morphInto(el, wizardInner(list[at - 1], list[at + 1], stepMissing(key, c), at, list.length, isFiled(c)));
}