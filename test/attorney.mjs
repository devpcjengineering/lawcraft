import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { newCase, newParty } from '../shared/model.js';
import { buildDocuments } from '../shared/docs.js';
import { renderDocx } from '../server/render-docx.js';
import JSZip from 'jszip';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcHtml = fs.readFileSync(path.join(here, '../public/js/render-html.js'), 'utf8').split("'/shared/").join(`'${pathToFileURL(path.join(here, '../shared')).href}/`);
const { docsHtml } = await import('data:text/javascript;base64,' + Buffer.from(srcHtml, 'utf8').toString('base64'));

function makeCase() {
  const c = newCase('criminal');
  c.side = 'defendant';
  c.court = 'อาญา';
  c.caseNoBlack = 'คม90'; c.caseYearBlack = '2569';
  c.date = { d: '1', m: '1', y: '2569' };
  const pl = newParty('plaintiff'); pl.kind = 'juristic'; pl.name = 'พนักงานอัยการสำนักงานอัยการคดีค้ามนุษย์ 1 สำนักงานอัยการสูงสุด';
  const df = newParty('defendant'); df.prefix = 'นาย'; df.first = 'ณัฐวัฒน์'; df.last = 'จันทร์สว่าง';
  c.parties = [pl, df];
  c.counsel = {
    ...c.counsel,
    enabled: true, prefix: 'นาย', first: 'นฤเบศน์', last: 'รักษ์วิจิตร',
    license: '1234/2560', idCard: '1101700207030', practice: 'ทั่วราชอาณาจักร',
    address: { ...c.counsel.address, no: '10', moo: '1', road: 'ราชดำเนิน', sub: 'วัดราชบพิธ', district: 'พระนคร', province: 'กรุงเทพมหานคร', zip: '10200' },
    home: { ...c.counsel.home, no: '99', moo: '2', road: 'พหลโยธิน', sub: 'ลาดยาว', district: 'จตุจักร', province: 'กรุงเทพมหานคร', zip: '10900' },
    phone: '02-111-1111', fax: '02-111-1112', email: 'office@example.com',
    homePhone: '081-111-2222', homeFax: '-', homeEmail: 'home@example.com',
    powers: '',
    date: { d: '', m: '', y: '' },
  };
  c.docs = { ...c.docs, attorney: true };
  return c;
}

const data = { formText: {}, layout: {}, templates: {} };
const docsOf = (c) => buildDocuments(c, data, ['attorney']);
const plain = (b) => (b.t === 'slotrow' ? (b.slots || []).map((s) => `${s.label} ${s.value || ''}`).join(' ') : (b.runs ? b.runs.map((r) => r.text || '').join('') : (b.text || '')));

const c = makeCase();
const [d] = docsOf(c);
assert.equal(d.id, 'attorney');
assert.equal(d.fitFront, true, 'ใบแต่งทนายความต้องพอดีหน้าแรก (หมายเหตุอยู่หน้าแรก)');
const i = d.blocks.findIndex((b) => b.t === 'pagebreak');
assert.ok(i > 0, 'มีตัวแบ่งหน้าไปด้านหลัง');
const front = d.blocks.slice(0, i);
const back = d.blocks.slice(i + 1);
const ft = front.map(plain).join('\n');
const bt = back.map(plain).join('\n');

assert.match(ft, /หมายเหตุ/, 'หมายเหตุอยู่หน้าแรก');
assert.equal((ft.match(/หมายเหตุ/g) || []).length, 1, 'หมายเหตุครั้งเดียวบนหน้าแรก');
assert.equal((ft + '\n' + bt).match(/หมายเหตุ/g).length, 1, 'ทั้งฉบับมีหมายเหตุครั้งเดียว');
assert.match(ft, /มาตรา/, 'หมายเหตุอ้างมาตรา ๖๒');
assert.ok(!bt.includes('หมายเหตุ'), 'ด้านหลังไม่มีหมายเหตุซ้ำ');
assert.ok(front.some((b) => b.t === 'flip'), 'หน้าแรกมีเครื่องหมาย (พลิก)');
assert.ok(!back.some((b) => b.t === 'flip'));

assert.equal(back[0].t, 'center');
assert.equal(back[0].text, 'คำรับเป็นทนายความ');
assert.equal(back[0].mid, true, 'หัวข้อคำรับเป็นทนายความขนาดกลาง (20pt)');
assert.ok(!back[0].big, 'หัวข้อไม่ใช้ขนาดใหญ่ 22pt');
assert.match(bt, /ข้าพเจ้า นายนฤเบศน์ รักษ์วิจิตร/);
assert.ok(back.some((b) => b.t === 'idrow' && [...String(b.value||'')].filter((ch) => /[0-9๐-๙]/.test(ch)).length === 13), 'มีช่องเลขประจำตัว ๑๓ หลัก');
assert.match(bt, /ใบอนุญาตให้เป็นทนายความเลขที่ (1234|๑๒๓๔)\/(2560|๒๕๖๐)/);
assert.match(bt, /ได้รับอนุญาตให้ว่าความ ทั่วราชอาณาจักร/);
assert.match(bt, /ที่อยู่ปัจจุบันเลขที่ (99|๙๙)/);
assert.match(bt, /สำนักงานอยู่ที่ (10|๑๐)/);
assert.match(bt, /ขอรับเป็นทนายความของ นายณัฐวัฒน์ จันทร์สว่าง/);
assert.match(bt, /เพื่อดำเนินกระบวนพิจารณาต่อไปตามหน้าที่ในกฎหมาย/);
assert.ok(back.some((b) => b.t === 'sig' && b.lines[0].label === 'ทนายความ'));
assert.match(bt, /คำสั่ง/);
assert.ok(back.some((b) => b.t === 'lines' && b.n === 2), 'คำสั่งมีเส้นว่างสองบรรทัด');
assert.ok(back.some((b) => b.t === 'sig' && b.lines[0].label === 'ผู้พิพากษา'));

// วันที่ใบแต่ง: ว่าง = ใช้วันที่คดี
const court0 = front.find((b) => b.t === 'court');
assert.match(String(court0.day), /^(1|๑)$/);
assert.match(String(court0.year), /^(2569|๒๕๖๙)$/);

// กรอกแค่วัน (เดือน/ปีในฟอร์มแสดงจากวันที่คดีแต่ยังไม่ถูกบันทึก) — ใช้วันที่กรอกกับเดือน/ปีของคดี ไม่ทิ้งทั้งก้อน
c.date = { d: '7', m: '12', y: '2569' };
c.counsel.date = { d: '14', m: '', y: '' };
const [dPartial] = docsOf(c);
const courtP = dPartial.blocks.find((b) => b.t === 'court');
assert.match(String(courtP.day), /^(14|๑๔)$/);
assert.equal(courtP.month, 'ธันวาคม');
assert.match(String(courtP.year), /^(2569|๒๕๖๙)$/);

// ระบุวันที่ใบแต่งเองครบทั้งวัน เดือน ปี
c.counsel.date = { d: '15', m: '6', y: '2570' };
const [d2] = docsOf(c);
const court2 = d2.blocks.find((b) => b.t === 'court');
assert.match(String(court2.day), /^(15|๑๕)$/);
assert.equal(court2.month, 'มิถุนายน');
assert.match(String(court2.year), /^(2570|๒๕๗๐)$/);

// HTML: กล่องเลขประจำตัว + หมายเหตุก่อนตัวแบ่งหน้า
const html = docsHtml([d], {});
assert.match(html, /class="idboxes( sm)?"/);
assert.match(html, /class="idb"/);
const noteAt = html.indexOf('หมายเหตุ');
const pbAt = html.indexOf('class="pb"');
const acceptAt = html.indexOf('คำรับเป็นทนายความ');
assert.ok(noteAt > 0 && pbAt > noteAt, 'HTML หมายเหตุอยู่ก่อนตัวแบ่งหน้า');
assert.ok(acceptAt > pbAt, 'HTML คำรับเป็นทนายความอยู่หลังตัวแบ่งหน้า');
assert.equal((html.match(/หมายเหตุ/g) || []).length, 1);

// Word: ลำดับเดียวกัน และขึ้นหน้าใหม่
const buf = await renderDocx([d2], 'ใบแต่งทนาย', { all: {}, forms: {} });
const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
const texts = [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
const n1 = texts.indexOf('หมายเหตุ');
const n2 = texts.indexOf('คำรับเป็นทนายความ');
assert.ok(n1 >= 0 && n2 > n1, 'Word: หมายเหตุก่อนคำรับเป็นทนายความ');
assert.equal((texts.match(/หมายเหตุ/g) || []).length, 1, 'Word มีหมายเหตุครั้งเดียว');
assert.match(xml, /w:br [^>]*w:type="page"/, 'Word มีตัวแบ่งหน้า');
assert.match(texts, /เลขประจำตัวประชาชน/);
assert.match(texts, /๑๕|มิถุนายน/);
const afterAccept = texts.slice(texts.indexOf('คำรับเป็นทนายความ'));
const idDigits = [...afterAccept].filter((ch) => /[0-9๐-๙]/.test(ch)).join('');
assert.ok(idDigits.includes('๑๑๐๑๗๐๐๒๐๗๐๓๐') || idDigits.includes('1101700207030'), 'Word มีเลขประจำตัวในช่อง');

console.log('attorney ok');

// ด้านหลังว่าง: ช่องที่ไม่ได้กรอกเป็นจุดไข่ปลาให้เขียนเติม ; คำสั่ง/ผู้พิพากษาอยู่กึ่งกลาง
{
  const ce = makeCase();
  ce.counsel = { ...newCase('criminal').counsel, enabled: true };
  const [de] = docsOf(ce);
  const k = de.blocks.findIndex((b) => b.t === 'pagebreak');
  const bk = de.blocks.slice(k + 1);
  const name = bk.find((b) => b.t === 'slotrow' && (b.slots || []).some((s) => s.label === 'ข้าพเจ้า'));
  assert.ok(name && !name.slots[0].value && name.slots[0].emptyLen >= 60, 'ชื่อว่าง = จุดไข่ปลายาว (ไม่ใช่ "นาย")');
  const rows = bk.filter((b) => b.t === 'slotrow');
  assert.ok(rows.length >= 12, `ช่องว่างเป็นแถวจุดไข่ปลาครบ (${rows.length})`);
  for (const b of rows) {
    for (const s of b.slots) {
      if (s.label.includes('ขอรับเป็นทนายความของ')) {
        assert.match(s.value, /ณัฐวัฒน์/, 'ชื่อผู้แต่งมาจากคู่ความในคดี');
      } else {
        assert.equal(s.value, '', 'ช่องที่ไม่ได้กรอกต้องว่าง: ' + s.label);
      }
    }
  }
  const idr = bk.find((b) => b.t === 'idrow');
  assert.equal(String(idr.value), '', 'เลขประจำตัวว่าง = ช่องว่าง ๑๓ ช่อง');
  const html = docsHtml([de], {});
  const boxes = html.match(/<span class="idb"><\/span>/g) || [];
  assert.equal(boxes.length, 13, 'HTML มีช่องว่าง ๑๓ ช่อง');
  const ci = bk.findIndex((b) => b.t === 'center' && b.text === 'คำสั่ง');
  assert.ok(ci > 0, 'หัวข้อคำสั่งกึ่งกลาง');
  const judge = bk.find((b) => b.t === 'sig' && b.lines[0].label === 'ผู้พิพากษา');
  assert.ok(!judge.center, 'ลายมือชื่อผู้พิพากษาชิดขวา ไม่กึ่งกลาง');
  assert.ok(!html.includes('sig-c'), 'HTML ผู้พิพากษาไม่ใช้คลาสกึ่งกลาง');
  assert.ok(bk.some((b) => b.t === 'lines' && b.center), 'เส้นคำสั่งกึ่งกลาง');
  assert.match(html, /dline dline-c/);
  assert.match(html, /class="slotrow"/);
  assert.ok((html.match(/class="dots tail"/g) || []).length >= 12, 'HTML จุดไข่ปลาท้ายช่องยืดเต็มแถว');
  assert.match(html, /p center mid b u">คำรับเป็นทนายความ/);
  const buf = await renderDocx([de], 'ใบแต่งทนายว่าง', { all: {}, forms: {} });
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml').async('string');
  const jIdx = xml.indexOf('ผู้พิพากษา');
  const pStart = xml.lastIndexOf('<w:p', jIdx);
  assert.ok(!/w:jc w:val="center"/.test(xml.slice(pStart, jIdx)), 'Word ผู้พิพากษาไม่กึ่งกลาง');
}

// ชื่อที่กรอกแล้วต้องเว้นจุดไข่ปลาหลังคำว่าข้าพเจ้า และหัวข้อขนาดกลาง
{
  const [df] = docsOf(makeCase());
  const html = docsHtml([df], {});
  const backHtml = html.slice(html.indexOf('คำรับเป็นทนายความ'));
  assert.match(backHtml, /slot-lab">ข้าพเจ้า <\/span><span class="slot-fill">/, 'มีรางจุดไข่ปลาหลังข้าพเจ้า');
  assert.match(backHtml, /dots lead/, 'เว้นจุดไข่ปลาหลังข้าพเจ้าก่อนชื่อ');
  assert.match(html, /p center mid b u">คำรับเป็นทนายความ/);
  assert.ok(!backHtml.slice(0, 200).includes(' big'), 'หัวข้อด้านหลังไม่ใช้คลาส big');
  const judge = df.blocks.find((b) => b.t === 'sig' && b.lines[0].label === 'ผู้พิพากษา');
  const atty = df.blocks.find((b) => b.t === 'sig' && b.lines[0].label === 'ทนายความ');
  assert.ok(!judge.center && !atty.center, 'ลงชื่อทนายความและผู้พิพากษาชิดขวาแบบเดียวกัน');
  const frontHtml = html.slice(0, html.indexOf('คำรับเป็นทนายความ'));
  // หน้าแรกตามแบบ ๙: ช่องจุดเฉพาะชื่อผู้แต่ง / ชื่อทนาย / เลขใบอนุญาต ; ข้อความอื่นไม่ขีดจุดใต้
  assert.match(frontHtml, /slot-lab">ข้าพเจ้า <\/span>/, 'ข้าพเจ้า …ชื่อ… เป็นช่องจุด');
  assert.match(frontHtml, /slot-lab">ขอแต่งให้ <\/span>/, 'ขอแต่งให้ …ชื่อทนาย… เป็นช่องจุด');
  assert.match(frontHtml, /slot-lab">ทนายความใบอนุญาตที่ <\/span>/, 'เลขใบอนุญาตเป็นช่องจุด');
  assert.ok(!frontHtml.includes('edge-fill'), 'ไม่ขีดจุดใต้ทั้งบรรทัด');
  assert.ok(!/เลขประจำตัวประชาชน/.test(frontHtml), 'หน้าแรกไม่พิมพ์รายละเอียดบุคคล');
  assert.match(frontHtml, /ให้มีอำนาจ (<span class="r val">)?\* /, 'อำนาจเริ่มที่ * (กรอกแล้วขีดจุดใต้ตั้งแต่ *)');
  assert.match(frontHtml, /class="court-stack"/, 'บล็อกศาลใช้กล่องจัดแนวร่วม');
  assert.match(frontHtml, /class="court-sk">ศาล /, 'บรรทัดศาลอยู่ในแถวร่วม');
  assert.match(frontHtml, /class="court-sk">ความ /, 'บรรทัดความอยู่ในแถวร่วม');
  const css = fs.readFileSync(path.join(here, '../public/css/doc.css'), 'utf8');
  const slot = css.slice(css.indexOf('.page .slot-fill {'), css.indexOf('.page .slot-fill .strut'));
  assert.match(slot, /border-bottom:\s*1px dotted/, 'รางจุดไข่ปลาพิมพ์ด้วยเส้นขอบ (จุดเล็ก 1px)');
  assert.doesNotMatch(slot, /background-image/, 'รางจุดไข่ปลาไม่ใช้ภาพพื้นหลัง');
  const edge = css.slice(css.indexOf('.page .p.edge-fill {'), css.indexOf('.page .p.edge-fill .edge-run'));
  assert.doesNotMatch(edge, /background-image/, 'ย่อหน้ายืดจุดไม่ใช้ภาพพื้นหลัง');
  assert.match(css, /print-color-adjust:\s*exact/, 'สำรองให้พิมพ์สี/เส้นตามต้นฉบับ');
  assert.match(css, /--dot-gap:\s*0\.14em/, 'ระยะเส้นจุดใต้เส้นฐาน');
  assert.match(css, /text-underline-offset:\s*var\(--dot-gap/, 'เส้นใต้ค่าที่กรอกอยู่ใต้ตัวอักษร');
  assert.match(slot, /padding-bottom:\s*1px/, 'รางจุดไข่ปลาชิดใต้ตัวอักษร');
}

console.log('attorney empty-back ok');

// คดีแพ่ง: ความ แพ่ง (ค่าเริ่มต้น) / พินัย
{
  const cv = makeCase();
  cv.type = 'civil';
  const kindOf = (x) => docsOf(x)[0].blocks.find((b) => b.t === 'court').kind;
  assert.equal(kindOf(cv), 'แพ่ง');
  cv.civilKind = 'พินัย';
  assert.equal(kindOf(cv), 'พินัย');
  cv.type = 'criminal';
  assert.equal(kindOf(cv), 'อาญา', 'คดีอาญาไม่ใช้ค่าพินัย');
  console.log('civil kind ok');
}


// ที่อยู่สำนักงาน = ที่อยู่ปัจจุบัน (ติดต่อสำนักงานที่ว่างใช้ของที่อยู่ปัจจุบัน)
{
  const c = newCase('civil');
  c.parties = [{ ...newParty('plaintiff'), first: 'ก' }, { ...newParty('defendant'), first: 'ข' }];
  c.counsel = { ...c.counsel, enabled: true, first: 'มนิธรา', last: 'ม', officeSame: true, home: { ...c.counsel.home, no: '99/1', province: 'เลย' }, address: { ...c.counsel.address, no: '5' }, homePhone: '0811111111' };
  const rows = () => buildDocuments(c, { formText: {}, layout: {}, templates: { motions: [] } }, ['attorney'])[0].blocks.filter((b) => b.t === 'slotrow').map((b) => b.slots[0]);
  const office = () => rows().find((s) => s.label === 'สำนักงานอยู่ที่').value;
  assert.equal(office(), '๙๙/๑', 'เลือกที่อยู่เดียวกัน = ใช้ที่อยู่ปัจจุบัน');
  assert.equal(rows().filter((s) => s.label === 'โทรศัพท์').map((s) => s.value).join(','), '๐๘๑๑๑๑๑๑๑๑,๐๘๑๑๑๑๑๑๑๑');
  c.counsel.officeSame = false;
  assert.equal(office(), '๕', 'ไม่เลือก = ที่อยู่สำนักงานเดิม');
  console.log('office same ok');
}