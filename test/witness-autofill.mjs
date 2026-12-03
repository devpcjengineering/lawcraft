// ทดสอบเติมที่อยู่ผู้รับหมายจากรายการชื่อเดียวกัน (พยานบุคคลชื่อ / เอกสารวัตถุผู้ครอบครอง / คู่ความ)
import assert from 'node:assert/strict';
import { newCase, newWitness, newParty, whoKey, witnessAutofillFor, applyWitnessAutofill, witnessAutofillRows, witnessWhoOptions } from '../shared/model.js';

const bank = { no: '1', moo: '', building: '', soi: '', road: 'พหลโยธิน', sub: 'สามเสนใน', district: 'พญาไท', province: 'กรุงเทพมหานคร', zip: '10400' };
const doc = (holder, addr, extra = {}) => ({ ...newWitness('document'), name: 'เอกสาร', holder, addr: { ...newWitness('document').addr, ...addr }, ...extra });
const person = (name, addr, extra = {}) => ({ ...newWitness('person'), name, addr: { ...newWitness('person').addr, ...addr }, ...extra });

// ชื่อ: ตัดช่องว่างซ้ำ/คำนำหน้าสามัญ แต่ไม่ตัดยศ
assert.equal(whoKey('  นาย  สมชาย   ใจดี '), whoKey('สมชาย ใจดี'));
assert.equal(whoKey('น.ส. สมหญิง  ใจดี'), whoKey('นางสาวสมหญิง ใจดี'));
assert.notEqual(whoKey('ร.ต.อ. สมชาย ใจดี'), whoKey('สมชาย ใจดี'), 'ยศไม่ถูกตัด');
assert.equal(whoKey(''), ''); assert.equal(whoKey(null), '');

// เอกสารผู้ครอบครองเดียวกัน → เติมที่อยู่ + ตำแหน่ง + โทรศัพท์ที่ว่าง
const c = newCase('criminal');
c.witnesses = [doc('ธนาคารกสิกรไทย', bank, { holderPos: 'ผู้จัดการสาขา', phone: '021111111' }), doc('ธนาคาร กสิกรไทย  ', {}), doc('ธนาคารอื่น', {})];
assert.deepEqual(witnessAutofillRows(c), [1], 'แถว 1 เติมได้ ส่วนแถว 2 ไม่มีชื่อซ้ำ');
let f = witnessAutofillFor(c, 1);
assert.equal(f.addr.road, 'พหลโยธิน'); assert.equal(f.pos, 'ผู้จัดการสาขา'); assert.equal(f.phone, '021111111'); assert.equal(f.differs, false); assert.match(f.from, /รายการ “เอกสาร”/);
applyWitnessAutofill(c, 1);
assert.equal(c.witnesses[1].addr.zip, '10400'); assert.equal(c.witnesses[1].holderPos, 'ผู้จัดการสาขา');
assert.equal(c.witnesses[0].addr.road, 'พหลโยธิน', 'ต้นทางไม่เปลี่ยน');
assert.equal(c.witnesses[1].addr !== c.witnesses[0].addr, true, 'ไม่ใช้ออบเจ็กต์ร่วมกัน');
assert.equal(applyWitnessAutofill(c, 1), null, 'เติมแล้วไม่มีอะไรให้เติมอีก');
assert.deepEqual(witnessAutofillRows(c), []);

// ไม่ทับที่อยู่ที่กรอกไว้ — ที่อยู่กรอกบางช่อง = ไม่เติมที่อยู่ (ไม่ผสมสองแหล่ง) แต่เติมช่องว่างอื่นได้
const d = newCase('criminal');
d.witnesses = [person('นายณฐวัฒน์ จักร์สว่าง', bank, { phone: '0811111111', position: 'เจ้าของ' }), person('ณฐวัฒน์ จักร์สว่าง', { road: 'สุขุมวิท' }, { phone: '0899999999' })];
f = witnessAutofillFor(d, 1);
assert.equal(f.addr, null, 'มีถนนกรอกไว้แล้ว → ไม่เติมที่อยู่'); assert.equal(f.phone, ''); assert.equal(f.pos, 'เจ้าของ');
applyWitnessAutofill(d, 1);
assert.equal(d.witnesses[1].addr.road, 'สุขุมวิท'); assert.equal(d.witnesses[1].addr.province, ''); assert.equal(d.witnesses[1].phone, '0899999999'); assert.equal(d.witnesses[1].position, 'เจ้าของ');

// ที่อยู่ต่างกันหลายแห่ง → ใช้รายการใกล้สุด (ด้านบนก่อน) และแจ้ง differs
const e = newCase('criminal');
e.witnesses = [doc('ธนาคาร ก', bank), doc('ธนาคาร ก', { ...bank, road: 'สีลม' }), doc('ธนาคาร ก', {})];
f = witnessAutofillFor(e, 2); assert.equal(f.addr.road, 'สีลม'); assert.equal(f.differs, true);

// คู่ความชื่อเดียวกัน
const g = newCase('criminal');
const p = Object.assign(newParty('defendant'), { prefix: 'นาย', first: 'กันต์กร', last: 'ทดสอบ', phone: '0822222222', address: { ...bank, road: 'ลาดพร้าว' } });
g.parties = [p]; g.witnesses = [person('กันต์กร ทดสอบ', {})];
f = witnessAutofillFor(g, 0); assert.equal(f.addr.road, 'ลาดพร้าว'); assert.equal(f.phone, '0822222222'); assert.match(f.from, /คู่ความ/);

// ที่อยู่ข้อความเดิม (legacy) + แถวไม่มีชื่อ + แถวตัวเอง
const h = newCase('criminal');
h.witnesses = [{ ...person('ก', {}), address: '99 ถ.เก่า' }, person('ก', {}), person('', {}), { ...person('ก', bank), self: true }];
f = witnessAutofillFor(h, 1); assert.equal(f.address, '99 ถ.เก่า'); assert.equal(f.addr, null);
assert.equal(witnessAutofillFor(h, 2), null, 'ไม่มีชื่อ → ไม่เติม');
assert.equal(witnessAutofillFor(h, 9), null);

// รายการแนะนำ: ไม่ซ้ำ ข้ามแถวที่ไม่มีข้อมูล
assert.deepEqual(witnessWhoOptions(c), ['ธนาคารกสิกรไทย']);
console.log('witness-autofill ok');
