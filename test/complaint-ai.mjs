// ทดสอบตัวช่วยร่างบรรยายฟ้อง: กลางวัน/กลางคืนจากพระอาทิตย์ขึ้น-ตก · วลีวันเวลา · อ่านผล JSON · ตรวจองค์ประกอบ/กรรมเดียว-หลายกรรม
import assert from 'node:assert/strict';
import { sunTimes, dayNightOf, whenPhrase, parseComplaintDraft, verifyComplaintDraft, cleanCharges, buildComplaintUser, parseCivilDraft, verifyCivilDraft, buildCivilUser } from '../shared/complaint-ai.js';

// พระอาทิตย์กรุงเทพฯ: ธันวาคม ขึ้นราว 06.30 ตกราว 17.50 ; มิถุนายน ขึ้นราว 05.50 ตกราว 18.45
const dec = sunTimes('2026-12-10'), jun = sunTimes('2026-06-21');
assert.ok(dec.rise >= 6 * 60 + 20 && dec.rise <= 6 * 60 + 40, 'ธ.ค. ขึ้น ' + dec.rise);
assert.ok(dec.set >= 17 * 60 + 40 && dec.set <= 18 * 60, 'ธ.ค. ตก ' + dec.set);
assert.ok(jun.set >= 18 * 60 + 35 && jun.set <= 18 * 60 + 55, 'มิ.ย. ตก ' + jun.set);
assert.deepEqual(sunTimes('2569-12-10'), dec, 'รับปี พ.ศ.');

// 18.10 น. เดือนธันวาคม = กลางคืนแล้ว (พระอาทิตย์ตกก่อน 18.00) ; เดือนมิถุนายนยังเป็นกลางวัน
assert.equal(dayNightOf('2026-12-10', '18:10').label, 'กลางคืน');
assert.equal(dayNightOf('2026-06-21', '18:10').label, 'กลางวัน');
assert.equal(dayNightOf('2026-12-10', '05:30').label, 'กลางคืน');
assert.equal(dayNightOf('2026-12-10', '12:00').label, 'กลางวัน');
assert.equal(dayNightOf('2026-12-10', '12:00').near, false);
assert.equal(dayNightOf('2026-12-10', '17:40').near, true, 'ใกล้พระอาทิตย์ตก = เตือนให้ตรวจ');
assert.equal(dayNightOf('2026-12-10', '').label, '', 'ไม่ทราบเวลา = ไม่ระบุ');

// วลีวันเวลา
assert.equal(whenPhrase({ mode: 'exact', date: '2026-12-10', time: '20:30' }).lead, 'เมื่อวันที่ 10 ธันวาคม 2569 เวลากลางคืน ประมาณ 20.30 นาฬิกา');
assert.equal(whenPhrase({ mode: 'exact', date: '2026-12-10' }).lead, 'เมื่อวันที่ 10 ธันวาคม 2569 เวลาใดไม่ปรากฏชัด');
assert.equal(whenPhrase({ mode: 'month', month: 3, year: 2569 }).lead, 'เมื่อวันใดไม่ปรากฏชัด ในเดือนมีนาคม พ.ศ. 2569 เวลาใดไม่ปรากฏชัด');
assert.equal(whenPhrase({ mode: 'range', from: '2026-01-01', to: '2026-01-31' }).lead, 'เมื่อระหว่างวันที่ 1 มกราคม 2569 ถึงวันที่ 31 มกราคม 2569 เวลากลางวันและกลางคืนต่อเนื่องกัน');
assert.equal(whenPhrase({ mode: 'unknown' }).lead, 'เมื่อวันใดไม่ปรากฏชัด เวลาใดไม่ปรากฏชัด');

// อ่าน JSON จากโมเดล (มี ``` และเลขข้อ)
const raw = '```json\n{"acts":"single","facts":["1. เมื่อวันที่ 10 ธันวาคม 2569 เวลากลางวัน จำเลยได้บังอาจโดยทุจริตหลอกลวงโจทก์","การกระทำของจำเลยดังกล่าวเป็นความผิดตามประมวลกฎหมายอาญา มาตรา 341"],"elements":[{"section":"341","element":"โดยทุจริต","covered":true,"where":"ประสงค์เอาเงินไปเป็นของตน"}],"missing":["เลขบัญชี"]}\n```';
const d = parseComplaintDraft(raw);
assert.equal(d.facts.length, 2);
assert.ok(d.facts[0].startsWith('เมื่อวันที่'), 'ตัดเลขข้อนำหน้า');
assert.deepEqual(d.missing, ['เลขบัญชี']);
assert.equal(parseComplaintDraft('ไม่ใช่ JSON'), null);

// ตรวจองค์ประกอบ
const charges = cleanCharges([{ law: 'ประมวลกฎหมายอาญา', section: '341', name: 'ฉ้อโกง', elements: ['ผู้ใด', 'โดยทุจริต', 'หลอกลวง'] }]);
let issues = verifyComplaintDraft(d, { charges, when: { mode: 'exact', date: '2026-12-10', time: '12:00' } });
const bad = (list) => list.filter((x) => !x.ok).map((x) => x.item);
assert.deepEqual(bad(issues), ['ม.341 องค์ประกอบ: หลอกลวง'], 'ขาดองค์ประกอบหลอกลวง: ' + bad(issues));
// เวลากลางคืนแต่บรรยายว่ากลางวัน = ผิด
issues = verifyComplaintDraft(d, { charges, when: { mode: 'exact', date: '2026-12-10', time: '20:00' } });
assert.ok(bad(issues).some((x) => x.includes('กลางคืน')), 'บรรยายกลางวันทั้งที่เป็นกลางคืน: ' + bad(issues));
// หลายกรรมต้องสรุป ม.91 ; หลายมาตรากรรมเดียวต้องสรุป ม.90
const two = cleanCharges([{ law: 'ป.อ.', section: '341', name: 'ฉ้อโกง', elements: [] }, { law: 'ป.อ.', section: '343', name: 'ฉ้อโกงประชาชน', elements: [] }]);
assert.ok(bad(verifyComplaintDraft({ ...d, acts: 'multiple' }, { charges: two, when: {} })).some((x) => x.includes('ม.91')));
assert.ok(bad(verifyComplaintDraft({ ...d, acts: 'single' }, { charges: two, when: {} })).some((x) => x.includes('ม.90')));

// ข้อความที่ส่งโมเดลมีองค์ประกอบ วลีวันเวลา และเรื่องเล่า
const u = buildComplaintUser({ story: 'จำเลยโพสต์ขายโทรศัพท์แล้วไม่ส่งของ', charges, acts: 'auto', when: { mode: 'month', month: 3, year: 2569, place: 'บ้านโจทก์' } });
assert.ok(u.includes('2) โดยทุจริต') && u.includes('เมื่อวันใดไม่ปรากฏชัด ในเดือนมีนาคม') && u.includes('จำเลยโพสต์ขายโทรศัพท์') && u.includes('บ้านโจทก์'));

// ---------- คดีแพ่ง ----------
{
  const story = 'วันที่ 5 มกราคม 2568 จำเลยกู้เงินโจทก์ 200,000 บาท กำหนดคืนวันที่ 5 มกราคม 2569 ครบกำหนดแล้วไม่คืน';
  const ch = cleanCharges([{ law: 'ป.พ.พ.', section: '653', name: 'กู้ยืมเงิน', elements: ['มีการกู้ยืมเงิน'] }]);
  const json = (o) => JSON.stringify({ facts: ['1. เมื่อวันที่ ๕ มกราคม ๒๕๖๘ จำเลยกู้ยืมเงินโจทก์ 200,000.00 บาท'], prayers: ['ข้อ 1. ให้จำเลยชำระเงิน 200,000 บาท แก่โจทก์', 'ให้จำเลยชำระค่าฤชาธรรมเนียมแทนโจทก์'], elements: [{ section: '653', element: 'มีการกู้ยืมเงิน', covered: true, where: 'จำเลยกู้ยืมเงินโจทก์' }], ...o });
  const ok = parseCivilDraft(json());
  assert.deepEqual(ok.prayers, ['ให้จำเลยชำระเงิน 200,000 บาท แก่โจทก์'], 'ตัดเลขข้อ และตัดคำขอค่าฤชาธรรมเนียมที่ระบบใส่ให้แล้ว');
  assert.deepEqual(bad(verifyCivilDraft(ok, { story, charges: ch })), [], 'เลขไทย/จุลภาค/.00 นับเป็นเลขเดียวกัน');
  assert.deepEqual(bad(verifyCivilDraft(parseCivilDraft(json({ facts: ['จำเลยกู้เงิน 200,000 บาท ดอกเบี้ย 15 ต่อปี {{วันที่ 99}}'] })), { story, charges: ch })), ['ตัวเลขตรงกับเรื่องเล่า'], 'จับตัวเลขที่ผู้ใช้ไม่ได้ให้');
  assert.deepEqual(bad(verifyCivilDraft(parseCivilDraft(json({ facts: ['จำเลยได้บังอาจไม่คืนเงิน'], prayers: [] })), { story, charges: ch })), ['มีคำขอบังคับ', 'ไม่มีถ้อยคำคดีอาญา']);
  assert.ok(buildCivilUser({ story }).includes('ยังไม่ได้เลือก'), 'ไม่เลือกมูลคดีก็ร่างได้');
}

console.log('complaint-ai ok');
