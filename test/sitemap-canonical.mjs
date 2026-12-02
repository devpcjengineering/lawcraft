// ตรวจว่า URL ใน sitemap ฎีกาตรงกับ canonical ของหน้าทุกประการ: ตัวสร้างพาธ (precedentPath) + แม่แบบ <link rel="canonical"> + รูปแบบใน urlset
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { precedentPath, precedentSlug } from '../api/_aiven.js';
import { fillShell } from '../api/precedent.js';
import { dayOf } from '../api/sitemap.js';

const SITE = 'https://www.law-craft.co';
const cases = [
  ['10029', 2560, '619404', '/precedents/10029-2560-619404/'],
  ['9996 - 9997', 2519, '77', '/precedents/9996-9997-2519-77/'],
  ['1473 - 1474', 2524, '101239', '/precedents/1473-1474-2524-101239/'],
  ['28', 2569, '724789', '/precedents/28-2569-724789/'],
  ['10', 2519, '68583', '/precedents/10-2519-68583/'],
];
for (const [no, y, id, p] of cases) {
  assert.equal(precedentPath(no, y, id), p);
  assert.equal(precedentSlug(no, y, id) + '/', p.slice('/precedents/'.length));
  assert.ok(p.startsWith('/precedents/') && p.endsWith('/') && !/%/.test(p), p);
}

const shellFile = path.resolve('dist/_px/precedent.html');
if (fs.existsSync(shellFile)) {
  const shell = fs.readFileSync(shellFile, 'utf8');
  for (const [no, y, id, p] of cases) {
    const slug = p.slice('/precedents/'.length, -1);
    const html = fillShell(shell, { slug, title: 't', desc: 'd', crumb: `${no}/${y}`, main: '<h1>x</h1>' });
    const can = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    assert.equal(can, SITE + p, `canonical ของ ${p} ต้องเป็น ${SITE + p} ได้ ${can}`);
  }
} else console.log('sitemap-canonical: ไม่มีแม่แบบ — ข้ามตรวจ fillShell');

// dayOf ของ retrieved_at (ISO) ไม่ใช่วันปัจจุบันเสมอ และไม่แต่งค่าที่ใช้ไม่ได้
assert.match(dayOf('2024-03-15T10:00:00.000Z') || 'x', /^\d{4}-\d{2}-\d{2}$/);
assert.equal(dayOf('2999-01-01T00:00:00Z'), '');
assert.equal(dayOf(null), '');

// เทียบทุก URL ใน sitemap-precedents ที่โหลดมาแล้ว (ถ้ารัน audit/เซิร์ฟเวอร์ดึงเก็บไว้) — รูปแบบต้องตรงตัวสร้างพาธ
const samples = ['/tmp/sm-sitemap-precedents-1.xml', '/tmp/sm-sitemap-precedents-5.xml'].filter((f) => fs.existsSync(f));
let n = 0;
for (const f of samples) {
  const xml = fs.readFileSync(f, 'utf8');
  for (const m of xml.matchAll(/<loc>(https:\/\/www\.law-craft\.co\/precedents\/[^<]+)<\/loc>/g)) {
    const loc = m[1];
    const p = loc.slice(SITE.length);
    assert.ok(/^\/precedents\/[0-9]+(?:-[0-9]+)*-\d+-[0-9a-z]+\/$/.test(p), 'URL นอกรูปแบบ: ' + loc);
    assert.equal(loc, SITE + p);
    n++;
  }
}
console.log(`sitemap-canonical OK · ตัวอย่างใน sitemap ${n} URL ตรงรูปแบบและเท่ากับ SITE+path`);
