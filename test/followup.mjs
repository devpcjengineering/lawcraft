// ทดสอบเอกสารหลังยื่นฟ้อง (ข้อมูลสมมติทั้งหมด): เลขคดีดำ/แดง (แต่ละเลขมีปีของตัวเอง) บนหัวเอกสาร · บัญชีพยานเพิ่มเติม (แบบ ๑๕ ทวิ) · หมายเรียก · คำร้อง · ข้อมูลการ์ดรายการ
// เลขคดีไม่บังคับ: ไม่มีเลขคดีก็ออกเอกสารได้ทุกฉบับ ไม่มีข้อความเตือนเรื่องเลขคดี
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { newCase, newParty, newWitness, uid, isFiled, caseNoParts, filedBadge, caseListInfo, validateCase, witnessList, caseLabel, migrateCaseYears } from '../shared/model.js';
import { buildDocuments, isPostFilingDoc } from '../shared/docs.js';
import { toThaiDigits } from '../shared/thai.js';
import { resolveLayout, layoutCssVars, LAYOUT_DEFAULTS } from '../shared/layout.js';
import { renderDocx } from '../server/render-docx.js';
import JSZip from 'jszip';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcHtml = fs.readFileSync(path.join(here, '../public/js/render-html.js'), 'utf8').split("'/shared/").join(`'${pathToFileURL(path.join(here, '../shared')).href}/`);
const { docsHtml } = await import('data:text/javascript;base64,' + Buffer.from(srcHtml, 'utf8').toString('base64'));

const data = { laws: [], items: [], formText: {} };
const tops = (docs) => docs.map((d) => [d.id, d.blocks.find((b) => b.t === 'top')]);

function person(role, first, last) {
  return Object.assign(newParty(role), { first, last, idCard: '1101700230673' });
}
function base(type) {
  const c = newCase(type);
  c.court = type === 'civil' ? 'ศาลแพ่ง' : 'ศาลจังหวัดเชียงราย';
  c.parties = [person('plaintiff', 'สมมติ', 'โจทก์ทดสอบ'), person('defendant', 'สมมุติ', 'จำเลยทดสอบ')];
  c.parties[1].address.province = 'เชียงราย';
  c.facts = [{ id: uid(), text: 'ข้อเท็จจริงสมมติ' }];
  return c;
}
const wit = (name, o = {}) => ({ ...newWitness(o.kind || 'person', !!o.extra), name, ...o });

for (const type of ['criminal', 'civil']) {
  const c = base(type);
  c.caseNoBlack = type === 'civil' ? 'พ.456' : 'อ.123'; c.caseYearBlack = '2569';
  c.caseNoRed = 'ผ.7'; c.caseYearRed = '2570';
  c.witnesses = [wit('นายพยาน หนึ่ง'), wit('นางสาวพยาน สอง', { extra: true }), wit('สัญญาเช่าสมมติ', { kind: 'document', extra: true, holder: 'บริษัท สมมติ จำกัด' })];
  c.motions = [{ id: 'm1', kind: 'คำร้อง', title: 'ขอเลื่อนนัดสมมติ', text: 'โจทก์ขอเลื่อนนัด' }, { id: 'm2', kind: 'คำแถลง', title: 'แถลงสมมติ', text: 'โจทก์ขอแถลง' }];
  c.service = { ...c.service, mode: 'post' };
  c.docs = { ...c.docs, answer: true, settlement: true, attorney: true, proxy: true };
  c.hearing = { date: '2026-12-01', time: '09.00' };

  assert.equal(isFiled(c), true);
  const docs = buildDocuments(c, data);
  const ids = docs.map((d) => d.id);
  console.log(type, ids.join(', '));

  // 1) ทุกเอกสารที่ออก (ไม่ว่าชนิดใด) พิมพ์เลขคดีดำ + ปีของเลขดำ ; เลขแดง + ปีของเลขแดง (คนละปี) ที่หัวเอกสาร
  for (const [id, tp] of tops(docs)) {
    assert.ok(tp, `${id}: ไม่มีบล็อกหัวเรื่อง`);
    if (id === 'attachment') continue;
    assert.equal(tp.black, toThaiDigits(c.caseNoBlack), `${id}: เลขดำไม่ตรง`);
    assert.equal(tp.yearBlack, '๒๕๖๙', `${id}: ปีของเลขดำไม่ตรง`);
    assert.equal(tp.red, 'ผ.๗', `${id}: เลขแดงไม่ตรง`);
    assert.equal(tp.yearRed, '๒๕๗๐', `${id}: ปีของเลขแดงต้องแยกจากเลขดำ`);
  }

  // 2) บัญชีพยานเดิมไม่มีพยานเพิ่มเติม ; บัญชีเพิ่มเติมนับต่อจากบัญชีเดิม
  const w = docs.find((d) => d.id === 'witness'), wx = docs.find((d) => d.id === 'witnessExtra');
  assert.ok(w && wx, 'ต้องมีทั้ง witness และ witnessExtra');
  const rowsOf = (d) => d.blocks.find((b) => b.t === 'table').rows.filter((r) => r[0] !== '');
  const wr = rowsOf(w), xr = rowsOf(wx);
  assert.equal(wr.length, 2, 'บัญชีเดิม = โจทก์อ้างตนเอง + พยานหนึ่ง'); // 1 โจทก์ + พยานหนึ่ง
  assert.ok(!wr.some((r) => /สอง|สัญญาเช่า/.test(r[1])), 'บัญชีเดิมต้องไม่มีพยานเพิ่มเติม');
  assert.deepEqual(xr.map((r) => r[0]), ['๓', '๔'], 'บัญชีเพิ่มเติมเริ่มที่ 3 ต่อจากบัญชีเดิม 2 อันดับ');
  assert.ok(/พยานเอกสาร/.test(xr[1][1]));
  assert.equal(wx.blocks.find((b) => b.t === 'top').formNo, '(๑๕)');
  assert.match(JSON.stringify(wx.blocks.find((b) => b.t === 'top')), /บัญชีพยาน \(เพิ่มเติม\) ครั้งที่ \.{6}/);
  const intro = wx.blocks.find((b) => b.t === 'p' && /เพิ่มเติม/.test(b.runs.map((r) => r.text).join('')));
  assert.ok(intro && /อันดับที่ ๓ ถึง ๔/.test(intro.runs.map((r) => r.text).join('')), 'ประโยคระบุพยานเพิ่มเติม');

  // 3) หมายเรียกของพยานเพิ่มเติมยังออก และมีเลขคดี ; ลำดับที่ในชื่อเอกสารตรงกับบัญชี
  const sums = docs.filter((d) => d.id.startsWith('witnessSummons-'));
  assert.equal(sums.length, 3, 'หมายเรียก: พยานหนึ่ง + พยานสอง (เพิ่มเติม) + สัญญาเช่า (เพิ่มเติม)');
  assert.ok(sums.some((d) => /ลำดับที่ ๓/.test(d.title)) && sums.some((d) => /ลำดับที่ ๔/.test(d.title)), 'หมายเรียกอ้างลำดับต่อเนื่อง');
}

{ // กรณีเฉพาะอาญา: หมายเรียกครบ 2 ฉบับ (พยานหนึ่ง + สอง)
  const c = base('criminal');
  c.caseNoBlack = 'อ.123'; c.caseYearBlack = '2569';
  c.witnesses = [wit('นายพยาน หนึ่ง'), wit('นางสาวพยาน สอง', { extra: true })];
  const docs = buildDocuments(c, data);
  const sums = docs.filter((d) => d.id.startsWith('witnessSummons-'));
  assert.equal(sums.length, 2);
  assert.ok(sums.some((d) => /ลำดับที่ ๓/.test(d.title)), 'หมายเรียกพยานเพิ่มเติมเป็นลำดับที่ 3');
  // คดีมีเลขคดี: ใช้ลำดับมาตรฐานเดียวกัน (คำฟ้องก่อน ไม่สลับกลุ่มหลังยื่นฟ้องขึ้นก่อน)
  assert.equal(docs[0].id, 'complaint');
  const iW = docs.findIndex((d) => d.id === 'witness');
  const iX = docs.findIndex((d) => d.id === 'witnessExtra');
  const iS = docs.findIndex((d) => d.id.startsWith('witnessSummons-'));
  assert.ok(iW < iX && iX < iS, 'บัญชีพยาน → บัญชีเพิ่มเติม → หมายเรียกพยาน');
}

{ // ไม่มีเลขคดี: ลำดับเอกสารเดิม ; ออกได้ทุกฉบับ ไม่เตือนเรื่องเลขคดี
  const c = base('criminal');
  c.witnesses = [wit('นายพยาน หนึ่ง')];
  c.motions = [{ id: 'm1', kind: 'คำร้อง', title: 'ขอเลื่อนนัดสมมติ', text: 'โจทก์ขอเลื่อนนัด' }];
  assert.equal(isFiled(c), false);
  assert.equal(filedBadge(c), '');
  const docs = buildDocuments(c, data);
  assert.ok(!docs.some((d) => d.id === 'witnessExtra'));
  assert.equal(docs[0].id, 'complaint');
  assert.ok(docs.some((d) => d.id.startsWith('witnessSummons-')), 'ไม่มีเลขคดีก็ต้องออกหมายเรียกพยาน');
  assert.ok(docs.some((d) => d.id.startsWith('motion-')), 'ไม่มีเลขคดีก็ต้องออกคำร้อง');
  for (const [, tp] of tops(docs)) { assert.equal(tp.black, ''); assert.equal(tp.yearBlack, ''); assert.equal(tp.red, ''); assert.equal(tp.yearRed, ''); }
  // ธงเพิ่มเติมก่อนฟ้อง → ไม่เตือนเรื่องเลขคดีเลย และสร้างเอกสารได้ (เลขคดีเป็นแค่ช่องที่เติมลงหัวเอกสาร)
  c.witnesses.push(wit('นางสาวพยาน สอง', { extra: true }));
  const idx = { items: new Map(), laws: new Map() };
  assert.ok(!validateCase(c, idx).some((i) => /เลขคดี/.test(i.msg)), 'ต้องไม่มีข้อความเตือนเรื่องเลขคดี');
  assert.ok(buildDocuments(c, data).some((d) => d.id === 'witnessExtra'));
  // ปิดด้วยสวิตช์
  c.docs.witnessExtra = false;
  assert.ok(!buildDocuments(c, data).some((d) => d.id === 'witnessExtra'));
  // witnessList ลำดับต่อเนื่องแม้พยานเพิ่มเติมถูกเพิ่มก่อนพยานเดิมในอาร์เรย์
  c.witnesses = [wit('เพิ่มเติม ก', { extra: true }), wit('เดิม ข')];
  const wl = witnessList(c);
  assert.deepEqual(wl.map((r) => r.no), [1, 2, 3]);
  assert.deepEqual(wl.slice(1).map((r) => r.w.name), ['เดิม ข', 'เพิ่มเติม ก']);
}

{ // เลขคดีพิมพ์รวม "อ.123/2569" → แยกปี ต่อเลข ; มีเฉพาะเลขแดง = มีเลขคดี
  const c = base('criminal');
  c.caseNoBlack = 'อ.123/2569';
  assert.deepEqual(caseNoParts(c), { black: 'อ.123', yearBlack: '2569', red: '', yearRed: '' });
  c.caseNoRed = 'พ.5/2570'; // แต่ละเลขแยกปีของตัวเอง
  assert.deepEqual(caseNoParts(c), { black: 'อ.123', yearBlack: '2569', red: 'พ.5', yearRed: '2570' });
  c.caseYearRed = '๒๕๗๑'; // ช่องปีมาก่อนปีที่พิมพ์รวม (รับเลขไทยที่ผู้ใช้พิมพ์)
  assert.equal(caseNoParts(c).yearRed, '๒๕๗๑');
  const c2 = base('criminal'); c2.caseNoRed = 'ผ.9'; c2.caseYearRed = '2570';
  assert.equal(isFiled(c2), true);
  c2.options.thaiDigits = false;
  assert.equal(filedBadge(c2), 'ฟ้องแล้ว', 'ป้ายสั้น ไม่พ่วงเลขคดี');
  c2.options.thaiDigits = true;
  assert.equal(filedBadge(c2), 'ฟ้องแล้ว');
  assert.equal(caseLabel(c2), 'คดีหมายเลขแดงที่ ผ.9/2570');
  c2.caseNoBlack = 'อ.1'; c2.caseYearBlack = '2569';
  assert.equal(caseLabel(c2), 'คดีหมายเลขดำที่ อ.1/2569', 'ป้ายการ์ดใช้เลขดำ + ปีของเลขดำก่อน');
}

{ // ข้อมูลเก่ามีปีช่องเดียว (caseYear): ใช้เป็นปีของเลขที่มีอยู่ ทั้งตอนพิมพ์เอกสารและตอนโหลด (migrateCaseYears)
  const c = base('criminal');
  c.caseNoBlack = 'อ.123'; c.caseYear = '2569';
  assert.deepEqual(caseNoParts(c), { black: 'อ.123', yearBlack: '2569', red: '', yearRed: '' });
  assert.equal(caseLabel(c), 'คดีหมายเลขดำที่ อ.123/2569');
  const docs = buildDocuments(c, data);
  const tp = docs.find((d) => d.id === 'complaint').blocks.find((b) => b.t === 'top');
  assert.equal(tp.black, 'อ.๑๒๓'); assert.equal(tp.yearBlack, '๒๕๖๙'); assert.equal(tp.red, ''); assert.equal(tp.yearRed, '');
  c.caseNoRed = 'ผ.5';
  migrateCaseYears(c);
  assert.equal(c.caseYear, undefined, 'เลิกเขียน caseYear');
  assert.equal(c.caseYearBlack, '2569'); assert.equal(c.caseYearRed, '2569');
  // ชื่อเก่าบนรายการ (แถวจากฐานข้อมูล) ที่มีแต่ caseYear ก็ได้ป้ายถูก
  assert.equal(caseLabel({ caseNoBlack: 'อ.9', caseYear: '2568' }), 'คดีหมายเลขดำที่ อ.9/2568');
}

{ // ข้อมูลการ์ดรายการ
  const c = base('criminal');
  c.parties.push(person('plaintiff', 'อีกคน', 'หนึ่ง'), person('defendant', 'จำเลย', 'สอง'), person('defendant', 'จำเลย', 'สาม'));
  c.caseNoBlack = 'อ.1'; c.caseYearBlack = '2569'; c.caseNoRed = 'ผ.2'; c.caseYearRed = '2570';
  const i = caseListInfo(c);
  assert.deepEqual(i, { caseNoBlack: 'อ.1', caseYearBlack: '2569', caseNoRed: 'ผ.2', caseYearRed: '2570', filed: true, plName: 'นายสมมติ โจทก์ทดสอบ', plMore: 1, dfName: 'นายสมมุติ จำเลยทดสอบ', dfMore: 2 });
  // ยังไม่กรอกชื่อ (มีแต่คำนำหน้า “นาย”) → ไม่แสดงเป็นชื่อ
  const e = newCase('criminal');
  assert.equal(caseListInfo(e).plName, '');
  assert.equal(caseListInfo(e).dfName, '');
}

{ // เลย์เอาต์: บัญชีพยานเพิ่มเติมใช้ค่าของบัญชีพยานถ้ายังไม่ตั้งเฉพาะแบบ
  const L = { all: {}, forms: { witness: { 'court.before': 7 } } };
  assert.equal(resolveLayout(L, 'witnessExtra')['court.before'], 7);
  assert.equal(resolveLayout({ all: {}, forms: { witness: { 'court.before': 7 }, witnessExtra: { 'court.before': 2 } } }, 'witnessExtra')['court.before'], 2);
}

{ // ตำแหน่งหัวแบบ (ครุฑ ชื่อแบบ เลขคดี) ใช้ค่ากลางเดียวทุกแบบ — ค่าเฉพาะแบบไม่มีผล
  const L = { all: { 'emblem.y': 1, 'caseNo.y': 2 }, forms: { witness: { 'caseNo.y': 9, 'emblem.y': 9, 'title.dx': 9 }, complaint: { 'emblem.width': 40 } } };
  for (const id of ['witness', 'witnessExtra', 'complaint', 'motion-m1']) {
    const r = resolveLayout(L, id);
    assert.equal(r['caseNo.y'], 2, id); assert.equal(r['emblem.y'], 1, id); assert.equal(r['title.dx'], 0, id); assert.equal(r['emblem.width'], 27, id);
  }
}

{ // ขนาดตัวหนังสือ: ค่าเริ่มต้นใหม่ 18 / 22 / 16 — ค่าที่บันทึกเท่าของเดิมถือว่าใช้ค่าเริ่มต้น
  const d = resolveLayout(null, '');
  assert.equal(d['font.size'], 18);
  assert.equal(d['font.title'], 22);
  assert.equal(d['font.small'], 16);
  assert.equal(LAYOUT_DEFAULTS['font.size'], 18);
  const css = layoutCssVars(d);
  assert.match(css, /--fs:18pt/);
  assert.match(css, /--fs-title:22pt/);
  assert.match(css, /--fs-small:16pt/);
  assert.match(css, /--fs-form-title:20pt/);
  const L = { all: { 'font.size': 14, 'font.title': 18, 'font.small': 12 }, forms: { motion: { 'font.size': 15 } } };
  assert.equal(resolveLayout(L, 'complaint')['font.size'], 14);
  assert.equal(resolveLayout(L, 'complaint')['font.title'], 18);
  assert.equal(resolveLayout(L, 'motion')['font.size'], 15);
  assert.equal(resolveLayout(L, 'motion')['font.title'], 18);
  assert.match(layoutCssVars(resolveLayout(L, 'motion')), /--fs:15pt/);
  const migrated = resolveLayout({ all: { 'font.size': 16, 'font.title': 20, 'font.small': 14, 'page.left': 25 }, forms: {} }, 'complaint');
  assert.equal(migrated['font.size'], 18, 'ค่าเริ่มต้นเดิม 16 ตามค่าใหม่');
  assert.equal(migrated['font.title'], 22, 'ค่าเริ่มต้นเดิม 20 ตามค่าใหม่');
  assert.equal(migrated['font.small'], 16, 'ค่าเริ่มต้นเดิม 14 ตามค่าใหม่');
  assert.equal(migrated['page.left'], 25);
  const kept = resolveLayout({ fontRev: 2, all: { 'font.size': 16, 'font.title': 20, 'font.small': 14 }, forms: {} }, 'complaint');
  assert.equal(kept['font.size'], 16, 'fontRev 2 คงค่าที่ตั้งเอง');
  assert.equal(kept['font.title'], 20);
  assert.equal(kept['font.small'], 14);
}

{ // ไฟล์ Word ใช้ขนาดที่ตั้งไว้ (half-points = pt × 2)
  const docs = [{ id: 'motion', title: 'คำร้อง', blocks: [
    { t: 'center', text: 'หัวเรื่องทดสอบ', big: true },
    { t: 'p', runs: [{ text: 'เนื้อหาทดสอบ' }] },
    { t: 'p', small: true, runs: [{ text: 'ตัวเล็กทดสอบ' }] },
  ] }];
  const buf = await renderDocx(docs, 'ทดสอบขนาด', { all: { 'font.size': 14, 'font.title': 18, 'font.small': 12 }, forms: {} });
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  assert.ok(xml.includes('w:val="28"'), 'เนื้อหา 14 pt = 28 half-points');
  assert.ok(xml.includes('w:val="36"'), 'หัวเรื่อง 18 pt = 36 half-points');
  assert.ok(xml.includes('w:val="24"'), 'ตัวเล็ก 12 pt = 24 half-points');
}

{ // ชื่อแบบคง 20 pt แม้ขนาดอื่นจะเปลี่ยน · บล็อกระหว่างโจทก์/จำเลยเท่าเนื้อหา
  const docs = [{ id: 'motion', title: 'คำร้อง', blocks: [
    { t: 'top', formNo: '(๗)', kinds: { all: ['คำร้อง', 'คำแถลง', 'คำขอ'], on: 'คำร้อง' }, title: 'ขอแก้ไขบัญชีพยาน', black: '๑', yearBlack: '๒๕๖๙', showRed: true },
    { t: 'between', pl: [{ name: 'นายโจทก์ ทดสอบ', label: 'โจทก์' }], df: [{ name: 'นายจำเลย ทดสอบ', label: 'จำเลย' }] },
    { t: 'p', runs: [{ text: 'เนื้อหาทดสอบขนาด' }] },
    { t: 'center', big: true, text: 'หัวเรื่องในเนื้อหา' },
  ] }];
  const buf = await renderDocx(docs, 'ทดสอบระหว่าง', { all: { 'font.size': 14, 'font.title': 18, 'font.small': 12 }, forms: {} });
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  assert.ok(xml.includes('w:val="40"'), 'ชื่อแบบคง 20 pt = 40 half-points');
  assert.ok(xml.includes('w:val="36"'), 'หัวเรื่องในเนื้อหา 18 pt');
  assert.ok(xml.includes('w:val="28"'), 'เนื้อหา 14 pt');
  // บล็อกระหว่าง: ขนาดเท่าเนื้อหา (ตามที่ผู้ใช้กำหนด) — ชื่อยาวเกินบรรทัดย่อลง ยิ่งยาวยิ่งเล็ก ไม่ต่ำกว่า 60%
  const chunkOf = (x) => x.slice(x.indexOf('>ระหว่าง<'), x.indexOf('</w:tbl>', x.indexOf('>ระหว่าง<')));
  const betweenChunk = chunkOf(xml);
  assert.ok(betweenChunk.includes('w:sz w:val="28"'), 'ตัวอักษรในบล็อกระหว่างเท่าเนื้อหา 14 pt');
  assert.equal(betweenChunk.includes('w:sz w:val="32"'), false, 'บล็อกระหว่างไม่คง 16 pt แล้ว');
  const sizesFor = async (name) => {
    const d = [{ id: 'motion', title: 'คำร้อง', blocks: [{ t: 'between', pl: [{ name, label: 'โจทก์' }], df: [{ name: 'นายจำเลย ทดสอบ', label: 'จำเลย' }] }] }];
    const x = await (await JSZip.loadAsync(await renderDocx(d, 'ระหว่างยาว', { all: {}, forms: {} }))).file('word/document.xml').async('string');
    return [...chunkOf(x).matchAll(/w:sz w:val="(\d+)"/g)].map((m) => +m[1]);
  };
  const base = 'บริษัท ทดสอบการค้าและการลงทุนระหว่างประเทศ (ประเทศไทย) จำกัด (มหาชน) ';
  const s1 = await sizesFor('นายสั้น ทดสอบ'), s2 = await sizesFor(base + base), s3 = await sizesFor(base + base + base + base);
  assert.equal(Math.min(...s1), 36, 'ชื่อสั้น 18 pt');
  assert.ok(Math.min(...s2) < 36 && Math.min(...s3) <= Math.min(...s2), 'ชื่อยิ่งยาวยิ่งเล็ก');
  assert.ok(Math.min(...s3) >= Math.round(36 * 0.6), 'ไม่ย่อต่ำกว่า 60%');
  const formAt = xml.indexOf('คำร้อง');
  assert.ok(formAt > 0, 'มีคำร้อง');
  const formChunk = xml.slice(Math.max(0, formAt - 400), xml.indexOf('คดีหมายเลขแดง', formAt));
  assert.ok(formChunk.includes('w:sz w:val="40"'), 'เลขแบบและชื่อแบบเป็น 20 pt');
  assert.equal(formChunk.includes('w:sz w:val="36"'), false, 'ชื่อแบบไม่ตามขนาดหัวเรื่อง 18 pt');
}

{ // ค่าเริ่มต้นใหม่ใน Word: เนื้อหา 18 หัวเรื่อง 22 ชื่อแบบ 20 ระหว่าง 16
  const docs = [{ id: 'complaint', title: 'คำฟ้อง', blocks: [
    { t: 'top', formNo: '(๔)', title: 'คำฟ้อง', black: 'คม๙๐', yearBlack: '๒๕๖๙', showRed: true },
    { t: 'between', pl: [{ name: 'นายโจทก์ ทดสอบ', label: 'โจทก์' }], df: [{ name: 'นายจำเลย ทดสอบ', label: 'จำเลย' }] },
    { t: 'center', big: true, text: 'หัวเรื่องทดสอบ' },
    { t: 'p', runs: [{ text: 'เนื้อหาทดสอบ' }] },
    { t: 'p', small: true, runs: [{ text: 'ตัวเล็กทดสอบ' }] },
  ] }];
  const buf = await renderDocx(docs, 'ทดสอบค่าเริ่มต้น', { all: {}, forms: {} });
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  assert.ok(xml.includes('w:val="36"'), 'เนื้อหา 18 pt = 36 half-points');
  assert.ok(xml.includes('w:val="44"'), 'หัวเรื่อง 22 pt = 44 half-points');
  assert.ok(xml.includes('w:val="32"'), 'ตัวเล็กหรือระหว่าง 16 pt');
  const formAt = xml.indexOf('คำฟ้อง');
  const formChunk = xml.slice(Math.max(0, formAt - 400), xml.indexOf('คดีหมายเลขแดง', formAt));
  assert.ok(formChunk.includes('w:sz w:val="40"'), 'ชื่อแบบคำฟ้องคง 20 pt');
  const betweenChunk = xml.slice(xml.indexOf('>ระหว่าง<'), xml.indexOf('</w:tbl>', xml.indexOf('>ระหว่าง<')));
  assert.ok(betweenChunk.includes('w:sz w:val="36"'), 'บล็อกระหว่างเท่าเนื้อหา 18 pt (ตามที่ผู้ใช้กำหนด)');
  assert.equal(betweenChunk.includes('w:sz w:val="32"'), false, 'บล็อกระหว่างไม่คง 16 pt แล้ว');
}

{ // “สำหรับศาลใช้” ลอยบนสุดในกรอบ ไม่ดันหัวแบบ: ตารางหัวมีโครงสร้างเท่ากันกับแบบที่ไม่มี
  const mk = (courtUse) => [{ id: 'x', title: 'x', blocks: [{ t: 'top', formNo: '(๑๕)', title: 'บัญชีพยาน', black: 'คม๙๐', yearBlack: '๒๕๖๙', showRed: true, courtUse }] }];
  const read = async (d) => (await (await JSZip.loadAsync(await renderDocx(d, 'ท', { all: {}, forms: {} }))).file('word/document.xml').async('string'));
  const withUse = await read(mk(true)), without = await read(mk(false));
  assert.ok(withUse.includes('สำหรับศาลใช้') && withUse.includes('w:framePr'), 'สำหรับศาลใช้อยู่ในกรอบลอย');
  assert.ok(!without.includes('สำหรับศาลใช้'));
  const tbl = (x) => x.slice(x.indexOf('<w:tbl>'), x.lastIndexOf('</w:tbl>')).replace(/ id="\d+"|r:embed="[^"]*"/g, '');
  assert.equal(tbl(withUse), tbl(without), 'ตารางหัวแบบเหมือนกัน ไม่ว่ามีสำหรับศาลใช้หรือไม่');
}

{ // หัวแบบพิมพ์: คอลัมน์ซ้าย/ขวากว้างเท่ากัน แถวแดงว่างไม่มีจุดหรือทับ
  const docs = [{ id: 'complaint', title: 'คำฟ้อง', blocks: [
    { t: 'top', formNo: '(๔)', title: 'คำฟ้อง', black: 'คม๙๐', yearBlack: '๒๕๖๙', showRed: true },
  ] }];
  const buf = await renderDocx(docs, 'ทดสอบหัว', { all: {}, forms: {} });
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  const ws = [...xml.matchAll(/w:tcW w:type="pct" w:w="(\d+)"/g)].map((m) => +m[1]);
  const firstThree = ws.slice(0, 3);
  assert.equal(firstThree.length, 3, 'ตารางหัวมี 3 คอลัมน์');
  assert.equal(firstThree[0] + firstThree[1] + firstThree[2], 5000, 'ความกว้างรวม 100% (docx pct = /50)');
  // ตำแหน่งครุฑ (มม. จากขอบกระดาษ) = ขอบซ้าย 25 + คอลัมน์ซ้าย + ระยะลอยในคอลัมน์กลาง + ครึ่งความกว้างตรา → ต้องอยู่กลาง A4 (105)
  const emX = 25 + 167 * firstThree[0] / 5000 + (+/<wp:positionH[^>]*><wp:posOffset>(-?\d+)/.exec(xml)[1]) / 36000 + 27 / 2;
  assert.ok(Math.abs(emX - 105) < 0.2, `ครุฑอยู่กึ่งกลางหน้า (${emX})`);
  assert.ok(xml.includes('<w:cs/>'), 'ระบุเป็นอักษรไทย ให้ Word ตัดบรรทัดระหว่างคำเหมือน PDF');
  const redAt = xml.indexOf('คดีหมายเลขแดง');
  assert.ok(redAt > 0, 'มีคดีหมายเลขแดง');
  assert.ok(xml.includes('คดีหมายเลขแดงที่'), 'ป้ายแดงในหัวแบบเป็นคดีหมายเลขแดงที่ ให้คู่กับคดีหมายเลขดำที่');
  const redChunk = xml.slice(redAt, xml.indexOf('</w:tbl>', redAt));
  const redText = [...redChunk.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
  assert.equal(redText.includes('/๒๕๖๙'), false, 'แถวแดงที่ยังไม่มีเลขแดงต้องไม่ดึงปีจากเลขดำ');
  assert.equal(redText.includes('/'), false, 'แถวแดงว่างไม่มีเครื่องหมายทับ');
  assert.equal(/[.]{2,}/.test(redText), false, 'แถวแดงว่างไม่มีจุดไข่ปลา');
  assert.ok(xml.includes('○  (๔)') || xml.includes('(๔)'), 'มีเลขแบบ');
}

{ // เลขแบบ + แถวประเภท + ชื่อเรื่องคำร้อง กึ่งกลางคอลัมน์ซ้าย — คำฟ้องไม่มีแถวประเภทให้ชิดซ้าย; แถวแดงว่างไม่ใส่ปี
  const motionDocs = [{ id: 'motion', title: 'คำร้อง', blocks: [
    { t: 'top', formNo: '(๗)', kinds: { all: ['คำร้อง', 'คำแถลง', 'คำขอ'], on: 'คำร้อง' }, title: 'ขอปล่อยชั่วคราว', black: 'คม๙๐', yearBlack: '๒๕๖๙', red: '', yearRed: '', showRed: true },
  ] }];
  const complaintDocs = [{ id: 'complaint', title: 'คำฟ้อง', blocks: [
    { t: 'top', formNo: '(๔)', title: 'คำฟ้อง', black: 'คม๙๐', yearBlack: '๒๕๖๙', red: '', yearRed: '', showRed: true },
  ] }];
  const mHtml = docsHtml(motionDocs, { all: {}, forms: {} });
  const cHtml = docsHtml(complaintDocs, { all: {}, forms: {} });
  assert.match(mHtml, /class="top-sub"[^>]*>ขอปล่อยชั่วคราว/, 'พรีวิวมีชื่อเรื่องคำร้องใน top-sub');
  assert.match(mHtml, /top kinds/, 'คำร้องมีคลาส kinds');
  assert.equal(/คดีหมายเลขแดง[\s\S]*?\/๒๕๖๙/.test(mHtml), false, 'พรีวิวแถวแดงว่างไม่แสดงปีจากเลขดำ');
  const redHtml = mHtml.slice(mHtml.indexOf('คดีหมายเลขแดง'), mHtml.indexOf('</div>', mHtml.indexOf('คดีหมายเลขแดง')));
  assert.equal(redHtml.includes('class="dots"'), false, 'พรีวิวแถวแดงว่างไม่มีจุดไข่ปลา');
  assert.equal(/top-case-yr">\s*\//.test(redHtml), false, 'พรีวิวแถวแดงว่างไม่มีเครื่องหมายทับ');
  assert.match(redHtml, /top-case-yr"><\/span>/, 'พรีวิวช่องปีแดงว่างเปล่า');
  assert.match(mHtml, /คดีหมายเลขแดง/, 'พรีวิวยังมีป้ายคดีหมายเลขแดง');
  assert.match(cHtml, /class="top-sub"[^>]*>คำฟ้อง/, 'คำฟ้องยังห่อด้วย top-sub แต่ไม่มี kinds จึงชิดซ้าย');
  assert.equal(/class="top kinds"/.test(cHtml), false, 'คำฟ้องไม่มีแถวประเภทเอกสาร');

  const mBuf = await renderDocx(motionDocs, 'ชื่อเรื่องกึ่งกลาง', { all: {}, forms: {} });
  const cBuf = await renderDocx(complaintDocs, 'คำฟ้องชิดซ้าย', { all: {}, forms: {} });
  const xmlM = await (await JSZip.loadAsync(mBuf)).file('word/document.xml').async('string');
  const xmlC = await (await JSZip.loadAsync(cBuf)).file('word/document.xml').async('string');
  const jcAround = (xml, needle) => {
    const i = xml.indexOf(needle);
    assert.ok(i > 0, 'ต้องมีข้อความ ' + needle);
    return xml.slice(Math.max(0, i - 400), i + needle.length);
  };
  assert.match(jcAround(xmlM, 'ขอปล่อยชั่วคราว'), /w:jc w:val="center"/, 'Word: ชื่อเรื่องคำร้องกึ่งกลาง');
  assert.match(jcAround(xmlM, 'คำร้อง'), /w:jc w:val="center"/, 'Word: แถวคำร้อง/คำแถลง/คำขอกึ่งกลาง');
  assert.match(jcAround(xmlM, '○'), /w:jc w:val="left"/, 'Word: เลขแบบคำร้องชิดซ้าย');
  assert.match(jcAround(xmlC, 'คำฟ้อง'), /w:jc w:val="left"/, 'Word: ชื่อแบบคำฟ้องชิดซ้าย');
  assert.match(jcAround(xmlC, '○'), /w:jc w:val="left"/, 'Word: เลขแบบคำฟ้องชิดซ้าย');
  const redAt = xmlM.indexOf('คดีหมายเลขแดง');
  const redChunk = xmlM.slice(redAt, xmlM.indexOf('</w:tbl>', redAt));
  const redText = [...redChunk.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
  assert.equal(redText.includes('/๒๕๖๙'), false, 'Word แถวแดงว่างไม่ดึงปีจากเลขดำ');
  assert.equal(redText.includes('/'), false, 'Word แถวแดงว่างไม่มีทับหรือจุด');
  assert.equal(/[.]{2,}/.test(redText), false, 'Word แถวแดงว่างไม่มีจุดไข่ปลา');
  // มีเลขแดงและปีแดงของตัวเอง → แสดงปีแดง
  const withRed = [{ id: 'motion', title: 'คำร้อง', blocks: [
    { t: 'top', formNo: '(๗)', kinds: { all: ['คำร้อง', 'คำแถลง', 'คำขอ'], on: 'คำร้อง' }, title: 'ขอปล่อยชั่วคราว', black: 'คม๙๐', yearBlack: '๒๕๖๙', red: 'คม๑๒', yearRed: '๒๕๗๐', showRed: true },
  ] }];
  const htmlR = docsHtml(withRed, { all: {}, forms: {} });
  assert.match(htmlR, /คดีหมายเลขแดง[\s\S]*?คม๑๒[\s\S]*?\/๒๕๗๐/, 'มีเลขแดงแล้วแสดงปีแดงของตัวเอง');
  const xmlR = await (await JSZip.loadAsync(await renderDocx(withRed, 'มีเลขแดง', { all: {}, forms: {} }))).file('word/document.xml').async('string');
  const redFilled = xmlR.slice(xmlR.indexOf('คดีหมายเลขแดง'), xmlR.indexOf('</w:tbl>', xmlR.indexOf('คดีหมายเลขแดง')));
  assert.ok(redFilled.includes('/๒๕๗๐'), 'Word แถวแดงที่มีเลขแสดงปีแดง');
  assert.equal(redFilled.includes('/๒๕๖๙'), false, 'Word แถวแดงไม่ใช้ปีดำเมื่อมีปีแดง');
}

{ // ครุฑและเลขคดีตรึงบนสุดเหมือนกัน ทั้งคำฟ้องสั้นและคำร้องหลายบรรทัด
  const mk = (id, title, formNo, titleText) => ({ id, title, blocks: [
    { t: 'top', formNo, kinds: id === 'motion' ? { all: ['คำร้อง', 'คำแถลง', 'คำขอ'], on: 'คำร้อง' } : undefined, title: titleText, black: 'คม๙๐', yearBlack: '๒๕๖๙', showRed: true },
  ] });
  const short = await renderDocx([mk('complaint', 'คำฟ้อง', '(๔)', 'คำฟ้อง')], 'สั้น', { all: {}, forms: {} });
  const long = await renderDocx([mk('motion', 'คำร้อง', '(๗)', 'ขอให้ถอดออกหมายเรียกพยาน และมีคำสั่งคุ้มครองพยานหลักฐานไว้ก่อน')], 'ยาว', { all: {}, forms: {} });
  const xmlS = await (await JSZip.loadAsync(short)).file('word/document.xml').async('string');
  const xmlL = await (await JSZip.loadAsync(long)).file('word/document.xml').async('string');
  const valigns = (xml) => {
    const tbl = xml.slice(xml.indexOf('<w:tbl>'), xml.indexOf('</w:tbl>') + 8);
    return [...tbl.matchAll(/w:vAlign w:val="(\w+)"/g)].map((m) => m[1]);
  };
  const vs = valigns(xmlS), vl = valigns(xmlL);
  assert.ok(vs.length >= 3 && vl.length >= 3, 'หัวมีแนวตั้งของเซลล์ ' + vs + ' / ' + vl);
  assert.equal(vs[0], 'top');
  assert.equal(vs[1], 'top');
  assert.equal(vs[2], 'top');
  assert.deepEqual(vs.slice(0, 3), vl.slice(0, 3), 'แนวตั้งของครุฑและเลขคดีเหมือนกันทั้งแบบสั้นและยาว');
  assert.ok(xmlS.includes('/๒๕๖๙') && xmlL.includes('/๒๕๖๙'));
}

{ // ออกไฟล์ Word ได้ (ทุกบล็อกที่ใช้ รวมตารางบัญชีพยานเพิ่มเติม)
  const c = base('criminal');
  c.caseNoBlack = 'อ.123'; c.caseYearBlack = '2569';
  c.witnesses = [wit('นายพยาน หนึ่ง'), wit('นางสาวพยาน สอง', { extra: true })];
  const docs = buildDocuments(c, data);
  const buf = await renderDocx(docs, 'ทดสอบ');
  assert.ok(buf.length > 5000);
  const wx = docs.find((d) => d.id === 'witnessExtra');
  assert.equal(wx.blocks.find((b) => b.t === 'top').black, 'อ.๑๒๓');
  assert.equal(wx.blocks.find((b) => b.t === 'table').rows[0][0], '๓');
}
console.log('followup OK');

// ผู้ยื่นเป็นโจทก์ร่วม/จำเลยร่วม: คำขึ้นต้น “ข้าพเจ้า … โจทก์ร่วม” แต่ลงชื่อ ผู้ร้อง/ผู้แถลง/ผู้ขอ ตามประเภทเอกสาร
{
  const c = base('criminal');
  for (const role of ['โจทก์ร่วม', 'จำเลยร่วม']) for (const [kind, sig] of [['คำร้อง', 'ผู้ร้อง'], ['คำแถลง', 'ผู้แถลง'], ['คำขอ', 'ผู้ขอ']]) {
    c.motions = [{ id: 'mc', kind, title: 'ทดสอบ', text: 'ข้อความ', filerRole: role, filerFirst: 'สมชาย', filerLast: 'ใจดี' }];
    const d = buildDocuments(c, data).find((x) => x.id === 'motion-mc');
    assert.match(JSON.stringify(d.blocks), new RegExp(`ข้าพเจ้า[\\s\\S]*${role}`), `${role}: คำขึ้นต้นมีสถานะ`);
    assert.equal(d.blocks.find((b) => b.t === 'sig').lines[0].label, sig, `${role}/${kind}: ลงชื่อเป็น ${sig}`);
  }
}
