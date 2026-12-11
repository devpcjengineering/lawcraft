// ใบมอบฉันทะ: ผู้มอบ (ทนายความ/คู่ความ) · ผู้รับมอบ · สิ่งที่มอบให้ทำแทน · ลงชื่อ · Word
import assert from 'node:assert/strict';
import { newCase, newParty, normMandate, MANDATE_ACTS } from '../shared/model.js';
import { buildDocuments, mandateActsText, mandateGrantor, DOC_TYPES, DOC_ORDER, DOC_STAGE } from '../shared/docs.js';
import { renderDocx } from '../server/render-docx.js';
import JSZip from 'jszip';

const data = { formText: {}, layout: {}, templates: { motions: [] } };
const plain = (b) => (b.runs ? b.runs.map((r) => r.text || '').join('') : (b.text || ''));

assert.ok(DOC_TYPES.some((d) => d.key === 'mandate'));
assert.ok(DOC_ORDER.includes('mandate') && DOC_STAGE.mandate);

function makeCase() {
  const c = newCase('civil');
  c.court = 'ศาลจังหวัดเลย';
  c.parties = [
    { ...newParty('plaintiff'), prefix: 'นาย', first: 'ณัฐวัฒน์', last: 'จันทร์สว่าง' },
    { ...newParty('defendant'), prefix: 'นาง', first: 'สมศรี', last: 'ใจดี' },
  ];
  c.mandate = normMandate({ holder: { prefix: 'นาย', first: 'สมชาย', last: 'ส่งเอกสาร', idCard: '1101700207030' }, docText: 'คำร้องขอเลื่อนคดี' });
  c.docs = { mandate: true };
  return c;
}

// ไม่มีทนาย: ผู้มอบ = โจทก์คนแรก
{
  const c = makeCase();
  const [d] = buildDocuments(c, data);
  assert.equal(d.id, 'mandate');
  const txt = d.blocks.map(plain).join('\n');
  assert.match(txt, /ข้าพเจ้า นายณัฐวัฒน์ จันทร์สว่าง โจทก์/);
  assert.match(txt, /ขอมอบฉันทะให้ นายสมชาย ส่งเอกสาร เลขประจำตัวประชาชน/);
  assert.match(txt, /เป็นผู้มีอำนาจยื่นคำร้องขอเลื่อนคดี ต่อศาล และลงลายมือชื่อรับทราบคำสั่งและวันนัดของศาล แทนข้าพเจ้าในคดีนี้/);
  assert.match(txt, /ขอรับผิดชอบในการที่ผู้รับมอบฉันทะ/);
  const sig = d.blocks.find((b) => b.t === 'sig');
  assert.deepEqual(sig.lines.map((l) => l.label), ['ผู้มอบฉันทะ', 'ผู้รับมอบฉันทะ']);
  assert.equal(sig.lines[1].name, '(นายสมชาย ส่งเอกสาร)');
  assert.equal(d.blocks.find((b) => b.t === 'court').kind, 'แพ่ง');
}

// มีทนาย: ผู้มอบ = ทนายความโจทก์ + เลขใบอนุญาต ; บังคับเป็นคู่ความได้
{
  const c = makeCase();
  c.counsel = { ...c.counsel, enabled: true, prefix: 'นางสาว', first: 'มนิธรา', last: 'มณีรัตน์', license: '6504055' };
  let g = mandateGrantor(c);
  assert.equal(g.kind, 'counsel');
  const txt = buildDocuments(c, data)[0].blocks.map(plain).join('\n');
  assert.match(txt, /ข้าพเจ้า นางสาวมนิธรา มณีรัตน์ ทนายความโจทก์ ใบอนุญาตให้เป็นทนายความเลขที่ ๖๕๐๔๐๕๕/);
  assert.match(txt, /บัตรประจำตัวทนายความ/);
  c.mandate.grantor = 'party';
  g = mandateGrantor(c);
  assert.equal(g.name, 'นายณัฐวัฒน์ จันทร์สว่าง');
}

// สิ่งที่มอบ: ว่าง = จุดให้เขียน ; ทุกข้อ = มี “และ” หน้าข้อสุดท้ายข้อเดียว
{
  assert.equal(mandateActsText({ acts: [] }), '');
  const all = mandateActsText({ acts: MANDATE_ACTS.map(([k]) => k) });
  assert.equal((all.match(/ และ(?=วางเงิน)/g) || []).length, 1);
  assert.match(all, /^ยื่นคำร้อง คำแถลง และเอกสารต่าง ๆ ต่อศาล/);
  const c = makeCase();
  c.mandate.acts = [];
  const d = buildDocuments(c, data)[0];
  assert.ok(d.blocks.some((b) => b.runs && b.runs.some((r) => r.kind === 'dots')), 'ไม่เลือกอะไร = เว้นจุดให้เขียน');
  assert.deepEqual(normMandate({ acts: ['file', 'bogus'] }).acts, ['file'], 'ตัดค่าที่ไม่รู้จัก');
}

// Word
{
  const c = makeCase();
  const xml = await (await JSZip.loadAsync(await renderDocx(buildDocuments(c, data), 'ใบมอบฉันทะ', { all: {}, forms: {} }))).file('word/document.xml').async('string');
  const texts = [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
  assert.match(texts, /ใบมอบฉันทะ/);
  assert.match(texts, /ผู้รับมอบฉันทะ/);
  assert.match(texts, /ขอมอบฉันทะให้/);
}

console.log('mandate ok');
