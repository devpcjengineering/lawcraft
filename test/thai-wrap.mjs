// คำไทยทุกคำต้องไม่ขาดกลางคำตอนขึ้นบรรทัดใหม่ (public/js/thai-wrap.js)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { thaiWrapPoints, setThaiWords } from '../public/js/thai-wrap.js';
const cut = (s) => { const b = new Set(thaiWrapPoints(s, true).brk); return [...s].reduce((o, c, i) => o + (b.has(i) ? '|' : '') + c, ''); };
assert.match(cut('กรณีจับกุมนายณัฐวัฒน์'), /\|จับกุม\|นายณัฐวัฒน์$/); // ก่อนโหลดพจนานุกรมก็ต้องไม่ขาด
setThaiWords(fs.readFileSync(new URL('../public/thai-words.txt', import.meta.url), 'utf8'));
for (const want of ['กรณี|จับกุม|นายณัฐวัฒน์', 'ข้อความ|ผิดพลาด|ใน|กฎหมาย|เรียก|ว่า', 'การกระทำ|ของ|จำเลย|เป็น|ความผิด|ฐาน|มี|เมทแอมเฟตามีน', 'ประชุม|นายณัฐวุฒิ|ซึ่ง|เป็น|กรรมการ', 'ทนายความ|ของ|จำเลย|ควบคุม|นายสมชาย|ได้|ขับ|รถยนต์', 'กองบัญชาการ|ตำรวจ|สอบสวนกลาง']) assert.equal(cut(want.replaceAll('|', '')), want);
// วงเล็บต้องติดกับคำ: “(พยานวัตถุ)” ไม่ทิ้ง “(” ไว้ท้ายบรรทัด
{ const s = 'กรณีนายณัฐวัฒน์ รรก.๓/๒๕๖๙ (พยานวัตถุ) และ (นายสมชาย)', keep = thaiWrapPoints(s, true).keep.map(([a, b]) => s.slice(a, b));
  assert.ok(keep.includes('(พยานวัตถุ)') && keep.includes('(นายสมชาย)'), keep.join('|')); }
console.log('thai-wrap OK');