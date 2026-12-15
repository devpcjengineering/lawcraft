// ตัวช่วยเลือกศาล: เลือกศาลจากที่จำเลยอยู่ + ที่เกิดเหตุ ตามประเภทคดีและขนาดคดี (ข้อมูลจริงจาก dist/jurisdiction-data/finder.json)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pickCourts } from '../public/site/court-picker.js';

const f = new URL('../dist/jurisdiction-data/finder.json', import.meta.url);
if (!fs.existsSync(f)) { console.log('court-picker: ยังไม่ได้ build — ข้าม'); process.exit(0); }
const data = JSON.parse(fs.readFileSync(f, 'utf8'));
const place = (label, prov) => data.places.find((p) => p[0] === label && p[1] === prov);
const names = (o) => pickCourts(data, o).map((x) => x.court[0]).sort();
assert.ok(data.places.length > 900 && data.courts.length > 200);
for (const c of data.courts) if (c[1]) assert.ok(fs.existsSync(new URL(`../dist${c[1]}index.html`, import.meta.url)), c[1]);

const ms = place('อำเภอแม่สะเรียง', 'แม่ฮ่องสอน'), mh = place('อำเภอเมืองแม่ฮ่องสอน', 'แม่ฮ่องสอน');
assert.ok(ms && mh);
// จำเลยอยู่แม่สะเรียง เหตุเกิดเมืองแม่ฮ่องสอน = เลือกได้ 2 ศาล พร้อมเหตุผลคนละข้อ
const two = pickCourts(data, { jt: 'civil', size: 'big', a: ms, b: mh });
assert.deepEqual(two.map((x) => x.court[0]).sort(), ['ศาลจังหวัดแม่สะเรียง', 'ศาลจังหวัดแม่ฮ่องสอน']);
assert.deepEqual([...two.find((x) => x.court[0] === 'ศาลจังหวัดแม่สะเรียง').reasons], ['ra']);
// ที่เดียวกันทั้งสองช่อง = ศาลเดียว เหตุผลสองข้อ
const same = pickCourts(data, { jt: 'criminal', size: 'big', a: ms, b: ms });
assert.equal(same.length, 1); assert.equal(same[0].reasons.size, 2);
// ไม่มีศาลแขวงในพื้นที่ คดีเล็กก็ขึ้นศาลจังหวัด ; ศาลเยาวชนฯ ไม่อยู่ในผล
assert.deepEqual(names({ jt: 'civil', size: 'small', a: ms }), ['ศาลจังหวัดแม่สะเรียง']);
assert.ok(!names({ jt: 'criminal', size: 'any', a: ms, b: mh }).some((n) => /เยาวชน/.test(n)));
// พื้นที่ที่มีศาลแขวง: คดีเล็ก = ศาลแขวง ; คดีใหญ่ = ไม่มีศาลแขวง ; คดีแพ่งไม่ได้ศาลอาญา
const withMag = data.places.find((p) => p[3].length === 1 && p[3][0][1].some((i) => data.courts[i][3] === 'mag') && p[1] !== 'กรุงเทพมหานคร');
assert.ok(pickCourts(data, { jt: 'civil', size: 'small', a: withMag }).every((x) => x.court[3] === 'mag'));
assert.ok(pickCourts(data, { jt: 'civil', size: 'big', a: withMag }).every((x) => x.court[3] === 'main'));
const bkk = data.places.find((p) => p[1] === 'กรุงเทพมหานคร');
assert.ok(pickCourts(data, { jt: 'civil', size: 'big', a: bkk }).every((x) => x.court[4] !== 'criminal'));
assert.ok(pickCourts(data, { jt: 'criminal', size: 'big', a: bkk }).every((x) => x.court[4] !== 'civil'));
assert.deepEqual(pickCourts(data, { jt: 'civil', size: 'any' }), []);
console.log('court-picker OK');