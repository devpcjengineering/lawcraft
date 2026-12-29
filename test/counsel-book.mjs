// ทนายความในคดี ↔ สมุดรายชื่อ — node test/counsel-book.mjs
import assert from 'node:assert/strict';
import { newCase } from '../shared/model.js';
import { counselToSave, fillCounsel, matchCounsel } from '../shared/counsel-book.js';

const cn = (o = {}) => ({ ...newCase('civil').counsel, enabled: true, first: 'สมชาย', last: 'ใจดี', license: '1234/2560', ...o });
const people = [];
const put = (r) => { const i = people.findIndex((x) => x.id === r.rec.id); if (i >= 0) people[i] = r.rec; else people.push(r.rec); };

assert.equal(counselToSave(people, cn({ last: '' })), null, 'ชื่อไม่ครบ ไม่เก็บเอง');
assert.equal(counselToSave(people, cn({ license: '' })), null, 'ไม่มีใบอนุญาต/เลขบัตร ไม่เก็บเอง');
let r = counselToSave(people, cn({ date: { d: '1', m: '2', y: '2569' } }));
assert.ok(r.isNew && r.rec.label === 'ทนาย สมชาย ใจดี' && !('date' in r.rec.data), 'เก็บใหม่ ไม่มีวันที่ใบแต่งของคดี');
put(r);
assert.equal(counselToSave(people, cn()), null, 'ไม่เปลี่ยน ไม่บันทึกซ้ำ');

r = counselToSave(people, cn({ license: '๑๒๓๔/๒๕๖๐', homePhone: '0812345678', home: { ...cn().home, no: '9', province: 'พะเยา' } }));
assert.ok(!r.isNew && r.rec.id === people[0].id && r.rec.data.home.province === 'พะเยา', 'แก้ในคดี = อัปเดตรายการเดิม');
put(r);
assert.equal(people.length, 1);
r = counselToSave(people, cn({ homeEmail: 'a@b.co' }));
assert.equal(r.rec.data.homePhone, '0812345678', 'ช่องว่างในคดีไม่ลบของในสมุด');
assert.equal(r.rec.data.home.province, 'พะเยา');

const f = cn({ license: '' });
assert.ok(fillCounsel(f, people[0].data));
assert.ok(f.home.province === 'พะเยา' && f.homePhone === '0812345678' && f.license === '๑๒๓๔/๒๕๖๐', 'เติมจากสมุด');
assert.equal(fillCounsel(f, people[0].data), false, 'เติมครั้งเดียว');
const g = cn({ home: { ...cn().home, no: '55' } });
fillCounsel(g, people[0].data);
assert.ok(g.home.no === '55' && g.home.province === '' && g.homePhone === '', 'ที่อยู่ที่กรอกไว้ไม่ปนกับของในสมุด');
const h = cn(); fillCounsel(h, { ...people[0].data, powers: 'ถอนฟ้อง' });
assert.equal(h.powers, '', 'ไม่เติมอำนาจที่มอบเอง');

// เปลี่ยนเป็นทนายอีกคนโดยพิมพ์ชื่อก่อน: ข้อมูลของคนเดิมไม่ถูกทับ
const b = cn({ first: 'มานี', last: 'มีนา' });
assert.equal(counselToSave(people, b), null, 'ชื่อใหม่แต่ใบอนุญาตยังเป็นของคนเดิม');
assert.ok(counselToSave(people, { ...b, license: '99/2565' }).isNew);
assert.equal(counselToSave(people, cn({ license: '77/2561' })), null, 'ชื่อเดียวกันแต่ใบอนุญาตขัดกัน ไม่ทับเอง');
// กดปุ่มเอง: หาคนเดิมจากใบอนุญาต (แก้ชื่อที่พิมพ์ผิดได้)
r = counselToSave(people, cn({ first: 'สมชัย' }), { manual: true });
assert.ok(!r.isNew && r.rec.label === 'ทนาย สมชัย ใจดี');
assert.ok(counselToSave([], cn({ license: '' }), { manual: true }).isNew);
assert.equal(matchCounsel([{ kind: 'party', data: cn() }], cn()), null);
console.log('counsel-book OK');
