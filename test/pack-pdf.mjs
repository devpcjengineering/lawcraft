// PDF เอกสารรวม: เอกสารแนบท้ายคำร้องต่อท้ายคำร้องของตัวเอง ทุกชุด และฉบับถัดไปเริ่มแผ่นใหม่ (หน้าคี่)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const lib = {};
new Function('exports', 'module', readFileSync(new URL('../public/js/vendor/pdf-lib.min.js', import.meta.url), 'utf8'))(lib, { exports: lib });
const { PDFDocument } = lib;
// ฟังก์ชันล้วนจากไฟล์จริง (ตัวโมดูลใช้พาธของเบราว์เซอร์ จึงดึงเฉพาะส่วนที่ทดสอบ)
const src = readFileSync(new URL('../public/js/pack-pdf.js', import.meta.url), 'utf8');
const cut = (name) => { const a = src.search(new RegExp(`export (async )?function ${name}\\b`)); return src.slice(a, /\r?\n}\r?\n/.exec(src.slice(a)).index + a + 3).replace('export ', ''); };
const { composeSheets, insertAttachments } = new Function(`const countSheets = (h) => (h.match(/S/g) || []).length, duplexPad = (h) => (countSheets(h) % 2 ? h + '<S blank>' : h);
${cut('composeSheets')}\n${cut('insertAttachments')}\nreturn { composeSheets, insertAttachments };`)();

const sheet = (n) => '<S>'.repeat(n);
const mk = async (widths) => { const d = await PDFDocument.create(); widths.forEach((w) => d.addPage([w, 800])); return d.save(); };
const run = async (ids, counts, att, opt) => {
  const r = composeSheets(ids, counts.map(sheet), { ...opt, has: (id) => !!att[id] });
  const n = (r.html.match(/S/g) || []).length;
  const files = Object.fromEntries(await Promise.all(Object.entries(att).map(async ([k, l]) => [k, await Promise.all(l.map(mk))])));
  const out = await PDFDocument.load(await (await insertAttachments(PDFDocument, await mk(Array(n).fill(100)), r.cuts, (id) => files[id])).save());
  return out.getPages().map((p) => p.getWidth());
};
// เอกสารแนบท้ายพิมพ์หน้าเดียว = หน้าเปล่าหลังทุกหน้า : คำร้อง ก 1 แผ่น (+เปล่า) → แนบ 201,202 | 203 (เว้นหลังทุกหน้า) → คำร้อง ข 2 แผ่น → แนบ 301,302 (หน้าสุดท้ายของไฟล์ไม่เติม)
assert.deepEqual(await run(['motion-a', 'motion-b'], [1, 2], { 'motion-a': [[201, 202], [203]], 'motion-b': [[301, 302]] }), [100, 100, 201, 201, 202, 202, 203, 203, 100, 100, 301, 301, 302]);
// ต้นฉบับ + สำเนา: ฉบับเดียวกันซ้ำ ได้ไฟล์แนบครบทุกชุด
assert.deepEqual(await run(['motion-a', 'motion-a', 'x'], [2, 2, 1], { 'motion-a': [[201]] }), [100, 100, 201, 201, 100, 100, 201, 201, 100]);
// ไม่มีไฟล์แนบ: เติมแผ่นเปล่าเหมือนเดิม · ปิดพิมพ์หน้า-หลัง: เติมเฉพาะฉบับที่บังคับ
assert.deepEqual(await run(['x', 'y'], [1, 1], {}), [100, 100, 100]);
assert.deepEqual(await run(['x', 'y', 'z'], [1, 1, 1], {}, { duplex: false, always: [false, true, false] }), [100, 100, 100, 100]);
console.log('pack-pdf ok');
