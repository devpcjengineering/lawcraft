// ตัวประทับเอกสารชุดเดียวของระบบ (พยานเอกสาร · เอกสารแนบท้าย): ย่อไฟล์ + ประทับข้อความบรรทัดเดียวกึ่งกลางหัวกระดาษ
// ทำในเบราว์เซอร์ทั้งหมด: pdf.js วาดทีละหน้าลง canvas → ประทับ (ฟอนต์ไทยที่เว็บมีอยู่แล้ว) → JPEG → ประกอบ PDF เอง
// ไม่มีการส่งไฟล์ออกนอกเครื่อง
import { fitStampLine, buildPdfFromJpegs, stampPageText, STAMP_SMALL_PT } from '/shared/wit-stamp.js';

export const PRESETS = { small: { label: 'เล็กที่สุด', dpi: 110, q: 0.5 }, balanced: { label: 'สมดุล (แนะนำ)', dpi: 150, q: 0.65 }, sharp: { label: 'คมชัด', dpi: 200, q: 0.8 } };
export const A4 = [595.28, 841.89];
const MAX_PX = 12e6; // กันหน่วยความจำ canvas บนมือถือ (iOS จำกัด ~16.7 ล้านพิกเซล)

let pdfjsP = null;
export function loadPdfJs() {
  if (window.pdfjsLib) { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js'; return Promise.resolve(window.pdfjsLib); }
  return pdfjsP ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = '/js/vendor/pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js'; res(window.pdfjsLib); };
    s.onerror = () => { pdfjsP = null; rej(new Error('โหลดตัวอ่าน PDF ไม่สำเร็จ')); };
    document.head.appendChild(s);
  });
}
let fontP = null;
export function loadFont() {
  return fontP ||= (async () => {
    try { const f = new FontFace('LCStamp', 'url(/THSarabunIT9-Bold.ttf)', { weight: '700' }); await f.load(); document.fonts.add(f); return 'LCStamp'; } catch { return '"Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif'; }
  })();
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');

/** วางแบบตรา (หน่วยพิกเซล): บรรทัดเดียวเสมอ ยาวเกินกรอบ = ลดขนาดตัวอักษร ; ขนาดปกติ 18pt ตามด้านสั้นของหน้า */
export function layoutStamp(mctx, fam, text, wPt, scale, hPt = wPt * 1.414) {
  const pref = clamp(18 * (Math.min(wPt, hPt) / A4[0]), 14, 30) * scale, maxBox = (wPt - 24) * scale;
  const font = (px) => `700 ${px}px ${fam}`;
  const meas = (t, px) => { mctx.font = font(px); return mctx.measureText(t).width; };
  const { lines, fs, small } = fitStampLine(text, maxBox, meas, { fs: pref, smallFs: STAMP_SMALL_PT * scale });
  const padX = 0.6 * fs, padY = 0.2 * fs;
  mctx.font = font(fs);
  const m = mctx.measureText('กิ้ฟญ'), asc = m.fontBoundingBoxAscent ?? fs * 0.95, desc = m.fontBoundingBoxDescent ?? fs * 0.3;
  const lh = asc + desc, w = Math.min(meas(lines[0], fs) + 2 * padX, maxBox);
  return { lines, fs, small, font: font(fs), asc, lh, w, h: lh + 2 * padY, padX, padY, margin: 8 * scale };
}
/** วัดตราด้วยฟอนต์จริง (หน่วย pt) — ใช้แสดงขนาดตัวอักษรก่อนประทับและในเทสต์ */
export async function measureStamp(text, wPt = A4[0], hPt = wPt > 700 ? A4[0] : A4[1]) {
  const fam = await loadFont(), mctx = document.createElement('canvas').getContext('2d');
  const L = layoutStamp(mctx, fam, text, wPt, 1, hPt);
  mctx.font = L.font;
  return { lines: L.lines, fs: L.fs, small: L.small, boxW: L.w, textW: mctx.measureText(L.lines[0]).width, maxBox: wPt - 24, padX: L.padX };
}
/**
 * ตราพยานเอกสาร/วัตถุ: “ชื่อพยาน …” กึ่งกลางหน้า · มุมขวาบน “หมาย ล.” เหนือกรอบสี่เหลี่ยมที่มีเลขไทยตัวใหญ่ (๗ / ๗/๒)
 * ใต้กรอบ = เลขหน้า “หน้า ๑/๑๓” (page = [หน้าที่, จำนวนหน้าทั้งหมดของหมายเลขนี้])
 * ev = { name, mark: 'ล.' | 'วล.' | 'จ.', num: '๗' } — ชื่อยาวเกินที่ว่าง = ลดขนาดเฉพาะชื่อ
 */
/** แบ่งชื่อพยานเป็นไม่เกิน 2 บรรทัด ภายในกว้าง avail: ขนาด fs → ย่อทีละ 5% ถึง 80% ของ fs → ยังเกินตัดท้ายบรรทัดที่สองด้วย “…” */
export function wrapName(text, avail, fs, meas) {
  const raw = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map((s) => s.segment) : String(text).split(/(\s+)/);
  const seg = []; // วงเล็บ/เครื่องหมายคำพูดติดกับข้อความเสมอ ไม่ค้างท้ายหรือต้นบรรทัด
  for (const w of raw) {
    const last = seg[seg.length - 1];
    if (last && (/[([{“‘]$/.test(last) || /^[)\]}”’%,.;:ๆฯ]/.test(w))) seg[seg.length - 1] = last + w; else seg.push(w);
  }
  const split = (px) => {
    const out = ['']; for (const w of seg) { const cur = out[out.length - 1]; if (cur && meas(cur + w, px) > avail) out.push(w.trimStart()); else out[out.length - 1] = cur + w; }
    return out.map((s) => s.trim()).filter(Boolean);
  };
  for (let px = fs; px >= fs * 0.8 - 0.01; px *= 0.95) { const l = split(px); if (l.length <= 2 && l.every((s) => meas(s, px) <= avail)) return { lines: l, px }; }
  const px = fs * 0.8, l = split(px); let second = l.slice(1).join('');
  while (second && meas(second + '…', px) > avail) second = [...second].slice(0, -1).join('');
  return { lines: [l[0], second.trim() + '…'], px };
}
export function layoutEv(mctx, fam, ev, wPt, scale, hPt = wPt * 1.414, page = null) {
  const fs = clamp(18 * (Math.min(wPt, hPt) / A4[0]), 14, 30) * scale, side = 24 * scale, right = 28 * scale;
  const font = (px, b = 400) => `${b} ${px}px ${fam}`;
  const meas = (t, f) => { mctx.font = f; return mctx.measureText(t).width; };
  mctx.font = font(fs);
  const m = mctx.measureText('กิ้ฟญ'), asc = m.fontBoundingBoxAscent ?? fs * 0.95, desc = m.fontBoundingBoxDescent ?? fs * 0.3, lh = asc + desc;
  const markT = `หมาย ${ev.mark || ''}`.trim(), markW = meas(markT, font(fs));
  const num = String(ev.num || ''), box = Math.max(2.8 * fs, markW * 0.9);
  let nfs = 2.1 * fs; const nW = (px) => meas(num, font(px, 700));
  while (nfs > fs && nW(nfs) > box - 0.3 * fs) nfs *= 0.95;
  const pgT = page ? stampPageText(page[0], page[1]) : '', pgfs = 0.85 * fs, pgH = pgT ? 1.15 * pgfs : 0;
  const colW = Math.max(markW, box, page ? meas(stampPageText(page[1], page[1]), font(pgfs)) : 0), colX = wPt * scale - right - colW; // คอลัมน์ “หมาย” + กรอบ ชิดขวา
  const nameT = `ชื่อพยาน ${ev.name || ''}`.trim(), gap = 2 * fs, mid = wPt * scale / 2, avail = 2 * Math.max(side, colX - gap - mid); // ชื่อพยาน = กึ่งกลางหน้ากระดาษ ไม่ล้ำคอลัมน์หมาย
  // ชื่อยาว: ขึ้นบรรทัดที่สองได้ (ตัดตามคำ) · ย่อได้ไม่ต่ำกว่า 80% · ยังไม่พอ = ตัดท้ายด้วย “…” ไม่ให้ตัวหนังสือเล็กจนอ่านไม่ออก
  const { lines: nameLines, px: nmfs } = wrapName(nameT, avail, fs, (t, px) => meas(t, font(px)));
  const nameW = Math.max(...nameLines.map((t) => meas(t, font(nmfs)))), padY = 0.2 * fs, h = padY + lh + 0.25 * fs + box + pgH + padY;
  const x0 = mid - nameW / 2 - 0.3 * fs;
  return { kind: 'ev', fs, asc, lh, padY, box, pgT, pgfs, nfs, nmfs, markT, num, nameT, nameLines, mid, colX, colW, nameW, x0: Math.max(0, x0), w: wPt * scale - right - Math.max(0, x0) + 0.3 * fs, h, margin: 8 * scale, small: nmfs < STAMP_SMALL_PT * scale, font, fam };
}
function drawEv(ctx, L, wPx, topPx) {
  const base = topPx + L.padY + L.asc, cx = L.colX + L.colW / 2;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(L.x0, topPx, L.w, L.h);
  ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
  ctx.font = L.font(L.nmfs); ctx.textAlign = 'center';
  (L.nameLines || [L.nameT]).forEach((t, i) => ctx.fillText(t, L.mid, base + i * L.nmfs * 1.3));
  ctx.font = L.font(L.fs); ctx.textAlign = 'center'; ctx.fillText(L.markT, cx, base);
  const by = topPx + L.padY + L.lh + 0.25 * L.fs, bx = cx - L.box / 2;
  ctx.lineWidth = Math.max(1, L.fs / 14); ctx.strokeStyle = '#000'; ctx.strokeRect(bx, by, L.box, L.box);
  ctx.font = L.font(L.nfs, 700); ctx.textBaseline = 'middle'; ctx.fillText(L.num, cx, by + L.box / 2 + L.nfs * 0.05);
  if (L.pgT) { ctx.font = L.font(L.pgfs); ctx.textBaseline = 'alphabetic'; ctx.fillText(L.pgT, cx, by + L.box + 0.95 * L.pgfs); }
  ctx.restore();
}
function drawStamp(ctx, L, wPx, topPx) {
  if (L.kind === 'ev') return drawEv(ctx, L, wPx, topPx);
  const x = (wPx - L.w) / 2, y = topPx;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, L.w, L.h);
  ctx.lineWidth = Math.max(1, L.fs / 20); ctx.strokeStyle = '#222'; ctx.strokeRect(x, y, L.w, L.h);
  ctx.fillStyle = '#000'; ctx.font = L.font; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(L.lines[0], wPx / 2, y + L.padY + L.asc);
  ctx.restore();
}
/** “สำเนาถูกต้อง / ลงชื่อ … / (ชื่อ)” มุมขวา ใต้ตรา (หน้าแรกเท่านั้น) */
function certifyLayout(mctx, fam, signer, scale, plain = false) {
  // plain: “สำเนาถูกต้อง” อย่างเดียว (แนบท้ายคำร้อง) — ใต้คำเว้นที่ว่างให้เซ็นด้วยปากกา ไม่พิมพ์ “ลงชื่อ …” และ (ชื่อ)
  if (plain) { const fs = 16 * scale, font = `700 ${fs}px ${fam}`; mctx.font = font; return { plain: true, lines: ['สำเนาถูกต้อง'], font, fs, w: mctx.measureText('สำเนาถูกต้อง').width, lh: fs * 1.25, h: fs * 1.25 + fs * 2.4 }; }
  const fs = 15 * scale, font = `400 ${fs}px ${fam}`;
  const lines = ['สำเนาถูกต้อง', 'ลงชื่อ ......................................', signer ? `( ${signer} )` : '( ...................................... )'];
  mctx.font = font;
  const w = Math.max(...lines.map((t) => mctx.measureText(t).width));
  return { lines, font, fs, w, lh: fs * 1.25, h: fs * 1.25 * 3 + fs * 0.4 };
}
function drawCertify(ctx, C, wPx, topPx, scale) {
  ctx.save(); ctx.fillStyle = '#000'; ctx.font = C.font; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const cx = wPx - (C.plain ? 80 : 28) * scale - C.w / 2; // แนบท้ายคำร้อง: สำเนาถูกต้อง เยื้องจากขอบขวาเข้ามา
  C.lines.forEach((t, i) => ctx.fillText(t, cx, topPx + i * C.lh));
  ctx.restore();
}
function toGray(ctx, w, h) {
  const im = ctx.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8; d[i] = d[i + 1] = d[i + 2] = y; }
  ctx.putImageData(im, 0, 0);
}
const jpegOf = (canvas, q) => new Promise((res, rej) => canvas.toBlob(async (b) => (b ? res(new Uint8Array(await b.arrayBuffer())) : rej(new Error('แปลงภาพไม่สำเร็จ'))), 'image/jpeg', q));

/**
 * ประทับไฟล์หลายไฟล์ (PDF/รูป) รวมเป็น PDF เดียว
 * o: { text, every, preset, gray, pos: 'auto'|'over'|'strip', certify: ชื่อผู้ลงนาม|null, onProgress(msg), cancelled() }
 * คืน { blob, pages, size, small, padded }
 */
export async function stampToPdf(files, o = {}) {
  const out = []; let done = 0, padded = 0, small = false;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const mctx = document.createElement('canvas').getContext('2d');
  const { dpi, q } = PRESETS[o.preset] || PRESETS.balanced;
  const every = o.every !== false, pos = o.pos || 'auto', say = o.onProgress || (() => {});
  try {
    const fam = await loadFont();
    const pdfjs = files.some(isPdf) ? await loadPdfJs() : null;
    let total = 0; // จำนวนหน้ารวมทุกไฟล์ของหมายเลขนี้ (ใช้พิมพ์ “หน้า ๑/๑๓”) — ไฟล์ที่เปิดไม่ได้จะแจ้งข้อผิดพลาดในรอบประทับด้านล่าง
    if (o.ev) for (const f of files) total += await pageCount(f);
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi], tag = files.length > 1 ? `ไฟล์ ${fi + 1}/${files.length} · ` : '';
      const emit = async (renderInto, wPt, hPt) => {
        const first = out.length === 0, willStamp = every || first, cert = first && o.certify != null;
        const base = dpi / 72;
        const lay = (sc) => (o.ev ? layoutEv(mctx, fam, o.ev, wPt, sc, hPt, [out.length + 1, total]) : layoutStamp(mctx, fam, o.text, wPt, sc, hPt));
        const probe = lay(base), pc = cert ? certifyLayout(mctx, fam, o.certify, base, !!o.certifyPlain) : null;
        const stripFull = (probe.h + 2 * probe.margin + (pc ? pc.h : 0)) / base;
        const paint = async (withStrip) => {
          const stripPt = withStrip ? stripFull : 0, totalH = renderInto.forceStrip ? hPt : hPt + stripPt;
          const scale = Math.min(base, Math.sqrt(MAX_PX / (wPt * totalH)));
          const W = Math.max(1, Math.round(wPt * scale)), H = Math.max(1, Math.round(totalH * scale)), top = Math.round(stripPt * scale);
          canvas.width = W; canvas.height = H;
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
          await renderInto.draw(scale, top, W, H - top);
          return { W, H, top, stripPt, scale };
        };
        let g = await paint(willStamp && (renderInto.forceStrip || pos === 'strip' || cert));
        let L = lay(g.scale);
        if (willStamp && !g.stripPt && pos === 'auto') { // ตรงตราจะทับเนื้อหา (สแกนชิดขอบบน) = เพิ่มแถบว่างเหนือหน้าแทน
          const x0 = Math.max(0, Math.floor(L.kind === 'ev' ? L.x0 : (g.W - L.w) / 2)), y0 = Math.floor(L.margin), px = ctx.getImageData(x0, y0, Math.min(Math.ceil(L.w), g.W - x0), Math.min(Math.ceil(L.h), g.H - y0)).data;
          let dark = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] < 480) dark++;
          if (dark > 20) { g = await paint(true); L = lay(g.scale); padded++; }
        }
        if (willStamp && L.small) small = true;
        if (o.gray) toGray(ctx, g.W, g.H);
        if (willStamp) {
          const y = g.stripPt ? Math.round(L.margin) : Math.round(L.margin);
          drawStamp(ctx, L, g.W, y);
          if (cert) drawCertify(ctx, certifyLayout(mctx, fam, o.certify, g.scale, !!o.certifyPlain), g.W, y + L.h + L.margin, g.scale);
        }
        return { w: wPt, h: g.H / g.scale, jpeg: await jpegOf(canvas, q), iw: g.W, ih: g.H };
      };
      if (isPdf(f)) {
        let doc;
        try { doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise; }
        catch (e) { throw new Error(e?.name === 'PasswordException' ? `“${f.name}” ใส่รหัสผ่านไว้ — ถอดรหัสก่อนแล้วเลือกใหม่` : `เปิด “${f.name}” ไม่ได้ (ไฟล์เสียหรือไม่ใช่ PDF)`); }
        try {
          for (let p = 1; p <= doc.numPages; p++) {
            if (o.cancelled?.()) throw new Error('ยกเลิกแล้ว');
            say(`${tag}หน้า ${p}/${doc.numPages}`);
            const page = await doc.getPage(p), v1 = page.getViewport({ scale: 1 });
            out.push(await emit({ draw: async (scale, top) => { await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, 0, top] }).promise; } }, v1.width, v1.height));
            page.cleanup(); done++; await tick();
          }
        } finally { doc.destroy?.(); }
      } else {
        say(`${tag}รูปภาพ`);
        let bmp;
        try { bmp = await createImageBitmap(f); } catch { throw new Error(`เปิด “${f.name}” ไม่ได้ — ${/hei[cf]$/i.test(f.name || '') ? 'เบราว์เซอร์นี้อ่าน HEIC ไม่ได้ (เปิดบน Safari/iPhone หรือแปลงเป็น JPG ก่อน)' : 'ไม่ใช่ไฟล์รูปที่รองรับ'}`); }
        const land = bmp.width > bmp.height, wPt = land ? A4[1] : A4[0], hPt = land ? A4[0] : A4[1];
        out.push(await emit({ forceStrip: true, draw: async (scale, top, W, availH) => {
          const k = Math.min(W / bmp.width, availH / bmp.height), dw = bmp.width * k, dh = bmp.height * k;
          ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, (W - dw) / 2, top + (availH - dh) / 2, dw, dh);
        } }, wPt, hPt));
        bmp.close?.(); done++; await tick();
      }
    }
    const pdf = buildPdfFromJpegs(out, { title: o.text || '' });
    const blob = new Blob([pdf], { type: 'application/pdf' });
    return { blob, pages: out.length, size: blob.size, small, padded };
  } finally { canvas.width = canvas.height = 0; }
}

// ---------- ทำสำเนาเอกสาร: “สำเนาถูกต้อง” + ลายเซ็น ด้านบนของหน้า โดยไม่ทับเนื้อหา ----------
/** ก้อนรับรองสำเนา (หน่วยพิกเซล): สำเนาถูกต้อง / ลายเซ็น (รูป) หรือเส้นลงชื่อ / (ชื่อ) — จัดกึ่งกลางในก้อน */
function copyBlockLayout(mctx, fam, o, scale) {
  const fs = 16 * scale, fsN = 14 * scale, font = `700 ${fs}px ${fam}`, fontN = `700 ${fsN}px ${fam}`;
  const label = o.label || 'สำเนาถูกต้อง', name = (o.signer || '').trim();
  const nameText = name ? `( ${name} )` : (o.sig ? '' : '( ...................................... )');
  mctx.font = font; const wLabel = mctx.measureText(label).width;
  mctx.font = fontN; const wName = nameText ? mctx.measureText(nameText).width : 0;
  let sw = 0, sh = 0;
  if (o.sig) { sh = 40 * scale; sw = o.sig.width * (sh / o.sig.height); const maxW = 150 * scale; if (sw > maxW) { sh *= maxW / sw; sw = maxW; } }
  else { sh = 26 * scale; mctx.font = fontN; sw = mctx.measureText('ลงชื่อ ......................................').width; }
  const lh = fs * 1.2, lhN = fsN * 1.25, pad = 3 * scale;
  const w = Math.max(wLabel, wName, sw) + 2 * pad, h = lh + sh + (nameText ? lhN : 0) + 2 * pad;
  return { label, nameText, font, fontN, fs, fsN, lh, lhN, sw, sh, w, h, pad };
}
function drawCopyBlock(ctx, B, o, x, y) {
  ctx.save(); ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const cx = x + B.w / 2; let ty = y + B.pad;
  ctx.font = B.font; ctx.fillText(B.label, cx, ty); ty += B.lh;
  if (o.sig) { ctx.globalCompositeOperation = 'multiply'; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(o.sig, cx - B.sw / 2, ty, B.sw, B.sh); ctx.globalCompositeOperation = 'source-over'; } // multiply: พื้นขาวของรูปลายเซ็นกลืนไปกับกระดาษ
  else { ctx.font = B.fontN; ctx.textBaseline = 'alphabetic'; ctx.fillText('ลงชื่อ ......................................', cx, ty + B.sh - 2); ctx.textBaseline = 'top'; }
  ty += B.sh;
  if (B.nameText) { ctx.font = B.fontN; ctx.fillText(B.nameText, cx, ty); }
  ctx.restore();
}
/**
 * หาที่ว่างด้านบนของหน้า (ภายใน frac ของความสูง) ที่วางก้อนกว้าง bw สูง bh ได้โดยไม่ทับเนื้อหา — ไล่จากบนลงล่าง แต่ละระดับลอง ขวา → กลาง → ซ้าย
 * คืน {x, y} หรือ null (ไม่มีที่ว่าง → ผู้เรียกเพิ่มแถบว่างเหนือหน้า)
 */
export function findBlankSpot(ctx, W, H, bw, bh, scale, frac = 0.3) {
  bw = Math.ceil(bw); bh = Math.ceil(bh); // ดัชนีตารางสะสมต้องเป็นจำนวนเต็ม
  const regionH = Math.min(H, Math.ceil(H * frac + bh)), mX = Math.round(28 * scale), mY = Math.round(10 * scale), gap = Math.round(4 * scale);
  if (bw + 2 * mX > W || bh + mY > regionH) return null;
  const d = ctx.getImageData(0, 0, W, regionH).data, I = new Int32Array((W + 1) * (regionH + 1));
  for (let y = 0; y < regionH; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i] + d[i + 1] + d[i + 2] < 600) row++; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; }
  }
  const dark = (x0, y0, x1, y1) => { x0 = clamp(x0, 0, W); x1 = clamp(x1, 0, W); y0 = clamp(y0, 0, regionH); y1 = clamp(y1, 0, regionH); return I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]; };
  const allow = Math.max(6, Math.round(bw * bh * 0.0002)); // ยอมจุดรบกวนของสแกนเล็กน้อย
  const xs = [W - mX - bw, (W - bw) / 2, mX].map(Math.round), step = Math.max(2, Math.round(5 * scale));
  for (let y = mY; y + bh + gap <= regionH; y += step) for (const x of xs) if (dark(x - gap, y - gap, x + bw + gap, y + bh + gap) <= allow) return { x, y };
  return null;
}
/**
 * ทำสำเนา: ไฟล์ (PDF/รูป) → PDF เดียว ทุกหน้า (หรือหน้าแรก) มี “สำเนาถูกต้อง” + ลายเซ็นด้านบน ในที่ว่างของหน้า ; ไม่มีที่ว่าง = เพิ่มแถบว่างเหนือหน้านั้น
 * o: { label, signer, sig: ImageBitmap|HTMLImageElement|null, every, preset, gray, onProgress(msg), cancelled() } → { blob, pages, size, padded }
 */
export async function certifyCopyToPdf(files, o = {}) {
  const out = []; let padded = 0;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const mctx = document.createElement('canvas').getContext('2d');
  const { dpi, q } = PRESETS[o.preset] || PRESETS.balanced;
  const every = o.every !== false, say = o.onProgress || (() => {});
  try {
    const fam = await loadFont();
    const pdfjs = files.some(isPdf) ? await loadPdfJs() : null;
    const emit = async (draw, wPt, hPt) => {
      const mark = every || out.length === 0, base = dpi / 72;
      const paint = async (stripPt) => {
        const totalH = hPt + stripPt, scale = Math.min(base, Math.sqrt(MAX_PX / (wPt * totalH)));
        const W = Math.max(1, Math.round(wPt * scale)), H = Math.max(1, Math.round(totalH * scale)), top = Math.round(stripPt * scale);
        canvas.width = W; canvas.height = H; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
        await draw(scale, top, W, H - top);
        return { W, H, scale };
      };
      let g = await paint(0);
      if (mark) {
        let B = copyBlockLayout(mctx, fam, o, g.scale), at = findBlankSpot(ctx, g.W, g.H, B.w, B.h, g.scale);
        if (!at) { // ไม่มีที่ว่างพอ → เพิ่มแถบว่างเหนือหน้า แล้ววางในแถบ (ชิดขวา)
          g = await paint((B.h / g.scale) + 16); B = copyBlockLayout(mctx, fam, o, g.scale); padded++;
          at = { x: Math.round(g.W - 28 * g.scale - B.w), y: Math.round(8 * g.scale) };
        }
        if (o.gray) toGray(ctx, g.W, g.H);
        drawCopyBlock(ctx, B, o, at.x, at.y);
      } else if (o.gray) toGray(ctx, g.W, g.H);
      return { w: wPt, h: g.H / g.scale, jpeg: await jpegOf(canvas, q), iw: g.W, ih: g.H };
    };
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi], tag = files.length > 1 ? `ไฟล์ ${fi + 1}/${files.length} · ` : '';
      if (isPdf(f)) {
        let doc;
        try { doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise; }
        catch (e) { throw new Error(e?.name === 'PasswordException' ? `“${f.name}” ใส่รหัสผ่านไว้ — ถอดรหัสก่อนแล้วเลือกใหม่` : `เปิด “${f.name}” ไม่ได้ (ไฟล์เสียหรือไม่ใช่ PDF)`); }
        try {
          for (let p = 1; p <= doc.numPages; p++) {
            if (o.cancelled?.()) throw new Error('ยกเลิกแล้ว');
            say(`${tag}หน้า ${p}/${doc.numPages}`);
            const page = await doc.getPage(p), v1 = page.getViewport({ scale: 1 });
            out.push(await emit(async (scale, top) => { await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, 0, top] }).promise; }, v1.width, v1.height));
            page.cleanup(); await tick();
          }
        } finally { doc.destroy?.(); }
      } else {
        say(`${tag}รูปภาพ`);
        let bmp;
        try { bmp = await createImageBitmap(f); } catch { throw new Error(`เปิด “${f.name}” ไม่ได้ — ไม่ใช่ไฟล์ PDF หรือรูปที่รองรับ`); }
        const land = bmp.width > bmp.height, wPt = land ? A4[1] : A4[0], hPt = land ? A4[0] : A4[1];
        out.push(await emit(async (scale, top, W, availH) => {
          const k = Math.min(W / bmp.width, availH / bmp.height), dw = bmp.width * k, dh = bmp.height * k;
          ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, (W - dw) / 2, top + (availH - dh) / 2, dw, dh);
        }, wPt, hPt));
        bmp.close?.(); await tick();
      }
    }
    const pdf = buildPdfFromJpegs(out, { title: o.label || 'สำเนาถูกต้อง' });
    const blob = new Blob([pdf], { type: 'application/pdf' });
    return { blob, pages: out.length, size: blob.size, padded };
  } finally { canvas.width = canvas.height = 0; }
}

/** จำนวนหน้าของไฟล์ (PDF = จำนวนหน้า · รูป = 1) */
export async function pageCount(file) {
  if (!isPdf(file)) return 1;
  try { const pdfjs = await loadPdfJs(); const d = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; const n = d.numPages; d.destroy?.(); return n; } catch { return 0; }
}
