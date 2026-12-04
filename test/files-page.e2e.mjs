// หน้าแฟ้มเอกสาร: วางหลายไฟล์ → จับคู่ตามเลข/ชื่อ → ตรวจ → ประทับทั้งหมด → zip ที่มีสารบัญ ไฟล์ประทับ Word และต้นฉบับ
// รัน: เปิดเซิร์ฟเวอร์ในเครื่อง (โหมดไฟล์ในโฟลเดอร์ cases) แล้ว BASE=http://localhost:3000 node test/files-page.e2e.mjs
// ใช้คดีสมมติชั่วคราว (ลบทิ้งเมื่อจบ) — ไม่แตะคดีจริง
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { newCase, newWitness, newParty } from '../shared/model.js';

const BASE = process.env.BASE || 'http://localhost:3000';
const exe = process.env.PDF_BROWSER || '/usr/bin/google-chrome';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-files-'));
const dl = path.join(tmp, 'dl'); fs.mkdirSync(dl);

// ไฟล์ทดสอบ: PDF หนึ่งหน้า (มีกล่องดำชิดขอบบน) และ PNG แนวนอน
function tinyPdf(w = 595, h = 842) {
  const content = `0 0 0 rg 40 ${h - 30} ${w - 80} 24 re f`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents 4 0 R >>`, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
function tinyPng(w = 300, h = 200) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 200; raw[o + 1] = (x * 255 / w) | 0; raw[o + 2] = 90; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const files = { 'จ2 สัญญา.pdf': tinyPdf(), 'รายการเดินบัญชี.pdf': tinyPdf(842, 595), 'หนังสือทวงถาม.png': tinyPng() };
for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(tmp, n), b);

const id = 'e2efiles' + Date.now().toString(36);
const c = newCase('criminal');
Object.assign(c, { id, title: 'คดีทดสอบแฟ้มเอกสาร (สมมติ)', court: 'ศาลจังหวัดตัวอย่าง' });
c.parties = [{ ...newParty('plaintiff'), prefix: 'นาย', first: 'สมมติ', last: 'ทดสอบ' }, { ...newParty('defendant'), prefix: 'นาง', first: 'ตัวอย่าง', last: 'ระบบ' }];
const doc = (name) => ({ ...newWitness('document'), name, note: 'อ้างส่ง', holder: 'โจทก์' });
c.witnesses = [doc('สำเนาสัญญากู้ยืมเงิน'), doc('สำเนารายการเดินบัญชีธนาคาร ' + 'พร้อมเอกสารประกอบที่เกี่ยวข้องทั้งหมด '.repeat(6)), doc('หนังสือทวงถาม')];
const put = await fetch(`${BASE}/api/cases/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
assert.ok(put.ok, 'สร้างคดีทดสอบ (ต้องเป็นโหมดไฟล์ในเครื่อง)');

// กดปุ่มเมื่อหน้าหยุดเลื่อนแล้ว (หลังวาดใหม่ หน้าอาจกำลังเลื่อนอย่างนุ่มนวล)
async function stableClick(p, sel) {
  let last = '';
  for (let i = 0; i < 40; i++) {
    const r = await p.$eval(sel, (x) => { x.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = x.getBoundingClientRect(); return `${Math.round(b.x)},${Math.round(b.y)}`; });
    if (r === last) break; last = r; await new Promise((res) => setTimeout(res, 150));
  }
  await p.click(sel);
}
const b = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
try {
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 900 });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  const cdp = await p.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await p.goto(`${BASE}/workspace/case/${id}/files`, { waitUntil: 'networkidle0' });
  await p.waitForSelector('#lf-drop');
  await (await p.$('#lf-drop input[type=file]')).uploadFile(...Object.keys(files).map((n) => path.join(tmp, n)));
  await p.waitForSelector('.lf-review');
  const picks = await p.$$eval('.lf-review li', (ls) => ls.map((l) => [l.querySelector('.lf-fn').firstChild.textContent, l.querySelector('select').selectedOptions[0].textContent]));
  const pick = Object.fromEntries(picks);
  assert.match(pick['จ2 สัญญา.pdf'], /^จ\.๒ /, 'เลขในชื่อไฟล์');
  assert.match(pick['หนังสือทวงถาม.png'], /^จ\.๔ หนังสือ/, 'ชื่อคล้ายกัน');
  assert.match(pick['รายการเดินบัญชี.pdf'], /^จ\.๓ /, 'ชื่ออยู่ในชื่อพยาน');
  await stableClick(p, '[data-act="lfReviewApply"]');
  await p.waitForFunction(() => !document.querySelector('.lf-review') && document.querySelectorAll('.lf-file').length === 3);
  await stableClick(p, '[data-act="lfStampAll"]');
  await p.waitForFunction(() => /ประทับครบแล้ว/.test(document.querySelector('[data-act="lfStampAll"]')?.textContent || '') || document.querySelector('.ws-err'), { timeout: 120000 })
    .catch(async (e) => { throw new Error(`ประทับไม่จบ: ${await p.evaluate(() => document.querySelector('.lf-msg')?.textContent)} ${errs.join(' | ')}`); });
  const err = await p.evaluate(() => document.querySelector('.ws-err')?.textContent);
  assert.ok(!err, `ประทับผิดพลาด: ${err}`);
  assert.equal(await p.$$eval('.lf-row .pill.ok', (x) => x.length), 3, 'ประทับครบ ๓ เลข');
  // ไม่มีเลื่อนแนวนอน
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'ไม่มีเลื่อนแนวนอน (1280)');
  await stableClick(p, '[data-act="lfZip"]');
  const deadline = Date.now() + 180000; let zip;
  while (Date.now() < deadline && !(zip = fs.readdirSync(dl).find((f) => f.endsWith('.zip')))) await new Promise((r) => setTimeout(r, 500));
  assert.ok(zip, 'ได้ไฟล์ zip');
  await new Promise((r) => setTimeout(r, 500));
  const list = execFileSync('unzip', ['-Z1', path.join(dl, zip)], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const has = (re, msg) => assert.ok(list.some((n) => re.test(n)), `${msg}\n${list.join('\n')}`);
  has(/\/00_สารบัญ\.pdf$/, 'สารบัญ');
  has(/\/01_ชุดคำฟ้อง\/๐๑_.+\.pdf$/, 'PDF เอกสารในชุดแยกรายฉบับ');
  has(/\/03_พยานเอกสาร\/๐๒_พยานเอกสารหมายเลข จ\.๒\.pdf$/, 'พยานเอกสาร จ.๒');
  has(/\/03_พยานเอกสาร\/๐๔_พยานเอกสารหมายเลข จ\.๔\.pdf$/, 'พยานเอกสาร จ.๔');
  has(/\/06_Word \(แก้ไขได้\)\/.+\.docx$/, 'Word');
  has(/\/07_ต้นฉบับก่อนประทับ\/.+\/หนังสือทวงถาม\.png$/, 'ต้นฉบับ');
  execFileSync('unzip', ['-tq', path.join(dl, zip)]);
  assert.deepEqual(errs, [], 'ไม่มี error ในหน้า');
  // ลิงก์เก่า “เอกสารแนบ” ต้องพามาที่แฟ้มเอกสาร
  const p2 = await b.newPage();
  await p2.goto(`${BASE}/workspace/case/${id}/attachments`, { waitUntil: 'networkidle0' });
  await p2.waitForSelector('#lf-drop');
  assert.match(p2.url(), /\/files$/, 'ลิงก์เก่าเปลี่ยนเป็น /files');
  await p2.close();
  // ล้างไฟล์ในเครื่องของคดีทดสอบ
  await p.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('lawcraft-files'); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  console.log(`zip ${list.length} ไฟล์`);
  console.log('files-page.e2e: ok');
} finally {
  await b.close();
  await fetch(`${BASE}/api/cases/${id}`, { method: 'DELETE' }).catch(() => {});
  fs.rmSync(tmp, { recursive: true, force: true });
}
