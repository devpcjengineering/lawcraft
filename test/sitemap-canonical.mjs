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

// dayOf ของ retrieved_at (ISO / Date) ไม่ใช่วันปัจจุบันเสมอ และไม่แต่งค่าที่ใช้ไม่ได้
assert.match(dayOf('2024-03-15T10:00:00.000Z') || 'x', /^\d{4}-\d{2}-\d{2}$/);
assert.equal(dayOf(new Date('2026-10-05T17:00:00.000Z')), '2026-10-06'); // 00:00 เวลาไทยวันถัดไป
assert.equal(dayOf('2999-01-01T00:00:00Z'), '');
assert.equal(dayOf(null), '');

// เทียบทุก URL ใน sitemap-precedents ที่โหลดมาแล้ว — <loc> ต้องเป็น https://www.law-craft.co/... ท้าย / และมี lastmod ราย URL ที่ไม่ใช่วันปัจจุบันทั้งหมด
const dir = process.env.SITEMAP_DUMP || '/tmp';
const files = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => /^sm-sitemap-precedents-\d+\.xml$/.test(f)).sort();
let n = 0, missing = 0, withMod = 0;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const fileMax = {};
const stale = [];
for (const f of files) {
  const xml = fs.readFileSync(path.join(dir, f), 'utf8');
  if (!xml.includes('<urlset')) continue;
  const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)];
  const mods = [];
  for (const block of urls) {
    const loc = (block[1].match(/<loc>([^<]+)<\/loc>/) || [])[1] || '';
    const lm = (block[1].match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] || '';
    assert.ok(loc.startsWith(SITE + '/precedents/'), 'URL ไม่ใช้โดเมนหลัก: ' + loc);
    assert.ok(loc.endsWith('/') && !/%/.test(loc), 'URL นอกรูปแบบ: ' + loc);
    const pth = loc.slice(SITE.length);
    assert.ok(/^\/precedents\/[0-9]+(?:-[0-9]+)*-\d+-[0-9a-z]+\/$/.test(pth), 'พาธนอกรูปแบบ: ' + loc);
    if (!lm) missing++;
    else {
      assert.match(lm, /^\d{4}-\d{2}-\d{2}$/, 'lastmod ผิดรูปแบบ: ' + loc);
      assert.ok(lm <= today, 'lastmod อนาคต: ' + loc + ' ' + lm);
      mods.push(lm);
      withMod++;
    }
    n++;
  }
  if (mods.length) fileMax[f] = mods.slice().sort().pop();
  if (urls.length && !mods.length) stale.push(f);
}
// ไฟล์ที่ดึงก่อนมี lastmod ถือว่าเก่า — ข้ามตรวจความครบ ไปตรวจใหม่ตอน verify บนเว็บจริง
if (withMod && missing) assert.fail(`sitemap ฎีกา lastmod ไม่ครบ ${missing}/${n}`);
if (stale.length) console.log('sitemap-canonical: ข้ามตรวจ lastmod ของไฟล์เก่าที่ยังไม่มีแท็ก: ' + stale.join(', '));
if (withMod) {
  const modsAll = [];
  for (const f of Object.keys(fileMax)) {
    const xml = fs.readFileSync(path.join(dir, f), 'utf8');
    modsAll.push(...[...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]));
  }
  assert.ok(!modsAll.length || !modsAll.every((d) => d === today), 'lastmod ของทุกไฟล์เป็นวันปัจจุบัน — น่าจะใช้วัน build');
}

const idxFile = path.join(dir, 'sm-sitemap.xml');
if (fs.existsSync(idxFile)) {
  const idx = fs.readFileSync(idxFile, 'utf8');
  const entries = [...idx.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/g)].map((m) => [
    (m[1].match(/<loc>([^<]+)<\/loc>/) || [])[1] || '',
    (m[1].match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] || '',
  ]);
  assert.ok(entries.length >= 1, 'ดัชนีว่าง');
  const incomplete = entries.filter(([, lm]) => !lm);
  if (incomplete.length === entries.length || (incomplete.length && !Object.keys(fileMax).length)) {
    console.log('sitemap-canonical: ข้ามตรวจ lastmod ของดัชนีที่ดึงไว้ก่อนมีแท็กครบ (' + incomplete.length + '/' + entries.length + ')');
  } else {
    for (const [loc, lm] of entries) {
      assert.ok(loc.startsWith(SITE + '/sitemap'), 'ดัชนี loc ไม่ใช่โดเมนหลัก: ' + loc);
      assert.match(lm, /^\d{4}-\d{2}-\d{2}$/, 'ดัชนีต้องมี lastmod ครบ: ' + loc);
      assert.ok(lm <= today, 'ดัชนี lastmod อนาคต: ' + loc);
    }
    for (const [f, mx] of Object.entries(fileMax)) {
      const i = /precedents-(\d+)/.exec(f)?.[1];
      const hit = entries.find(([loc]) => loc.endsWith(`/sitemap-precedents-${i}.xml`));
      if (hit && hit[1] !== mx) assert.fail(`ดัชนี lastmod ของไฟล์ ${i} คือ ${hit[1]} ต้องเท่ากับ max ในไฟล์ (${mx})`);
    }
  }
}

console.log('sitemap-canonical OK · ตรวจจากไฟล์ที่บันทึกไว้ ' + n + ' URL ตรงรูปแบบ SITE+path' + (withMod ? ' และมี lastmod ราย URL ครบ ' + withMod : ''));
