// ทดสอบจัดอันดับเอกสาร ส่วนหัวคดี การตัดหัวแบบพิมพ์ และการตรวจทาน — ไม่เรียก OpenTyphoon
import assert from 'node:assert/strict';
import { newCase, newParty, uid } from '../shared/model.js';
import {
  headerFromCase, caseDocuments, selectVerbatim, motionBodyFromDraft, stripStandaloneClosing,
  localVerify, parseRequestedNames, parseExcludedNames, detectKind, toThaiDigitsSafe,
} from '../shared/petition-ai.js';

const c = newCase('criminal');
c.court = 'ศาลอาญา (แผนกคดีค้ามนุษย์)';
c.caseNoBlack = 'คม90';
c.caseYearBlack = '2569';
const pl = newParty('plaintiff');
pl.kind = 'juristic';
pl.name = 'พนักงานอัยการสำนักงานอัยการคดีค้ามนุษย์';
const df = newParty('defendant');
df.prefix = 'นาย';
df.first = 'ณัฐวัฒน์';
df.last = 'จันทร์สว่าง';
df.address = { no: '1', road: 'ทดสอบ', sub: 'อนุสาวรีย์', district: 'บางเขน', province: 'กรุงเทพมหานคร', zip: '10220' };
c.parties = [pl, df];
c.motions = [{ id: uid(), kind: 'คำร้อง', title: 'ขอให้ศาลออกหมายเรียกเอกสาร', text: 'ขอให้ศาลออกหมายเรียกเอกสารจากผู้ครอบครองดังนี้\n\nผอ.สำนักอำนวยการประจำศาลอาญามีนบุรี ที่อยู่ ศาลอาญามีนบุรี เลขที่ ๓๓๕ ถนนสีหบุรานุกิจ แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร รหัสไปรษณีย์ ๑๐๕๑๐\n\nนางสาวรัชฎาพร วงศ์ปันง้าว ที่อยู่ ศาลอาญามีนบุรี เลขที่ ๓๓๕ ถนนสีหบุรานุกิจ แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร รหัสไปรษณีย์ ๑๐๕๑๐\n\nนางสาวธัญชนก ศรีสง่า ที่อยู่ บ้านเลขที่ ๓๗/๑๐๖ ซอยลาดปลาเค้า ๖๒ แขวงอนุสาวรีย์ เขตบางเขน กรุงเทพมหานคร' }];
c.facts = [{ id: uid(), text: 'จำเลยถูกกล่าวหาตามคำฟ้อง' }];

const h = headerFromCase(c);
assert.equal(h.black, 'คม๙๐/๒๕๖๙');
assert.match(h.court, /ศาลอาญา/);
assert.match(h.plaintiff, /อัยการ/);
assert.match(h.defendant, /ณัฐวัฒน์/);
assert.equal(h.nature, 'อาญา');

const docs = caseDocuments(c);
assert.ok(docs.some((d) => d.name.includes('ข้อมูลสำนวน')));
assert.ok(docs.some((d) => /คำร้อง/.test(d.name) && /ธัญชนก/.test(d.text)));
assert.ok(docs.some((d) => /คำฟ้อง/.test(d.name)));

const query = 'คำร้องวางเงินค่านำหมาย EMS 80 บาท 9 ที่ นางสาวธัญชนก ศรีสง่า';
const { verbatim, ranked } = selectVerbatim(docs, query);
assert.ok(ranked[0].score > 0);
assert.ok(verbatim.some((d) => /ธัญชนก/.test(d.text)), 'เอกสารที่มีรายชื่อต้องถูกดึงมาทั้งฉบับ');

const note = 'วางเงินค่านำหมายไปรษณีย์ด่วนพิเศษ (EMS) แห่งละ ๘๐ บาท รวม ๙ แห่ง เป็นเงิน ๗๒๐ บาท ไม่รวมผู้เชี่ยวชาญ ผศ.อัครเดช และไม่รวมผู้รับที่อยู่ต่างประเทศ (X และ OnlyFans) ผู้รับ ๙ ที่คือ ผอ.สำนักอำนวยการประจำศาลอาญามีนบุรี, นางสาวรัชฎาพร วงศ์ปันง้าว, ผกก.๔ บก.ปคม., นิติบุคคลอาคารชุดเดอะ เบส สะพานใหม่, ธนาคารกสิกรไทย, AIS, Bolt, ศูนย์ป้องกันและปราบปรามการทรมานฯ, นางสาวธัญชนก ศรีสง่า';
const requested = parseRequestedNames(note);
assert.ok(requested.includes('นางสาวธัญชนก ศรีสง่า'), requested.join('|'));
assert.ok(requested.includes('AIS'));
const excluded = parseExcludedNames(note);
assert.ok(excluded.some((x) => /อัครเดช/.test(x)), excluded.join('|'));
assert.ok(excluded.includes('X') || excluded.includes('OnlyFans'));
assert.ok(!excluded.some((x) => /ธัญชนก/.test(x)), 'รายชื่อที่ขอไม่ควรถูกตัดออก');

const rawFull = `คำร้อง
คดีหมายเลขดำที่ คม90/2569
ศาล ศาลอาญา (แผนกคดีค้ามนุษย์)
ระหว่าง พนักงานอัยการ โจทก์ กับ นายณัฐวัฒน์ จันทร์สว่าง จำเลย
ข้าพเจ้า นายณัฐวัฒน์ จันทร์สว่าง จำเลย ขอยื่นคำร้องต่อศาล มีข้อความดังนี้

เรื่อง: วางเงินค่านำหมายไปรษณีย์ด่วนพิเศษ (EMS)
---
ข้อ ๑. จำเลยขอวางเงินค่านำหมายไปรษณีย์ด่วนพิเศษ (EMS) แห่งละ ๘๐ บาท รวม ๙ แห่ง เป็นเงิน ๗๒๐ บาท

ข้อ ๒. ผู้รับหมายได้แก่ นางสาวธัญชนก ศรีสง่า ที่อยู่ (……)

ข้อ ๓. ไม่รวมผู้เชี่ยวชาญ ผศ.อัครเดช และไม่รวมผู้รับที่อยู่ต่างประเทศ (X และ OnlyFans)

ควรมิควรแล้วแต่จะโปรด
ลงชื่อ ณัฐวัฒน์ จำเลย
แหล่งที่มาของข้อเท็จจริง
- คำร้องเดิม`;

const parsed = motionBodyFromDraft(rawFull);
assert.ok(!/ควรมิควรแล้วแต่จะโปรด/.test(parsed.text));
assert.ok(!/ลงชื่อ/.test(parsed.text));
assert.ok(!/แหล่งที่มา/.test(parsed.text));
assert.equal(parsed.title, 'วางเงินค่านำหมายไปรษณีย์ด่วนพิเศษ (EMS)');
assert.match(parsed.text, /ขอวางเงิน/);
assert.ok(!/คดีหมายเลขดำ/.test(parsed.text));
assert.ok(!/ข้าพเจ้า/.test(parsed.text), 'ต้องตัดคำขึ้นต้นที่โมเดลเขียนซ้ำ');
assert.equal(detectKind('คำร้องวางเงินค่านำหมาย', parsed.title), 'คำร้อง');

const rawFilerLead = `ข้าพเจ้า นายนฤเบศน์ รักษ์วิจิตร ผู้รับมอบอำนาจจำเลย อายุ ๒๕ ปี อาชีพ นักธุรกิจ เลขประจำตัวประชาชน ๑-๔๐๙๙-๐๒๙๗๔-๔๙-๔ โทรศัพท์ ๐๖๑-๖๓๘-๐๔๒๐ ไปรษณีย์อิเล็กทรอนิกส์ narubet.rak@gmail.com
ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้

เรื่อง: ขอเลื่อนนัด
---
ข้อ ๑. จำเลยขอเลื่อนนัดพิจารณา`;
const parsedLead = motionBodyFromDraft(rawFilerLead);
assert.equal(parsedLead.title, 'ขอเลื่อนนัด');
assert.ok(!/ข้าพเจ้า/.test(parsedLead.text));
assert.ok(!/ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้/.test(parsedLead.text));
assert.ok(!/narubet\.rak@gmail.com/.test(parsedLead.text));
assert.match(parsedLead.text, /ข้อ ๑\. จำเลยขอเลื่อนนัดพิจารณา/);

const rawDefLead = `ข้าพเจ้า นายณัฐวัฒน์ จันทร์สว่าง จำเลย เลขประจำตัวประชาชน ๑-๔๒๙๙-๐๐๖๐๘-๐๗-๕ เชื้อชาติ
ไทย สัญชาติ ไทย อาชีพ นักศึกษา อายุ ๑๙ ปี อยู่บ้านเลขที่ ๑๑๙/๑ หมู่ที่ - ถนน เลย-เชียงคาน ตรอก/ซอย -
ตำบล กุดป่อง อำเภอ เมืองเลย จังหวัด เลย รหัสไปรษณีย์ ๔๒๐๐๐ โทรศัพท์ ๐๙๓-๗๕๓-๕๔๐๗ โทรสาร -
ไปรษณีย์อิเล็กทรอนิกส์ cheerga50@gmail.com
ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้

เรื่อง: ขอแก้ไขบัญชีพยาน
---
ข้อ ๑. จำเลยขอแก้ไขประเภทพยาน`;
const parsedDefLead = motionBodyFromDraft(rawDefLead);
assert.equal(parsedDefLead.title, 'ขอแก้ไขบัญชีพยาน');
assert.ok(!/ข้าพเจ้า/.test(parsedDefLead.text));
assert.ok(!/ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้/.test(parsedDefLead.text));
assert.ok(!/cheerga50@gmail.com/.test(parsedDefLead.text));
assert.match(parsedDefLead.text, /ข้อ ๑\. จำเลยขอแก้ไขประเภทพยาน/);

const rawOfLead = `ข้าพเจ้า นายนฤเบศน์ รักษ์วิจิตร ผู้รับมอบอำนาจจำเลย ของ นายณัฐวัฒน์ จันทร์สว่าง อายุ ๒๕ ปี
ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้

ข้อ ๑. เนื้อหา`;
const parsedOfLead = motionBodyFromDraft(rawOfLead);
assert.ok(!/ข้าพเจ้า/.test(parsedOfLead.text));
assert.ok(!/ของ นายณัฐวัฒน์/.test(parsedOfLead.text));
assert.match(parsedOfLead.text, /ข้อ ๑\. เนื้อหา/);


const issues = localVerify(parsed.text, docs, note, h);
const fail = issues.filter((x) => !x.ok);
assert.ok(fail.some((x) => /ธัญชนก/.test(x.item) || /ที่อยู่/.test(x.detail)), 'ต้องจับที่อยู่ที่เว้นว่างทั้งที่มีในต้นทาง');
assert.ok(fail.some((x) => /อัครเดช|ตัดออก/.test(x.item + x.detail)), 'ต้องจับรายการที่ผู้ใช้ให้ตัดออก');

const good = `ข้อ ๑. จำเลยขอวางเงินค่านำหมายไปรษณีย์ด่วนพิเศษ (EMS) แห่งละ ๘๐ บาท รวม ๙ แห่ง เป็นเงิน ๗๒๐ บาท ถึงผู้รับดังนี้

ข้อ ๒. ผอ.สำนักอำนวยการประจำศาลอาญามีนบุรี ที่อยู่ ศาลอาญามีนบุรี เลขที่ ๓๓๕ ถนนสีหบุรานุกิจ แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร รหัสไปรษณีย์ ๑๐๕๑๐

ข้อ ๓. นางสาวรัชฎาพร วงศ์ปันง้าว ที่อยู่ ศาลอาญามีนบุรี เลขที่ ๓๓๕ ถนนสีหบุรานุกิจ แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร รหัสไปรษณีย์ ๑๐๕๑๐

ข้อ ๔. ผกก.๔ บก.ปคม.

ข้อ ๕. นิติบุคคลอาคารชุดเดอะ เบส สะพานใหม่

ข้อ ๖. ธนาคารกสิกรไทย

ข้อ ๗. AIS

ข้อ ๘. Bolt

ข้อ ๙. ศูนย์ป้องกันและปราบปรามการทรมานฯ

ข้อ ๑๐. นางสาวธัญชนก ศรีสง่า ที่อยู่ บ้านเลขที่ ๓๗/๑๐๖ ซอยลาดปลาเค้า ๖๒ แขวงอนุสาวรีย์ เขตบางเขน กรุงเทพมหานคร`;
const okIssues = localVerify(good, docs, note, h);
const bad = okIssues.filter((x) => !x.ok);
assert.equal(bad.length, 0, bad.map((x) => x.item + ' ' + x.detail).join('; '));
assert.ok(okIssues.some((x) => x.ok && /ธัญชนก/.test(x.item)));

assert.equal(toThaiDigitsSafe('คม90/2569'), 'คม๙๐/๒๕๖๙');

{
  const withClose = motionBodyFromDraft(`เรื่อง: ขอเลื่อนนัด
---
ข้อ ๑. จำเลยติดภารกิจ จึงขอศาลได้โปรดอนุญาตให้เลื่อนนัดพิจารณา

ขอศาลได้โปรดอนุญาต
ควรมิควรแล้วแต่จะโปรด`);
  assert.match(withClose.text, /จึงขอศาลได้โปรดอนุญาตให้เลื่อนนัดพิจารณา/);
  assert.ok(!/^ขอศาลได้โปรดอนุญาต\s*$/m.test(withClose.text), 'ต้องตัดบรรทัดปิดท้ายมาตรฐานที่โมเดลใส่ซ้ำ');
  assert.ok(!/ควรมิควรแล้วแต่จะโปรด/.test(withClose.text));

  const custom = motionBodyFromDraft(`ข้อ ๑. ข้อความ\n\nขอศาลได้โปรดมีคำสั่งตามคำร้อง`, { closingText: 'ขอศาลได้โปรดมีคำสั่งตามคำร้อง' });
  assert.ok(!/ขอศาลได้โปรดมีคำสั่งตามคำร้อง/.test(custom.text));
  assert.match(custom.text, /ข้อ ๑\. ข้อความ/);

  const off = motionBodyFromDraft('ข้อ ๑. ข้อความ\n\nขอศาลได้โปรดอนุญาต', { closingOff: true });
  assert.ok(!/ขอศาลได้โปรดอนุญาต/.test(off.text));

  assert.equal(stripStandaloneClosing('ข้อ ๑. จึงขอศาลได้โปรดอนุญาตให้เลื่อนนัด', 'ขอศาลได้โปรดอนุญาต').trim(), 'ข้อ ๑. จึงขอศาลได้โปรดอนุญาตให้เลื่อนนัด');
}

console.log('petition-ai ok');
