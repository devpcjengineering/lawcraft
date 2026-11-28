import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDistrictKey, resolveDistrictCourts, isSplitDistrict, collectProvinceCourts } from '../shared/jurisdiction-match.js';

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

import { BANGKOK_COURTS, bangkokCourtNames, bangkokOverviewGroups } from '../shared/courts-bkk.js';
const want24 = [
  'ศาลอาญา', 'ศาลแพ่ง', 'ศาลแพ่งธนบุรี', 'ศาลแพ่งกรุงเทพใต้', 'ศาลอาญาธนบุรี', 'ศาลอาญากรุงเทพใต้',
  'ศาลแรงงานกลาง', 'ศาลภาษีอากรกลาง', 'ศาลเยาวชนและครอบครัวกลาง', 'ศาลทรัพย์สินทางปัญญาและการค้าระหว่างประเทศกลาง', 'ศาลล้มละลายกลาง',
  'ศาลแพ่งพระโขนง', 'ศาลอาญาพระโขนง', 'ศาลแพ่งตลิ่งชัน', 'ศาลอาญาตลิ่งชัน', 'ศาลแพ่งมีนบุรี', 'ศาลอาญามีนบุรี',
  'ศาลแขวงดุสิต', 'ศาลแขวงธนบุรี', 'ศาลแขวงพระนครเหนือ', 'ศาลแขวงพระนครใต้', 'ศาลแขวงปทุมวัน', 'ศาลแขวงดอนเมือง', 'ศาลแขวงบางบอน',
];
assert.equal(BANGKOK_COURTS.length, 24);
assert.deepEqual(BANGKOK_COURTS.map((c) => c.name), want24);
assert.ok(bangkokCourtNames().includes('ศาลทรัพย์สินทางปัญญาและการค้าระหว่างประเทศ'));

const courts = JSON.parse(fs.readFileSync(path.join(root, 'data', 'courts.json'), 'utf8').replace(/^\uFEFF/, ''));
const g0 = (courts.groups || []).find((g) => g.group === 'ศาลชั้นต้น - กรุงเทพมหานคร');
assert.ok(g0);
assert.deepEqual(g0.courts.map((c) => c.name), want24);
console.log('bangkok 24 courts ok');

const ov = bangkokOverviewGroups();
assert.equal(ov.names.length, 24);
assert.equal(new Set(ov.names).size, 24);
assert.deepEqual([...ov.names].sort(), [...want24].sort());
assert.equal(ov.first.length, 12);
assert.equal(ov.mag.length, 7);
assert.equal(ov.spec.length, 5);
assert.ok(ov.first.every((c) => c.area));
assert.equal(ov.firstByArea.length, 6);
assert.equal(ov.firstByArea.reduce((n, g) => n + g.courts.length, 0), 12);
assert.ok(ov.spec.find((c) => c.name === 'ศาลเยาวชนและครอบครัวกลาง').tag.includes('มีนบุรี'));

const cm = collectProvinceCourts(jur.provinces['เชียงใหม่']);
const cmNames = cm.map((c) => c.name);
assert.ok(cmNames.length > 3, 'จังหวัดอื่นต้องโชว์ศาลทั้งจังหวัด ไม่ใช่แค่ศาลหลัก');
assert.ok(cmNames.includes('ศาลจังหวัดเชียงใหม่'));
assert.ok(!cmNames.some((n) => /อุทธรณ์/.test(n)));
const bkkAll = collectProvinceCourts(bkk).map((c) => c.name);
assert.ok(!bkkAll.includes('ศาลจังหวัดมีนบุรี'));
console.log('province overview groups ok');
