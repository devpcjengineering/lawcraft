// ประทับหมายเลขพยานเอกสาร + ย่อไฟล์: ส่วนที่ทดสอบด้วย node (รายการเลือก ชื่อไฟล์ ตัวประกอบ PDF)
import assert from 'node:assert/strict';
import { newCase, newWitness } from '../shared/model.js';
import { stampDocRows, stampNumber, prefixOf, defaultStampPrefix, stampParts, safeFileBase, stampFileName, cleanTypedFileName, caseFileLabel, fmtBytes, buildPdfFromJpegs, isSubmitNote, fitStampLine, stampLine, stampPageText, STAMP_SMALL_PT } from '../shared/wit-stamp.js';

const d = (name, note = '', o = {}) => ({ ...newWitness('document'), name, note, ...o });
const c = newCase('criminal'); c.side = 'defendant';
c.options = { ...c.options, selfWitness: false };
c.witnesses = [
  { ...newWitness('person'), name: 'นายพยาน บุคคล' },
  d('สำเนาหมายค้น', 'หมายเรียก'),
  d('สำเนารายการเดินบัญชี นายกันต์กร', 'อ้างส่ง'),
  { ...newWitness('object'), name: 'โทรศัพท์' },
  d('ภาพถ่ายห้องพัก', 'นำ'),
  d('', 'อ้างส่ง'), // ไม่มีชื่อ = ไม่อยู่ในบัญชี
];
const rows = stampDocRows(c);
assert.deepEqual(rows.map((r) => [r.no, r.name, r.submit]), [[3, 'สำเนารายการเดินบัญชี นายกันต์กร', true], [5, 'ภาพถ่ายห้องพัก', true], [2, 'สำเนาหมายค้น', false]], 'อ้างส่ง/นำ ขึ้นก่อน ตามด้วยเอกสารอื่น และคงเลขอันดับจริงของบัญชี (พยานบุคคล/วัตถุไม่ปน)');
assert.equal(isSubmitNote('อ้างส่ง'), true); assert.equal(isSubmitNote(' นำสืบ'), true); assert.equal(isSubmitNote('หมายเรียก'), false); assert.equal(isSubmitNote(''), false);

// หมายเลข: อักษรนำตามฝั่ง + เลขไทย · จำอักษรนำที่ผู้ใช้พิมพ์เอง
assert.equal(defaultStampPrefix(c), 'ล.'); assert.equal(defaultStampPrefix(newCase('criminal')), 'จ.');
assert.equal(stampNumber('ล.', 7), 'ล.๗'); assert.equal(stampNumber('', 12), '๑๒');
assert.equal(prefixOf('จ.ล.๗'), 'จ.ล.'); assert.equal(prefixOf('๗'), ''); assert.equal(prefixOf('abc'), '');
assert.equal(stampPageText(1, 13), 'หน้า ๑/๑๓');
assert.deepEqual(stampParts('ล.๗', 'สำเนา'), { head: 'พยานเอกสารหมายเลข ล.๗', tail: 'ชื่อพยาน สำเนา' });
assert.match(stampParts('', '').head, /……/);

// ชื่อไฟล์: เลขคดี + หมายเลขเท่านั้น (ไม่ใส่ชื่อพยาน)
assert.equal(stampFileName({ number: 'จ.ล.๗', name: 'สำเนารายการเดินบัญชี นายกันต์กร' }), 'พยานเอกสารหมายเลข จ.ล.๗.pdf');
assert.equal(stampFileName({ caseLabel: 'อ.๑๒๓-๒๕๖๙', number: 'ล.๑', name: 'ใบเสร็จ' }), 'อ.๑๒๓-๒๕๖๙ พยานเอกสารหมายเลข ล.๑.pdf');
assert.equal(stampFileName({ caseLabel: 'คม๙๐-๒๕๖๙', number: 'ล.๒๘' }), 'คม๙๐-๒๕๖๙ พยานเอกสารหมายเลข ล.๒๘.pdf');
assert.equal(stampFileName({ number: 'ล.๑', name: '' }), 'พยานเอกสารหมายเลข ล.๑.pdf');
assert.equal(stampFileName({}), 'พยานเอกสารหมายเลข ไม่ระบุ.pdf');
assert.equal(safeFileBase('ก/ข\\ค:ง*จ?ฉ"ช<ซ>ฌ|ญ'), 'ก-ข-ค ง จ ฉ ช ซ ฌ ญ', 'อักขระต้องห้ามของ Windows/macOS ถูกแทนที่');
assert.equal(safeFileBase('ค ๒๙/๒๕๖๙'), 'ค ๒๙-๒๕๖๙', 'ทับ (/) ในเลขคดีเป็นขีด');
assert.equal(safeFileBase('  ..ซ่อน\u200b\u0007  ชื่อ  '), 'ซ่อน ชื่อ');
const long = stampFileName({ caseLabel: 'อ.๑-๒๕๖๙', number: 'ล.๑', name: 'สำเนารายการเดินบัญชีธนาคาร '.repeat(20) });
assert.equal(long, 'อ.๑-๒๕๖๙ พยานเอกสารหมายเลข ล.๑.pdf', 'ชื่อพยานยาวไม่ถูกใส่ในชื่อไฟล์');
assert.ok(new TextEncoder().encode(long).length <= 255, 'ชื่อไฟล์ ≤ 255 ไบต์ UTF-8');
assert.ok(safeFileBase('ก'.repeat(200)).endsWith('…')); assert.ok(!/[เแโใไ]…/.test(safeFileBase('ไข่'.repeat(80) + 'เ')), 'ไม่ตัดทิ้งท้ายด้วยสระนำ');

// ตราประทับ: บรรทัดเดียวเสมอ ข้อความครบ ไม่มี “…” · สั้น = ขนาดปกติ · ยาว = ลดขนาดจนพอดีกรอบ
const meas = (t, fs = 10) => Array.from(t).length * fs * 0.5; // กว้างประมาณครึ่งหนึ่งของขนาดตัวอักษรต่ออักขระ
const longName = 'สำเนารายการเดินบัญชี นายกันต์กร ตระกูลศรี ตั้งแต่เดือนกันยายน พุทธศักราชสองพันห้าร้อยหกสิบแปด จนถึงเดือนมกราคม พุทธศักราชสองพันห้าร้อยหกสิบเก้า พร้อมข้อมูลผู้โอนและผู้รับโอนของแต่ละรายการและเอกสารประกอบทั้งหมด';
assert.ok(longName.length >= 120);
assert.equal(stampLine('ล.๗', 'สำเนา'), 'พยานเอกสารหมายเลข ล.๗  ชื่อพยาน สำเนา');
const fitsBox = (r, box) => meas(r.lines[0], r.fs) + 2 * 0.6 * r.fs <= box + 1e-9;
const shortR = fitStampLine(stampLine('ล.๗', 'สั้น'), 2000, meas, { fs: 18 });
assert.deepEqual(shortR.lines, [stampLine('ล.๗', 'สั้น')]); assert.equal(shortR.fs, 18, 'ข้อความสั้นใช้ขนาดปกติ ไม่ขยาย');
// กรอบแนวตั้ง (A4 595pt − ขอบ) และแนวนอน (842pt − ขอบ) · ชื่อยาว 1×–6×
for (const box of [571, 818, 300]) {
  for (const rep of [1, 2, 6]) {
    const text = stampLine('จ.๑๒๓', Array(rep).fill(longName).join(' '));
    const r = fitStampLine(text, box, meas, { fs: 18, smallFs: STAMP_SMALL_PT });
    assert.equal(r.lines.length, 1, 'บรรทัดเดียวเสมอ');
    assert.equal(r.lines[0], text, 'ข้อความครบทุกตัว ไม่ตัด ไม่ใส่ “…”');
    assert.ok(fitsBox(r, box), `ไม่ล้นกรอบ ${box}`);
    assert.ok(r.fs < 18, 'ยาวเกิน = ลดขนาด');
    assert.ok(fitStampLine(text, box, meas, { fs: r.fs * 1.03 }).fs < r.fs * 1.03, 'ใหญ่กว่านี้อีกนิดก็ล้น = ใช้ความกว้างเกือบเต็มกรอบ');
    assert.equal(r.small, r.fs < STAMP_SMALL_PT);
  }
}
const land = fitStampLine(stampLine('จ.๑', longName), 818, meas, { fs: 18 }), port = fitStampLine(stampLine('จ.๑', longName), 571, meas, { fs: 18 });
assert.ok(land.fs > port.fs, 'หน้าแนวนอนกว้างกว่า ตัวอักษรใหญ่กว่า');
assert.equal(cleanTypedFileName('รายงาน.PDF'), 'รายงาน.pdf'); assert.equal(cleanTypedFileName('  '), 'พยานเอกสาร.pdf');
assert.equal(fmtBytes(512), '512 ไบต์'); assert.equal(fmtBytes(2.3 * 1048576), '2.30 MB'); assert.equal(fmtBytes(150 * 1024), '150 KB');

// เลขคดี: เลขแดงมาก่อนเลขดำ · ไม่มี = ว่าง
const k = newCase('criminal'); assert.equal(caseFileLabel(k), '');
k.caseNoBlack = 'อ.123'; k.caseYearBlack = '2569'; assert.equal(caseFileLabel(k), 'อ.๑๒๓-๒๕๖๙');
k.caseNoRed = 'อ.456'; k.caseYearRed = '2570'; assert.equal(caseFileLabel(k), 'อ.๔๕๖-๒๕๗๐');
k.caseNoBlack = 'อ.123/2569'; k.caseNoRed = ''; k.caseYearBlack = ''; assert.equal(caseFileLabel(k), 'อ.๑๒๓-๒๕๖๙', 'พิมพ์ปีติดเลขก็แยกให้');

// ตัวประกอบ PDF: โครงสร้างถูกต้อง xref ตรง ชื่อเรื่อง UTF-16
const jpg = (n) => new Uint8Array([0xff, 0xd8, ...Array(n).fill(7), 0xff, 0xd9]);
const pdf = buildPdfFromJpegs([{ w: 595.28, h: 841.89, jpeg: jpg(10), iw: 100, ih: 141 }, { w: 300, h: 200, jpeg: jpg(20), iw: 50, ih: 33 }], { title: 'พยาน 𝒜' });
const txt = Buffer.from(pdf).toString('latin1');
assert.ok(txt.startsWith('%PDF-1.4')); assert.ok(txt.trimEnd().endsWith('%%EOF'));
assert.match(txt, /\/Count 2/); assert.match(txt, /\/Filter \/DCTDecode \/Length 14/); assert.match(txt, /\/Filter \/DCTDecode \/Length 24/);
const xr = +/startxref\n(\d+)/.exec(txt)[1]; assert.equal(txt.slice(xr, xr + 4), 'xref');
const ents = [...txt.slice(xr).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => +m[1]);
ents.forEach((off, i) => assert.equal(txt.slice(off, off + String(i + 1).length + 6), `${i + 1} 0 obj`, `xref ชี้ถูกที่ object ${i + 1}`));
assert.match(txt, /\/Title <FEFF[0-9A-F]+>/);
console.log('wit-stamp: ok');
