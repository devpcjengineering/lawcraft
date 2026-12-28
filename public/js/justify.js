// จัดชิดสองข้างแบบกระจายตัวอักษร (ไทย) สำหรับเบราว์เซอร์ที่ไม่รองรับ text-justify: inter-character (Safari/iPhone)
// Safari จัด text-align: justify โดยยืดเฉพาะช่องว่างระหว่างคำ — ข้อความไทยมีเว้นวรรคน้อย ช่องว่างจึงถ่างมาก
// วิธีแก้: ตรึงการตัดบรรทัดตามที่เบราว์เซอร์จัดไว้ (ใส่ <br> ท้ายบรรทัด) แล้วใส่ letter-spacing ให้แต่ละบรรทัดเต็มความกว้างพอดี
// บรรทัดสุดท้ายของย่อหน้าไม่ยืด (เหมือน text-align-last: auto) · จำนวนบรรทัด/ความสูงของย่อหน้าไม่เปลี่ยน จึงไม่กระทบการแบ่งหน้า

/** เบราว์เซอร์นี้กระจายตัวอักษรเองได้หรือไม่ */
export const nativeInterCharacter = (win = globalThis) => !!win.CSS?.supports?.('text-justify', 'inter-character');

const SAFE = 0.5; // เว้นขอบขวาไว้ครึ่งพิกเซล กันบรรทัดล้นแล้วถูกตัดขึ้นบรรทัดใหม่

/**
 * @param {Element} root กล่องที่มีแผ่นเอกสาร (ต้องอยู่ในเอกสารและมีเลย์เอาต์แล้ว)
 * @param {{force?: boolean}} [opt] force = ทำแม้เบราว์เซอร์รองรับ (ใช้ทดสอบ)
 * @returns {number} จำนวนย่อหน้าที่จัด
 */
export function emulateJustify(root, { force = false } = {}) {
  const d = root.ownerDocument, win = d.defaultView;
  if (!force && nativeInterCharacter(win)) return 0;
  const seg = new Intl.Segmenter('th', { granularity: 'grapheme' });
  const range = d.createRange();
  let n = 0;
  for (const p of root.querySelectorAll('.p.just:not([data-jl])')) {
    p.setAttribute('data-jl', '1');
    if (justifyPara(p, { d, win, seg, range })) n++;
  }
  return n;
}

function justifyPara(p, { d, win, seg, range }) {
  // ปิดการจัดของเบราว์เซอร์ก่อนวัด: ตำแหน่งตัดบรรทัดเท่าเดิม (การจัดชิดสองข้างไม่เปลี่ยนจุดตัดบรรทัด)
  p.style.textAlign = 'left';
  p.style.textJustify = 'auto';
  const cs = win.getComputedStyle(p), pr = p.getBoundingClientRect();
  const edge = pr.right - (parseFloat(cs.paddingRight) || 0) - (parseFloat(cs.borderRightWidth) || 0) - SAFE;
  const fpx = parseFloat(cs.fontSize) || 16;

  // โหนดข้อความที่อยู่ในบรรทัดของย่อหน้าโดยตรง (ไม่รวมข้อความในกล่อง inline-block/flex เช่นช่องกรอก)
  const inlineOnly = (node) => { for (let e = node.parentElement; e && e !== p; e = e.parentElement) if (win.getComputedStyle(e).display !== 'inline') return false; return true; };
  const tw = d.createTreeWalker(p, 4 /* SHOW_TEXT */);
  const nodes = [];
  for (let t = tw.nextNode(); t; t = tw.nextNode()) if (t.nodeValue && inlineOnly(t)) nodes.push(t);
  if (!nodes.length) return false;

  // กลุ่มอักขระทุกตัวตามลำดับ พร้อมตำแหน่ง → แบ่งเป็นบรรทัดตามค่า top
  const lines = []; // { top, right, count, parts: [{ node, a, b }] }
  let cur = null;
  for (const node of nodes) {
    const s = node.nodeValue, idx = [...seg.segment(s)].map((x) => x.index);
    for (let k = 0; k < idx.length; k++) {
      const a = idx[k], b = idx[k + 1] ?? s.length;
      range.setStart(node, a); range.setEnd(node, b);
      const q = [...range.getClientRects()].find((r) => r.width > 0 || r.height > 0);
      const blank = !s.slice(a, b).trim();
      if (!q || (blank && q.width === 0)) { // ช่องว่างที่ถูกยุบท้าย/ต้นบรรทัด: ติดไปกับบรรทัดปัจจุบัน
        if (cur) { const last = cur.parts[cur.parts.length - 1]; if (last.node === node && last.b === a) last.b = b; else cur.parts.push({ node, a, b }); }
        continue;
      }
      if (!cur || q.top - cur.top > fpx * 0.5) { cur = { top: q.top, right: -Infinity, count: 0, parts: [] }; lines.push(cur); }
      const last = cur.parts[cur.parts.length - 1];
      if (last && last.node === node && last.b === a) last.b = b; else cur.parts.push({ node, a, b });
      if (!blank) cur.right = Math.max(cur.right, q.right);
      cur.count++;
    }
  }
  if (lines.length < 2) return false; // บรรทัดเดียว = บรรทัดสุดท้าย ไม่ยืด

  // กล่องในบรรทัด (inline-block ฯลฯ) นับเป็นขอบขวาของบรรทัดด้วย
  for (const el of p.querySelectorAll('*')) {
    if (win.getComputedStyle(el).display === 'inline' || !inlineOnly(el.firstChild || el)) continue;
    const q = el.getBoundingClientRect();
    if (!q.width) continue;
    const ln = lines.reduce((best, l) => (Math.abs(l.top - q.top) < Math.abs(best.top - q.top) ? l : best), lines[0]);
    ln.right = Math.max(ln.right, q.right);
  }

  // เขียน DOM ใหม่: แต่ละช่วงของบรรทัด → <span class="jl"> · ท้ายบรรทัด (ยกเว้นบรรทัดสุดท้าย) → <br>
  const byNode = new Map();
  lines.forEach((ln, li) => ln.parts.forEach((pt) => { if (!byNode.has(pt.node)) byNode.set(pt.node, []); byNode.get(pt.node).push({ ...pt, li }); }));
  const lastPartOf = lines.map((ln) => ln.parts[ln.parts.length - 1]);
  for (const ln of lines) ln.spans = [];
  for (const [node, parts] of byNode) {
    const frag = d.createDocumentFragment(), s = node.nodeValue;
    for (const pt of parts) {
      const ln = lines[pt.li], sp = d.createElement('span');
      sp.className = 'jl';
      sp.style.whiteSpace = 'nowrap';
      sp.textContent = s.slice(pt.a, pt.b);
      ln.spans.push(sp);
      frag.appendChild(sp);
      const lp = lastPartOf[pt.li];
      if (pt.li < lines.length - 1 && lp.node === node && lp.b === pt.b) frag.appendChild(d.createElement('br'));
    }
    node.parentNode.replaceChild(frag, node);
  }

  // จุดตัดบรรทัดถูกตรึงด้วย <br> แล้ว → ห้ามเบราว์เซอร์ตัดบรรทัดเองอีก (white-space:nowrap ทั้งย่อหน้า)
  // เดิมตัดได้ที่รอยต่อระหว่าง span (เช่น “เมื่อวัน|ที่”): บรรทัดที่เต็มพอดีขอบ (Safari วัด/ปัดความกว้างหลังแยก span ต่างจากก่อนแยกเล็กน้อย) กลุ่มอักขระท้ายบรรทัด
  // ถูกตัดไปอยู่บรรทัดใหม่คนเดียว (“ที่” “รู้”) แม้ไม่มีช่องไฟ ย่อหน้าสูงขึ้นหนึ่งบรรทัดแล้วทับย่อหน้าถัดไปที่วางตำแหน่งตายตัวไว้ใน PDF
  // กล่องในบรรทัด (ช่องกรอก inline-block ฯลฯ) คงค่า white-space เดิมของตัวเอง
  const boxes = [...p.querySelectorAll('*')].filter((el) => win.getComputedStyle(el).display !== 'inline').map((el) => [el, win.getComputedStyle(el).whiteSpace]);
  for (const w of p.querySelectorAll('wbr')) w.remove(); // จุดตัดของ js/thai-wrap.js หมดหน้าที่แล้ว (wbr ตัดบรรทัดได้แม้ nowrap)
  p.style.whiteSpace = 'nowrap';
  for (const [el, ws] of boxes) if (ws && ws !== 'nowrap') el.style.whiteSpace = ws;

  // ช่องไฟต่อกลุ่มอักขระ: ส่วนที่เหลือของบรรทัด ÷ จำนวนกลุ่ม แล้ววัดซ้ำหนึ่งรอบเพื่อแก้ส่วนต่าง (เบราว์เซอร์นับกลุ่มอักขระไม่ตรงกับ Intl.Segmenter เสมอไป เช่น สระอำ)
  const rightOf = (ln) => { let r = -Infinity; for (const sp of ln.spans) for (const q of sp.getClientRects()) if (q.width > 0) r = Math.max(r, q.right); return r; };
  const todo = lines.slice(0, -1).filter((ln) => ln.count > 2 && edge - ln.right > 0.25);
  // กลุ่มอักขระสุดท้ายของบรรทัดแยกเป็น span ของตัวเองที่ไม่มีช่องไฟต่อท้าย (letter-spacing เติมหลังทุกตัว — ถ้าปล่อยไว้ บรรทัดจะกว้างเกินขอบและอาจถูกตัดขึ้นบรรทัดใหม่)
  for (const ln of todo) {
    ln.grow = ln.spans.slice();
    for (let i = ln.spans.length - 1; i >= 0; i--) {
      const sp = ln.spans[i], s = sp.textContent, body = s.trimEnd();
      if (!body) continue;
      const cl = [...seg.segment(body)], at = cl[cl.length - 1].index;
      const tail = d.createElement('span');
      tail.className = 'jl';
      tail.style.whiteSpace = 'nowrap';
      tail.textContent = s.slice(at);
      sp.textContent = s.slice(0, at);
      sp.after(tail);
      ln.spans.splice(i + 1, 0, tail);
      ln.grow = ln.spans.filter((x) => x !== tail);
      break;
    }
  }
  const setGap = (ln) => { for (const sp of ln.grow) sp.style.letterSpacing = `${ln.gap}px`; };
  for (const ln of todo) { ln.gap = (edge - ln.right) / (ln.count - 1); setGap(ln); }
  for (const ln of todo) {
    const err = edge - rightOf(ln);
    if (Math.abs(err) > 0.2 && Number.isFinite(err)) { ln.gap = Math.max(0, ln.gap + err / (ln.count - 1)); setGap(ln); }
  }
  return true;
}
