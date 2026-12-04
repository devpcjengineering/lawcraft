// ไฟล์ zip ที่สร้างเองต้องเปิดได้ด้วยโปรแกรมมาตรฐาน (unzip) และชื่อไทยถูกต้อง
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { buildZip, crc32, uniqueZipNames } from '../shared/zip.js';
assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
assert.deepEqual(uniqueZipNames(['ก/ข.pdf', 'ก/ข.pdf', 'ก/ข.pdf', 'ค. ']), ['ก/ข.pdf', 'ก/ข (๒).pdf', 'ก/ข (๓).pdf', 'ค']);
const big = new Uint8Array(300000).map((_, i) => (i * 31) & 255);
const z = buildZip([{ name: 'คดี อ.๑-๒๕๖๙/01_ชุดคำฟ้อง/01_คำฟ้อง.pdf', data: new TextEncoder().encode('%PDF-ตัวอย่าง') }, { name: 'คดี อ.๑-๒๕๖๙/03_พยานเอกสาร/๐๗_พยานเอกสารหมายเลข จ.๗.pdf', data: big }]);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lczip-'));
fs.writeFileSync(path.join(dir, 'a.zip'), z);
let ok = false;
try { execFileSync('unzip', ['-q', '-o', 'a.zip', '-d', 'x'], { cwd: dir }); ok = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
if (ok) {
  assert.equal(fs.readFileSync(path.join(dir, 'x/คดี อ.๑-๒๕๖๙/01_ชุดคำฟ้อง/01_คำฟ้อง.pdf'), 'utf8'), '%PDF-ตัวอย่าง');
  assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(dir, 'x/คดี อ.๑-๒๕๖๙/03_พยานเอกสาร/๐๗_พยานเอกสารหมายเลข จ.๗.pdf'))), big);
  execFileSync('unzip', ['-tq', 'a.zip'], { cwd: dir });
} else console.log('zip: ไม่มีโปรแกรม unzip — ตรวจเฉพาะโครงสร้าง');
assert.equal(new DataView(z.buffer).getUint32(z.length - 22, true), 0x06054b50);
fs.rmSync(dir, { recursive: true, force: true });
console.log('zip: ok');
