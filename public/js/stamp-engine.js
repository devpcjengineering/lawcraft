// ตัวประทับเอกสารชุดเดียวของระบบ (พยานเอกสาร · เอกสารแนบท้าย): ย่อไฟล์ + ประทับข้อความบรรทัดเดียวกึ่งกลางหัวกระดาษ
// ทำในเบราว์เซอร์ทั้งหมด: pdf.js วาดทีละหน้าลง canvas → ประทับ (ฟอนต์ไทยที่เว็บมีอยู่แล้ว) → JPEG → ประกอบ PDF เอง
// ไม่มีการส่งไฟล์ออกนอกเครื่อง
import { fitStampLine, buildPdfFromJpegs, STAMP_SMALL_PT } from '/shared/wit-stamp.js';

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
function drawStamp(ctx, L, wPx, topPx) {
  const x = (wPx - L.w) / 2, y = topPx;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, L.w, L.h);
  ctx.lineWidth = Math.max(1, L.fs / 20); ctx.strokeStyle = '#222'; ctx.strokeRect(x, y, L.w, L.h);
  ctx.fillStyle = '#000'; ctx.font = L.font; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(L.lines[0], wPx / 2, y + L.padY + L.asc);
  ctx.restore();
}
/** “สำเนาถูกต้อง / ลงชื่อ … / (ชื่อ)” มุมขวา ใต้ตรา (หน้าแรกเท่านั้น) */
function certifyLayout(mctx, fam, signer, scale) {
  const fs = 15 * scale, font = `400 ${fs}px ${fam}`;
  const lines = ['สำเนาถูกต้อง', 'ลงชื่อ ......................................', signer ? `( ${signer} )` : '( ...................................... )'];
  mctx.font = font;
  const w = Math.max(...lines.map((t) => mctx.measureText(t).width));
  return { lines, font, fs, w, lh: fs * 1.25, h: fs * 1.25 * 3 + fs * 0.4 };
}
function drawCertify(ctx, C, wPx, topPx, scale) {
  ctx.save(); ctx.fillStyle = '#000'; ctx.font = C.font; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const cx = wPx - 28 * scale - C.w / 2;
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
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi], tag = files.length > 1 ? `ไฟล์ ${fi + 1}/${files.length} · ` : '';
      const emit = async (renderInto, wPt, hPt) => {
        const first = out.length === 0, willStamp = every || first, cert = first && o.certify != null;
        const base = dpi / 72;
        const probe = layoutStamp(mctx, fam, o.text, wPt, base, hPt), pc = cert ? certifyLayout(mctx, fam, o.certify, base) : null;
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
        let L = layoutStamp(mctx, fam, o.text, wPt, g.scale, hPt);
        if (willStamp && !g.stripPt && pos === 'auto') { // ตรงตราจะทับเนื้อหา (สแกนชิดขอบบน) = เพิ่มแถบว่างเหนือหน้าแทน
          const x0 = Math.max(0, Math.floor((g.W - L.w) / 2)), y0 = Math.floor(L.margin), px = ctx.getImageData(x0, y0, Math.min(Math.ceil(L.w), g.W - x0), Math.min(Math.ceil(L.h), g.H - y0)).data;
          let dark = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] < 480) dark++;
          if (dark > 20) { g = await paint(true); L = layoutStamp(mctx, fam, o.text, wPt, g.scale, hPt); padded++; }
        }
        if (willStamp && L.small) small = true;
        if (o.gray) toGray(ctx, g.W, g.H);
        if (willStamp) {
          const y = g.stripPt ? Math.round(L.margin) : Math.round(L.margin);
          drawStamp(ctx, L, g.W, y);
          if (cert) drawCertify(ctx, certifyLayout(mctx, fam, o.certify, g.scale), g.W, y + L.h + L.margin, g.scale);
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

/** จำนวนหน้าของไฟล์ (PDF = จำนวนหน้า · รูป = 1) */
export async function pageCount(file) {
  if (!isPdf(file)) return 1;
  try { const pdfjs = await loadPdfJs(); const d = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; const n = d.numPages; d.destroy?.(); return n; } catch { return 0; }
}
