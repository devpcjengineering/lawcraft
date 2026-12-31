// แบบ ๑๘ (คดีแพ่ง) ตรงตามแบบพิมพ์ศาลทีละบรรทัด · แบบ ๑๗ (คดีอาญา) ใช้โครงเดียวกัน แต่ใช้คำว่า “หมายเรียก” · บัญชีพยาน: ผู้ระบุทุกแผ่น · (พลิก)/หมายเหตุ แผ่นแรก (ข้อมูลสมมติ)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newCase, newParty, newWitness } from '../shared/model.js';
import { buildDocuments } from '../shared/docs.js';
import { splitYear25 } from '../shared/layout.js';
import { renderDocx } from '../server/render-docx.js';
import { makeCase } from './frontfit-case.mjs';
const src = fs.readFileSync(new URL('../public/js/render-html.js', import.meta.url), 'utf8').split("'/shared/").join(`'${new URL('../shared/', import.meta.url).href}`);
const { docHtml } = await import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64'));
const data = { laws: [], items: [], formText: {}, courtPhones: {} }, M = { newCase, newParty, newWitness };
const plain = (b) => (b.cells ? b.cells.map((x) => [x.label, x.value, x.after].filter(Boolean).join(' ')).join(' ') : b.text || (b.runs || []).map((r) => r.text).join('')).replace(/\s+/g, ' ').trim();

assert.deepEqual([splitYear25(''), splitYear25('2569'), splitYear25('๒๕๖๙'), splitYear25('2601')], [['๒๕', ''], ['๒๕', '69'], ['๒๕', '๖๙'], ['', '2601']]);

const c = makeCase(M, { type: 'civil', form: 'item', level: 'typical' });
const [d] = buildDocuments(c, data, ['witnessSummons']);
const front = d.blocks.slice(0, d.blocks.findIndex((b) => b.t === 'pagebreak'));
const txt = front.map(plain).join('\n');
for (const re of [/^ถึง /m, /^อยู่บ้านเลขที่ .*หมู่ที่ .*ถนน .*ตรอก\/ซอย .*ตำบล\/แขวง/m, /^อำเภอ\/เขต .*จังหวัด .*รหัสไปรษณีย์ .*โทรศัพท์/m, /^ด้วย โจทก์ โดย .+ทนายความ โจทก์ อ้าง พยานเอกสาร\/วัตถุ$/m,
  /ซึ่งมีอยู่ที่ท่านเป็นพยาน$/m, /^เพราะฉะนั้น ให้ท่านจัดการส่ง /m, /^ดังกล่าวแล้วไปยังศาล .+ก่อนวันที่ ๑ เดือน ธันวาคม พ\.ศ\. ๒๕ ๖๙$/m, /^ศาล .+\(พลิก\)$/m,
  /^วันที่ เดือน พ\.ศ\. ๒๕ ข้าพเจ้า /m, /^ได้รับคำสั่งเรียกพยานเอกสารหรือพยานวัตถุของศาล .+ซึ่งได้กำหนดให้ข้าพเจ้าส่ง$/m, /^ไปประกอบการพิจารณา ในคดีระหว่าง .+โจทก์$/m, /จำเลย ก่อนวันที่ .+ไว้แล้ว$/m]) assert.match(txt, re);
const html = docHtml(d, null);
assert.match(html, /class="page f18"/); assert.ok(!/ลงชื่อ/.test(html), 'แบบ ๑๘ ไม่มีคำว่า “ลงชื่อ” หน้าเส้น');
assert.equal((html.match(/\/๒๕</g) || []).length, 2, 'เลขคดีดำและแดงมี /๒๕ ให้เขียน');
const [crim] = buildDocuments(makeCase(M, { type: 'criminal', form: 'item', level: 'typical' }), data, ['witnessSummons']);
const ctxt = crim.blocks.map(plain).join('\n');
assert.ok(crim.f18 && (docHtml(crim, null).match(/ลงชื่อ/g) || []).length === 2, 'แบบ ๑๗: “ลงชื่อ” เฉพาะผู้รับหมายกับผู้ส่งหมายในใบรับ');
assert.match(ctxt, /^วันที่ เดือน พ\.ศ\.\nข้าพเจ้า .*ได้รับหมายเรียกพยานเอกสารหรือพยานวัตถุของ\nศาล .+ซึ่งได้กำหนดให้ข้าพเจ้าส่ง พยานเอกสาร\/วัตถุตามรายละเอียดท้ายหมายนี้\nไปประกอบการพิจารณา ในคดีระหว่าง .+โจทก์\n.+จำเลย ก่อนวันที่ .+ พ\.ศ\. (?:25|๒๕)\S\S ไว้แล้ว$/m, 'แบบ ๑๗: ใบรับหมายตามรูปที่ผู้ใช้กำหนด');
{ const lc = makeCase(M, { type: 'civil', form: 'item', level: 'typical' }); Object.assign(lc.parties[0], { kind: 'person', prefix: 'นาย', first: 'สมมติชื่อยาวมากเป็นพิเศษ', last: 'นามสกุลยาวมากเป็นพิเศษตัวอย่างระบบ' });
  const [ld] = buildDocuments(lc, data, ['witnessSummons']); const r = ld.blocks.find((b) => b.cells?.some((x) => /ในคดีระหว่าง/.test(x.label))); assert.equal(r.cells.length, 1, 'ชื่อโจทก์ยาว: ใช้ทั้งบรรทัด'); }
assert.deepEqual([crim.blocks[0].formNo, crim.blocks[0].title], ['(๑๗)', 'หมายเรียกพยานเอกสาร\nหรือพยานวัตถุ (คดีอาญา)']);
assert.match(ctxt, /^หมายถึง /m); assert.match(ctxt, /^ด้วย โจทก์ โดย .+ทนายความ โจทก์\nอ้าง พยานเอกสาร\/วัตถุ รายละเอียดปรากฏตามท้ายหมายนี้ ซึ่งมีอยู่ที่ท่านเป็นพยาน$/m, 'แบบ ๑๗: อ้าง ขึ้นบรรทัดใหม่');
assert.ok(!/คำสั่ง/.test(ctxt) && /ใบรับหมายเรียกพยานเอกสารหรือพยานวัตถุ/.test(ctxt) && /ผู้รับหมาย/.test(docHtml(crim, null)), 'แบบ ๑๗ (อาญา) ใช้คำว่า “หมายเรียก” ทั้งฉบับ');
assert.ok(!/หมายเรียก|หมายนี้|หมายถึง|ผู้รับหมาย/.test(txt) && /ใบรับคำสั่งเรียก/.test(txt), 'แบบ ๑๘ (แพ่ง) ใช้คำว่า “คำสั่งเรียก” ทั้งฉบับ');
assert.ok((await renderDocx([d], 'x', null)).length > 5000);

// บัญชีพยาน
const [w] = buildDocuments(c, data, ['witness']);
assert.deepEqual(w.blocks.slice(-4).map((b) => [b.t, b.foot]), [['sig', true], ['flip', true], ['rule', true], ['p', true]]);
const wh = docHtml(w, null), foot = wh.slice(wh.indexOf('class="pgfoot"'));
assert.match(foot, /ผู้ระบุ[\s\S]*\(พลิก\)[\s\S]*กรณีเด็กอายุไม่เกิน ๑๘ ปี ให้ระบุด้วย เพื่อประสานงานในการสืบพยานเด็ก[\s\S]*class="oddtop"[\s\S]*๑๕ ทวิ[\s\S]*<\/section>$/);
const { default: JSZip } = await import('jszip').catch(() => ({}));
if (JSZip) {
  const z = await JSZip.loadAsync(await renderDocx([w], 'x', null)), fs2 = await Promise.all(Object.keys(z.files).filter((n) => /footer\d*\.xml$/.test(n)).map((n) => z.file(n).async('string')));
  assert.equal(fs2.length, 3, 'ท้ายหน้าแรก / หน้าคี่ / หน้าคู่'); assert.ok(fs2.every((x) => /ผู้ระบุ/.test(x)) && fs2.filter((x) => /สืบพยานเด็ก/.test(x)).length === 1); assert.equal(fs2.filter((x) => /\(พลิก\)/.test(x)).length, 2, '(พลิก) เฉพาะหน้าแรกและหน้าคี่');
  const hs = await Promise.all(Object.keys(z.files).filter((n) => /header\d*\.xml$/.test(n)).map((n) => z.file(n).async('string')));
  assert.equal(hs.filter((x) => /๑๕ ทวิ/.test(x) && /คดีหมายเลขแดงที่/.test(x)).length, 1, 'หัวแบบ ๑๕ ทวิ เฉพาะหน้าคี่'); assert.match(await z.file('word/settings.xml').async('string'), /evenAndOddHeaders/);
  assert.match(await z.file('word/document.xml').async('string'), /<w:titlePg/);
  assert.ok(!/ผู้ระบุ/.test(await z.file('word/document.xml').async('string')), 'Word: ผู้ระบุอยู่ในท้ายกระดาษ ไม่ซ้ำในเนื้อหา');
}
console.log('ผ่าน: แบบ ๑๘ + ท้ายหน้าบัญชีพยาน');
