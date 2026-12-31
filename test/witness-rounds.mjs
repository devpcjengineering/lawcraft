// บัญชีพยาน (เพิ่มเติม) หลายครั้ง: เลขอันดับต่อเนื่องข้ามครั้ง · เอกสารแยกครั้งละฉบับ · ข้อมูลเดิม (ไม่มี w.round) ยังออกฉบับเดียว
import assert from 'node:assert/strict';
import { newCase, newParty, newWitness, uid, witnessList, witnessRounds, witnessSummonsPlan, moveWitness } from '../shared/model.js';
import { buildDocuments, isPostFilingDoc, docKey, docStage } from '../shared/docs.js';

const data = { laws: [], items: [], formText: {} };
const person = (role, first, last) => Object.assign(newParty(role), { first, last, idCard: '1101700230673' });
const wit = (name, o = {}) => ({ ...newWitness('person', !!o.extra), name, ...o });
function mk() {
  const c = newCase('civil');
  c.court = 'ศาลแพ่ง';
  c.parties = [person('plaintiff', 'สมมติ', 'โจทก์'), person('defendant', 'สมมุติ', 'จำเลย')];
  c.facts = [{ id: uid(), text: 'ข้อเท็จจริงสมมติ' }];
  c.options = { ...c.options, selfWitness: false };
  return c;
}
const rowsOf = (d) => d.blocks.find((b) => b.t === 'table').rows.filter((r) => r[0] !== '');
const xdocs = (c) => buildDocuments(c, data).filter((d) => /^witnessExtra/.test(d.id));

// เลื่อนลำดับ: พิมพ์อันดับ (รวมอันดับ 10) · เกินช่วง = ท้ายบัญชี · ไม่ข้ามบัญชีเดิม/เพิ่มเติม · คู่ความที่อ้างตนเองอยู่ต้นบัญชี · รายการยังไม่มีชื่อไม่นับ
{
  const c = mk();
  c.witnesses = Array.from({ length: 12 }, (_, i) => wit('พ' + (i + 1)));
  c.witnesses.splice(4, 0, wit(''), wit('ต1', { extra: true }), wit('ต2', { extra: true }));
  const names = () => witnessList(c).map((r) => r.w.name).join(' '), by = (n) => c.witnesses.find((w) => w.name === n);
  assert.ok(moveWitness(c, by('พ2'), 10));
  assert.equal(names(), 'พ1 พ3 พ4 พ5 พ6 พ7 พ8 พ9 พ10 พ2 พ11 พ12 ต1 ต2');
  assert.ok(moveWitness(c, by('พ12'), 1));
  assert.equal(names(), 'พ12 พ1 พ3 พ4 พ5 พ6 พ7 พ8 พ9 พ10 พ2 พ11 ต1 ต2');
  assert.ok(moveWitness(c, by('พ12'), 99));
  assert.equal(names(), 'พ1 พ3 พ4 พ5 พ6 พ7 พ8 พ9 พ10 พ2 พ11 พ12 ต1 ต2');
  assert.ok(moveWitness(c, by('ต2'), 1));
  assert.equal(names(), 'พ1 พ3 พ4 พ5 พ6 พ7 พ8 พ9 พ10 พ2 พ11 พ12 ต2 ต1');
  assert.equal(moveWitness(c, by('พ2'), 10), false);
  assert.equal(moveWitness(c, by('พ2'), NaN), false);
  assert.equal(moveWitness(c, by(''), 1), false);
  assert.equal(c.witnesses.length, 15);
  c.options.selfWitness = true; // โจทก์อ้างตนเอง = อันดับ ๑
  assert.ok(moveWitness(c, by('พ2'), 1));
  assert.deepEqual(witnessList(c).slice(0, 3).map((r) => [r.no, r.self, r.w.name]).map((x) => x.slice(0, 2).join()), ['1,true', '2,false', '3,false']);
  assert.equal(witnessList(c)[1].w.name, 'พ2');
  const doc = buildDocuments(c, data).find((d) => d.id === 'witness');
  assert.ok(JSON.stringify(rowsOf(doc)[1]).includes('พ๒'));
}

// 3 พยานเดิม + 2 พยานครั้งที่ 1 + 1 พยานครั้งที่ 2 (ใส่สลับลำดับ) → 1-3, 4-5, 6
{
  const c = mk();
  c.witnesses = [wit('ก1'), wit('ข2', { extra: true, round: '2' }), wit('ค3'), wit('ง4', { extra: true, round: '1' }), wit('จ5'), wit('ฉ6', { extra: true, round: '1' })];
  const all = witnessList(c);
  assert.deepEqual(all.map((r) => [r.no, r.w.name]), [[1, 'ก1'], [2, 'ค3'], [3, 'จ5'], [4, 'ง4'], [5, 'ฉ6'], [6, 'ข2']]);
  const rounds = witnessRounds(c);
  assert.deepEqual(rounds.map((g) => [g.id, g.label, g.rows.map((r) => r.no)]), [['witnessExtra', '1', [4, 5]], ['witnessExtra-2', '2', [6]]]);
  const docs = buildDocuments(c, data);
  const ids = docs.map((d) => d.id);
  assert.deepEqual(ids.filter((i) => /^witness(Extra|$)/.test(i)), ['witness', 'witnessExtra', 'witnessExtra-2']);
  assert.ok(ids.indexOf('witnessExtra') < ids.indexOf('witnessExtra-2'));
  const [d1, d2] = xdocs(c);
  assert.equal(d1.title, 'บัญชีพยาน (เพิ่มเติม) ครั้งที่ ๑');
  assert.equal(d2.title, 'บัญชีพยาน (เพิ่มเติม) ครั้งที่ ๒');
  assert.deepEqual(rowsOf(d1).map((r) => r[0]), ['๔', '๕']);
  assert.deepEqual(rowsOf(d2).map((r) => r[0]), ['๖']);
  assert.deepEqual(rowsOf(docs.find((d) => d.id === 'witness')).map((r) => r[0]), ['๑', '๒', '๓']);
  assert.ok(isPostFilingDoc({ id: 'witnessExtra-2' }) && isPostFilingDoc({ id: 'witnessExtra' }));
  assert.equal(docKey('witnessExtra-2'), 'witnessExtra');
  assert.equal(docStage({ id: 'witnessExtra-2' }), 'trial');
  // หมายเรียก: เลขอันดับตรงกับบัญชีรวม
  const nos = witnessSummonsPlan(c).map((g) => g.nos[0]).sort((a, b) => a - b);
  assert.deepEqual(nos, [1, 2, 3, 4, 5, 6]);
  // ปิดสวิตช์ → ไม่ออกทั้งสองฉบับ ; only:['witnessExtra'] → ออกทุกครั้ง
  c.docs.witnessExtra = false;
  assert.equal(xdocs(c).length, 0);
  assert.equal(buildDocuments(c, data, ['witnessExtra']).length, 2);
}

// ป้ายครั้งที่ว่าง → จุดไข่ปลา
{
  const c = mk();
  c.witnesses = [wit('ก1'), wit('ข2', { extra: true })];
  const [d] = xdocs(c);
  assert.equal(xdocs(c).length, 1);
  assert.equal(d.id, 'witnessExtra');
  assert.ok(/ครั้งที่ \.{6}/.test(d.title), d.title);
}

// ข้อมูลเดิม: extra:true ไม่มี round + c.witnessExtraRound='2' → ฉบับเดียว ครั้งที่ ๒
{
  const c = mk();
  c.witnessExtraRound = '2';
  c.witnesses = [wit('ก1'), wit('ข2', { extra: true }), wit('ค3', { extra: true })];
  const ds = xdocs(c);
  assert.equal(ds.length, 1);
  assert.equal(ds[0].id, 'witnessExtra');
  assert.equal(ds[0].title, 'บัญชีพยาน (เพิ่มเติม) ครั้งที่ ๒');
  assert.deepEqual(rowsOf(ds[0]).map((r) => r[0]), ['๒', '๓']);
}
console.log('witness-rounds ok');
