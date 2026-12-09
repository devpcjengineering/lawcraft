// ตรวจ data/lastmod.json (lastmod หน้าหลักของ sitemap): ครบทุกหน้า รูปแบบวันที่ถูก ไม่อยู่ในอนาคต และไม่ล้าหลัง git (ถ้ามีประวัติ git เต็ม)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SOURCES, root, gitDay, isShallow } from '../scripts/lastmod.js';
import { dayOf, maxDay, fileCount } from '../api/sitemap.js';

const f = path.join(root, 'data', 'lastmod.json');
assert.ok(fs.existsSync(f), 'ไม่มี data/lastmod.json — รัน npm run lastmod');
const { pages } = JSON.parse(fs.readFileSync(f, 'utf8'));
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
for (const p of Object.keys(SOURCES)) {
  assert.match(pages[p] || '', /^\d{4}-\d{2}-\d{2}$/, `lastmod ของ ${p} หาย/ผิดรูปแบบ`);
  assert.ok(pages[p] <= today, `lastmod ของ ${p} อยู่ในอนาคต`);
}
if (!isShallow()) {
  for (const [p, src] of Object.entries(SOURCES)) {
    const g = gitDay(src);
    if (g) assert.ok(pages[p] >= g, `data/lastmod.json ล้าหลัง: ${p} manifest ${pages[p]} < git ${g} — รัน npm run lastmod แล้ว commit`);
  }
} else console.log('lastmod: repo ตื้น — ข้ามตรวจความล้าหลังเทียบ git');

// ตัวช่วยของ sitemap: ไม่แต่งวันที่
assert.equal(dayOf('2026-10-04'), '2026-10-04');
assert.equal(dayOf('2026-10-04T18:30:00Z'), '2026-10-05', 'ISO UTC → วันตามเวลาไทย');
assert.equal(dayOf(new Date('2024-03-15T20:00:00Z')), '2024-03-16', 'Date object จาก pg → วันตามเวลาไทย');
assert.equal(dayOf(''), ''); assert.equal(dayOf(undefined), ''); assert.equal(dayOf('ไม่ใช่วันที่'), '');
assert.equal(dayOf('2999-01-01'), '', 'อนาคต = ไม่ใส่');
// sitemap ฎีกา 10,000 แถวต่อไฟล์ต้องไม่กิน CPU จน Cloudflare Worker ตัด (error 1102) — toLocaleDateString(timeZone) ต่อแถวใช้ ~1 วินาที
{
  const d = new Date('2026-10-01T03:00:00Z'), t0 = performance.now();
  for (let i = 0; i < 10000; i++) dayOf(d);
  const ms = performance.now() - t0;
  assert.ok(ms < 200, `dayOf 10,000 ครั้งต้องเร็ว (ได้ ${ms.toFixed(0)} ms)`);
}
assert.equal(maxDay('2026-01-02', '', '2026-03-04', 'x'), '2026-03-04');
// แบ่งไฟล์ฎีกา: ครบทุกแถว ไม่เกินต่อไฟล์
assert.equal(fileCount(0, 10000, 0), 0); assert.equal(fileCount(10000, 10000, 0), 1); assert.equal(fileCount(10001, 10000, 0), 2); assert.equal(fileCount(43000, 10000, 0), 5);
assert.equal(fileCount(43000, 10000, 5000), 1, 'เพดาน SITEMAP_PRECEDENTS_MAX');
console.log('lastmod OK');
