// หนังสือบอกกล่าว/เอกสารกฎหมายทั่วไป: จำนวนเงินเป็นตัวอักษร · ทุกแบบสร้างได้ · คำเตือนกำหนดเวลาตามกฎหมาย · ผู้รับหลายคน · ทนายความ · Word
import assert from 'node:assert/strict';
import { LETTERS, LETTER_GROUPS, bahtText, moneyText, letterById } from '../shared/letters.js';
import { newLetter, normLetter, buildLetterDocs, letterWarnings, letterLabel, personName } from '../shared/letter-docs.js';
import { buildDocuments } from '../shared/docs.js';
import { renderDocx } from '../server/render-docx.js';
import JSZip from 'jszip';
import { toArabicDigits } from '../shared/thai.js';

const plain = (b) => (b.runs ? b.runs.map((r) => r.text || '').join('') : (b.text || ''));
const docText = (d) => d.blocks.map(plain).join('\n');

// ---------- จำนวนเงินเป็นตัวอักษร ----------
assert.equal(bahtText(1), 'หนึ่งบาทถ้วน');
assert.equal(bahtText(11), 'สิบเอ็ดบาทถ้วน');
assert.equal(bahtText(21), 'ยี่สิบเอ็ดบาทถ้วน');
assert.equal(bahtText(101), 'หนึ่งร้อยเอ็ดบาทถ้วน');
assert.equal(bahtText('10,500.50'), 'หนึ่งหมื่นห้าร้อยบาทห้าสิบสตางค์');
assert.equal(bahtText(1000000), 'หนึ่งล้านบาทถ้วน');
assert.equal(bahtText(21000000), 'ยี่สิบเอ็ดล้านบาทถ้วน');
assert.equal(bahtText(0.25), 'ยี่สิบห้าสตางค์');
assert.equal(bahtText('๒๕๐๐'), 'สองพันห้าร้อยบาทถ้วน');
assert.equal(bahtText('abc'), '');
assert.equal(moneyText('250000'), '250,000.00 บาท (สองแสนห้าหมื่นบาทถ้วน)');

// ---------- ทุกแบบ: อยู่ในหมวด สร้างเอกสารได้ ไม่มี undefined ใช้เลขไทย ----------
const groups = new Set(LETTER_GROUPS.map(([g]) => g));
const ids = new Set();
for (const t of LETTERS) {
  assert.ok(groups.has(t.group), `${t.id}: หมวด ${t.group}`);
  assert.ok(!ids.has(t.id), `${t.id} ซ้ำ`); ids.add(t.id);
  assert.ok(t.basis?.length, `${t.id}: ต้องมีข้อกฎหมาย`);
  const L = newLetter(t.id);
  Object.assign(L.senders[0], { first: 'สมชาย', last: 'ใจดี' });
  Object.assign(L.recipients[0], { first: 'สมศรี', last: 'มีหนี้' });
  const docs = buildDocuments(L, {});
  assert.equal(docs.length, 1, t.id);
  const txt = docText(docs[0]);
  assert.ok(!/undefined|\[object|NaN/.test(txt), `${t.id}: ${txt.match(/.{0,30}(undefined|\[object|NaN).{0,30}/)?.[0]}`);
  assert.ok(!/[0-9]/.test(txt), `${t.id}: ต้องเป็นเลขไทย`);
  assert.ok(txt.includes('สมชาย') && txt.includes('สมศรี'), `${t.id}: ชื่อผู้ส่ง/ผู้รับ`);
  // ช่องว่าง = จุดให้เขียนเอง
  assert.ok(docs[0].blocks.some((b) => b.tailFill || b.runs?.some((r) => r.kind === 'dots')), `${t.id}: ช่องว่างต้องเป็นจุด`);
  // จุดกลางย่อหน้าสั้นพอไม่ดันบรรทัด · ไม่มีย่อหน้าที่จบด้วยกล่องจุด (ใช้เส้นจุดถึงขอบขวาแทน)
  for (const b of docs[0].blocks.filter((x) => x.t === 'p' && x.align !== 'right')) {
    assert.ok(b.runs.every((r) => r.kind !== 'dots' || r.len <= 14), `${t.id}: จุดยาวเกิน`);
    assert.notEqual(b.runs[b.runs.length - 1]?.kind, 'dots', `${t.id}: ย่อหน้าจบด้วยกล่องจุด`);
  }
}
assert.ok(LETTERS.length >= 20);

// ---------- คำเตือนกำหนดเวลา ----------
const D = (d, m, y) => ({ d: String(d), m: String(m), y: String(y) });
{
  const L = newLetter('guarantor'); L.date = D(11, 12, 2569);
  L.f.defaultDate = D(1, 9, 2569);
  assert.ok(letterWarnings(L).some((w) => /เกิน 60 วัน/.test(w)), 'ค้ำประกันเกิน 60 วัน');
  L.f.defaultDate = D(1, 11, 2569);
  assert.ok(!letterWarnings(L).some((w) => /60 วัน/.test(w)), 'ค้ำประกันไม่เกิน 60 วัน');
}
{
  const L = newLetter('mortgage');
  assert.equal(String(L.f.days), '60', 'บังคับจำนองตั้งต้น 60 วัน');
  L.f.days = 7;
  assert.ok(letterWarnings(L).some((w) => /น้อยกว่า 60 วัน/.test(w)), 'จำนองให้เวลา 7 วัน (ฎีกา 2710/2568)');
}
{
  const L = newLetter('rent'); L.f.days = 10;
  assert.ok(letterWarnings(L).some((w) => /น้อยกว่า 15 วัน/.test(w)), 'ค่าเช่าน้อยกว่า 15 วัน');
  L.f.days = 15;
  assert.ok(!letterWarnings(L).some((w) => /15 วัน/.test(w)));
}
{
  const L = newLetter('loanDeed'); L.f.rate = 'ร้อยละ 24 ต่อปี';
  assert.ok(letterWarnings(L).some((w) => /มาตรา 654/.test(w)), 'ดอกเบี้ยเกิน 15%');
  L.f.rate = 'ร้อยละ 15 ต่อปี';
  assert.ok(!letterWarnings(L).some((w) => /654/.test(w)));
}
{
  const L = newLetter('mortgagor'); L.date = D(20, 12, 2569); L.f.noticeDate = D(1, 12, 2569);
  assert.ok(letterWarnings(L).some((w) => /15 วัน/.test(w)), 'แจ้งผู้จำนองเกิน 15 วัน');
}
{
  const L = newLetter('leaseEnd'); L.date = D(1, 12, 2569); L.f.endDate = D(10, 12, 2569);
  assert.ok(letterWarnings(L).some((w) => /ล่วงหน้า/.test(w)), 'บอกเลิกเช่าไม่ถึงหนึ่งงวด');
}

// ---------- ชื่อที่มีแต่คำนำหน้า = ยังไม่กรอก ----------
{
  const L = newLetter('loan');
  assert.equal(personName(L.recipients[0]), '');
  assert.ok(letterWarnings(L).includes('ยังไม่ได้ระบุชื่อผู้รับ'));
  assert.ok(!/ถึง นาย$/.test(letterLabel(L)));
  L.customTitle = 'ทวงหนี้ลุงแดง';
  assert.equal(letterLabel(L), 'ทวงหนี้ลุงแดง');
}

// ---------- ผู้รับหลายคน = แยกฉบับ · ทนายความออกในนามลูกความ ----------
{
  const L = newLetter('loan');
  Object.assign(L.senders[0], { first: 'สมชาย', last: 'ใจดี' });
  L.recipients = [{ ...L.recipients[0], first: 'ก', last: 'หนึ่ง' }, { ...L.recipients[0], first: 'ข', last: 'สอง' }];
  L.lawyer = { ...L.lawyer, enabled: true, first: 'ทนาย', last: 'ดี', license: '123/2560' };
  L.f.principal = '50000'; L.payTo = 'โอนเข้าบัญชีธนาคาร ก เลขที่ 111';
  const docs = buildLetterDocs(L);
  assert.equal(docs.length, 2);
  assert.ok(docText(docs[0]).includes('นายก หนึ่ง') && !docText(docs[0]).includes('นายข สอง'));
  const t = toArabicDigits(docText(buildDocuments(L, {})[1]));
  assert.ok(t.includes('ได้รับมอบอำนาจจาก นายสมชาย ใจดี'));
  assert.ok(t.includes('ลูกความของข้าพเจ้า'));
  assert.ok(t.includes('50,000.00 บาท (ห้าหมื่นบาทถ้วน)'));
  assert.ok(t.includes('โดยโอนเข้าบัญชีธนาคาร ก เลขที่ 111'));
  assert.equal(buildDocuments(L, {})[1].blocks.find((b) => b.t === 'sig').lines[0].label, 'ทนายความผู้รับมอบอำนาจ');
  assert.ok(t.includes('ภายใน 15 วัน'));
}
// แรงงาน: ไม่ออกในนามทนาย · มีลายมือชื่อผู้รับทราบ/พยาน
{
  const L = newLetter('warning'); L.lawyer.enabled = true;
  const d = buildLetterDocs(L)[0];
  assert.ok(!docText(d).includes('ลูกความ'));
  const sig = d.blocks.find((b) => b.t === 'sig');
  assert.deepEqual(sig.lines.map((x) => x.label), ['ผู้ออกหนังสือ', 'ลูกจ้างผู้รับทราบ', 'พยาน', 'พยาน']);
}
// สัญญาลงนามร่วม: ลูกหนี้ลงชื่อก่อน ชื่อในวงเล็บถูกคน
{
  const L = newLetter('ack');
  Object.assign(L.senders[0], { first: 'เจ้า', last: 'หนี้' });
  Object.assign(L.recipients[0], { first: 'ลูก', last: 'หนี้' });
  const sig = buildLetterDocs(L)[0].blocks.find((b) => b.t === 'sig');
  assert.equal(sig.lines[0].label, 'ลูกหนี้'); assert.equal(sig.lines[0].name, '(นายลูก หนี้)');
  assert.equal(sig.lines[1].label, 'เจ้าหนี้'); assert.equal(sig.lines[1].name, '(นายเจ้า หนี้)');
}
// ข้อมูลเก่า/ขาดช่อง
{
  const L = normLetter({ id: 'x', tpl: 'rent' });
  assert.equal(L.type, 'letter'); assert.equal(L.senders.length, 1); assert.equal(String(L.f.days), '15');
  assert.deepEqual(buildDocuments({ id: 'y', type: 'letter', tpl: 'nope' }, {}), []);
}

// ---------- หนังสือมอบอำนาจ ----------
{
  const L = newLetter('poaCase'); L.date = D(24, 12, 2569);
  const read = () => toArabicDigits(docText(buildDocuments(L, {})[0]));
  let t = read();
  assert.ok(t.includes('วันที่ 24 เดือน ธันวาคม พ.ศ. 2569') && t.includes('เขียนที่'));
  assert.ok(t.includes('ข้อ 3. ให้มีอำนาจรับเงิน') && !t.includes('ถอนฟ้อง'), 'อำนาจยอมความ/ถอนฟ้องปิดไว้ก่อน และเลขข้อเรียงต่อกัน');
  L.f.settleOn = true; L.f.more = '1. ให้คัดสำเนา\nข้อ ๒ ให้รับทราบคำสั่งศาล\n30 วันแรกให้รายงานผล';
  Object.assign(L.senders[0], { first: 'สมชาย', last: 'ใจดี', age: '45', idCard: '1234567890121', address: { ...L.senders[0].address, no: '12', province: 'เลย' } });
  L.recipients[0] = { ...L.recipients[0], kind: 'juristic', name: 'บริษัท ก จำกัด', repName: 'นายผู้ แทน', regNo: '0105500000001', address: { ...L.recipients[0].address, no: '9' } };
  L.f.wit1 = 'นายพยาน หนึ่ง';
  t = read();
  for (const s of ['ข้อ 3. ให้มีอำนาจไกล่เกลี่ย', 'ข้อ 4. ให้มีอำนาจรับเงิน', 'ข้อ 5. ให้คัดสำเนา', 'ข้อ 6. ให้รับทราบคำสั่งศาล', 'ข้อ 7. 30 วันแรก', 'นายสมชาย ใจดี อายุ 45 ปี สัญชาติ ไทย เลขประจำตัวประชาชน 1-2345-67890-12-1 อยู่บ้านเลขที่ 12 จังหวัดเลย', 'บริษัท ก จำกัด ทะเบียนนิติบุคคลเลขที่ 0105500000001 โดย นายผู้ แทน ผู้มีอำนาจลงนาม สำนักงานตั้งอยู่เลขที่ 9 เป็นผู้มีอำนาจจัดการแทนข้าพเจ้า']) assert.ok(t.includes(s), s);
  const names = buildLetterDocs(L)[0].blocks.find((b) => b.t === 'sig').lines.map((x) => x.name);
  assert.deepEqual(names.slice(0, 3), ['(นายสมชาย ใจดี)', '(นายผู้ แทน)', '(นายพยาน หนึ่ง)']);
  assert.match(names[3], /^\(\.+\)$/, 'ไม่มีชื่อ = เส้นจุดในวงเล็บ');
  assert.ok(/ — ให้ บริษัท ก จำกัด$/.test(letterLabel(L)));
  assert.equal(buildLetterDocs(L)[0].fitFront, true, 'ข้อความปกติ = แผ่นเดียว');
  L.f.more = Array.from({ length: 40 }, () => 'ให้มีอำนาจดำเนินการแทนข้าพเจ้าในเรื่องที่ได้รับมอบหมายจนเสร็จการ').join('\n');
  const long = buildLetterDocs(L)[0];
  assert.equal(long.fitFront, false); assert.deepEqual(long.blocks.slice(-2).map((b) => b.grp), ['poa', 'poa'], 'ยาวมาก = ช่องลงชื่ออยู่กับย่อหน้าสุดท้าย');
  for (const k of ['sue', 'counsel', 'settle', 'receive']) L.f[k + 'On'] = false;
  L.f.more = '';
  assert.ok(letterWarnings(L).includes('ยังไม่ได้เลือกอำนาจที่มอบ'));
  // ทั่วไป: เรื่องเดียวไม่ใส่เลขข้อ · หลายเรื่องใส่เลขข้อ · หนังสือเดิมที่บันทึกไว้ยังเปิดได้
  const G = normLetter({ id: 'g', tpl: 'poa', f: { acts: 'รับโฉนด', once: 'เฉพาะการครั้งเดียว' } });
  assert.ok(!docText(buildLetterDocs(G)[0]).includes('ข้อ 1.'));
  G.f.acts = 'รับโฉนด\nยื่นคำขอ';
  assert.ok(docText(buildLetterDocs(G)[0]).includes('ข้อ 2. ยื่นคำขอ'));
}

// ---------- Word ----------
{
  const L = newLetter('rent');
  Object.assign(L.senders[0], { first: 'ผู้ให้', last: 'เช่า' });
  Object.assign(L.recipients[0], { first: 'ผู้', last: 'เช่า' });
  L.f.total = '30000';
  const buf = await renderDocx(buildDocuments(L, {}), 'หนังสือ', null);
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  const text = xml.replace(/<[^>]+>/g, '');
  assert.ok(text.includes('เรื่อง') && text.includes('มาตรา ๕๖๐'));
  assert.ok(text.includes('๓๐,๐๐๐.๐๐ บาท (สามหมื่นบาทถ้วน)'));
}

console.log(`letters ✓ (${LETTERS.length} แบบ)`);
