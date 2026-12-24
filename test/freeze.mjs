// หมายอายัดชั่วคราว (ถึงธนาคาร): ฉบับละบัญชี เฉพาะคดีแพ่งฝั่งโจทก์ · ไม่มีชื่อผู้พิพากษา/ตราศาล
import assert from 'node:assert/strict';
import { newCase, newParty, newFreeze } from '../shared/model.js';
import { buildDocuments, freezeAmountText, docKey } from '../shared/docs.js';

const data = { charges: { items: [] }, courts: { groups: [] } };
const c = newCase('civil');
c.court = 'ศาลแพ่ง'; c.amount = { baht: '8200', satang: '' };
c.parties = [Object.assign(newParty('plaintiff'), { first: 'สมมติ', last: 'โจทก์' }), Object.assign(newParty('defendant'), { kind: 'juristic', name: 'บริษัท สมมติ จำกัด' })];
const fz = (x) => buildDocuments(x, data).filter((d) => docKey(d) === 'freeze');
const text = (d) => d.blocks.flatMap((b) => (b.runs || []).map((r) => r.text)).join('');

assert.equal(fz(c).length, 0, 'ยังไม่เพิ่ม = ไม่ออกหมาย');
const f = newFreeze(c);
assert.equal(f.amount, '8200');
assert.equal(f.accName, 'บริษัท สมมติ จำกัด');
Object.assign(f, { bank: 'ธนาคาร กรุงไทย จำกัด (มหาชน)', accNo: '0123456789', what: 'ซึ่งเป็นเงินค่าสินค้า' });
c.freezes = [f, newFreeze(c)];
const docs = fz(c);
assert.equal(docs.length, 2, 'ฉบับละบัญชี');
const s = text(docs[0]);
for (const x of ['ธนาคาร กรุงไทย จำกัด (มหาชน)', '๐๑๒๓๔๕๖๗๘๙', '๘,๒๐๐.๐๐ บาท ซึ่งเป็นเงินค่าสินค้า ไว้ชั่วคราว', 'ภายใน ๑๕ วัน']) assert.ok(s.includes(x), x + ' | ' + s);
assert.ok(!s.includes('ธนาคารธนาคาร') && !s.includes('ธนาคาร ธนาคาร'), 'คำว่าธนาคารต้องไม่ซ้ำ | ' + s);
assert.equal(docs[0].blocks.find((b) => b.t === 'sig').lines[0].name, '', 'ไม่พิมพ์ชื่อผู้พิพากษา');
assert.equal(freezeAmountText('8,200.5'), '8,200.50');
assert.equal(freezeAmountText(''), '');
assert.equal(fz({ ...c, docs: { ...c.docs, freeze: false } }).length, 0, 'ปิดสวิตช์');
assert.equal(fz({ ...c, type: 'criminal' }).length, 0, 'คดีอาญาไม่มี');
assert.equal(fz({ ...c, side: 'defendant' }).length, 0, 'ฝั่งจำเลยไม่มี');
const old = { ...c, docs: { ...c.docs } };
delete old.freezes; delete old.docs.freeze;
assert.equal(fz(old).length, 0, 'คดีเดิมไม่กระทบ');
assert.equal(buildDocuments(old, data, ['freeze']).length, 1, 'ดูแบบเปล่าได้');
console.log('freeze: ผ่าน');
