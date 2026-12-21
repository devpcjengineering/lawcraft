// ค้นหาวันนัดจากระบบศาล (shared/court-track.js) — ทดสอบด้วย HTML จำลองและ fetch ปลอม ไม่ออกเครือข่าย
import assert from 'node:assert/strict';
import { splitBlackNo, thaiDateToIso, parseHome, parseDetail, courtCode, trackCase } from '../shared/court-track.js';

assert.deepEqual(splitBlackNo('อ123', '2569'), { type: 'อ', no: '123', year: '2569' });
assert.deepEqual(splitBlackNo('อ.๑๒๓/๒๕๖๙'), { type: 'อ', no: '123', year: '2569' });
assert.deepEqual(splitBlackNo('ผบ 45', '๒๕๖๘'), { type: 'ผบ', no: '45', year: '2568' });
assert.equal(splitBlackNo('123', '2569').type, '');
assert.equal(thaiDateToIso('14 ธันวาคม 2569'), '2026-12-14');
assert.equal(thaiDateToIso('๒ กันยายน ๒๕๗๐'), '2027-09-02');
assert.equal(thaiDateToIso('ไม่ใช่วันที่'), '');

const HOME = `<html><head><meta name="csrf-token" content="tok123"></head><body>
<select id="CourtNameSel"><option value="">เลือกศาล...</option><option value="aa">ศาลตัวอย่างหนึ่ง</option><option value="bb">ศาลตัวอย่าง สอง</option></select>
<select id="CaseTypeSel"><option value="">เลือกอักษรย่อ...</option><option value="อ">อ</option><option value="พ">พ</option></select></body></html>`;
const DETAIL = `<section id="hero"><div class="card-body">
<div class="d-flex"><div><p class="text-muted mb-0">หน่วยงาน:</p></div><div><h6 class="mb-0">ศาลตัวอย่างหนึ่ง</h6></div></div>
<div class="d-flex"><div><p>เลขคดีดำ:</p></div><div><h6>อ1/2569</h6></div></div>
<div class="d-flex"><div><p>เลขคดีแดง:</p></div><div><h6> / </h6></div></div></div>
<table><tr><th>#</th><th>วันที่นัด</th><th>เวลา</th><th>ข้อมูลการนัด</th><th>ห้องพิจารณาคดี</th><th>หมายเหตุ</th></tr>
<tr><td>1</td><td>3 มีนาคม 2570</td><td>13.30</td><td>สืบพยานจำเลย</td><td></td><td></td></tr>
<tr><td>2</td><td>5 มกราคม 2570</td><td>09.00</td><td>สืบพยานโจทก์</td><td>12</td><td>เลื่อน</td></tr></table></section>`;

const home = parseHome(HOME);
assert.equal(home.csrf, 'tok123');
assert.deepEqual(home.courts, [['aa', 'ศาลตัวอย่างหนึ่ง'], ['bb', 'ศาลตัวอย่าง สอง']]);
assert.deepEqual(home.types, ['อ', 'พ']);
assert.equal(courtCode(home.courts, 'ศาลตัวอย่างสอง'), 'bb'); // ไม่สนช่องว่าง
assert.equal(courtCode(home.courts, 'ศาลที่ไม่มี'), '');

const d = parseDetail(DETAIL);
assert.equal(d.fields['หน่วยงาน'], 'ศาลตัวอย่างหนึ่ง');
assert.equal(d.fields['เลขคดีแดง'], '');
assert.deepEqual(d.hearings.map((h) => h.iso), ['2027-01-05', '2027-03-03']); // เรียงตามวัน
assert.deepEqual(d.hearings[0], { date: '5 มกราคม 2570', iso: '2027-01-05', time: '09.00', what: 'สืบพยานโจทก์', room: '12', note: 'เลื่อน' });

// ขั้นตอนเต็ม: หน้าแรก → ค้น → รายละเอียด ; cookie ของ session และ CSRF ต้องถูกส่งต่อ ; ส่งออกเฉพาะ ศาล/อักษรย่อ/เลข/ปี
const calls = [];
const mk = (body, { status = 200, cookie } = {}) => ({ ok: status < 400, status, headers: { getSetCookie: () => (cookie ? [cookie] : []), get: () => null }, text: async () => body, json: async () => JSON.parse(body) });
const fakeFetch = (found) => async (url, init = {}) => {
  calls.push({ url, init });
  if (url.endsWith('/tracking/')) return mk(HOME, { cookie: 'sess=abc; Path=/; HttpOnly' });
  if (url.endsWith('searchcase.html')) return mk(JSON.stringify(found ? { status: 'success', r: 'TK' } : { status: 'notfound' }));
  return mk(DETAIL);
};
const r = await trackCase({ court: 'ศาลตัวอย่างหนึ่ง', caseNo: 'อ.1', year: '2569' }, { fetchImpl: fakeFetch(true) });
assert.equal(r.found, true); assert.equal(r.caseNo, 'อ1/2569'); assert.equal(r.hearings.length, 2);
const post = calls.find((c) => c.url.endsWith('searchcase.html'));
assert.equal(post.init.headers.Cookie, 'sess=abc');
assert.equal(post.init.headers['X-CSRF-Token'], 'tok123');
assert.deepEqual(JSON.parse(post.init.body), { CaseTypeSel: 'อ', CaseNo: '1', CaseYear: '2569', CourtNameSel: 'aa' });
assert.ok(calls.at(-1).url.endsWith('trkresdt.html?tk=TK'));

const nf = await trackCase({ court: 'aa', caseNo: 'อ9', year: '2569' }, { fetchImpl: fakeFetch(false) });
assert.equal(nf.found, false);
await assert.rejects(trackCase({ court: 'ศาลที่ไม่มี', caseNo: 'อ1', year: '2569' }, { fetchImpl: fakeFetch(true) }), (e) => e.code === 'NO_COURT');
await assert.rejects(trackCase({ court: 'aa', caseNo: '1', year: '2569' }, { fetchImpl: fakeFetch(true) }), (e) => e.code === 'BAD_INPUT');
await assert.rejects(trackCase({ court: 'aa', caseNo: 'อ1', year: '' }, { fetchImpl: fakeFetch(true) }), (e) => e.code === 'BAD_INPUT');
await assert.rejects(trackCase({ court: 'aa', caseNo: 'ฮฮ1', year: '2569' }, { fetchImpl: fakeFetch(true) }), (e) => e.code === 'BAD_INPUT');
console.log('court-track OK');
