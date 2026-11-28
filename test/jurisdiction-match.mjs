import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDistrictKey, resolveDistrictCourts, isSplitDistrict } from '../shared/jurisdiction-match.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const jur = JSON.parse(fs.readFileSync(path.join(root, 'data', 'jurisdiction.json'), 'utf8').replace(/^\uFEFF/, ''));
const bkk = jur.provinces['กรุงเทพมหานคร'];

assert.deepEqual(parseDistrictKey('บางเขน (เฉพาะแขวงอนุสาวรีย์)'), {
  key: 'บางเขน (เฉพาะแขวงอนุสาวรีย์)', base: 'บางเขน', mode: 'เฉพาะ', names: ['อนุสาวรีย์'],
});
assert.deepEqual(parseDistrictKey('สายไหม (ยกเว้นแขวงคลองถนน)'), {
  key: 'สายไหม (ยกเว้นแขวงคลองถนน)', base: 'สายไหม', mode: 'ยกเว้น', names: ['คลองถนน'],
});
assert.deepEqual(parseDistrictKey('สายไหม เฉพาะแขวงสายไหมและออเงิน').names, ['สายไหม', 'ออเงิน']);

assert.equal(isSplitDistrict(bkk.districts, 'บางเขน'), true);
assert.equal(isSplitDistrict(bkk.districts, 'มีนบุรี'), false);

const names = (r) => (r.courts || []).filter((c) => c.type === 'first').map((c) => c.name);

const anusawari = resolveDistrictCourts(bkk, 'บางเขน', 'อนุสาวรีย์');
assert.equal(anusawari.split, false);
assert.ok(names(anusawari).includes('ศาลอาญา'), 'แขวงอนุสาวรีย์ต้องได้ศาลอาญา');
assert.ok(!names(anusawari).includes('ศาลอาญามีนบุรี'), 'แขวงอนุสาวรีย์ต้องไม่ขึ้นศาลอาญามีนบุรี');
assert.ok(!names(anusawari).includes('ศาลจังหวัดมีนบุรี'));

const tharaeng = resolveDistrictCourts(bkk, 'บางเขน', 'ท่าแร้ง');
assert.ok(names(tharaeng).includes('ศาลอาญามีนบุรี'));
assert.ok(!names(tharaeng).includes('ศาลอาญา') || names(tharaeng).includes('ศาลอาญามีนบุรี'));
assert.equal(names(tharaeng).includes('ศาลอาญา'), false);
assert.ok(!names(tharaeng).includes('ศาลจังหวัดมีนบุรี'));

const noSub = resolveDistrictCourts(bkk, 'บางเขน', '');
assert.equal(noSub.split, true);
assert.equal(noSub.courts, null);

const jor = resolveDistrictCourts(bkk, 'ลาดพร้าว', 'จรเข้บัว');
assert.ok(names(jor).includes('ศาลอาญามีนบุรี'));
assert.equal(names(jor).includes('ศาลอาญา'), false);

const lat = resolveDistrictCourts(bkk, 'ลาดพร้าว', 'ลาดพร้าว');
assert.ok(names(lat).includes('ศาลอาญา'));
assert.equal(names(lat).includes('ศาลอาญามีนบุรี'), false);

const khlong = resolveDistrictCourts(bkk, 'สายไหม', 'คลองถนน');
assert.ok(names(khlong).includes('ศาลอาญา'));
assert.equal(names(khlong).includes('ศาลอาญามีนบุรี'), false);

const sai = resolveDistrictCourts(bkk, 'สายไหม', 'สายไหม');
assert.ok(names(sai).includes('ศาลอาญามีนบุรี'));
assert.equal(names(sai).includes('ศาลอาญา'), false);

const orngoen = resolveDistrictCourts(bkk, 'สายไหม', 'ออเงิน');
assert.ok(names(orngoen).includes('ศาลอาญามีนบุรี'));
assert.equal(names(orngoen).includes('ศาลอาญา'), false);

// เขตที่ไม่แบ่งยังจับจากชื่อเขตตรง ๆ ได้
const minburi = resolveDistrictCourts(bkk, 'มีนบุรี', '');
assert.equal(minburi.split, false);
assert.ok(names(minburi).includes('ศาลอาญามีนบุรี'));
assert.ok(!names(minburi).includes('ศาลจังหวัดมีนบุรี'));

function walkNames(o, acc = []) {
  if (Array.isArray(o)) o.forEach((x) => walkNames(x, acc));
  else if (o && typeof o === 'object') {
    if (typeof o.name === 'string') acc.push(o.name);
    Object.values(o).forEach((v) => walkNames(v, acc));
  }
  return acc;
}
const namesAll = walkNames(jur);
for (const n of ['ศาลจังหวัดมีนบุรี', 'ศาลจังหวัดตลิ่งชัน', 'ศาลจังหวัดพระโขนง']) {
  assert.equal(namesAll.includes(n), false, `ต้องไม่มีชื่อศาล ${n}`);
}

console.log('jurisdiction-match ok');
