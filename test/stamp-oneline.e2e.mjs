// ตราประทับพยานเอกสารเป็นบรรทัดเดียวเสมอ — ตรวจด้วยฟอนต์จริงใน Chrome (หน้าแนวตั้ง/แนวนอน ชื่อสั้น/ยาวมาก)
// รัน: เปิดเซิร์ฟเวอร์ในเครื่องก่อน แล้ว BASE=http://localhost:3000 node test/stamp-oneline.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const BASE = process.env.BASE || 'http://localhost:3000';
const exe = process.env.PDF_BROWSER || '/usr/bin/google-chrome';
const b = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
try {
  const p = await b.newPage();
  await p.goto(BASE + '/workspace/', { waitUntil: 'networkidle0' });
  const long = 'สำเนารายการเดินบัญชีธนาคาร นายกันต์กร ตระกูลศรี ตั้งแต่เดือนกันยายน พุทธศักราชสองพันห้าร้อยหกสิบแปด จนถึงเดือนมกราคม พุทธศักราชสองพันห้าร้อยหกสิบเก้า พร้อมข้อมูลผู้โอนและผู้รับโอนของแต่ละรายการ';
  const cases = [['ล.๗', 'สั้น'], ['จ.๑๒', long], ['จ.๑๒๓', long + ' ' + long + ' ' + long], ['จ.ล.๙๙', 'ก'.repeat(300)]];
  const res = await p.evaluate(async (cases) => {
    const m = await import('/js/stamp-engine.js'), sh = await import('/shared/wit-stamp.js');
    const out = [];
    for (const [no, name] of cases) for (const wPt of [595.28, 841.89]) out.push({ no, len: name.length, wPt, ...(await m.measureStamp(sh.stampLine(no, name), wPt)) });
    return out;
  }, cases);
  for (const r of res) {
    assert.equal(r.lines.length, 1, `บรรทัดเดียว (${r.no}, ${r.wPt})`);
    assert.ok(!r.lines[0].includes('…'), 'ไม่มี …');
    assert.ok(r.textW + 2 * r.padX <= r.maxBox + 0.5, `ไม่ล้นกรอบ ${r.textW.toFixed(1)}+pad ≤ ${r.maxBox.toFixed(1)}`);
    if (r.len < 10) assert.equal(Math.round(r.fs), 18, 'ข้อความสั้นใช้ขนาดปกติ');
    else assert.ok(r.fs < 18, 'ข้อความยาว ลดขนาด');
  }
  const land = res.find((r) => r.no === 'จ.๑๒' && r.wPt > 800), port = res.find((r) => r.no === 'จ.๑๒' && r.wPt < 600);
  assert.ok(land.fs > port.fs, 'หน้าแนวนอนตัวอักษรใหญ่กว่า');
  console.log(res.map((r) => `${r.no} ${r.len}ตัว ${r.wPt < 600 ? 'ตั้ง' : 'นอน'} → ${r.fs.toFixed(2)}pt${r.small ? ' (เตือนเล็ก)' : ''}`).join('\n'));
  console.log('stamp-oneline.e2e: ok');
} finally { await b.close(); }
