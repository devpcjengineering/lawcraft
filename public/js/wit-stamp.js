// เครื่องมือในบัญชีพยาน: ย่อไฟล์เอกสาร + ประทับ “พยานเอกสารหมายเลข … ชื่อพยาน …” กึ่งกลางหัวกระดาษทุกหน้า
// ทำในเบราว์เซอร์ทั้งหมด: อ่านไฟล์ด้วย File API → pdf.js วาดทีละหน้าลง canvas → ประทับข้อความ (ฟอนต์ไทยที่เว็บมีอยู่แล้ว วาดด้วย canvas จึงสระ/วรรณยุกต์ถูกต้อง)
// → JPEG → ประกอบ PDF เอง → ดาวน์โหลดจาก Blob ในเครื่อง · ไม่มี fetch/XHR/upload ของไฟล์ และไม่เก็บไฟล์ในที่ใด (ไม่ลง IndexedDB/localStorage)
import { S, esc, actions, hooks } from './store.js';
import { disclose } from './ui.js';
import { icon } from './icons.js';
import { stampDocRows, stampNumber, prefixOf, defaultStampPrefix, stampParts, stampLine, stampFileName, cleanTypedFileName, caseFileLabel, fmtBytes, buildPdfFromJpegs, fitStampLine, STAMP_SMALL_PT } from '/shared/wit-stamp.js';

const PRESETS = { small: { label: 'เล็กที่สุด (อ่านออก)', dpi: 110, q: 0.5 }, balanced: { label: 'สมดุล (แนะนำ)', dpi: 150, q: 0.65 }, sharp: { label: 'คมชัด', dpi: 200, q: 0.8 } };
const A4 = [595.28, 841.89];
const MAX_PX = 12e6; // กันหน่วยความจำ canvas บนมือถือ (iOS จำกัด ~16.7 ล้านพิกเซล)

let prefixMem = '';
try { prefixMem = localStorage.getItem('lc.stampPrefix') || ''; } catch { /* ไม่มี localStorage ก็ใช้ค่าตามฝั่ง */ }

const st = {
  rowId: '', number: '', name: '', files: [], every: true, preset: 'balanced', gray: false, pos: 'auto', padded: 0,
  busy: false, cancel: false, msg: '', err: '', result: null, fileName: '', nameEdited: false, stale: false,
};

const caseLabel = () => (S.c ? caseFileLabel(S.c) : '');
const autoName = () => stampFileName({ caseLabel: caseLabel(), number: st.number });
const prefix = () => prefixMem || (S.c ? defaultStampPrefix(S.c) : 'จ.');
const freeResult = () => { if (st.result) { URL.revokeObjectURL(st.result.url); URL.revokeObjectURL(st.result.preview); st.result = null; } };

// ---------- หน้าจอ ----------
const optsHtml = (rows) => {
  const o = (r) => `<option value="${esc(r.id)}" ${r.id === st.rowId ? 'selected' : ''}>ลำดับ ${esc(stampNumber('', r.no))} — ${esc(r.name)}${r.holder ? ` (${esc(r.holder)})` : ''}</option>`;
  const sub = rows.filter((r) => r.submit), oth = rows.filter((r) => !r.submit);
  return `<option value="">เลือกเอกสารจากบัญชีพยาน…</option>`
    + (sub.length ? `<optgroup label="เอกสารที่อ้างส่ง">${sub.map(o).join('')}</optgroup>` : '')
    + (oth.length ? `<optgroup label="พยานเอกสารอื่น">${oth.map(o).join('')}</optgroup>` : '');
};

function body() {
  const rows = S.c ? stampDocRows(S.c) : [];
  const r = st.result;
  const fl = st.files.length ? `<span class="ws-files">${st.files.map((f) => `${esc(f.name)} <i>(${fmtBytes(f.size)})</i>`).join(' · ')}</span>` : '<span class="hint">ยังไม่ได้เลือกไฟล์</span>';
  const p = stampParts(st.number, st.name);
  return `<p class="hint ws-note">ทำในเครื่องของคุณทั้งหมด — ไฟล์ไม่ถูกอัปโหลดและไม่เก็บบนเซิร์ฟเวอร์ · ไฟล์ที่ได้เป็นภาพทุกหน้า (คัดลอกข้อความในไฟล์ไม่ได้) · เก็บต้นฉบับไว้ด้วย</p>
  <div class="grid">
    <label class="f s12"><span>เลือกเอกสาร (เติมหมายเลขและชื่อให้ แก้ได้)</span><select data-onchange="stampPick" aria-label="เลือกพยานเอกสาร">${optsHtml(rows)}</select></label>
    <label class="f s4"><span>หมายเลข</span><input type="text" value="${esc(st.number)}" data-oninput="stampIn" data-k="number" placeholder="เช่น ล.๗" autocomplete="off" enterkeyhint="done"></label>
    <label class="f s8"><span>ชื่อพยาน</span><input type="text" value="${esc(st.name)}" data-oninput="stampIn" data-k="name" placeholder="เช่น สำเนารายการเดินบัญชี" autocomplete="off" enterkeyhint="done"></label>
  </div>
  <div class="ws-pick"><label class="btn outline ws-file">${icon('plus', { size: 16 })}<span>เลือกไฟล์ (PDF / รูปภาพ)</span><input type="file" multiple accept="application/pdf,image/*,.pdf,.heic,.heif" data-onchange="stampFiles" class="vh"></label>${fl}</div>
  <div class="ws-opts">
    <label class="f"><span>ประทับ</span><select data-onchange="stampOpt" data-k="every"><option value="1" ${st.every ? 'selected' : ''}>ทุกหน้า</option><option value="0" ${st.every ? '' : 'selected'}>หน้าแรกหน้าเดียว</option></select></label>
    <label class="f"><span>ขนาดไฟล์ / ความคมชัด</span><select data-onchange="stampOpt" data-k="preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${k === st.preset ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" data-onchange="stampOpt" data-k="gray" ${st.gray ? 'checked' : ''}><span>ขาวดำ (ไฟล์เล็กลง)</span></label>
    <label class="f"><span>ตำแหน่งตรา</span><select data-onchange="stampOpt" data-k="pos">${[['auto', 'อัตโนมัติ — เพิ่มแถบเมื่อจะทับเนื้อหา'], ['over', 'ทับขอบบนของหน้าเสมอ'], ['strip', 'เพิ่มแถบว่างเหนือทุกหน้า']].map(([k, l]) => `<option value="${k}" ${k === st.pos ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  </div>
  <p class="ws-sample" aria-label="ตัวอย่างข้อความที่ประทับ"><b>${esc(p.head)}</b> ${esc(p.tail)}</p><p class="hint ws-fit" aria-live="polite"></p>
  <div class="toolbar tight ws-run"><button type="button" class="btn primary" data-act="stampRun" ${st.busy || !st.files.length ? 'disabled' : ''}>${icon('check', { size: 16 })}<span>${st.busy ? 'กำลังทำ…' : 'ย่อไฟล์และประทับหมายเลข'}</span></button>${st.busy ? `<button type="button" class="btn outline" data-act="stampCancel">ยกเลิก</button>` : ''}<span class="ws-msg" role="status" aria-live="polite">${esc(st.msg)}</span></div>
  ${st.err ? `<p class="ws-err" role="alert">${esc(st.err)}</p>` : ''}
  ${r ? `<div class="ws-res${st.stale ? ' stale' : ''}">
    <img src="${esc(r.preview)}" alt="ตัวอย่างหน้าแรกที่ประทับแล้ว" class="ws-prev">
    <div class="ws-info">
      <p class="ws-size"><b>${fmtBytes(r.size)}</b> · ${r.pages} หน้า · ต้นฉบับ ${fmtBytes(r.orig)}${r.size < r.orig ? ` · เล็กลง ${Math.round((1 - r.size / r.orig) * 100)}%` : ''}</p>
      ${r.size >= r.orig ? `<p class="ws-warn">ไฟล์ใหม่ไม่เล็กกว่าต้นฉบับ — ต้นฉบับน่าจะเป็น PDF ที่เล็กอยู่แล้ว (ไม่ใช่ภาพสแกน) ถ้าต้องการลดอีก ลองเลือก “เล็กที่สุด” หรือติ๊กขาวดำ</p>` : ''}
      ${st.stale ? `<p class="ws-warn" data-stale>แก้หมายเลข/ชื่อแล้ว — กด “ย่อไฟล์และประทับหมายเลข” อีกครั้งเพื่อให้ไฟล์ตรงกับที่แก้</p>` : ''}
      <label class="f"><span>ชื่อไฟล์</span><input type="text" value="${esc(st.fileName)}" data-oninput="stampIn" data-k="fileName" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <div class="toolbar tight"><button type="button" class="btn primary" data-act="stampDl">${icon('download', { size: 16 })}<span>ดาวน์โหลด PDF</span></button>${canShare() ? `<button type="button" class="btn outline" data-act="stampShare"><span>แชร์ / บันทึกลงแอปไฟล์</span></button>` : ''}</div>
    </div></div>` : ''}`;
}

/** กล่องในแท็บบัญชีพยาน (พับไว้ — ไม่รกหน้าจอ) */
export function witStampPanel() {
  if (st.caseId !== S.c?.id) { // เปลี่ยนคดี = เริ่มใหม่ (ไม่ข้ามคดี)
    freeResult(); Object.assign(st, { caseId: S.c?.id, rowId: '', number: '', name: '', files: [], msg: '', err: '', fileName: '', nameEdited: false, stale: false });
  }
  if (!st.fileName) st.fileName = autoName();
  setTimeout(fitSample, 0);
  return disclose('wstamp', `<span class="sum-main"><span class="pill info">เครื่องมือ</span><span class="sum-name">ย่อไฟล์ + ประทับหมายเลขพยานเอกสาร</span></span>`,
    `<div data-wstamp>${body()}</div>`, { cls: 'item', open: false });
}

function repaint() {
  const box = document.querySelector('[data-wstamp]');
  if (box) { box.innerHTML = body(); fitSample(); }
}
/** ใต้ตัวอย่าง: บอกขนาดตัวอักษรจริงบนหน้า A4 (ตราเป็นบรรทัดเดียวเสมอ ยาว = ตัวเล็กลง) */
let fitSeq = 0;
async function fitSample() {
  const el = document.querySelector('[data-wstamp] .ws-fit');
  if (!el) return;
  const seq = ++fitSeq;
  const r = await _measureStamp(st.number, st.name, A4[0], A4[1]);
  if (seq !== fitSeq) return;
  const pt = toThai(String(Math.round(r.fs * 10) / 10));
  el.classList.toggle('warn', r.small);
  el.textContent = r.small ? `บนเอกสารเป็นบรรทัดเดียว ตัวอักษรเล็กมาก (${pt} พอยต์) ควรย่อชื่อพยานบนตรา` : `บนเอกสารเป็นบรรทัดเดียว ขนาดตัวอักษร ${pt} พอยต์`;
}
const toThai = (t) => t.replace(/[0-9]/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[d]);
const setMsg = (m) => { st.msg = m; const e = document.querySelector('[data-wstamp] .ws-msg'); if (e) e.textContent = m; };
function markStale() {
  if (!st.result || st.stale) return;
  st.stale = true;
  document.querySelector('[data-wstamp] .ws-res')?.classList.add('stale');
  const info = document.querySelector('[data-wstamp] .ws-info .ws-size');
  if (info && !document.querySelector('[data-wstamp] [data-stale]')) info.insertAdjacentHTML('afterend', '<p class="ws-warn" data-stale>แก้หมายเลข/ชื่อแล้ว — กด “ย่อไฟล์และประทับหมายเลข” อีกครั้งเพื่อให้ไฟล์ตรงกับที่แก้</p>');
}

document.addEventListener('toggle', (e) => { if (e.target?.querySelector?.('[data-wstamp]')) fitSample(); }, true);
window.addEventListener('resize', () => fitSample());

// ---------- action ----------
actions.stampPick = (el) => {
  const r = stampDocRows(S.c).find((x) => x.id === el.value);
  st.rowId = el.value;
  if (r) { st.name = r.name; st.number = stampNumber(prefix(), r.no); st.nameEdited = false; st.fileName = autoName(); markStale(); }
  repaint();
};
actions.stampIn = (el) => {
  const k = el.dataset.k;
  if (k === 'fileName') { st.fileName = el.value; st.nameEdited = true; return; }
  st[k] = el.value;
  if (k === 'number') { const pf = prefixOf(el.value); if (pf && /[0-9๐-๙]/.test(el.value)) { prefixMem = pf; try { localStorage.setItem('lc.stampPrefix', pf); } catch { /* ข้าม */ } } }
  if (!st.nameEdited) { st.fileName = autoName(); const fi = document.querySelector('[data-wstamp] [data-k="fileName"]'); if (fi) fi.value = st.fileName; }
  const sm = document.querySelector('[data-wstamp] .ws-sample'); if (sm) { const p = stampParts(st.number, st.name); sm.innerHTML = `<b>${esc(p.head)}</b> ${esc(p.tail)}`; fitSample(); }
  markStale();
};
actions.stampFiles = (el) => {
  st.files = [...el.files]; el.value = ''; st.err = ''; st.msg = '';
  if (!st.nameEdited && !st.name && st.files[0]) { /* ไม่เดาชื่อพยานจากชื่อไฟล์ — ให้เลือกจากบัญชี */ }
  freeResult(); st.stale = false; repaint();
};
actions.stampOpt = (el) => {
  const k = el.dataset.k;
  if (k === 'every') st.every = el.value === '1'; else if (k === 'preset' || k === 'pos') st[k] = el.value; else st[k] = el.checked;
  markStale();
};
actions.stampCancel = () => { st.cancel = true; setMsg('กำลังยกเลิก…'); };
actions.stampDl = () => {
  if (!st.result) return;
  const name = cleanTypedFileName(st.fileName || autoName());
  const a = document.createElement('a');
  a.href = st.result.url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  hooks.toast?.(`บันทึกไฟล์: ${name}`, { type: 'success', duration: 4000 });
};
const canShare = () => { try { return !!(navigator.canShare && st.result && navigator.canShare({ files: [new File([st.result.blob], 'a.pdf', { type: 'application/pdf' })] })); } catch { return false; } };
actions.stampShare = async () => {
  if (!st.result) return;
  const f = new File([st.result.blob], cleanTypedFileName(st.fileName || autoName()), { type: 'application/pdf' });
  try { await navigator.share({ files: [f] }); } catch (e) { if (e?.name !== 'AbortError') hooks.toast?.('แชร์ไม่ได้ — ใช้ปุ่มดาวน์โหลดแทน', { type: 'warn' }); }
};

// ---------- ประมวลผล ----------
let pdfjsP = null;
function loadPdfJs() {
  if (window.pdfjsLib) { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js'; return Promise.resolve(window.pdfjsLib); }
  return pdfjsP ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = '/js/vendor/pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js'; res(window.pdfjsLib); };
    s.onerror = () => { pdfjsP = null; rej(new Error('โหลดตัวอ่าน PDF ไม่สำเร็จ')); };
    document.head.appendChild(s);
  });
}
let fontP = null;
function loadFont() {
  return fontP ||= (async () => {
    try { const f = new FontFace('LCStamp', 'url(/THSarabunIT9-Bold.ttf)', { weight: '700' }); await f.load(); document.fonts.add(f); return 'LCStamp'; } catch { return '"Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif'; }
  })();
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** วางแบบข้อความประทับ (หน่วยพิกเซล) — บรรทัดเดียวเสมอ ยาวเกินกรอบ = ลดขนาดตัวอักษรจนพอดี */
function layoutStamp(mctx, fam, wPt, scale, hPt = wPt * 1.414) {
  const text = stampLine(st.number, st.name);
  const pref = clamp(18 * (Math.min(wPt, hPt) / A4[0]), 14, 30) * scale, // ขนาดปกติตามด้านสั้นของหน้า: A4 แนวนอนก็ 18 เท่าแนวตั้ง
    maxBox = (wPt - 24) * scale;
  const font = (px) => `700 ${px}px ${fam}`;
  const meas = (t, px) => { mctx.font = font(px); return mctx.measureText(t).width; };
  const { lines, fs, small } = fitStampLine(text, maxBox, meas, { fs: pref, smallFs: STAMP_SMALL_PT * scale });
  const padX = 0.6 * fs, padY = 0.2 * fs;
  mctx.font = font(fs);
  const m = mctx.measureText('กิ้ฟญ'), asc = m.fontBoundingBoxAscent ?? fs * 0.95, desc = m.fontBoundingBoxDescent ?? fs * 0.3;
  const lh = asc + desc, w = Math.min(meas(lines[0], fs) + 2 * padX, maxBox);
  const h = lh + 2 * padY;
  return { lines, fs, small, font: font(fs), asc, lh, w, h, padX, padY, margin: 8 * scale };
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
function toGray(ctx, w, h) {
  const im = ctx.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8; d[i] = d[i + 1] = d[i + 2] = y; }
  ctx.putImageData(im, 0, 0);
}
const jpegOf = (canvas, q) => new Promise((res, rej) => canvas.toBlob(async (b) => (b ? res(new Uint8Array(await b.arrayBuffer())) : rej(new Error('แปลงภาพไม่สำเร็จ'))), 'image/jpeg', q));

const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

actions.stampRun = async () => {
  if (st.busy || !st.files.length) return;
  st.busy = true; st.cancel = false; st.err = ''; st.msg = 'เริ่มทำงาน…'; freeResult(); st.stale = false; repaint();
  const out = []; let first = null, done = 0; st.padded = 0; st.small = false;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const mctx = document.createElement('canvas').getContext('2d');
  const { dpi, q } = PRESETS[st.preset] || PRESETS.balanced;
  try {
    const fam = await loadFont();
    const pdfjs = st.files.some(isPdf) ? await loadPdfJs() : null;
    for (let fi = 0; fi < st.files.length; fi++) {
      const f = st.files[fi], tag = st.files.length > 1 ? `ไฟล์ ${fi + 1}/${st.files.length} · ` : '';
      const emit = async (renderInto, wPt, hPt) => { // วาดหน้าหนึ่ง: คืนค่าไบต์ JPEG
        const willStamp = st.every || out.length === 0; // “หน้าแรก” = หน้าแรกของไฟล์แรกเท่านั้น
        const base = dpi / 72;
        const probe = layoutStamp(mctx, fam, wPt, base, hPt);
        const stripFull = (probe.h + 2 * probe.margin) / base; // ความสูงแถบ (pt) คิดจากข้อความจริง
        const paint = async (withStrip) => {
          const stripPt = withStrip ? stripFull : 0, totalH = renderInto.forceStrip ? hPt : hPt + stripPt; // รูปภาพ: แถบอยู่ในหน้า A4 (ไม่ขยายหน้า)
          const scale = Math.min(base, Math.sqrt(MAX_PX / (wPt * totalH)));
          const W = Math.max(1, Math.round(wPt * scale)), H = Math.max(1, Math.round(totalH * scale)), top = Math.round(stripPt * scale);
          canvas.width = W; canvas.height = H;
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
          await renderInto.draw(scale, top, W, H - top);
          return { W, H, top, stripPt, scale };
        };
        const forced = renderInto.forceStrip || st.pos === 'strip';
        let g = await paint(willStamp && forced);
        let L = layoutStamp(mctx, fam, wPt, g.scale, hPt);
        if (willStamp && !g.stripPt && st.pos === 'auto') { // อัตโนมัติ: ถ้าบริเวณตรามีเนื้อหาอยู่แล้ว (เช่นสแกนชิดขอบบน) ให้เพิ่มแถบแทนการทับ
          const x0 = Math.max(0, Math.floor((g.W - L.w) / 2)), y0 = Math.floor(L.margin), px = ctx.getImageData(x0, y0, Math.min(Math.ceil(L.w), g.W - x0), Math.min(Math.ceil(L.h), g.H - y0)).data;
          let dark = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] < 480) dark++;
          if (dark > 20) { g = await paint(true); L = layoutStamp(mctx, fam, wPt, g.scale, hPt); st.padded = (st.padded || 0) + 1; }
        }
        if (willStamp && L.small) st.small = true;
        if (st.gray) toGray(ctx, g.W, g.H);
        if (willStamp) drawStamp(ctx, L, g.W, g.stripPt ? Math.round((g.top - L.h) / 2) : Math.round(L.margin));
        const jpeg = await jpegOf(canvas, q);
        return { w: wPt, h: g.H / g.scale, jpeg, iw: g.W, ih: g.H };
      };
      if (isPdf(f)) {
        let doc;
        try { doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise; }
        catch (e) { throw new Error(e?.name === 'PasswordException' ? `“${f.name}” ใส่รหัสผ่านไว้ — ถอดรหัสก่อนแล้วเลือกใหม่` : `เปิด “${f.name}” ไม่ได้ (ไฟล์เสียหรือไม่ใช่ PDF)`); }
        try {
          for (let p = 1; p <= doc.numPages; p++) {
            if (st.cancel) throw new Error('ยกเลิกแล้ว');
            setMsg(`${tag}กำลังทำหน้า ${p}/${doc.numPages} (รวมแล้ว ${done} หน้า)`);
            const page = await doc.getPage(p), v1 = page.getViewport({ scale: 1 });
            const res = await emit({ draw: async (scale, top) => { await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, 0, top] }).promise; } }, v1.width, v1.height);
            page.cleanup(); out.push(res); first ||= res.jpeg; done++;
            await tick();
          }
        } finally { doc.destroy?.(); }
      } else {
        setMsg(`${tag}กำลังทำรูปภาพ (รวมแล้ว ${done} หน้า)`);
        let bmp;
        try { bmp = await createImageBitmap(f); } catch { throw new Error(`เปิด “${f.name}” ไม่ได้ — ${/hei[cf]$/i.test(f.name) ? 'เบราว์เซอร์นี้อ่าน HEIC ไม่ได้ (เปิดบน Safari/iPhone หรือแปลงเป็น JPG ก่อน)' : 'ไม่ใช่ไฟล์รูปที่รองรับ'}`); }
        const land = bmp.width > bmp.height, wPt = land ? A4[1] : A4[0], hPt = land ? A4[0] : A4[1];
        const res = await emit({ forceStrip: true, draw: async (scale, top, W, availH) => { // วางรูปให้พอดีใต้แถบ ไม่ยืดเกินจริง
          const k = Math.min(W / bmp.width, availH / bmp.height), dw = bmp.width * k, dh = bmp.height * k;
          ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, (W - dw) / 2, top + (availH - dh) / 2, dw, dh);
        } }, wPt, hPt);
        bmp.close?.(); out.push(res); first ||= res.jpeg; done++;
        await tick();
      }
    }
    setMsg('กำลังประกอบไฟล์ PDF…'); await tick();
    const title = stampLine(st.number, st.name);
    const pdf = buildPdfFromJpegs(out, { title });
    const blob = new Blob([pdf], { type: 'application/pdf' });
    st.result = { blob, url: URL.createObjectURL(blob), preview: URL.createObjectURL(new Blob([first], { type: 'image/jpeg' })), size: blob.size, orig: st.files.reduce((a, f) => a + f.size, 0), pages: out.length };
    if (!st.nameEdited) st.fileName = autoName();
    st.msg = 'เสร็จแล้ว' + (st.padded ? ` · เพิ่มแถบด้านบน ${st.padded} หน้าที่ตราจะทับเนื้อหา` : '') + (st.small ? ' · ชื่อยาวมาก ตัวอักษรบนตราเล็กกว่า ๗ พอยต์ ย่อชื่อในช่อง “ชื่อพยาน” แล้วทำใหม่ได้' : '');
  } catch (e) { st.err = e?.message || 'ทำไม่สำเร็จ'; st.msg = ''; }
  finally { canvas.width = canvas.height = 0; st.busy = false; repaint(); }
};

// ให้ทดสอบ/ตรวจจากภายนอกได้ (ไม่มีผลต่อผู้ใช้)
export const _state = st;
/** ทดสอบในเบราว์เซอร์: วางแบบตราด้วยฟอนต์จริง (หน่วย pt) — ใช้ตรวจว่าตราเป็นบรรทัดเดียวและไม่ล้นหน้า */
export async function _measureStamp(number, name, wPt, hPt = wPt > 700 ? 595.28 : 841.89) {
  const fam = await loadFont(), mctx = document.createElement('canvas').getContext('2d');
  const keep = [st.number, st.name]; st.number = number; st.name = name;
  try {
    const L = layoutStamp(mctx, fam, wPt, 1, hPt);
    mctx.font = L.font;
    return { lines: L.lines, fs: L.fs, small: L.small, boxW: L.w, textW: mctx.measureText(L.lines[0]).width, maxBox: wPt - 24, padX: L.padX };
  } finally { [st.number, st.name] = keep; }
}
