// วันนัดและกำหนดส่งของคดี — เก็บในข้อมูลคดี (c.events) ไม่ต้องแก้ฐานข้อมูล
// รายการอัตโนมัติ: วันนัดไต่สวน/วันนัดในหน้าข้อมูลคดี และกำหนดยื่นอุทธรณ์ (หนึ่งเดือนนับแต่วันอ่านคำพิพากษา)
import { appealDue } from './model.js';

export const EVENT_SUGGEST = ['นัดไต่สวนมูลฟ้อง', 'นัดพร้อม', 'นัดชี้สองสถาน', 'นัดสืบพยานโจทก์', 'นัดสืบพยานจำเลย', 'นัดฟังคำพิพากษา', 'ครบกำหนดยื่นบัญชีพยาน', 'ครบกำหนดยื่นคำให้การ', 'ครบกำหนดส่งหมาย', 'ครบกำหนดอุทธรณ์'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const newEvent = (id) => ({ id, date: '', time: '', title: '' });

/** รายการทั้งหมดเรียงตามวัน (ที่ไม่มีวันอยู่ท้าย) · auto = มาจากข้อมูลส่วนอื่น แก้ที่หน้านั้น */
export function caseEvents(c, today = new Date().toISOString().slice(0, 10)) {
  const out = (c.events || []).map((e, i) => ({ ...e, index: i, auto: false }));
  if (ISO.test(c.hearing?.date || '')) out.push({ id: 'auto:hearing', date: c.hearing.date, time: c.hearing.time || '', title: c.type === 'criminal' ? 'นัดไต่สวนมูลฟ้อง' : 'วันนัด', auto: 'case' });
  const due = appealDue(c.appeal?.readDate);
  if (due) out.push({ id: 'auto:appeal', date: due, time: '', title: 'ครบกำหนดยื่นอุทธรณ์ (หนึ่งเดือนนับแต่วันอ่านคำพิพากษา)', auto: 'extras' });
  const due2 = appealDue(c.supreme?.readDate);
  if (due2) out.push({ id: 'auto:supreme', date: due2, time: '', title: 'ครบกำหนดยื่นฎีกา (หนึ่งเดือนนับแต่วันอ่านคำพิพากษาศาลอุทธรณ์)', auto: 'extras' });
  const key = (e) => (ISO.test(e.date || '') ? e.date : '9999') + ' ' + (e.time || '');
  out.sort((a, b) => key(a).localeCompare(key(b)));
  return out.map((e) => ({ ...e, past: ISO.test(e.date || '') && e.date < today, days: ISO.test(e.date || '') ? Math.round((Date.parse(e.date) - Date.parse(today)) / 864e5) : null }));
}
/** นัด/กำหนดถัดไปที่ยังไม่ผ่าน */
export const nextEvent = (c, today) => caseEvents(c, today).find((e) => e.days != null && e.days >= 0) || null;

/** วันที่เอกสาร {d,m,y พ.ศ.} → เทียบลำดับได้ ('' = ไม่มีวัน) */
export function partsKey(p) {
  const d = +String(p?.d || '').trim(), m = +String(p?.m || '').trim(), y = +String(p?.y || '').trim();
  return d && m && y ? `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
}
/** เรียงคำร้องตามวันที่ (ไม่มีวัน = ใช้วันที่คำร้องของคดี แล้ววันที่ยื่นเอกสาร; เท่ากัน = คงลำดับเดิม) */
export function sortMotionsByDate(c) {
  const base = partsKey(c.motionDate) || partsKey(c.date);
  return (c.motions || []).map((m, i) => ({ m, i, k: partsKey(m.date) || base || '9999' })).sort((a, b) => a.k.localeCompare(b.k) || a.i - b.i).map((x) => x.m);
}
