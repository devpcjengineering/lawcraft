// ทดสอบลำดับเอกสาร + การแบ่งชั้น (ก่อนฟ้อง/ไต่สวนมูลฟ้อง · พิจารณา) + กติกาขีดเส้นใต้เลขข้อ (ข้อมูลสมมติทั้งหมด)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import { newCase, newParty, newWitness, uid } from '../shared/model.js';
import { buildDocuments, DOC_STAGE, DOC_ORDER, docStage, docKey, DOC_TYPES, docOrderKeys, customDocOrder, docDate, mergeDocItemOrder, movedDocItemOrder, movedKindItemOrder, motionClosingText } from '../shared/docs.js';
import { renderDocx } from '../server/render-docx.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = { laws: [], items: [], formText: {} };
const src = fs.readFileSync(path.join(root, 'public', 'js', 'render-html.js'), 'utf8').split("'/shared/").join(`'${pathToFileURL(path.join(root, 'shared')).href}/`);
const { docsHtml } = await import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64'));

const person = (role, first, last) => Object.assign(newParty(role), { first, last, idCard: '1101700230673' });
function base(type = 'criminal') {
  const c = newCase(type);
  c.court = type === 'civil' ? 'ศาลแพ่ง' : 'ศาลจังหวัดเชียงราย';
  c.parties = [person('plaintiff', 'สมมติ', 'โจทก์ทดสอบ'), person('defendant', 'สมมุติ', 'จำเลยทดสอบ')];
  c.parties[1].address.province = 'เชียงราย';
  c.facts = [{ id: uid(), text: 'ข้อเท็จจริงสมมติข้อแรก' }, { id: uid(), text: 'ข้อเท็จจริงสมมติข้อสอง' }, { id: uid(), text: 'ข้อเท็จจริงสมมติข้อสาม' }];
  c.witnesses = [
    { ...newWitness('person', false), name: 'นายพยาน หนึ่ง' },
    { ...newWitness('person', true), name: 'นางสาวพยาน สอง' },
  ];
  c.motions = [{ id: 'm1', kind: 'คำร้อง', title: 'ขอเลื่อนนัดสมมติ', text: 'ขอเลื่อนนัดเพราะเหตุสมมติ\n\nเหตุผลข้อสองสมมติ' }, { id: 'm2', kind: 'คำแถลง', title: 'แถลงสมมติ', text: 'ขอแถลง' }];
  c.service = { ...c.service, mode: 'post' };
  c.docs = { ...c.docs, attorney: true, proxy: true };
  c.counsel = { ...c.counsel, enabled: true, first: 'ทนาย', last: 'สมมติ' };
  c.hearing = { date: '2026-12-01', time: '09.00' };
  return c;
}
const ids = (docs) => docs.map((d) => d.id);
const stripSuffix = (list) => list.map(docKey);

// ---------- โครงสร้างคงที่ ----------
assert.equal(DOC_ORDER.length, new Set(DOC_ORDER).size);
for (const k of DOC_ORDER) assert.ok(DOC_STAGE[k] === 'pre' || DOC_STAGE[k] === 'trial', `${k}: ต้องมีชั้น`);
for (const { key } of DOC_TYPES) assert.ok(DOC_STAGE[key], `${key}: ชนิดเอกสารต้องมีชั้น`);
assert.equal(docStage('complaint'), 'pre');
assert.equal(docStage('summons-abc'), 'pre', 'หมายนัดไต่สวนแยกต่อจำเลย = ก่อนฟ้อง');
assert.equal(docStage('motion-m1'), 'trial');
assert.equal(docStage('witnessSummons-p-1'), 'trial');
assert.equal(docStage({ id: 'witnessExtra' }), 'trial');
assert.equal(docStage({ id: 'witnessExtra-2' }), 'trial');
assert.equal(docStage('witnessRequest'), 'trial');
assert.equal(docKey('motion-xyz'), 'motions');
assert.equal(docKey('witnessSummons-i-9'), 'witnessSummons');

// ลำดับมาตรฐาน: คำฟ้อง → คำขอท้ายคำฟ้อง → บัญชีพยาน → หมายนัดไต่สวนมูลฟ้อง → คำร้องส่งหมาย → คำร้องขอหมายเรียกพยาน → หมายเรียกพยาน → คำร้อง/คำแถลง/คำขอ
const STANDARD = ['complaint', 'prayer', 'witness', 'witnessExtra', 'summons', 'service', 'attorney', 'proxy', 'witnessRequest', 'witnessSummons', 'motions'];
function assertStandard(keys, label) {
  const pos = (k) => keys.indexOf(k);
  STANDARD.forEach((k, i) => { assert.ok(pos(k) >= 0, `${label} ขาด ${k}`); if (i) assert.ok(pos(STANDARD[i - 1]) < pos(k), `${label}: ${STANDARD[i - 1]} ต้องมาก่อน ${k}`); });
}

// ---------- ยังไม่ฟ้อง: ลำดับมาตรฐาน ----------
{
  const c = base('criminal');
  c.service.mode = 'post';
  const docs = buildDocuments(c, data);
  const keys = stripSuffix(ids(docs));
  console.log('unfiled', ids(docs).join(', '));
  assertStandard(keys, 'ยังไม่ฟ้อง');
  assert.deepEqual(ids(docs).filter((x) => x.startsWith('motion-')), ['motion-m1', 'motion-m2'], 'ภายในชนิดเดียวกันคงลำดับเดิม');
  assert.deepEqual(docOrderKeys(c), [...DOC_ORDER]);
}

// ---------- ฟ้องแล้ว (มีเลขคดี): ใช้ลำดับมาตรฐานเดียวกัน ไม่สลับชั้นพิจารณามาก่อน ----------
{
  const c = base('criminal');
  c.caseNoBlack = 'อ.123'; c.caseYearBlack = '2569';
  const docs = buildDocuments(c, data);
  const keys = stripSuffix(ids(docs));
  console.log('filed', ids(docs).join(', '));
  assertStandard(keys, 'ฟ้องแล้ว');
  assert.deepEqual(keys.slice(0, 2), ['complaint', 'prayer']);
  assert.deepEqual(docOrderKeys(c), [...DOC_ORDER], 'ฟ้องแล้ว: ค่าปกติเป็นลำดับมาตรฐานเดียวกัน');
  assert.deepEqual(ids(docs).filter((x) => x.startsWith('motion-')), ['motion-m1', 'motion-m2']);
}

// ---------- ผู้ใช้จัดลำดับเองเป็นชุดเอกสาร (c.docOrder) ----------
{
  const c = base('criminal');
  c.caseNoBlack = 'อ.123'; c.caseYearBlack = '2569';
  assert.deepEqual(docOrderKeys(c).slice(0, 4), ['complaint', 'prayer', 'attachment', 'witness'], 'ฟ้องแล้ว: ค่าปกติลำดับมาตรฐาน');
  assert.equal(customDocOrder(c), null);
  c.docOrder = ['witness', 'complaint', 'motions', 'ไม่รู้จัก', 'witness'];   // คีย์แปลก/ซ้ำถูกตัด ; ที่เหลือต่อท้ายตาม DOC_ORDER
  const full = customDocOrder(c);
  assert.deepEqual(full.slice(0, 3), ['witness', 'complaint', 'motions']);
  assert.equal(full.length, DOC_ORDER.length);
  assert.deepEqual(docOrderKeys(c), full);
  const keys = stripSuffix(ids(buildDocuments(c, data)));
  assert.deepEqual(keys.slice(0, 4), ['witness', 'complaint', 'motions', 'motions'], 'เอกสารเรียงตามที่จัด แม้ฟ้องแล้ว: ' + keys.join(','));
  assert.ok(keys.indexOf('prayer') > keys.lastIndexOf('motions'), 'ชนิดที่ไม่ได้จัดต่อท้ายตามลำดับมาตรฐาน');
  assert.deepEqual(ids(buildDocuments(c, data)).filter((x) => x.startsWith('motion-')), ['motion-m1', 'motion-m2'], 'ภายในชนิดเดียวกันคงลำดับเดิม');
  c.docOrder = [];
  assert.deepEqual(stripSuffix(ids(buildDocuments(c, data))).slice(0, 3), ['complaint', 'prayer', 'witness'], 'ล้างแล้วกลับเป็นลำดับมาตรฐาน');
  assert.deepEqual(newCase('criminal').docOrder, []);
}

// ---------- วันที่คำร้อง/คำแถลง/คำขอ แยกฉบับได้ — ไม่มี date ของฉบับ = ใช้วันที่ของคดี ----------
{
  const c = base('criminal');
  c.date = { d: '15', m: '6', y: '2569' };
  assert.deepEqual(docDate(c, undefined), c.date);
  assert.deepEqual(docDate(c, {}), c.date);
  assert.deepEqual(docDate(c, { d: '2', m: '', y: '2570' }), { d: '2', m: '6', y: '2570' }, 'ส่วนที่กรอกใช้ค่าที่กรอก ส่วนที่ว่างใช้วันที่ของคดี');
  assert.deepEqual(docDate(c, { d: '1', m: '1', y: '2570' }), { d: '1', m: '1', y: '2570' });
  assert.deepEqual(docDate(c, { d: '', m: '12', y: '2569' }), { d: '', m: '12', y: '2569' }, 'วันว่าง = เว้นให้เขียนเอง ไม่ใช้วันของคดี');
  c.motions[0].date = { d: '3', m: '7', y: '2569' };
  const docs = buildDocuments(c, data);
  const courtOf = (id) => docs.find((d) => d.id === id).blocks.find((b) => b.t === 'court');
  assert.deepEqual({ day: courtOf('motion-m1').day, month: courtOf('motion-m1').month, year: courtOf('motion-m1').year }, { day: '๓', month: 'กรกฎาคม', year: '๒๕๖๙' });
  assert.deepEqual({ day: courtOf('motion-m2').day, month: courtOf('motion-m2').month, year: courtOf('motion-m2').year }, { day: '๑๕', month: 'มิถุนายน', year: '๒๕๖๙' }, 'ฉบับที่ไม่ได้ระบุวันที่ใช้วันที่ของคดี');
  assert.equal(courtOf('complaint').day, '๑๕');
  // วันที่ยื่นเอกสาร / วันที่ยื่นฟ้อง / วันที่คำร้อง แยกกัน — คำร้องที่ลงวันที่เองไม่เปลี่ยนตาม
  c.fileDate = { d: '20', m: '6', y: '2569' }; c.motionDate = { d: '25', m: '6', y: '2569' };
  const days = Object.fromEntries(buildDocuments(c, data).map((d) => [d.id, d.blocks.find((b) => b.t === 'court')?.day]));
  assert.deepEqual([days.complaint, days.service, days.witness, days['motion-m1'], days['motion-m2']], ['๒๐', '๒๐', '๑๕', '๓', '๒๕']);
  c.motions[1].date = { d: '28', m: '6', y: '2569' };
  assert.equal(buildDocuments(c, data).find((d) => d.id === 'motion-m2').blocks.find((b) => b.t === 'court').day, '๒๘', 'แต่ละคำร้องมีวันที่ของตัวเอง');
  delete c.motions[1].date;
  c.motionDate = { d: '', m: '6', y: '2569' };
  assert.equal(buildDocuments(c, data).find((d) => d.id === 'motion-m2').blocks.find((b) => b.t === 'court').day || '', '', 'ลบเฉพาะวัน = เว้นจุดให้เขียนเอง');
}

// ---------- ป้าย “ข้อ N.”: ตัวหนา ไม่ขีดเส้นใต้ทุกข้อ (ทั้งคำฟ้อง/คำร้อง — หน้าเอกสาร + HTML + Word) ----------
{
  const c = base('criminal');
  const docs = buildDocuments(c, data);
  const labelRuns = (d) => d.blocks.filter((b) => b.t === 'p').flatMap((b) => b.runs).filter((r) => /^ข้อ [๐-๙]+\.$/.test(r.text));
  const ruleOk = (rs) => rs.every((r) => r.b && !r.u);
  const complaint = docs.find((d) => d.id === 'complaint');
  const lr = labelRuns(complaint);
  assert.ok(lr.length >= 3, 'คำฟ้องมีอย่างน้อย 3 ข้อ (ข้อท้ายฟ้องอัตโนมัติอาจต่อท้าย)');
  assert.ok(ruleOk(lr), 'คำฟ้อง: ป้ายเลขข้อหนาและไม่ขีดเส้นใต้ทุกข้อ');
  assert.deepEqual(lr.slice(0, 3).map((r) => r.text), ['ข้อ ๑.', 'ข้อ ๒.', 'ข้อ ๓.'], 'เลขไทย');
  // เนื้อความต้องไม่ขีดเส้นใต้
  const bodyRuns = complaint.blocks.filter((b) => b.t === 'p').flatMap((b) => b.runs).filter((r) => /ข้อเท็จจริงสมมติ/.test(r.text));
  assert.ok(bodyRuns.length >= 3 && bodyRuns.every((r) => !r.u), 'เนื้อความไม่ขีดเส้นใต้');
  const motion = docs.find((d) => d.id === 'motion-m1');
  const mr = labelRuns(motion);
  assert.equal(mr.length, 2, 'คำร้อง 2 ข้อ');
  assert.ok(ruleOk(mr), 'คำร้อง: ป้ายเลขข้อไม่ขีดเส้นใต้');
  const wreq = docs.find((d) => d.id === 'witnessRequest');
  assert.ok(wreq && labelRuns(wreq).length >= 1 && ruleOk(labelRuns(wreq)), 'คำร้องขอหมายเรียกพยานใช้กติกาเดียวกัน');

  // HTML: ป้ายเลขข้อมี class b แต่ไม่มี u ; เนื้อความไม่มี u
  const html = docsHtml(docs, {});
  assert.ok(/<span class="r b">ข้อ ๑\.<\/span>/.test(html) && /<span class="r b">ข้อ ๓\.<\/span>/.test(html), 'HTML: ป้ายเลขข้อหนา ไม่ขีดเส้นใต้');
  assert.ok(!/class="r[^"]*\bu\b[^"]*">ข้อ [๐-๙]+\./.test(html), 'HTML: ไม่มีป้ายเลขข้อที่มี class u');
  assert.ok(!/class="r[^"]*\bu\b[^"]*">ข้อเท็จจริง/.test(html), 'HTML: เนื้อความไม่ขีดเส้นใต้');

  // Word: run ของ “ข้อ N.” ทุกอันไม่มี <w:u>
  const zip = await JSZip.loadAsync(await renderDocx(docs, 'ทดสอบ'));
  const xml = await zip.file('word/document.xml').async('string');
  const runs = xml.match(/<w:r>.*?<\/w:r>/gs) || [];
  const wl = runs.filter((r) => /<w:t[^>]*>ข้อ [๐-๙]+\.<\/w:t>/.test(r));
  assert.ok(wl.length >= 6, 'Word: พบป้ายเลขข้อ');
  assert.ok(wl.every((r) => !/<w:u /.test(r) && /<w:b\b/.test(r)), 'Word: ป้ายเลขข้อหนา ไม่มีเส้นใต้');
  const body = runs.filter((r) => /<w:t[^>]*>[^<]*ข้อเท็จจริงสมมติ[^<]*<\/w:t>/.test(r));
  assert.ok(body.length >= 3 && body.every((r) => !/<w:u /.test(r)), 'Word: เนื้อความไม่ขีดเส้นใต้');
}

// ---------- หมายเรียกเอกสาร/วัตถุ: หัวเรื่อง “รายละเอียดที่ต้องจัดส่ง…” ไม่ขีดเส้นใต้ ----------
for (const type of ['criminal', 'civil']) {
  const c = base(type);
  c.witnesses = [{ ...newWitness('document', false), name: 'สัญญาสมมติ', holder: 'บริษัท สมมติ จำกัด' }];
  const sum = buildDocuments(c, data).find((d) => d.id.startsWith('witnessSummons-'));
  assert.ok(sum, `${type}: ต้องมีหมายเรียกเอกสาร`);
  const head = sum.blocks.find((b) => b.t === 'center' && /^รายละเอียดที่ต้องจัดส่ง/.test(b.text));
  assert.ok(head && !head.u && head.b, `${type}: หัวเรื่องรายละเอียดต้องหนาและไม่ขีดเส้นใต้`);
  const html = docsHtml([sum], {});
  assert.ok(!/class="p center b u">รายละเอียดที่ต้องจัดส่ง/.test(html), `${type}: HTML ไม่ขีดเส้นใต้`);
  // หัวเรื่องอื่น (คำเตือน) ยังขีดเส้นใต้ตามเดิม
  assert.ok(sum.blocks.some((b) => b.t === 'center' && b.text === 'คำเตือน' && b.u), `${type}: “คำเตือน” ยังขีดเส้นใต้`);
}

function paraTexts(d) {
  return (d.blocks || []).filter((b) => b.t === 'p').map((b) => (b.runs || []).map((r) => r.text || '').join(''));
}

// ---------- บรรทัดปิดท้ายคำร้อง: แก้ได้หรือปิดได้ ----------
{
  const c = base();
  const def = buildDocuments(c, data).find((d) => d.id === 'motion-m1');
  assert.ok(paraTexts(def).includes('ขอศาลได้โปรดอนุญาต'), 'ค่าเริ่มต้นมีบรรทัดปิดท้ายมาตรฐาน');
  assert.ok(paraTexts(def).includes('ควรมิควรแล้วแต่จะโปรด'), 'ยังมีควรมิควรแล้วแต่จะโปรด');

  c.motions[0].closingOff = true;
  const off = buildDocuments(c, data).find((d) => d.id === 'motion-m1');
  const texts = paraTexts(off);
  assert.ok(!texts.includes('ขอศาลได้โปรดอนุญาต'), 'ปิดแล้วต้องไม่มีบรรทัดปิดท้าย');
  assert.ok(!off.blocks.some((b) => b.t === 'p' && !(b.runs || []).some((r) => (r.text || '').trim()) && (b.runs || []).length === 0), 'ปิดแล้วไม่มีย่อหน้าว่างค้าง');
  assert.ok(texts.includes('ควรมิควรแล้วแต่จะโปรด'));

  c.motions[0].closingOff = false;
  c.motions[0].closingText = 'ขอศาลได้โปรดมีคำสั่งตามคำร้อง';
  const custom = buildDocuments(c, data).find((d) => d.id === 'motion-m1');
  const ct = paraTexts(custom);
  assert.ok(ct.includes('ขอศาลได้โปรดมีคำสั่งตามคำร้อง'));
  assert.ok(!ct.includes('ขอศาลได้โปรดอนุญาต'));
  assert.equal(motionClosingText({ closingText: '  ' }, 'ขอศาลได้โปรดอนุญาต'), 'ขอศาลได้โปรดอนุญาต');
  assert.equal(motionClosingText({ closingOff: true, closingText: 'x' }, 'ขอศาลได้โปรดอนุญาต'), '');
}

// ---------- ลำดับทีละฉบับในชุด ----------
{
  const c = base();
  const std = buildDocuments(c, data);
  const mid = std.find((d) => d.id === 'motion-m1');
  const ansI = std.findIndex((d) => d.id === 'motion-m2'); // may not be answer
  assert.ok(mid);
  // ย้ายคำร้องฉบับแรกขึ้นไปไว้ต้นชุด
  c.docItemOrder = [mid.id, ...std.map((d) => d.id).filter((id) => id !== mid.id)];
  const moved = buildDocuments(c, data);
  assert.equal(moved[0].id, 'motion-m1');
  assert.deepEqual(moved.slice(1).map((d) => d.id), std.map((d) => d.id).filter((id) => id !== 'motion-m1'));

  // เลขในชุดตามลำดับใหม่
  assert.equal(moved.map((d) => d.id).indexOf('motion-m2') > 0, true);

  // id เก่าที่ไม่มีแล้วถูกตัด
  c.docItemOrder = ['gone', 'motion-m1', 'complaint'];
  const cleaned = buildDocuments(c, data);
  assert.equal(cleaned[0].id, 'motion-m1');
  assert.ok(cleaned.some((d) => d.id === 'complaint'));
  assert.ok(!cleaned.some((d) => d.id === 'gone'));

  // ฉบับใหม่ชนิดเดียวกันแทรกหลังพี่น้อง ไม่ไปท้ายชุด
  c.docItemOrder = ['motion-m1', 'complaint', 'prayer'];
  c.motions.push({ id: 'm3', kind: 'คำร้อง', title: 'ฉบับใหม่', text: 'ข้อความใหม่' });
  const withNew = buildDocuments(c, data);
  const i1 = withNew.findIndex((d) => d.id === 'motion-m1');
  const i2 = withNew.findIndex((d) => d.id === 'motion-m2');
  const i3 = withNew.findIndex((d) => d.id === 'motion-m3');
  assert.equal(i3, i2 + 1, 'ฉบับใหม่ต้องต่อท้ายคำร้องกลุ่มเดียวกัน');
  assert.equal(i2, i1 + 1);
  assert.ok(withNew.findIndex((d) => d.id === 'complaint') > i3);

  // สลับขึ้นลง
  const afterSwap = movedDocItemOrder(withNew, 'motion-m3', -1);
  assert.deepEqual(afterSwap.slice(i2, i2 + 2), ['motion-m3', 'motion-m2']);
  assert.equal(movedDocItemOrder(withNew, withNew[0].id, -1), null);
  assert.equal(movedDocItemOrder(withNew, withNew.at(-1).id, 1), null);

  // เลื่อนทั้งชนิดคำร้อง
  assert.equal(movedKindItemOrder(withNew, 'motions', -1), null, 'คำร้องอยู่ต้นชุดแล้วเลื่อนขึ้นไม่ได้');
  const kindIds = movedKindItemOrder(withNew, 'motions', 1);
  assert.ok(kindIds);
  assert.ok(kindIds.indexOf('complaint') < kindIds.indexOf('motion-m1'), 'เลื่อนทั้งชนิดคำร้องลงได้');
  assert.ok(kindIds.indexOf('motion-m3') === kindIds.indexOf('motion-m1') + 2);
}

// mergeDocItemOrder โดยไม่ผ่าน buildDocuments
{
  const docs = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }];
  // ไม่มี docKey บนวัตถุเปล่า — ใช้เอกสารจริงดีกว่า ข้าม
}

{ // วันที่แยกของเอกสารรายฉบับ (c.docDates): ฉบับที่ตั้งไว้ใช้วันที่ของตัวเอง ฉบับอื่นยังใช้วันที่ยื่นเอกสาร
  const { newCase: nc, newWitness: nw } = await import('../shared/model.js');
  const { DOC_DATE_KEYS } = await import('../shared/docs.js');
  const c = nc('criminal');
  c.date = { d: '7', m: '10', y: '2569' };
  c.witnesses = [Object.assign(nw('person'), { name: 'นายพยาน ทดสอบ' })];
  const dayOf = (id) => buildDocuments(c, { laws: [], items: [], formText: {}, courtPhones: {} }).find((d) => d.id === id || d.id.startsWith(id))?.blocks.find((b) => b.t === 'court');
  assert.equal(nc('civil').docDates && typeof nc('civil').docDates, 'object');
  assert.ok(DOC_DATE_KEYS.includes('witness') && DOC_DATE_KEYS.includes('witnessSummons'));
  const before = dayOf('witness');
  c.docDates = { witness: { d: '15', m: '11', y: '2569' } };
  const w = dayOf('witness'), s = dayOf('summons');
  assert.notDeepEqual([w.day, w.month], [before.day, before.month], 'บัญชีพยานใช้วันที่ของตัวเอง');
  assert.equal(w.month, 'พฤศจิกายน');
  assert.deepEqual([s.day, s.month], [before.day, before.month], 'หมายนัดยังใช้วันที่ยื่นเอกสาร');
}

console.log('doc-order OK');
