// กันคำไทยขาดกลางคำตอนขึ้นบรรทัดใหม่ (ตัวอย่างหน้าจอ + PDF)
// เบราว์เซอร์ตัดคำไทยด้วยพจนานุกรม พอเจอชื่อคนที่ไม่รู้จักจะตัดผิดลามไปถึงคำข้างหน้า เช่น “จับกุมนายณัฐวัฒน์” → จับ|กุ|มนายณัฐ|วัฒน์
// วิธีแก้: ตัดคำเองทั้งย่อหน้าด้วยพจนานุกรม /thai-words.txt (คำไทยจาก PyThaiNLP words_th, CC0 + ชื่อจังหวัด/อำเภอ/ตำบล) รวมกับคำประสมในเอกสารศาลและชื่อ/นามสกุลหลังคำนำหน้า
// เลือกการตัดที่มีอักษรไม่รู้จักน้อยที่สุด แล้วจำนวนคำน้อยที่สุด → ขึ้นบรรทัดใหม่ได้เฉพาะรอยต่อระหว่างคำเท่านั้น
// คำที่ห้ามขาดห่อด้วย <span class="nb"> และใส่ <wbr> ตรงรอยต่อที่เบราว์เซอร์มองไม่เห็น · คำที่ไม่มีในพจนานุกรมไม่ตัดกลางคำเลย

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
โรงพยาบาล นิติวิทยาศาสตร์ ลายนิ้วมือ กล้องวงจรปิด วงจรปิด ภาพถ่าย ภาพเคลื่อนไหว วีดีโอ วิดีโอ แฮช บอดี้แคม โทรศัพท์ โทรศัพท์มือถือ คอมพิวเตอร์ อิเล็กทรอนิกส์ เว็บไซต์ แอปพลิเคชัน
การกระทำ กระทำความผิด กระทำผิด กระทำการ กระทำ การจับกุม การสอบสวน การสืบพยาน การพิจารณา การครอบครอง การดำเนินคดี ดำเนินคดี ดำเนินการ
นัดพร้อม นัดสืบพยาน ไต่สวน มูลฟ้อง ไต่สวนมูลฟ้อง ประทับฟ้อง ประทับรับฟ้อง ยกฟ้อง ถอนฟ้อง ฟ้องแย้ง ฟ้องร้อง ร้องทุกข์ ร้องเรียน กล่าวโทษ
บริษัท ห้างหุ้นส่วน หุ้นส่วน กรรมการ ผู้ถือหุ้น นิติบุคคล สำนักงาน คณะกรรมการ หน่วยงาน มหาวิทยาลัย`.split(/\s+/).filter(Boolean);

const legal = new Set(WORDS);
let dict = legal, dictPromise = null;
/** โหลดพจนานุกรม (ครั้งเดียว) — โหลดไม่ได้ก็ยังใช้รายการคำด้านบนได้ */
export function loadThaiWords() {
  dictPromise ||= fetch('/thai-words.txt').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); })
    .then(setThaiWords, (e) => { dictPromise = null; console.warn('thai-wrap: โหลดพจนานุกรมไม่สำเร็จ', e); });
  return dictPromise;
}
export function setThaiWords(text) { dict = new Set([...WORDS, ...text.split(/\s+/).filter(Boolean)]); full = true; cache.clear(); }
let full = false;
const cache = new Map(); // ข้อความไทยช่วงหนึ่ง → ตำแหน่งต้นคำ

const TITLE = /(?:นางสาว|เด็กชาย|เด็กหญิง|นาย(?!กรัฐมนตรี|กเทศ|กสภา|กสมาคม|กองค์|กฯ|จ้าง|ทะเบียน|ประกัน|อำเภอ|แพทย์|ตำรวจ|ทหาร|หน้า|ความ)|นาง(?!สาว|พยาบาล|แบบ|รอง)|น\.ส\.|ด\.ช\.|ด\.ญ\.)/y;
// คำที่มักตามหลังชื่อโดยไม่เว้นวรรค → ชื่อจบก่อนคำนี้ (เลือกเฉพาะคำที่ไม่ค่อยเป็นส่วนหนึ่งของชื่อคน)
const AFTER_NAME = /ซึ่ง|เป็น|กับ|และ|หรือ|จำเลย|โจทก์|ผู้|ที่|อายุ|พร้อม|ตาม|ใน|จาก|ให้|พยาน|คดี|เมื่อ|โดย|ถูก|จึง|มิได้|ได้|ไม่|ทนาย|นาย|นางสาว|ขับ|กู้|ยืม|กระทำ|ทำร้าย|กล่าว|แจ้ง|เข้า|อยู่|ต้อง|ว่าจ้าง|ยื่น|ตกลง|ลงลายมือ/;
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

// พยัญชนะล้วนสองตัวที่เป็นคำจริง — คู่อื่นในพจนานุกรม (ตัวย่อ/คำโบราณ เช่น กง มน) ถือว่าไม่รู้จัก ไม่งั้นชื่อเฉพาะถูกหั่นเป็นคำสั้น ๆ
const PAIRS = new Set('กฎ กด กบ กล กอ ขน ขบ ขด ขอ คง คด คน คบ คม คอ งด งบ จด จน จบ จม จอ ชก ชน ชม ดม ตก ตน ตบ ตอ ถก ถด ทน ทอ นก นม บท บน บก บอ ปก ปน ปม ผม ผล ฝน พบ พล พก พอ มด ยก ยอ ยศ รก รถ รบ รส รอ ลง ลด ลบ ลม วง วน ศพ สด สน สม หก หด หน หอ อก อด อบ'.split(' '));
// คำหน้าที่: ถึงอยู่ติดคำที่ไม่รู้จักก็ยังตัดบรรทัดได้
const FUNC = new Set('ที่ ใน และ หรือ ของ กับ แก่ แต่ ต่อ โดย ตาม จาก ให้ ได้ เป็น มี ไม่ ว่า ซึ่ง อัน นี้ นั้น จึง ถึง เพื่อ เมื่อ ณ ก็ คือ แล้ว จะ ไป มา ถ้า หาก จำเลย โจทก์ พยาน ศาล คดี ผู้ นาย นาง ชื่อ ทาง ด้วย กัน อยู่ ยัง ทั้ง แห่ง พร้อม'.split(' '));
const MAXW = 24;
// ตำแหน่งที่คำใหม่เริ่มได้ตามอักขรวิธี: ก่อนพยัญชนะ/สระหน้า ไม่ใช่หลังสระหน้า และไม่ใช่ตัวการันต์ (น์ ธิ์ ธุ์)
const startOk = (s, i) => i === 0 || i === s.length || (/[\u0e01-\u0e2e\u0e40-\u0e44]/.test(s[i]) && !/[\u0e40-\u0e44]/.test(s[i - 1]) && !/^.[\u0e34\u0e38]?\u0e4c/.test(s.slice(i, i + 3)));

/** ตัดข้อความไทยล้วน (ไม่มีช่องว่าง) เป็นคำ → ตำแหน่งเริ่มของคำที่ 2 เป็นต้นไป */
function splitRun(s) {
  const hit = cache.get(s);
  if (hit) return hit;
  const n = s.length, best = new Float64Array(n + 1).fill(Infinity), next = new Int32Array(n + 1), kind = new Uint8Array(n + 1);
  const st = []; for (let i = 0; i <= n; i++) if (startOk(s, i)) st.push(i);
  // คะแนนก้ำกึ่ง: ให้น้ำหนักคำในเอกสารศาล และรอยต่อที่ตัวตัดคำของเบราว์เซอร์เห็นตรงกัน (เป็น|ความผิด ไม่ใช่ เป็นความ|ผิด)
  const icu = seg ? new Set([...seg.segment(s)].map((x) => x.index)).add(n) : null;
  best[n] = 0; // คิดจากท้ายมาต้น ลองคำยาวก่อน: คะแนนเท่ากันเลือกคำแรกที่ยาวกว่า (ข้อความ|ผิดพลาด ไม่ใช่ ข้อ|ความผิดพลาด)
  for (let k = st.length - 2; k >= 0; k--) {
    const a = st[k];
    let far = k + 1; while (far + 1 < st.length && st[far + 1] - a <= MAXW) far++;
    for (let q = far; q > k; q--) {
      const b = st[q], w = s.slice(a, b);
      const known = w === 'ณ' || (b - a > 1 && dict.has(w) && !(/^[\u0e01-\u0e2e]{2}$/.test(w) && !PAIRS.has(w)));
      const c = known ? 1 - (legal.has(w) ? 0.1 : 0) + (icu && !icu.has(b) ? 0.05 : 0) : q === k + 1 ? 4 : 0; // อักษรที่ไม่รู้จัก: ทีละพยางค์ย่อย แพงกว่าคำที่รู้จักมาก
      if (c && best[b] + c < best[a] - 1e-9) { best[a] = best[b] + c; next[a] = b; kind[a] = known ? 1 : 0; }
    }
  }
  const seq = []; for (let a = 0; a < n; a = next[a]) seq.push({ a, b: next[a], k: kind[a] });
  // คำที่ไม่รู้จัก (ชื่อเฉพาะ คำทับศัพท์): รวมช่วงที่ไม่รู้จักติดกัน และคำสั้นข้างเคียงที่ไม่ใช่คำหน้าที่ — น่าจะเป็นส่วนของคำเดียวกัน
  const loose = (w) => !w.k || (w.b - w.a <= 4 && !FUNC.has(s.slice(w.a, w.b)));
  const out = [];
  for (let x = 1; x < seq.length; x++) {
    const p = seq[x - 1], c = seq[x];
    if (!((!p.k && loose(c)) || (!c.k && loose(p)))) out.push(c.a);
  }
  if (cache.size > 20000) cache.clear();
  cache.set(s, out);
  return out;
}

/** ชื่อคน (คำนำหน้า + ชื่อ, นามสกุล) ที่ต้องไม่ขาด */
function namesOf(s) {
  const found = [];
  for (let i = 0; i < s.length;) {
    TITLE.lastIndex = i;
    const t = /[นเด]/.test(s[i]) && !/[ทเแโใไ]/.test(s[i - 1] || '') && !s.slice(Math.max(0, i - 4), i).endsWith('เจ้า') ? TITLE.exec(s) : null;
    if (!t) { i++; continue; }
    const a = i + t[0].length, gap = s[a] === ' ' ? 1 : 0, n = nameAt(s, a + gap);
    if (!n) { i = a; continue; }
    let e = a + gap + n;
    if (gap) found.push([i, a], [a + gap, e]); else found.push([i, e]);
    const sp = /^[ \u00a0]+/.exec(s.slice(e, e + 8)); // นามสกุล = คำถัดไปหลังเว้นวรรค
    const m = sp ? nameAt(s, e + sp[0].length) : 0;
    if (m) { found.push([e + sp[0].length, e + sp[0].length + m]); e += sp[0].length + m; }
    i = e;
  }
  return found;
}

const OPENER = /[([{“‘]/, CLOSER = /[)\]}”’.,;:!?ฯๆ]/;
/**
 * @param {string} s ข้อความทั้งย่อหน้า
 * @param {boolean} [all] ห่อทุกคำ แม้ตัวตัดคำในเครื่องเห็นตรงกันแล้ว (Safari ตัดบรรทัดไม่ตรงกับ Intl.Segmenter เสมอไป)
 * @returns {{ keep: [number, number][], brk: number[] }} ช่วงที่ห้ามตัด และตำแหน่งที่ต้องเปิดให้ตัด
 */
export function thaiWrapPoints(s, all = false) {
  const cuts = seg && !all ? new Set([...seg.segment(s)].map((x) => x.index)) : null;
  const keep = [], brk = new Set();
  const word = (a, b) => {
    let inner = !cuts && b - a > 1;
    if (cuts) for (let k = a + 1; k < b && !inner; k++) inner = cuts.has(k);
    if (inner) keep.push([a, b]);
    for (const p of [a, b]) if ((!cuts || !cuts.has(p)) && canBreak(s, p)) brk.add(p);
  };
  const plain = (a, b) => {
    for (const m of s.slice(a, b).matchAll(/[\u0e01-\u0e2e\u0e30-\u0e3a\u0e40-\u0e45\u0e47-\u0e4e]+/g)) {
      const p = a + m.index, c = [0, ...splitRun(m[0]), m[0].length];
      for (let i = 1; i < c.length; i++) word(p + c[i - 1], p + c[i]);
    }
  };
  let at = 0;
  for (const [a, b] of namesOf(s)) { plain(at, a); word(a, b); at = b; }
  plain(at, s.length);
  // วงเล็บ/เครื่องหมายที่ติดกับคำต้องอยู่บรรทัดเดียวกับคำ: ในช่องตารางคำเป็นกล่อง (inline-block) เบราว์เซอร์จึงตัดหลัง “(” หรือก่อน “)” ได้
  for (const k of keep) {
    while (k[0] > 0 && OPENER.test(s[k[0] - 1])) k[0]--;
    while (k[1] < s.length && CLOSER.test(s[k[1]])) k[1]++;
  }
  return { keep, brk: [...brk].sort((x, y) => x - y) };
}

/** ใส่ตัวกันคำขาดในย่อหน้าและช่องตารางของแผ่นเอกสาร — เรียกก่อนวัดเพื่อแบ่งหน้า (ข้อความไม่เปลี่ยน) */
export function keepThaiWords(root) {
  if (!full) loadThaiWords(); // ยังโหลดไม่เสร็จ: รอบนี้ใช้รายการคำในไฟล์นี้ รอบถัดไปใช้พจนานุกรมเต็ม
  const d = root.ownerDocument, all = !d.defaultView?.CSS?.supports?.('text-justify', 'inter-character');
  for (const p of root.querySelectorAll('.page .p, .page .tbl td')) {
    if (p.querySelector('.nb, wbr')) continue;
    const tw = d.createTreeWalker(p, 4 /* SHOW_TEXT */), nodes = [];
    let s = '';
    for (let t = tw.nextNode(); t; t = tw.nextNode()) { nodes.push({ t, a: s.length }); s += t.nodeValue; }
    if (!/[\u0e01-\u0e2e]/.test(s)) continue;
    const { keep, brk } = thaiWrapPoints(s, all);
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