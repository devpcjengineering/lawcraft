import assert from 'node:assert/strict';
import { newCase, newWitness } from '../shared/model.js';
import { rowPrefix, rowWord, evidenceRows, numberFromFileName, matchFiles, nameSimilarity, evidenceNumber, evidenceFileBase, generatedDocNames, isoThaiDate, zipRoot } from '../shared/case-files.js';

assert.equal(numberFromFileName('จ7 สัญญา.pdf'), 7);
assert.equal(numberFromFileName('ล.๑๒.jpg'), 12);
assert.equal(numberFromFileName('07_ใบเสร็จ.pdf'), 7);
assert.equal(numberFromFileName('เอกสารหมายเลข 3.pdf'), 3);
assert.equal(numberFromFileName('จ.ล.๙.pdf'), 9);
assert.equal(numberFromFileName('IMG_20261203_1234.jpg'), 0, 'เลขยาว (วันที่) ไม่นับ');
assert.equal(numberFromFileName('scan.pdf'), 0);
assert.equal(numberFromFileName('2569 สัญญา.pdf'), 0, 'ปี พ.ศ. ไม่นับ');

const c = newCase('criminal'); c.options = { ...c.options, selfWitness: false };
const d = (name) => ({ ...newWitness('document'), name, note: 'อ้างส่ง' });
c.witnesses = [{ ...newWitness('person'), name: 'นายก' }, d('สำเนาสัญญากู้ยืมเงิน'), d('รายการเดินบัญชีธนาคาร'), { ...newWitness('object'), name: 'มีด', note: 'อ้างส่ง' }, d('ภาพถ่ายที่เกิดเหตุ'), d('หนังสือทวงถาม')];
const rows = evidenceRows(c);
{ // แฟ้มเอกสารแสดงเฉพาะที่อ้างส่ง แต่เลขยังนับจากบัญชีทั้งหมด
  const c2 = JSON.parse(JSON.stringify(c)); c2.witnesses[2].note = 'ผู้ครอบครอง ธนาคาร';
  assert.deepEqual(evidenceRows(c2).map((r) => [r.kind, r.no]), [['document', 1], ['document', 3], ['document', 4], ['object', 1]], 'ไม่อ้างส่ง = ไม่ขึ้นแฟ้ม · เลขไม่เลื่อน');
}
assert.deepEqual(rows.map((r) => [r.kind, r.no]), [['document', 1], ['document', 2], ['document', 3], ['document', 4], ['object', 1]], 'ไม่นับพยานบุคคล · เอกสารเรียง ๑ ๒ ๓ ไม่ข้ามเลข · วัตถุนับแยกชุด');
assert.equal(rowPrefix('จ.', rows[0]), 'จ.'); assert.equal(rowPrefix('ล.', rows[4]), 'วล.'); assert.equal(rowWord(rows[4]), 'พยานวัตถุ');
assert.equal(evidenceNumber(rowPrefix('จ.', rows[4]), rows[4].no), 'วจ.๑');
assert.ok(nameSimilarity('สัญญากู้.pdf', 'สำเนาสัญญากู้ยืมเงิน') >= 0.55);
assert.ok(nameSimilarity('IMG_1234.jpg', 'หนังสือทวงถาม') < 0.3);
const m = matchFiles(['จ3 รูป.jpg', 'สัญญากู้.pdf', 'b.pdf', 'a.pdf', 'z.pdf'], rows);
const by = (i) => m.find((x) => x.index === i);
assert.deepEqual([by(0).rowId, by(0).why], [rows[2].id, 'number']);
assert.deepEqual([by(1).rowId, by(1).why], [rows[0].id, 'name']);
assert.deepEqual([by(3).rowId, by(3).why], [rows[1].id, 'order'], 'ที่เหลือเรียงตามชื่อไฟล์: a ก่อน b');
assert.deepEqual([by(2).rowId, by(2).why], [rows[3].id, 'order']);
assert.deepEqual([by(4).rowId, by(4).why], [rows[4].id, 'order']);
assert.equal(matchFiles(['วจ1 มีด.jpg', 'x.pdf', 'y.pdf', 'z.pdf', 'w.pdf', 'v.pdf'], rows).find((x) => x.index === 0).rowId, rows[4].id, 'วจ๑ จับคู่พยานวัตถุ ไม่ใช่เอกสาร ๑');
assert.equal(matchFiles(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf', 'f.pdf'], rows).find((x) => x.index === 5).rowId, null, 'เกินจำนวนแถว = ยังไม่จับคู่');
const m2 = matchFiles(['x.pdf'], rows, new Set([rows[0].id, rows[1].id]));
assert.equal(m2[0].rowId, rows[2].id, 'แถวที่มีไฟล์แล้วไม่ถูกเติมตามลำดับ');

assert.equal(evidenceNumber('จ.', 7), 'จ.๗'); assert.equal(evidenceNumber('จ.', 7, 2), 'จ.๗/๒');
assert.equal(evidenceFileBase('จ.', 7), '๐๗_พยานเอกสารหมายเลข จ.๗');
assert.equal(evidenceFileBase('ล.', 12, 3), '๑๒-๓_พยานเอกสารหมายเลข ล.๑๒-๓', 'ทับ (/) ในชื่อไฟล์เป็นขีด');
assert.equal(isoThaiDate({ d: '4', m: '12', y: '2569' }), '๒๕๖๙-๑๒-๐๔'); assert.equal(isoThaiDate({ d: '', m: '1', y: '2569' }), '');
c.motions = [{ id: 'a', date: { d: '20', m: '12', y: '2569' } }, { id: 'b' }];
c.date = { d: '1', m: '12', y: '2569' };
const names = generatedDocNames(c, [{ id: 'complaint', title: 'คำฟ้อง' }, { id: 'witness', title: 'บัญชีพยาน' }, { id: 'motion-a', title: 'คำร้อง – ขอเลื่อนคดี' }, { id: 'motion-b', title: 'คำแถลง – ส่งเอกสาร' }]);
assert.deepEqual(names.map((x) => `${x.dir}/${x.base}`), ['01_ชุดคำฟ้อง/๐๑_คำฟ้อง', '01_ชุดคำฟ้อง/๐๒_บัญชีพยาน', '02_คำร้อง-คำแถลง-คำขอ/๒๕๖๙-๑๒-๒๐_คำร้อง ขอเลื่อนคดี', '02_คำร้อง-คำแถลง-คำขอ/๒๕๖๙-๑๒-๐๑_คำแถลง ส่งเอกสาร']);
c.caseNoBlack = 'อ.12'; c.caseYearBlack = '2569';
assert.equal(zipRoot(c), 'อ.๑๒-๒๕๖๙ ชุดเอกสารคดี');
console.log('case-files: ok');
