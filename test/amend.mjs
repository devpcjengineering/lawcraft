// แก้ไขเพิ่มเติมฟ้อง: เก็บคำฟ้องเดิม · ฉบับแก้ไขครั้งที่ … · คำร้องขอแก้ไขร่างจากส่วนที่แก้ · ยกเลิกแล้วกลับเป็นเดิม
import assert from 'node:assert/strict';
import { newCase, indexLaw } from '../shared/model.js';
import { buildDocuments, motionDateOf, docKey, isPostFilingDoc } from '../shared/docs.js';
import { layoutKeyOf } from '../shared/layout.js';
import { startAmendment, cancelLastAmendment, amendChanges, lastAmendment } from '../shared/amend.js';

const data = { laws: [], items: [], procedure: { sections: [], snippets: [] }, precedents: [], templates: {}, formText: {} };
const idx = indexLaw(data);
const make = (type = 'civil') => {
  const c = newCase(type);
  c.date = { d: '1', m: '3', y: '2569' }; c.fileDate = { d: '2', m: '3', y: '2569' };
  c.parties[0].first = 'หนึ่ง'; c.parties[1].first = 'สอง';
  c.amount.baht = '200000'; c.vars = { วันกู้: '5 มกราคม 2568' };
  c.facts = [{ id: 'f1', text: 'จำเลยกู้เงินเมื่อ {{วันกู้}} จำนวน 200,000 บาท' }, { id: 'f2', text: 'จำเลยผิดนัด' }];
  return c;
};
const text = (d) => JSON.stringify(d.blocks.map((b) => [b.title, (b.runs || []).map((r) => r.text).join(''), b.day, b.baht]));
const get = (c, id) => { const d = buildDocuments(c, data).find((x) => x.id === id); assert.ok(d, id); return text(d); };

{
  const c = make();
  const orig = ['complaint', 'prayer'].map((id) => get(c, id));
  const a = startAmendment(c, (m) => motionDateOf(c, m));
  c.motionDate = { d: '20', m: '4', y: '2569' };
  assert.equal(a.round, '1');
  assert.deepEqual(amendChanges(c, a, idx), []);
  a.reason = 'เนื่องจากพบว่าจำนวนเงินคลาดเคลื่อน';
  c.facts[0].text = 'จำเลยกู้เงินเมื่อ {{วันกู้}} จำนวน 250,000 บาท'; c.vars.วันกู้ = '6 มกราคม 2568';
  c.facts.splice(1, 1); c.facts.push({ id: 'f3', text: 'โจทก์ทวงถามแล้ว' }, { id: 'f4', text: 'จำเลยเพิกเฉย' });
  c.amount.baht = '250000'; c.prayers.unshift({ id: 'p1', text: 'ให้จำเลยชำระเงิน 250,000 บาท' }); c.parties[1].first = 'สองใหม่';
  assert.deepEqual(['complaint', 'prayer'].map((id) => get(c, id)), orig, 'คำฟ้องเดิมไม่เปลี่ยน');
  const am = get(c, `complaintAmend-${a.id}`);
  assert.match(am, /แก้ไขเพิ่มเติม\) ครั้งที่ ๑/); assert.match(am, /๒๕๐,๐๐๐/); assert.match(am, /"๒๐"/, 'วันที่ตามคำร้อง');
  assert.match(get(c, `complaintAmend-${a.id}-prayer`), /๒๕๐,๐๐๐/);
  const mo = get(c, `motion-${c.motions[0].id}`);
  assert.match(mo, /ขอแก้ไขเพิ่มเติมฟ้อง ครั้งที่ ๑/);
  assert.match(mo, /“จำเลยกู้เงินเมื่อ ๕ มกราคม ๒๕๖๘ จำนวน ๒๐๐,๐๐๐ บาท” ขอแก้ไขเป็น “จำเลยกู้เงินเมื่อ ๖ มกราคม ๒๕๖๘ จำนวน ๒๕๐,๐๐๐ บาท”/);
  assert.match(mo, /เนื่องจากพบว่า/); assert.doesNotMatch(mo, /เนื่องจากเนื่องจาก/); assert.match(mo, /มาตรา ๑๘๐/);
  const ch = amendChanges(c, a, idx);
  assert.deepEqual(ch.map((x) => `${x.kind}:${x.where}`), ['edit:รายละเอียดจำเลย', 'edit:จำนวนทุนทรัพย์', 'edit:คำฟ้องข้อ 1', 'edit:คำฟ้องข้อ 2', 'add:คำฟ้องข้อ 3', 'add:คำขอท้ายคำฟ้องข้อ 1']);

  // ครั้งที่ ๒: ครั้งที่ ๑ ไม่เปลี่ยนตาม ทั้งเนื้อหาและวันที่
  const before = [get(c, `complaintAmend-${a.id}`), get(c, `motion-${c.motions[0].id}`)];
  const b = startAmendment(c, (m) => motionDateOf(c, m));
  assert.equal(b.round, '2');
  c.facts[0].text = 'ฉบับสอง'; c.motionDate = { d: '25', m: '5', y: '2569' };
  assert.deepEqual([get(c, `complaintAmend-${a.id}`), get(c, `motion-${c.motions[0].id}`)], before);
  assert.deepEqual(['complaint', 'prayer'].map((id) => get(c, id)), orig);
  assert.match(get(c, `motion-${c.motions[1].id}`), /มาแล้ว ๑ ครั้ง/);

  // ข้อความที่แก้เองชนะข้อความอัตโนมัติ · ครั้งที่ว่าง = จุดไข่ปลา
  c.motions[1].text = 'พิมพ์เอง'; assert.match(get(c, `motion-${c.motions[1].id}`), /พิมพ์เอง/);
  b.round = ''; assert.match(get(c, `complaintAmend-${b.id}`), /ครั้งที่ \.{6}/);

  cancelLastAmendment(c);
  assert.match(c.facts[0].text, /250,000/); assert.equal(c.motions.length, 1);
  cancelLastAmendment(c);
  assert.match(c.facts[0].text, /200,000/); assert.equal(lastAmendment(c), null); assert.equal(c.motions.length, 0);
  assert.equal(c.amount.baht, '200000'); assert.equal(c.vars.วันกู้, '5 มกราคม 2568');
}
{
  const c = make('criminal');
  const a = startAmendment(c); c.docs.complaintAmend = false;
  assert.ok(!buildDocuments(c, data).some((d) => docKey(d) === 'complaintAmend'));
  c.docs.complaintAmend = true;
  const mo = get(c, `motion-${c.motions[0].id}`);
  assert.match(mo, /ความอาญา มาตรา ๑๖๓/); assert.match(mo, /รายการที่ขอแก้ไขเพิ่มเติม/);
  assert.ok(isPostFilingDoc({ id: `complaintAmend-${a.id}` }));
  assert.equal(layoutKeyOf(`complaintAmend-${a.id}`), 'complaint'); assert.equal(layoutKeyOf(`complaintAmend-${a.id}-prayer`), 'prayer');
}
console.log('amend: ผ่าน');