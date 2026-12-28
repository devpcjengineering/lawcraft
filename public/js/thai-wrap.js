// กันคำไทยขาดกลางคำตอนขึ้นบรรทัดใหม่ (ตัวอย่างหน้าจอ + PDF)
// เบราว์เซอร์ตัดคำไทยด้วยพจนานุกรม พอเจอชื่อคนที่ไม่รู้จักจะตัดผิดลามไปถึงคำข้างหน้า เช่น “จับกุมนายณัฐวัฒน์” → จับ|กุ|มนายณัฐ|วัฒน์
// วิธีแก้: หาคำที่ต้องอยู่ติดกัน (คำประสมที่ใช้บ่อยในเอกสารศาล + ชื่อ/นามสกุลหลังคำนำหน้า) แล้วห่อด้วย <span class="nb"> และใส่ <wbr> ตรงรอยต่อคำที่ถูกต้อง

const WORDS = `จับกุม ควบคุม ประชุม คุมขัง เจ้าหน้าที่ เจ้าพนักงาน พนักงานสอบสวน พนักงานอัยการ เจ้าของ เจ้าหนี้ ลูกหนี้
ผู้เสียหาย ผู้ต้องหา ผู้ต้องขัง ผู้กล่าวหา ผู้ถูกกล่าวหา ผู้พิพากษา ผู้จับกุม ผู้รับมอบอำนาจ ผู้มอบอำนาจ ผู้รับมอบฉันทะ ผู้ร้อง ผู้คัดค้าน ผู้กระทำ ผู้ตาย ผู้เช่า ผู้ให้เช่า ผู้กู้ ผู้ให้กู้ ผู้ค้ำประกัน ผู้จัดการ ผู้เชี่ยวชาญ ผู้ใหญ่บ้าน ผู้ใด ผู้อื่น
กองกำกับการ กองบังคับการ กองบัญชาการ ผู้กำกับการ ผู้บังคับการ ผู้บัญชาการ กำกับการ สถานีตำรวจ สอบสวนกลาง สอบสวน
บัญชีพยาน พยานหลักฐาน พยานเอกสาร พยานวัตถุ พยานบุคคล หลักฐาน สืบพยาน หมายเรียก หมายจับ หมายค้น หมายขัง หมายนัด หมายเลข หมายเหตุ
กฎหมาย จดหมาย เครื่องหมาย ความหมาย มอบหมาย เป้าหมาย นัดหมาย ได้หมาย ข้อกฎหมาย ประมวลกฎหมาย
คำร้อง คำฟ้อง คำให้การ คำแถลง คำสั่ง คำขอ คำพิพากษา คำเบิกความ คำคัดค้าน คำรับสารภาพ คำบอกกล่าว ถ้อยคำ เบิกความ ข้อความ
ข้อเท็จจริง ข้อกล่าวหา ข้อหา ข้อต่อสู้ ข้อตกลง ข้อพิพาท กล่าวหา กล่าวอ้าง เท็จจริง
ค่าเสียหาย ค่าสินไหมทดแทน ค่าธรรมเนียม ค่าฤชาธรรมเนียม ค่าทนายความ ค่าใช้จ่าย ค่าแฮช สินไหมทดแทน ดอกเบี้ย เสียหาย กู้ยืม ค้ำประกัน ทรัพย์สิน ทรัพย์มรดก อสังหาริมทรัพย์ สังหาริมทรัพย์ ลักทรัพย์ ชิงทรัพย์ ปล้นทรัพย์ วิ่งราวทรัพย์ รีดเอาทรัพย์ ฉ้อโกง ยักยอก บุกรุก หมิ่นประมาท
รับสารภาพ ปฏิเสธ ปล่อยชั่วคราว อุทธรณ์ ฎีกา ทนายความ ทนายจำเลย ทนายโจทก์
พระราชบัญญัติ พระราชกำหนด พระราชกฤษฎีกา ประกาศกระทรวง วิธีพิจารณา กระบวนพิจารณา กระบวนการ พิจารณาคดี
ความอาญา ความแพ่ง ความเป็นธรรม ความผิด ความเสียหาย ความจริง ความเห็น ความประสงค์ ความยุติธรรม ยุติธรรม ความรับผิด ความประมาท ความยินยอม ความเท็จ
ราชอาณาจักร กรุงเทพมหานคร จังหวัด อำเภอ ตำบล แขวง ข้าพเจ้า ภูมิลำเนา ราชการ
จักรยานยนต์ รถจักรยานยนต์ รถยนต์ บัญชีธนาคาร เลขที่บัญชี ใบอนุญาต ใบอนุญาตขับขี่ บัตรประจำตัว ประจำตัว ลายมือชื่อ ลงลายมือชื่อ มอบอำนาจ มอบฉันทะ
รายงานประจำวัน ประจำวัน ตรวจค้น ตรวจพิสูจน์ ตรวจยึด ตรวจสอบ ตรวจร่างกาย ของกลาง ยาเสพติด เมทแอมเฟตามีน แอมเฟตามีน อาวุธปืน เครื่องกระสุน กระสุนปืน
โรงพยาบาล นิติวิทยาศาสตร์ ลายนิ้วมือ กล้องวงจรปิด วงจรปิด ภาพถ่าย ภาพเคลื่อนไหว วีดีโอ วิดีโอ โทรศัพท์ โทรศัพท์มือถือ คอมพิวเตอร์ อิเล็กทรอนิกส์ เว็บไซต์ แอปพลิเคชัน
การกระทำ กระทำความผิด กระทำผิด กระทำการ กระทำ การจับกุม การสอบสวน การสืบพยาน การพิจารณา การครอบครอง การดำเนินคดี ดำเนินคดี ดำเนินการ
นัดพร้อม นัดสืบพยาน ไต่สวน มูลฟ้อง ไต่สวนมูลฟ้อง ประทับฟ้อง ประทับรับฟ้อง ยกฟ้อง ถอนฟ้อง ฟ้องแย้ง ฟ้องร้อง ร้องทุกข์ ร้องเรียน กล่าวโทษ
บริษัท ห้างหุ้นส่วน หุ้นส่วน กรรมการ ผู้ถือหุ้น นิติบุคคล สำนักงาน คณะกรรมการ หน่วยงาน มหาวิทยาลัย`.split(/\s+/).filter(Boolean);

const byHead = new Map(); // อักษรสองตัวแรก → คำ (ยาวก่อน)
for (const w of [...new Set(WORDS)].sort((a, b) => b.length - a.length)) { const h = w.slice(0, 2); if (!byHead.has(h)) byHead.set(h, []); byHead.get(h).push(w); }

const TITLE = /(?:นางสาว|เด็กชาย|เด็กหญิง|นาย(?!กรัฐมนตรี|กเทศ|กสภา|กสมาคม|กองค์|กฯ|จ้าง|ทะเบียน|ประกัน|อำเภอ|แพทย์|ตำรวจ|ทหาร|หน้า|ความ)|นาง(?!สาว|พยาบาล|แบบ|รอง)|น\.ส\.|ด\.ช\.|ด\.ญ\.)/y;
// คำที่มักตามหลังชื่อโดยไม่เว้นวรรค → ชื่อจบก่อนคำนี้ (เลือกเฉพาะคำที่ไม่ค่อยเป็นส่วนหนึ่งของชื่อคน)
const AFTER_NAME = /ซึ่ง|เป็น|กับ|และ|หรือ|จำเลย|โจทก์|ผู้|ที่|อายุ|พร้อม|ตาม|ใน|จาก|ให้|พยาน|คดี|เมื่อ|โดย|ถูก|จึง|มิได้|ได้|ไม่|ทนาย|นาย|นางสาว/;
const NAME_MAX = 16; // จำนวนอักษรฐาน — ยาวกว่านี้มักไม่ใช่ชื่อล้วน ปล่อยให้เบราว์เซอร์ตัดตามปกติ
const baseLen = (s) => s.replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, '').length;
const thaiWord = /[\u0e01-\u0e2e\u0e30-\u0e3a\u0e40-\u0e45\u0e47-\u0e4e]+/y;
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

/** ตัดบรรทัดที่ตำแหน่ง i ได้หรือไม่: หลังอักษรไทย (ไม่ใช่สระหน้า) และก่อนพยัญชนะ/สระหน้า */
const canBreak = (s, i) => i > 0 && i < s.length && /[\u0e01-\u0e3a\u0e45-\u0e4e]/.test(s[i - 1]) && /[\u0e01-\u0e2e\u0e40-\u0e44]/.test(s[i]);

function nameAt(s, i) {
  thaiWord.lastIndex = i;
  const m = thaiWord.exec(s);
  if (!m) return 0;
  const cut = m[0].search(AFTER_NAME), name = cut < 0 ? m[0] : m[0].slice(0, cut);
  return name && baseLen(name) <= NAME_MAX ? name.length : 0;
}

/**
 * @param {string} s ข้อความทั้งย่อหน้า
 * @returns {{ keep: [number, number][], brk: number[] }} ช่วงที่ห้ามตัด และตำแหน่งที่ต้องเปิดให้ตัด (เฉพาะจุดที่ตัวตัดคำของเบราว์เซอร์ทำผิด)
 */
export function thaiWrapPoints(s) {
  const found = [];
  for (let i = 0; i < s.length;) {
    TITLE.lastIndex = i;
    const t = /[นเด]/.test(s[i]) && !/[ทเแโใไ]/.test(s[i - 1] || '') && !s.slice(0, i).endsWith('เจ้า') ? TITLE.exec(s) : null;
    if (t) {
      const a = i + t[0].length, gap = /^ ?/.exec(s.slice(a))[0].length, n = nameAt(s, a + gap);
      if (n) {
        let e = a + gap + n;
        if (gap) { found.push([i, a]); found.push([a + gap, e]); } else found.push([i, e]);
        const sp = /^[ \u00a0]+/.exec(s.slice(e)); // นามสกุล = คำถัดไปหลังเว้นวรรค
        const m = sp ? nameAt(s, e + sp[0].length) : 0;
        if (m) { found.push([e + sp[0].length, e + sp[0].length + m]); e += sp[0].length + m; }
        i = e;
      } else { found.push([i, a]); i = a; }
      continue;
    }
    const w = byHead.get(s.slice(i, i + 2))?.find((x) => s.startsWith(x, i));
    if (w) { found.push([i, i + w.length]); i += w.length; } else i++;
  }
  if (!found.length) return { keep: [], brk: [] };
  const cuts = seg ? new Set([...seg.segment(s)].map((x) => x.index)) : null;
  const keep = [], brk = new Set();
  for (const [a, b] of found) {
    let inner = !cuts;
    if (cuts) for (let k = a + 1; k < b && !inner; k++) inner = cuts.has(k);
    if (inner) keep.push([a, b]);
    for (const p of [a, b]) if ((!cuts || !cuts.has(p)) && canBreak(s, p)) brk.add(p);
  }
  return { keep, brk: [...brk].sort((x, y) => x - y) };
}

/** ใส่ตัวกันคำขาดในย่อหน้าและช่องตารางของแผ่นเอกสาร — เรียกก่อนวัดเพื่อแบ่งหน้า (ข้อความไม่เปลี่ยน) */
export function keepThaiWords(root) {
  const d = root.ownerDocument;
  for (const p of root.querySelectorAll('.page .p, .page .tbl td')) {
    if (p.querySelector('.nb, wbr')) continue;
    const tw = d.createTreeWalker(p, 4 /* SHOW_TEXT */), nodes = [];
    let s = '';
    for (let t = tw.nextNode(); t; t = tw.nextNode()) { nodes.push({ t, a: s.length }); s += t.nodeValue; }
    if (!/[\u0e01-\u0e2e]/.test(s)) continue;
    const { keep, brk } = thaiWrapPoints(s);
    if (!keep.length && !brk.length) continue;
    for (const { t, a } of nodes) {
      const v = t.nodeValue, b = a + v.length;
      const ks = keep.filter(([x, y]) => x < b && y > a).map(([x, y]) => [Math.max(x, a), Math.min(y, b)]);
      const bs = new Set(brk.filter((x) => x >= a && x < b));
      if (!ks.length && !bs.size) continue;
      const pts = [...new Set([a, b, ...ks.flat(), ...bs])].sort((x, y) => x - y);
      const frag = d.createDocumentFragment();
      for (let i = 0; i < pts.length - 1; i++) {
        const x = pts[i], y = pts[i + 1], str = v.slice(x - a, y - a);
        if (bs.has(x)) frag.append(d.createElement('wbr'));
        if (ks.some(([k0, k1]) => k0 <= x && y <= k1)) { const sp = d.createElement('span'); sp.className = 'nb'; sp.textContent = str; frag.append(sp); } else frag.append(str);
      }
      t.replaceWith(frag);
    }
  }
}