// รายละเอียดโจทก์/จำเลยเป็นช่องตำแหน่งคงที่ตามแบบ (๔) และ (๗): ตำแหน่งไม่ขึ้นกับความยาวข้อมูล
import assert from 'node:assert/strict';
import { newCase } from '../shared/model.js';
import { buildDocuments } from '../shared/docs.js';
import { formRowLayout, resolveLayout } from '../shared/layout.js';
import { renderDocx } from '../server/render-docx.js';

const data = { laws: [], items: [], procedure: { sections: [], snippets: [] }, precedents: [], templates: { motions: [] }, formText: {}, layout: {} };
const make = (fill) => {
  const c = newCase('civil');
  if (fill) for (const p of c.parties) Object.assign(p, { first: 'สมชาย', last: 'ใจดี', idCard: '1429900608075', birth: '1990-05-09', age: '36', ...fill });
  c.motions = [{ id: 'm1', kind: 'คำร้อง', title: 'คำร้อง', text: 'ข้อความ' }];
  return c;
};
const docsOf = (c) => buildDocuments(c, data).filter((d) => ['complaint', 'motion-m1'].includes(d.id));
const rowsOf = (d) => d.blocks.filter((b) => b.t === 'formrow');
const pos = (d) => rowsOf(d).map((b) => formRowLayout(b, resolveLayout(null, d.id)).cells.map((x) => [x.x, x.w]));
const labels = (d) => rowsOf(d).map((b) => b.cells.map((x) => x.label).join(' '));
const addr = { no: '9', moo: '1', road: 'เลย', soi: '', building: '', sub: 'กุดป่อง', district: 'เมืองเลย', province: 'เลย', zip: '42000' };
const short = docsOf(make({ occupation: 'ครู', address: addr }));
const long = docsOf(make({ occupation: 'พนักงานรัฐวิสาหกิจระดับอาวุโส', address: { ...addr, road: 'เฉลิมพระเกียรติ ร.9 ตัดใหม่', soi: 'ร่วมใจพัฒนา 12 แยก 3' } }));
const blank = docsOf(make(null));
for (const i of [0, 1]) { assert.deepEqual(pos(short[i]), pos(long[i])); assert.deepEqual(pos(short[i]), pos(blank[i])); }

assert.deepEqual(labels(short[0]).slice(0, 6), ['ข้าพเจ้า', 'เลขประจำตัวประชาชน โจทก์ เชื้อชาติ', 'สัญชาติ อาชีพ อายุ อยู่บ้านเลขที่ หมู่ที่', 'ถนน ตรอก/ซอย ตำบล/แขวง อำเภอ/เขต', 'จังหวัด รหัสไปรษณีย์ โทรศัพท์', 'โทรสาร ไปรษณีย์อิเล็กทรอนิกส์']);
assert.deepEqual(labels(short[0]).slice(6, 8), ['ขอยื่นฟ้อง', 'เลขประจำตัวประชาชน จำเลย เชื้อชาติ']);
assert.deepEqual(labels(short[1]), ['ข้าพเจ้า', 'เลขประจำตัวประชาชน', 'เชื้อชาติ สัญชาติ อาชีพ', 'เกิดวันที่ เดือน พ.ศ. อายุ อยู่บ้านเลขที่', 'หมู่ที่ ถนน ตรอก/ซอย', 'ตำบล/แขวง อำเภอ/เขต', 'จังหวัด รหัสไปรษณีย์ โทรศัพท์', 'โทรสาร ไปรษณีย์อิเล็กทรอนิกส์']);
assert.equal(rowsOf(short[1])[0].cells[0].tail, 'โจทก์');
assert.deepEqual(rowsOf(short[1])[3].cells.slice(0, 3).map((x) => x.value), ['๙', 'พฤษภาคม', '๒๕๓๓']);
assert.equal(rowsOf(short[0])[3].cells[1].value, '', 'ช่องที่ไม่ได้กรอกเว้นเส้นให้เขียน');
assert.equal(rowsOf(blank[0])[0].cells[0].value, '', 'ยังไม่มีชื่อ = เส้นจุดว่าง');
// คำให้การ (แบบ ๑๑): เรียงช่องตามแบบพิมพ์ ฐานะชิดขอบขวาท้ายเส้นจุดของชื่อ
{
  const c = make({ occupation: 'ครู', address: addr });
  c.docs = { ...c.docs, answer: true }; c.answer = { defendantId: c.parties.find((x) => x.role === 'defendant').id, text: '' };
  const d = buildDocuments(c, data).find((x) => x.id === 'answer');
  assert.deepEqual(labels(d).map((s) => s.trim()), ['ข้าพเจ้า', 'เลขประจำตัวประชาชน เชื้อชาติ', 'สัญชาติ อาชีพ เกิดวันที่ เดือน พ.ศ. อายุ', 'อยู่บ้านเลขที่ หมู่ที่ ถนน ตรอก/ซอย', 'ตำบล/แขวง อำเภอ/เขต จังหวัด', 'รหัสไปรษณีย์ โทรศัพท์ โทรสาร', 'ไปรษณีย์อิเล็กทรอนิกส์']);
  assert.equal(rowsOf(d)[0].cells[0].after, 'จำเลย');
  for (const b of rowsOf(d)) { const r = formRowLayout(b, resolveLayout(null, 'answer')), z = r.cells.at(-1); assert.ok(z.x + z.w <= r.width + 0.01); }
  // Word: “สำหรับศาลใช้” ต้องอยู่ในหัวกระดาษหน้าแรก ไม่ใช่ในตาราง (กรอบลอยในตารางทำให้หน้าแรกพัง)
  const { default: JSZip } = await import('jszip');
  const z = await JSZip.loadAsync(await renderDocx([d], {}));
  assert.ok(!(await z.file('word/document.xml').async('string')).includes('w:framePr'));
  const heads = await Promise.all(Object.keys(z.files).filter((n) => /word\/header\d+\.xml$/.test(n)).map((n) => z.file(n).async('string')));
  assert.equal(heads.filter((x) => x.includes('w:framePr') && x.includes('สำหรับศาลใช้')).length, 1);
}
// ทุกแถวกว้างพอดีเนื้อที่ ไม่ล้นขอบขวา
for (const d of [...long, ...blank]) for (const b of rowsOf(d)) { const r = formRowLayout(b, resolveLayout(null, d.id)); const z = r.cells.at(-1); assert.ok(z.x + z.w <= r.width + 0.01); }
for (const set of [short, long, blank]) assert.ok((await renderDocx(set, {})).length > 1000);
console.log('party-rows: ผ่าน');