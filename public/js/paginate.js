// แบ่งเอกสารเป็นแผ่น A4 จริง (ไม่ใช่หน้ากระดาษยาวไปเรื่อย ๆ)
// วิธีทำ: วัดเอกสารใน iframe ที่ซ่อนอยู่ซึ่งมีเฉพาะ css/doc.css (ไม่ให้สไตล์ของหน้าแอปมาปนทำให้ความสูงเพี้ยน) → หาจุดตัดหน้าที่
// “ไม่ตัดกลางบรรทัด/ตาราง/ช่องลงชื่อ” → สร้างแผ่น A4 แต่ละแผ่นที่เปิดหน้าต่างมองเนื้อหาชุดเดียวกันคนละช่วง
// ใช้ทั้งในตัวอย่างข้างฟอร์มและในตัวดู/พิมพ์ PDF จึงเห็นตรงกัน จำนวนแผ่นเท่ากับที่พิมพ์ออกมาจริง
import { keepThaiWords, loadThaiWords } from './thai-wrap.js';
import { ruledExtraRow, RULED_SIGN_GAP } from '/shared/layout.js';

const PX_PER_MM = 96 / 25.4;
const PAGE_H = 297 * PX_PER_MM;
const PAD = 2; // เผื่อขอบล่างของบรรทัดสุดท้ายในเอกสาร (px)
const CLOSE_PX = 2; // หน้าต่างตัดต่อท้ายตารางลงอีกเท่านี้ (px) ในแผ่นที่จบกลางตาราง ให้ครึ่งเส้นล่างของเส้นปิดท้ายตารางอยู่ในหน้าต่าง

/** กล่องของบรรทัดข้อความทุกบรรทัดในย่อหน้า (px, พิกัดหน้าจอของ doc) จัดกลุ่มตามกึ่งกลางแนวตั้งและระยะบรรทัดจริง */
function lineBoxes(el, doc) {
  const cs = doc.defaultView.getComputedStyle(el);
  const fs = parseFloat(cs.fontSize) || 21;
  const lh = parseFloat(cs.lineHeight) || fs * 1.32;
  // เส้นฐานตัวอักษร (baseline) ของบรรทัดแรก: วัดจากตัวตรวจขนาด 0 ที่วางต้นย่อหน้าชั่วคราว
  const probe = doc.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
  el.insertBefore(probe, el.firstChild);
  const baseline0 = probe.getBoundingClientRect().bottom;
  probe.remove();
  const r = doc.createRange();
  r.selectNodeContents(el);
  const rects = [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0).sort((a, b) => (a.top + a.bottom) - (b.top + b.bottom));
  const lines = [];
  for (const q of rects) {
    const cy = (q.top + q.bottom) / 2;
    const last = lines[lines.length - 1];
    if (last && cy - last.cy < lh * 0.55) { last.top = Math.min(last.top, q.top); last.bottom = Math.max(last.bottom, q.bottom); last.cy = (last.top + last.bottom) / 2; } else lines.push({ top: q.top, bottom: q.bottom, cy });
  }
  const cy0 = lines.length ? lines[0].cy : 0;
  // ฟอนต์ TH Sarabun IT๙: สระล่างที่ตามพยัญชนะ ฐ/ญ (ฐุ ญู ฐฺ) ถูกสลับเป็นรูปห้อยต่ำลงไปถึง ~0.42em ใต้เส้นฐาน (ลึกกว่ากรอบตัวอักษรที่ 0.25em) → เผื่อที่ตัดให้ลึกขึ้นเฉพาะย่อหน้าที่มีคู่นี้
  const low = /[ฐญ][ฺุู]/.test(el.textContent);
  for (const l of lines) { l.base = baseline0 + (l.cy - cy0); l.fs = fs; l.lh = lh; l.low = low; }
  return lines;
}

/** ระยะจากขอบบนของกล่องถึงขอบล่างของเนื้อหา (ข้อความ/ลูก) — ไม่รวม margin ของลูกที่ยุบรวมทะลุกล่อง จึงเทียบกันได้ทั้งตอนวัดและในแผ่น (absolute) */
function contentBottom(el, rect = el.getBoundingClientRect()) {
  const r = el.ownerDocument.createRange();
  r.selectNodeContents(el);
  const q = r.getBoundingClientRect();
  return q.height > 0 ? q.bottom - rect.top : 0;
}

function atomsOf(sec, base, doc, limit = Infinity) {
  const atoms = [];
  const kids = []; // ตำแหน่งขอบบน + margin-top ของลูกแต่ละตัว (ดัชนี = pid - 1) ใช้ตอนตัดเนื้อหาให้แต่ละแผ่นเก็บเฉพาะส่วนที่เกี่ยวข้อง
  let pid = 0;
  for (const el of sec.children) {
    if (pid >= limit) break; // จำกัดจำนวนลูกที่นำมาวัด (ใช้ตอนตรวจว่าส่วนหน้าพอดีหนึ่งแผ่นหรือไม่)
    pid++;
    const rect = el.getBoundingClientRect();
    kids.push({ top: rect.top - base, mt: parseFloat(doc.defaultView.getComputedStyle(el).marginTop) || 0, h: contentBottom(el, rect) });
    // ตัวคั่นหน้า (.pb จากบล็อก pagebreak, เช่น ด้านหลังหมายเรียกพยาน “คำเตือน”): อะตอมสูง 0 ที่บังคับให้อะตอมถัดไปขึ้นแผ่นใหม่
    if (el.classList.contains('pb')) { const y = rect.top - base; atoms.push({ top: y, bottom: y, cy: y, line: false, brk: true, pid, k: 0, n: 1 }); continue; }
    // ตาราง (บัญชีพยาน): แยกเป็นอะตอมรายแถว ให้ไหลต่อจากหัวเอกสารในแผ่นแรก ล้นแล้วค่อยขึ้นแผ่นถัดไป (แถวแรกรวมแถวหัวตาราง; แผ่นต่อไปซ้ำแถวหัวตาราง)
    const trs = el.matches('table.tbl') && rect.height > 0 ? [...el.tBodies[0].rows] : [];
    if (trs.length) {
      const hdr = el.tHead.getBoundingClientRect().height;
      trs.forEach((tr, ri) => {
        const q = tr.getBoundingClientRect(), top = (ri ? q.top : rect.top) - base, bottom = q.bottom - base;
        atoms.push({ top, bottom, cy: (top + bottom) / 2, line: false, pid, k: 0, n: 1, ri, hdr });
      });
      continue;
    }
    if (el.matches('p.p') && rect.height > 0) {
      const lines = lineBoxes(el, doc);
      const rl = el.classList.contains('rl');
      if (lines.length) { lines.forEach((l, k) => atoms.push({ rl, top: l.top - base, bottom: l.bottom - base, cy: l.cy - base, line: true, base: l.base - base, fs: l.fs, lh: l.lh, low: l.low, pid, k, n: lines.length })); continue; }
    }
    if (rect.height > 0) atoms.push({ top: rect.top - base, bottom: rect.bottom - base, cy: (rect.top + rect.bottom) / 2 - base, line: false, pid, k: 0, n: 1 });
  }
  // กลุ่มที่ต้องอยู่แผ่นเดียวกัน (data-grp ของลูกแต่ละตัว) — breakPoints จะไม่ตัดแผ่นกลางกลุ่ม
  const grps = [...sec.children].slice(0, pid).map((e) => e.dataset?.grp || '');
  for (const a of atoms) a.grp = grps[a.pid - 1] || '';
  return { atoms, kids };
}

/**
 * ตำแหน่งตัดระหว่างอะตอม p กับ a: บรรทัดกับบรรทัดตัดในช่องว่างระหว่าง “หมึก” ของสองบรรทัด
 * (ใต้หางตัวอักษรของบรรทัดบน ≈0.36em ใต้เส้นฐาน และเหนือสระ/วรรณยุกต์ของบรรทัดล่าง ≈0.88em เหนือเส้นฐาน) บล็อกอื่นตัดกลางช่องว่างระหว่างกัน
 */
function cutBetween(p, a) {
  // กรอบตัวอักษร (rect) ของบรรทัดบนครอบหมึกส่วนล่างทั้งหมดอยู่แล้ว (หางตัวอักษร/สระล่าง) จึงตัดใต้ขอบล่างของ rect เล็กน้อย
  // ส่วนวรรณยุกต์/สระบนของบรรทัดล่างอาจยื่นเหนือขอบบน rect ได้ ~3px จึงเหลือช่องว่างเหนือ rect ของบรรทัดล่างไว้ด้านบน
  if (p.line && a.line) {
    // ตัดกึ่งกลางช่องว่างระหว่าง “หมึก” ล่างสุดของบรรทัดบน (กรอบตัวอักษร ≈0.25em ใต้เส้นฐาน; ฐุ/ญู ห้อยถึง 0.43em) กับหมึกบนสุดของบรรทัดล่าง (วรรณยุกต์ ≈0.84em เหนือเส้นฐาน)
    // กึ่งกลางพอดี = เผื่อเท่ากันทั้งสองด้าน เพราะตอนพรีวิวถูกซูม (CSS zoom) ตัวอักษรเลื่อนขึ้น/ลงได้ราว ±1px จากที่วัดไว้
    const lo = Math.max(p.bottom, p.base + (p.low ? 0.43 : 0.25) * p.fs), hi = Math.min(a.top + 0.02 * a.fs, a.base - 0.84 * a.fs);
    return (lo + hi) / 2;
  }
  return a.top >= p.bottom ? (p.bottom + a.top) / 2 : (p.cy + a.cy) / 2;
}

/** คืนช่วงเนื้อหาของแต่ละแผ่น [{start,end}] (px จากขอบบนของเนื้อหา) — ควบคุมบรรทัดเดี่ยว: ไม่ทิ้งบรรทัดแรก/บรรทัดสุดท้ายของย่อหน้าไว้โดดเดี่ยวต่างหน้า */
function breakPoints(atoms, H, H2 = H, H3 = H2) { // H = เนื้อที่แผ่นแรก · H2 = แผ่นถัดไป · H3 = แผ่นคี่ตั้งแต่แผ่น ๓
  const room = (s) => (!s ? H : s % 2 ? H2 : H3);
  if (!atoms.length) return [{ start: 0, end: H }];
  const startOf = (ps) => (ps === 0 ? 0 : cutBetween(atoms[ps - 1], atoms[ps]));
  const hdrOf = (ps) => (atoms[ps].ri > 0 ? atoms[ps].hdr : 0); // แผ่นที่เริ่มกลางตาราง ต้องเผื่อที่ซ้ำแถวหัวตาราง
  const endOf = (i) => (atoms[i].rl ? atoms[i].base + 0.27 * atoms[i].fs /* แบบ ๗: ถึงเส้นจุดของบรรทัด */ : i + 1 < atoms.length ? cutBetween(atoms[i], atoms[i + 1]) : Math.max(atoms[i].bottom + PAD, atoms[i].low ? atoms[i].base + 0.43 * atoms[i].fs + 1 : 0));
  const starts = [0];
  let i = 0, ps = 0; // ps = ดัชนีอะตอมแรกของแผ่นปัจจุบัน
  while (i < atoms.length) {
    if (i - 1 > ps && atoms[i - 1].brk) { starts.push(i); ps = i; continue; } // ตัวคั่นหน้า: อะตอมนี้ขึ้นแผ่นใหม่
    // แผ่นที่ลงถึงอะตอม i ยังพอดีหรือไม่
    if (i > ps && endOf(i) - startOf(ps) + hdrOf(ps) > room(starts.length - 1)) {
      let b = i; // อะตอม i ต้องขึ้นแผ่นใหม่
      const a = atoms[b], prev = atoms[b - 1];
      if (prev && a.pid === prev.pid && a.n >= 3 && b - 1 > ps && !a.rl) { // แบบ ๗ (เส้นจุดเต็มหน้า) ข้อความไหลต่อหน้าได้ทุกบรรทัด
        if (a.k === a.n - 1) b -= 1; // บรรทัดสุดท้ายของย่อหน้าจะไปแผ่นใหม่คนเดียว → พาบรรทัดก่อนหน้าไปด้วย
        else if (a.k === 1) b -= 1; // บรรทัดแรกจะค้างท้ายแผ่นคนเดียว → ย้ายไปแผ่นใหม่ด้วย
      }
      // อะตอมที่ตัดอยู่กลางกลุ่ม (data-grp เดียวกัน) → ย้ายทั้งกลุ่มไปแผ่นใหม่ (ถ้ากลุ่มไม่ได้เริ่มที่หัวแผ่นนี้อยู่แล้ว)
      if (atoms[b].grp && atoms[b - 1] && atoms[b - 1].grp === atoms[b].grp) {
        let g = b;
        while (g - 1 > ps && atoms[g - 1].grp === atoms[b].grp) g--;
        if (g > ps) b = g;
      }
      starts.push(b); ps = b; i = b; continue;
    }
    i++;
  }
  return starts.map((b, s) => {
    const e = (starts[s + 1] ?? atoms.length) - 1;
    const top = startOf(b);
    return { start: top, end: Math.min(endOf(e), top + room(s) - hdrOf(b)), b, e, hdr: hdrOf(b) }; // b..e = ช่วงอะตอมของแผ่นนี้
  });
}

function sheetsOf(sec, doc) {
  const cs = doc.defaultView.getComputedStyle(sec);
  const padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0;
  const base = sec.getBoundingClientRect().top + padT;
  // หัวของหน้าคี่ตั้งแต่หน้า ๓ (.oddtop: บัญชีพยาน แบบ ๑๕ ทวิ): วัดความสูงแล้วถอดออกจากเนื้อหา ไปวางบนแผ่นเหล่านั้น เนื้อหาเริ่มใต้หัว
  const oddTop = sec.lastElementChild?.classList.contains('oddtop') ? sec.lastElementChild : null;
  const oddH = oddTop ? oddTop.getBoundingClientRect().height : 0;
  oddTop?.remove();
  const isOdd = (i) => !!oddTop && i > 1 && i % 2 === 0;
  // ท้ายหน้าที่ต้องมีทุกแผ่น (.pgfoot: ผู้ระบุ / พลิก / หมายเหตุ ของบัญชีพยาน): กันที่ไว้ทุกแผ่น แล้ววางสำเนาต่อท้ายเนื้อหาของแผ่นนั้น
  const foot = sec.lastElementChild?.classList.contains('pgfoot') ? sec.lastElementChild : null;
  const firstOnly = foot ? [...foot.querySelectorAll('[data-first]')] : []; // เส้นคั่น หมายเหตุ: มีเฉพาะแผ่นแรก · data-odd = (พลิก) มีบนแผ่นคี่ถัดไปด้วย
  const footNow = () => (foot ? foot.getBoundingClientRect().height + PAD + CLOSE_PX : 0);
  let footH = footNow();
  for (const e of firstOnly) e.style.display = 'none';
  const footH2 = footNow();
  for (const e of firstOnly) if (e.dataset.odd) e.style.display = '';
  const footH3 = oddTop ? footNow() : footH2;
  for (const e of firstOnly) e.style.display = '';
  const H2 = PAGE_H - padT - padB - footH2, H3 = oddTop ? PAGE_H - padT - padB - footH3 - oddH : H2;
  const { atoms, kids } = atomsOf(sec, base, doc, foot ? sec.children.length - 1 : Infinity);
  const round2 = (v) => Math.round(v * 100) / 100;
  const ruled = sec.classList.contains('ruled') ? atoms.find((a) => a.rl) : null; // แบบ ๗: เส้นจุดทุกบรรทัดจนเต็มหน้า
  let drop = 0; // ท้ายหน้าแรกเลื่อนลงไปในขอบล่างเท่านี้ (px) ให้เนื้อหาหน้าแรกได้อีกหนึ่งแถว
  const sign = ruled && foot?.querySelector('.kindsig');
  if (sign) {
    const y0 = ruled.base + 0.27 * ruled.fs, room = PAGE_H - padT - padB - footH;
    const x = ruledExtraRow((y0 + (Math.floor((room - y0) / ruled.lh) + 1) * ruled.lh - room + 0.5) / PX_PER_MM, padB / PX_PER_MM);
    if (x.cut) { sign.style.marginTop = `${round2(RULED_SIGN_GAP - x.cut)}mm`; footH = footNow(); drop = x.drop * PX_PER_MM; }
  }
  const H = PAGE_H - padT - padB - footH + drop;
  const pages = breakPoints(atoms, H, H2, H3);
  // บรรทัด “ข้อ ๑”: ไม่มีเส้นจุดนำหน้า เส้นเริ่มหลังเลขข้อ
  const lab1 = ruled ? kids.length && sec.querySelector('.p.rl .b') : null;
  const skip = lab1 ? round2(lab1.getBoundingClientRect().right - lab1.closest('.p').getBoundingClientRect().left + 2) : 0;
  return pages.map((pg, i) => {
    const sheet = doc.createElement('section');
    sheet.className = (sec.className + ' sheet').trim();
    for (const { name, value } of [...sec.attributes]) if (name !== 'class') sheet.setAttribute(name, value);
    sheet.dataset.pg = String(i + 1);
    sheet.dataset.of = String(pages.length);
    const clip = doc.createElement('div');
    clip.className = 'flow-clip';
    const hdr = pg.hdr || 0; // แผ่นต่อของตาราง: ที่สำหรับแถวหัวตารางที่ซ้ำ (ทุกอย่างในแผ่นเลื่อนลงเท่านี้)
    let closes = false; // แผ่นนี้จบกลางตาราง (ตารางไหลต่อแผ่นถัดไป) — ตั้งค่าในลูปด้านล่าง
    const flow = doc.createElement('div');
    flow.className = 'flow';
    // สาเหตุที่เคยตัดผ่ากลางบรรทัด: เดิมทุกแผ่นใส่ทั้งเอกสารแล้วเลื่อนด้วย margin-top ติดลบ → ตอนพรีวิวถูกซูม (CSS zoom ที่ไม่ใช่ 1) ความสูงบรรทัด/ย่อหน้าถูกปัดเศษทีละ ~1/64px
    // ในทุกบรรทัดที่อยู่เหนือหน้าต่างมอง ยิ่งแผ่นท้าย ๆ ยิ่งสะสมจนเหลื่อมหลายพิกเซล (วัดได้ 3.5px ที่แผ่น 7 ซูม 0.9) ทำให้หน้าต่างที่วางไว้กลางช่องว่างไปตกกลางบรรทัด
    // จึง (1) ใส่เฉพาะบล็อกที่มีบรรทัดอยู่ในแผ่นนั้น (2) วางแต่ละบล็อกด้วย top ที่วัดไว้ (doc.css: .flow > * เป็น absolute) ความคลาดเคลื่อนไม่สะสมข้ามบล็อก/ข้ามแผ่น
    const a0 = atoms.length ? atoms[pg.b].pid : 1, a1 = atoms.length ? atoms[pg.e].pid : kids.length;
    for (const [ci, ch] of [...sec.children].entries()) {
      if (ci + 1 < a0 || ci + 1 > a1) continue;
      const cl = ch.cloneNode(true);
      cl.style.top = `${round2(kids[ci].top - kids[ci].mt - pg.start + hdr)}px`; // ขอบบนของกล่อง = top + margin-top → หัก margin-top ออกให้ขอบบนตรงตำแหน่งที่วัดไว้
      // ความสูงที่วัดตอนแบ่งหน้า — sheetsDrift() เทียบกับความสูงจริงที่แสดงผล ถ้าต่างกัน (ตัดบรรทัดไม่ตรงกับตอนวัด) ต้องแบ่งหน้าใหม่ ไม่งั้นบล็อกถัดไปที่วางด้วย top คงที่จะถูกทับ
      if (!cl.matches?.('table.tbl') && kids[ci].h > 0) cl.dataset.mh = String(round2(kids[ci].h));
      if (cl.matches?.('table.tbl')) {
        // เก็บเฉพาะแถวที่อยู่ในแผ่นนี้; แผ่นต่อ = แถวหัวตารางซ้ำที่ขอบบนของแผ่น แล้วตามด้วยแถวต่อเนื่อง
        const mine = atoms.slice(pg.b, pg.e + 1).filter((x) => x.pid === ci + 1).map((x) => x.ri);
        const rows = [...cl.tBodies[0].rows];
        rows.forEach((tr, ri) => { if (ri < mine[0] || ri > mine[mine.length - 1]) tr.remove(); });
        if (mine[0] > 0) cl.style.top = `${-kids[ci].mt}px`;
        // ตารางไหลต่อแผ่นถัดไป: ปิดท้ายด้วยเส้นล่างของแถวสุดท้าย — ทึบเหมือนเส้นคั่นแถวที่เบราว์เซอร์วาดจริง (ขอบบนทึบของแถวถัดไปชนะขอบล่างประของแถวนี้ในโหมด collapse;
        // พอแถวถัดไปถูกตัดออก ขอบล่างประของตัวเองจะโผล่แทน จึงต้องกำหนดทึบเอง)
        if (mine[mine.length - 1] < rows.length - 1) {
          closes = true;
          for (const td of rows[mine[mine.length - 1]].cells) td.style.borderBottom = '1px solid #000';
          // ให้ตารางเป็นตัวกำหนดความสูงของหน้าต่างตัดเอง (ไหลตามปกติแทน absolute, ขอบบนเท่าเดิม) → ขอบล่างของหน้าต่าง = ขอบล่างของตารางจริงเสมอ
          // ตอนพรีวิวซูม ความสูงแถวถูกปัดเศษ/เส้นขอบถูกปัดเป็นพิกเซลจอ ตารางจึงยาวกว่าที่วัดไว้ได้หลายพิกเซล (วัดได้ ~2px ที่ซูม 0.7) หน้าต่างสูงคงที่จะตัดเส้นปิดท้ายทิ้ง
          cl.style.marginTop = `${round2(parseFloat(cl.style.top) + kids[ci].mt)}px`;
          cl.style.marginBottom = '0';
          cl.style.position = 'static';
          cl.style.top = '';
        }
      }
      // แบบ ๗: หน้าต่างของแผ่นสูงเต็มหน้า (มีเส้นจุด/หมายเหตุต่อท้าย) → ย่อหน้าที่ไหลข้ามแผ่นต้องตัดที่บรรทัดสุดท้ายของแผ่นนี้เอง ไม่งั้นบรรทัดถัดไปทับหมายเหตุ
      if (ruled && ci + 1 === a1 && i < pages.length - 1 && atoms[pg.e].rl) { cl.style.height = `${round2(atoms[pg.e].base + 0.5 * atoms[pg.e].fs - kids[ci].top)}px`; cl.style.overflow = 'hidden'; }
      if (cl.classList?.contains('pb')) cl.style.breakAfter = 'auto'; // แบ่งหน้าแล้ว ไม่ต้องให้ตัวพิมพ์แบ่งซ้ำ
      flow.appendChild(cl);
    }
    if (ruled) {
      // เส้นจุดเริ่มที่บรรทัดแรกของแผ่น (แผ่นแรก = บรรทัด “ข้อ ๑”) ห่างเท่าระยะบรรทัด จนสุดเนื้อที่ของแผ่น — ข้อความจึงอยู่บนเส้นพอดีทุกบรรทัด
      const at0 = (i ? atoms[pg.b] : ruled), y0 = at0.base + 0.27 * at0.fs - pg.start, room = i ? H2 : H;
      for (let y = y0; y <= room; y += at0.lh) { const d = doc.createElement('div'); d.className = 'rl-dot'; d.style.top = `${round2(y)}px`; if (!i && y === y0 && skip > 0) d.style.left = `${skip}px`; flow.appendChild(d); }
      if (i) { const no = doc.createElement('div'); no.className = 'pgno'; no.textContent = `-${String(i + 1).replace(/\d/g, (x) => '๐๑๒๓๔๕๖๗๘๙'[x])}-`; sheet.appendChild(no); }
    }
    if (isOdd(i)) { sheet.appendChild(oddTop.cloneNode(true)); clip.style.top = `${round2(padT + oddH)}px`; }
    if (foot && !(i && firstOnly.length === foot.children.length)) {
      const cl = foot.cloneNode(true);
      if (i) cl.querySelectorAll(isOdd(i) ? '[data-first]:not([data-odd])' : '[data-first]').forEach((e) => e.remove());
      if (!i) cl.dataset.mh = String(round2(contentBottom(foot)));
      if (closes) cl.style.position = 'static'; else cl.style.top = `${round2(ruled ? H : pg.end - pg.start + hdr)}px`; // แบบ ๗: ชิดขอบล่างของหน้าแรก · แผ่นที่จบกลางตาราง: ตารางไหลตามปกติ ท้ายหน้าจึงต่อจากตารางเอง
      flow.appendChild(cl);
    }
    const bodyH = Math.max(1, round2(ruled ? PAGE_H - padT - padB + (i ? 0 : drop) : pg.end - pg.start + hdr + (!i ? footH : isOdd(i) ? footH3 : footH2))); //ไม่ปัดเป็นจำนวนเต็ม: ปัดแล้วหน้าต่างตัดเลื่อนได้ถึง 0.5px ซึ่งกินช่องว่างระหว่างบรรทัดที่มีแค่ ~5px
    if (closes) {
      // แผ่นที่จบกลางตาราง: เส้นปิดท้าย (ขอบล่างแถวสุดท้าย) เดิมคร่อมอยู่บนขอบหน้าต่างพอดีจึงถูกตัด ตารางดูขาด → ความสูงหน้าต่างตามตาราง + CLOSE_PX ให้ครึ่งเส้นล่างอยู่ในหน้าต่าง
      // (ใต้แถวสุดท้ายไม่มีเนื้อหาอื่นในแผ่นนี้ — แถวถัดไปถูกตัดออกจากสำเนาแล้ว; ส่วนที่เพิ่มอยู่ในขอบล่างของกระดาษ)
      flow.style.display = 'flow-root'; // กัน margin-top ของตารางทะลุออกนอก .flow
      clip.style.paddingBottom = `${CLOSE_PX}px`;
      if (i === 0) { clip.style.top = '0'; clip.style.paddingTop = `${padT}px`; }
    } else if (i === 0) { clip.style.top = '0'; clip.style.paddingTop = `${padT}px`; clip.style.height = `${round2(bodyH + padT)}px`; } // แผ่นแรก: เห็นขอบบนกระดาษด้วย (ตราครุฑเลื่อนขึ้นไปในขอบได้)
    else clip.style.height = `${bodyH}px`;
    clip.appendChild(flow);
    sheet.appendChild(clip);
    return sheet;
  });
}

// ---------- iframe สำหรับวัด (มีเฉพาะ css/doc.css) ----------
let measure = null, measureLoading = null;

/** เตรียม iframe วัดขนาด + ฟอนต์เอกสาร (เรียกครั้งเดียวตอนเริ่ม; คืน Promise เมื่อพร้อม) */
export function initMeasureFrame() {
  if (measure) return Promise.resolve(measure);
  if (measureLoading) return measureLoading;
  measureLoading = new Promise((resolve) => {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.style.cssText = 'position:absolute;left:-10000px;top:0;width:900px;height:1200px;border:0;visibility:hidden;pointer-events:none;';
    f.srcdoc = `<!doctype html><html lang="th"><head><meta charset="utf-8"><base href="${location.origin}/"><link rel="stylesheet" href="css/doc.css"></head><body style="margin:0"></body></html>`;
    f.onload = async () => {
      const d = f.contentDocument;
      try { await Promise.all([loadThaiWords(), d.fonts.load('16px THSarabunIT9', 'ก'), d.fonts.load('bold 16px THSarabunIT9', 'ก')]); } catch { /* ใช้ฟอนต์สำรอง */ }
      measure = { frame: f, doc: d };
      resolve(measure);
    };
    document.body.appendChild(f);
  });
  return measureLoading;
}

/**
 * ย่อตัวอักษรของย่อหน้า .fit1 (หมายเหตุท้ายหมาย / ที่อยู่ผู้รับหมาย) ให้ข้อความทั้งหมดอยู่บรรทัดเดียวพอดีความกว้าง — ยิ่งยาวยิ่งเล็ก
 * ย่อได้ไม่เกิน 60% ของขนาดเดิม ถ้ายาวกว่านั้นให้ตัดขึ้นบรรทัดใหม่ตามปกติ (ยังอ่านได้) ผลฝังเป็น font-size ในแท็ก จึงตรงกันทั้งตัวอย่างและ PDF
 */
const FIT_SEL = '.p.fit1, .bt-name, .p.fit2';
/** ย่อหน้า .fit2 (ข้อหาหรือฐานความผิดในหัวคำฟ้อง/คำร้อง): ยาวได้ไม่เกิน ๒ บรรทัด — เกินกว่านั้นลดขนาดตัวอักษรทีละน้อยจนพอดี (ต่ำสุด 40% ของขนาดเดิม) ระยะบรรทัดคงเดิม */
function fitTwo(el, doc) {
  el.style.fontSize = ''; el.style.lineHeight = '';
  const cs = doc.defaultView.getComputedStyle(el), fs0 = parseFloat(cs.fontSize) || 21;
  const lh = parseFloat(cs.lineHeight) || fs0 * 1.5;
  const lines = () => Math.round(el.getBoundingClientRect().height / lh);
  if (!lh || lines() <= 2) return;
  el.style.lineHeight = `${lh.toFixed(2)}px`;
  let lo = 0.4, hi = 1;
  for (let i = 0; i < 9; i++) { const k = (lo + hi) / 2; el.style.fontSize = `${(fs0 * k).toFixed(2)}px`; if (lines() <= 2) lo = k; else hi = k; }
  el.style.fontSize = `${(fs0 * lo).toFixed(2)}px`;
}
function fitOne(el, doc) {
  if (el.classList.contains('fit2')) return fitTwo(el, doc);
  el.style.fontSize = ''; el.style.whiteSpace = ''; // ล้างค่าที่ย่อไว้ก่อนหน้า (เรียกซ้ำได้เมื่อความกว้างเปลี่ยน เช่น หลังย่อส่วนหน้า)
  // ชื่อคู่ความในบล็อก “ระหว่าง”: ปกติตัดบรรทัดได้ — วัดแบบบรรทัดเดียวก่อน ถ้าเกินจึงย่อ (ยิ่งยาวยิ่งเล็ก) พอดีอยู่แล้วคงเดิมทุกอย่าง
  const bt = el.classList.contains('bt-name');
  if (bt) el.style.whiteSpace = 'nowrap';
  const avail = el.clientWidth, need = el.scrollWidth;
  if (!avail || need <= avail + 1) { if (bt) el.style.whiteSpace = ''; return; }
  const fs0 = parseFloat(doc.defaultView.getComputedStyle(el).fontSize) || 21;
  const k = avail / need;
  if (k < 0.6) { el.style.fontSize = `${(fs0 * 0.6).toFixed(2)}px`; el.style.whiteSpace = 'normal'; } else el.style.fontSize = `${(fs0 * k * 0.995).toFixed(2)}px`; // 0.995 กันเศษทศนิยมล้นขอบ
}
function fitOneLineParagraphs(host, doc) {
  for (const el of host.querySelectorAll(FIT_SEL)) fitOne(el, doc);
}

// ---------- “ด้านหน้าห้ามล้น”: ย่อส่วนหน้าของแบบที่เป็นแผ่นหน้า + pagebreak + แผ่นหลัง (หมายเรียกพยาน) / แบบแผ่นเดียว (หมายนัดไต่สวนมูลฟ้อง) ----------
// render-html ห่อส่วนหน้าไว้ใน <div class="fitseg"> ที่นี่วัดที่ขนาดจริง (สเกล 1) ด้วยตัวตัดหน้าเดียวกับที่ใช้จริง:
//  - พอดีหนึ่งแผ่นอยู่แล้ว → ถอดตัวห่อออก ผลลัพธ์เหมือนเดิมทุกไบต์ (k = 1)
//  - ล้น → ย่อด้วย CSS zoom: k ทั้งส่วน (ตัวอักษร ช่องไฟ เส้นจุด ตราครุฑ ย่อพร้อมกัน; เนื้อหากว้างขึ้น 1/k เท่าในหน่วยของตัวเอง จึงขึ้นบรรทัดใหม่น้อยลงด้วย)
//      ขั้น 1: ระยะห่างปกติ k ∈ [0.72, 1]   ขั้น 2: ถ้ายังล้น บีบระยะห่าง/ระยะบรรทัด (.tight) k ∈ [0.72, 1]
//      ขั้น 3: ย่อต่ำกว่า 0.72 พร้อมบีบระยะห่าง (ปกติไม่ต่ำกว่า 0.6; ถ้ายังล้นอยู่ก็ย่อต่อจนพอดี — ห้ามล้นเด็ดขาด)
//    ใช้ zoom ไม่ใช่ transform: zoom เปลี่ยนความสูงของเลย์เอาต์จริง ส่วนที่ย่อจึงไม่ล้นกรอบหน้าตอนพิมพ์ (ลอง transform แล้ว Chrome แบ่งหน้าตามความสูงก่อนย่อ ตัดท้ายเอกสารหาย — และ overflow:hidden แก้ได้แต่ตัดตราครุฑที่เลื่อนขึ้นเหนือขอบ)
//    (แอปนี้ใช้ CSS zoom ในพรีวิวอยู่แล้ว — เบราว์เซอร์ที่รองรับ zoom เหมือนกัน)
//    ส่วนที่ย่อแล้วเป็นอะตอมเดียวสูงเท่ากล่องที่ย่อ (ตั้ง height ตามที่วัดหลัง zoom) จึงลงแผ่นแรกพอดีเสมอ
const FIT_SOFT = 0.72, FIT_ABS = 0.3, FIT_PAD0 = 4; // FIT_PAD (px) ต่อท้ายความสูงส่วนที่ย่อ: เผื่อการปัดเศษตอนพรีวิวซูม (วัดได้ ~1.6px ที่ซูม 0.7) ไม่ให้บรรทัดสุดท้ายถูกหน้าต่างตัด

function fitFront(sec, doc) {
  const seg = [...sec.children].find((x) => x.classList?.contains('fitseg'));
  if (!seg) return;
  const cs = doc.defaultView.getComputedStyle(sec);
  const padT = parseFloat(cs.paddingTop) || 0;
  const H = PAGE_H - padT - (parseFloat(cs.paddingBottom) || 0);
  const base = sec.getBoundingClientRect().top + padT;
  const kids = [...seg.children];
  // 1) พอดีอยู่แล้วหรือไม่ — ถอดตัวห่อ แล้วใช้ตัวตัดหน้าจริงกับส่วนหน้า (+ตัวคั่นหน้า): พอดี ⇔ ได้แผ่นเดียว
  seg.replaceWith(...kids);
  const pbNext = sec.children[kids.length]?.classList.contains('pb') ? 1 : 0;
  if (breakPoints(atomsOf(sec, base, doc, kids.length + pbNext).atoms, H).length <= 1) return;
  // 2) ล้น → ห่อกลับ แล้วหาสเกลที่ใหญ่ที่สุดที่พอดี
  const inner = doc.createElement('div');
  inner.className = 'fitin';
  inner.append(...kids);
  seg.textContent = '';
  seg.append(inner);
  sec.prepend(seg);
  const fit1 = [...inner.querySelectorAll(FIT_SEL)];
  // แถวช่องกรอก (formrow) มีเส้นจุด 1px ในแต่ละแถว: ตอนพรีวิวซูมเส้นถูกปัดขึ้นเป็นจุดภาพเต็ม แถวละราว 0.7px (วัดที่ซูม 0.7) — เผื่อไว้ตามจำนวนแถว ไม่เช่นนั้นท้ายส่วนหน้าล้นกรอบ
  const FIT_PAD = FIT_PAD0 + inner.querySelectorAll('.formrow').length * 0.9;
  const apply = (k, tight) => {
    inner.className = tight ? 'fitin tight' : 'fitin';
    inner.style.zoom = String(k);
    for (const el of fit1) fitOne(el, doc); // ความกว้างเปลี่ยนแล้ว → คำนวณการย่อบรรทัดเดียวใหม่ (ไม่ให้ย่อซ้อนสองชั้น)
    seg.style.height = '';
    const h = inner.getBoundingClientRect().height; // ขนาดหลัง zoom
    seg.style.height = `${(h + FIT_PAD).toFixed(2)}px`;
    return seg.getBoundingClientRect().top - base + h + FIT_PAD + PAD <= H;
  };
  const search = (tight, lo, hi) => { // สเกลมากสุดใน [lo, hi] ที่พอดี (0 = แม้ที่ lo ก็ไม่พอดี)
    if (!apply(lo, tight)) return 0;
    let a = lo, b = hi;
    for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (apply(m, tight)) a = m; else b = m; }
    return Math.floor(a * 1000) / 1000;
  };
  let tight = false, k = search(false, FIT_SOFT, 1);
  // ย่อแล้วยังไม่เต็มขนาด: ลองบีบระยะห่างแทน ถ้าได้ตัวอักษรใหญ่กว่า (ตัวหนังสือใหญ่สำคัญกว่าช่องไฟ) ใช้แบบบีบ
  if (k && k < 1) { const kt = search(true, k, 1); if (kt > k) { k = kt; tight = true; } }
  if (!k) { tight = true; k = search(true, FIT_SOFT, 1); }
  if (!k) k = search(true, FIT_ABS, FIT_SOFT);
  if (!k) { k = FIT_ABS; apply(k, true); } // เป็นไปไม่ได้ในทางปฏิบัติ — กันตกหล่น: ย่อสุดแล้วให้หน้าต่างตัดแทนล้น
  else while (!apply(k, tight) && k > FIT_ABS) k = Math.floor(k * 990) / 1000; // ยืนยันซ้ำที่ค่าสุดท้าย (การแบ่งครึ่งไม่ได้เป็นเอกฐานเสมอไปเพราะการขึ้นบรรทัดเปลี่ยนตามความกว้าง)
  seg.dataset.k = k.toFixed(3);
  seg.dataset.tight = tight ? '1' : '0';
}

/** รับ HTML ของเอกสาร (หนึ่งหรือหลาย <section class="page">) คืน HTML ที่แบ่งเป็นแผ่น A4 แล้ว — ต้องเรียก initMeasureFrame() ให้เสร็จก่อนเพื่อผลที่ตรงกับตัวพิมพ์ */
export function paginateHtml(html, { doc: inDoc } = {}) {
  const doc = inDoc || measure?.doc || document; // inDoc = วัดในเอกสารที่แสดงผลจริง (ใช้เมื่อ sheetsDrift พบว่าตัดบรรทัดไม่ตรงกับ iframe วัด)
  const host = doc.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:0;top:0;width:210mm;visibility:hidden;pointer-events:none;zoom:1;';
  host.innerHTML = html;
  doc.body.appendChild(host);
  try {
    keepThaiWords(host); // คำเดียวกันไม่ขาดกลางคำตอนขึ้นบรรทัดใหม่
    fitOneLineParagraphs(host, doc);
    for (const sec of host.querySelectorAll(':scope > section.page')) fitFront(sec, doc);
    const out = [];
    for (const sec of [...host.children]) {
      if (sec.matches('section.page')) for (const s of sheetsOf(sec, doc)) out.push(s.outerHTML); else out.push(sec.outerHTML);
    }
    return out.join('');
  } finally { host.remove(); }
}

/** จำนวนแผ่นในผลลัพธ์ที่แบ่งหน้าแล้ว (รวมแผ่นเปล่าที่เติมท้ายเอกสารหน้าคี่) */
export const countSheets = (html) => (html.match(/<section class="[^"]*\bsheet\b/g) || []).length;

/** แผ่น A4 เปล่า: เติมท้ายเอกสารที่มีจำนวนแผ่นเป็นเลขคี่ ให้เอกสารถัดไปเริ่มที่หน้าหน้าของกระดาษเมื่อสั่งพิมพ์หน้า-หลังทั้งชุด (ไม่เติมท้ายฉบับสุดท้าย) */
export const BLANK_SHEET = '<section class="page sheet blank" data-blank="1" aria-hidden="true"></section>';
export const duplexPad = (sheetsHtml) => (countSheets(sheetsHtml) % 2 ? sheetsHtml + BLANK_SHEET : sheetsHtml);
/** ประกอบหลายเอกสารเป็นชุด: เติมแผ่นเปล่าให้เอกสารหน้าคี่ทุกฉบับยกเว้นฉบับสุดท้าย (duplex=false = ต่อกันเฉย ๆ) */
/** always[i] = true → ฉบับนั้นเติมแผ่นเปล่าเสมอแม้ปิด duplex (คำฟ้อง บัญชีพยาน คำร้อง — ต้องพิมพ์หน้า-หลังทุกครั้ง) */
export const joinSheets = (list, duplex = true, always = []) => list.map((h, i) => ((duplex || always[i]) && i < list.length - 1 ? duplexPad(h) : h)).join('');

/** (เดิม) โหลดฟอนต์เอกสาร — ตอนนี้รวมอยู่ใน initMeasureFrame */
export const documentFontsReady = () => initMeasureFrame().then(() => {});

// ---------- ตรวจว่าแผ่นที่แสดงผลจริงตัดบรรทัดตรงกับตอนวัดหรือไม่ ----------
// บล็อกในแผ่นวางด้วย top คงที่ (doc.css: .flow > * absolute) จากการวัดใน iframe ซ่อน — ถ้าที่แสดงจริงตัดบรรทัดต่างไป
// (ฟอนต์โหลดทีหลัง, Safari/iPhone ขยายตัวอักษรเอง, สไตล์/ซูมต่างกัน) บล็อกจะสูงกว่าที่วัด แล้วไปทับบล็อกถัดไปหรือถูกหน้าต่างตัดทิ้ง
const SHEET_W = 210 * PX_PER_MM;
const DRIFT_PX = 1.5;

/** แผ่นใน root มีบล็อกที่ความสูงจริงต่างจากที่วัดตอนแบ่งหน้าหรือไม่ (ข้ามแผ่นที่ซ่อนอยู่) */
export function sheetsDrift(root) {
  if (!root) return false;
  for (const sh of root.querySelectorAll('section.sheet')) {
    const w = sh.getBoundingClientRect().width;
    if (!w) continue;
    const k = w / SHEET_W; // ซูมของแผ่น (CSS zoom ของแผงตัวอย่าง)
    for (const el of sh.querySelectorAll(':scope > .flow-clip > .flow > [data-mh]')) {
      if (Math.abs(contentBottom(el) / k - parseFloat(el.dataset.mh)) > DRIFT_PX) return true;
    }
  }
  return false;
}

/**
 * ตรวจแผ่นที่เพิ่งใส่ลงใน container ทันที และอีกครั้งเมื่อฟอนต์พร้อม — ถ้าตัดบรรทัดไม่ตรงกับตอนวัด แบ่งหน้าใหม่โดยวัดในเอกสารที่แสดงผลจริง
 * (สไตล์/ฟอนต์/การปรับขนาดตัวอักษรชุดเดียวกับที่เห็น) บล็อกที่ยาวขึ้นจึงไหลไปแผ่นถัดไปแทนการทับกันหรือหายไป
 * @param {Element} container กล่องที่มีแผ่น
 * @param {string} html HTML ต้นฉบับ (ก่อนแบ่งหน้า) ของทุกเอกสารใน container
 * @param {(h: string) => void} [render] วิธีใส่ผลลัพธ์ใหม่ (ค่าปริยาย innerHTML)
 * @returns {() => boolean} ฟังก์ชันตรวจซ้ำ (เรียกเมื่อขนาด/ซูมเปลี่ยน) คืน true ถ้าแบ่งหน้าใหม่
 */
export function guardSheets(container, html, render = (h) => { container.innerHTML = h; }) {
  const check = () => {
    if (!container.isConnected || !sheetsDrift(container)) return false;
    render(paginateHtml(html, { doc: container.ownerDocument }));
    return true;
  };
  check();
  container.ownerDocument.fonts?.ready?.then(() => check(), () => {});
  return check;
}
