// แฟ้มเอกสาร — ที่เดียวสำหรับไฟล์ของคดี: พยานเอกสาร · เอกสารแนบท้าย · หมายและคำสั่งศาล
// ลากไฟล์มาวางทีละหลายไฟล์ → ระบบจับคู่กับหมายเลขในบัญชีพยาน → ตรวจ → ประทับทั้งหมด → ดาวน์โหลดทั้งชุดเป็น zip
// ไฟล์อยู่ในเบราว์เซอร์ของเครื่องนี้ (IndexedDB) ไม่อยู่ในข้อมูลคดี — ออกจากเครื่องเฉพาะเอกสารแนบท้ายคำร้องที่รวมใน PDF ซึ่งผู้ใช้กดอัปโหลดเอง (pack-pdf.js / share.js)
import { S, esc, actions, hooks } from './store.js';
import { pageHead, disclose } from './ui.js';
import { icon } from './icons.js';
import { backend } from './api.js';
import { wordFile } from './word-export.js';
import { sideOf, slimCase } from '/shared/model.js';
import { toThaiDigits } from '/shared/thai.js';
import { stampLine, fmtBytes, safeFileBase, buildPdfFromJpegs } from '/shared/wit-stamp.js';
import { evidenceRows, rowPrefix, rowWord, evidenceNumber, matchFiles, evidenceFileBase, defaultEvidencePrefix, padNo, isoThaiDate, zipRoot, ZIP_DIRS, generatedDocNames } from '/shared/case-files.js';
import { buildDocuments } from '/shared/docs.js';
import { buildZip } from '/shared/zip.js';
import * as store from './file-store.js';
import { copyCount, copySets, copyUses, copyFlag, markCopyHtml } from './copy-mark.js';
import { stampToPdf, certifyCopyToPdf, measureStamp, PRESETS, loadFont, loadPdfJs, A4 } from './stamp-engine.js';

const LIMITS = [['0', 'ไม่ตรวจ'], ['1', '1 MB'], ['10', '10 MB'], ['30', '30 MB']];
const DEF_OPTS = { every: true, preset: 'balanced', gray: false, pos: 'auto', certify: true, signer: '', limitMb: '0' };
const st = { caseId: '', loaded: false, loading: false, files: [], meta: null, stamped: new Map(), review: null, busy: '', err: '', fit: new Map() };
const T = (n) => toThaiDigits(String(n));
const opts = () => ({ ...DEF_OPTS, ...(st.meta?.opts || {}) });
const prefix = () => st.meta?.prefix || defaultEvidencePrefix(S.c);
const rerender = () => hooks.rerender?.();

async function load(force = false) {
  const id = S.c?.id;
  if (!id || st.loading || (st.loaded && st.caseId === id && !force)) return;
  st.loading = true;
  try {
    if (st.caseId !== id) Object.assign(st, { caseId: id, review: null, err: '', fit: new Map() });
    const [files, meta, stamped] = await Promise.all([store.listFiles(id), store.getMeta(id), store.listStamped(id)]);
    Object.assign(st, { files, meta, stamped: new Map(stamped.map((x) => [x.key.slice(id.length + 1), x])), loaded: true });
  } catch (e) { st.err = e?.message || 'เปิดคลังไฟล์ในเครื่องไม่ได้'; st.loaded = true; }
  finally { st.loading = false; }
  if (['files', 'witness', 'export'].includes(S.tab)) rerender(); // หน้าบัญชีพยาน/ออกเอกสารแสดงสรุปไฟล์ด้วย
}
const saveMeta = () => store.putMeta(st.meta).catch(() => {});

// ---------- ชิ้นงานที่ต้องประทับ ----------
const motionLabel = (m) => { const k = (m.kind || 'คำร้อง').trim(); const t = String(m.title || '').trim().replace(/^(คำร้อง|คำแถลง|คำขอ)\s*[:\-–]?\s*/, ''); return t ? `${k}${t.startsWith('ขอ') && k === 'คำขอ' ? t.slice(2) : t}` : k; };
export function attachParents(c) {
  return [['complaint', sideOf(c) === 'defendant' ? 'คำให้การ' : 'คำฟ้อง'], ...(c.motions || []).map((m) => [`motion:${m.id}`, motionLabel(m), (m.kind || 'คำร้อง').trim()])]; // [รหัส, ชื่อในรายการ, คำบนตรา (คำร้อง/คำแถลง/คำขอ — ไม่ใส่ชื่อเรื่อง)]
}
const slotFiles = (slot) => st.files.filter((f) => f.slot === slot);
/** รายการไฟล์ที่ต้องได้หลังประทับ (ชิ้นละไฟล์ PDF) พร้อมข้อความตราและชื่อไฟล์ */
function jobs() {
  const c = S.c, o = opts(), out = [];
  for (const r of evidenceRows(c, true)) { // รวมแถวหมายเรียกที่เคยแนบไฟล์ไว้ก่อน (ไม่มีไฟล์ = ข้าม)
    const fl = slotFiles(`w:${r.id}`);
    if (!fl.length) continue;
    const name = (st.meta?.stampName?.[r.id] || '').trim() || r.name;
    const split = st.meta?.split?.[r.id] && fl.length > 1;
    const parts = split ? fl.map((f, i) => [[f], i + 1]) : [[fl, 0]];
    // ตรามุมขวาบน: “ชื่อพยาน …” · “หมาย ล.” เหนือกรอบเลขไทยตัวใหญ่ (layoutEv ใน stamp-engine)
    const evOf = (sub) => { const n = evidenceNumber(rowPrefix(prefix(), r), r.no, sub), m = /^(.*?)([๐-๙0-9][๐-๙0-9/]*)$/.exec(n); return { name, mark: m ? m[1] : n, num: m ? m[2] : '' }; };
    for (const [files, sub] of parts) out.push({ key: `w:${r.id}${sub ? '#' + sub : ''}`, group: 'evidence', row: r, files, ev: evOf(sub), text: stampLine(evidenceNumber(rowPrefix(prefix(), r), r.no, sub), name, rowWord(r)), certify: null, dir: ZIP_DIRS.evidence, base: evidenceFileBase(rowPrefix(prefix(), r), r.no, sub, rowWord(r)) });
  }
  for (const [pid, label, kind] of attachParents(c)) {
    slotFiles(`a:${pid}`).forEach((f, i) => {
      const head = kind ? `เอกสารแนบท้าย${kind}หมายเลข ${T(i + 1)}` : `เอกสารแนบท้าย${label} หมายเลข ${T(i + 1)}`; // คำร้อง: “เอกสารแนบท้ายคำร้องหมายเลข ๑”
      // แนบท้ายคำร้อง/คำแถลง/คำขอ: ตราด้านบน + “สำเนาถูกต้อง” มุมขวา (ไม่มี “ลงชื่อ …” และ (ชื่อ) — เว้นที่ให้เซ็น) · แนบท้ายคำฟ้องตามตัวเลือกในตั้งค่า
      out.push({ key: `a:${pid}#${f.id}`, group: 'attach', pid, files: [f], text: head, certify: kind ? '' : o.certify ? (o.signer || '').trim() : null, certifyPlain: !!kind, dir: `${ZIP_DIRS.attach}/${safeFileBase(label, 80)}`, base: safeFileBase(`${padNo(i + 1)}_${head}`) });
    });
  }
  return out;
}
const sigOf = (j) => { const o = opts(); return JSON.stringify([j.text, j.ev || null, j.certify, !!j.certifyPlain, j.files.map((f) => `${f.id}:${f.size}`), o.every, o.preset, o.gray, o.pos, ...(j.ev ? ['หน้า'] : [])]); }; // 'หน้า' = ตรามีเลขหน้าใต้กรอบ (ไฟล์ที่ประทับก่อนมีเลขหน้าขึ้น “ต้องประทับใหม่”)
const stateOf = (j) => { const s = st.stamped.get(j.key); return !s ? 'todo' : s.sig === sigOf(j) ? 'done' : 'stale'; };

async function runJob(j, say) {
  const o = opts();
  const res = await stampToPdf(j.files.map((f) => new File([f.blob], f.name, { type: f.type })), { text: j.text, ev: j.ev || null, certify: j.certify, certifyPlain: !!j.certifyPlain, every: o.every, preset: o.preset, gray: o.gray, pos: o.pos, onProgress: say, cancelled: () => st.cancel });
  const rec = { key: `${S.c.id}|${j.key}`, caseId: S.c.id, sig: sigOf(j), blob: res.blob, pages: res.pages, size: res.size, small: res.small };
  await store.putStamped(rec);
  st.stamped.set(j.key, rec);
  return rec;
}

// ---------- หน้าจอ ----------
const fileChip = (f, list, i) => `<li class="lf-file"><span class="lf-fn">${esc(f.name)}</span><span class="lf-fs">${fmtBytes(f.size)}</span>
  <span class="lf-fa">${list.length > 1 ? `<button type="button" class="btn sm icon ghost" data-act="lfMove" data-id="${esc(f.id)}" data-dir="-1" aria-label="เลื่อน ${esc(f.name)} ขึ้น"${i === 0 ? ' disabled' : ''}>${icon('arrowUp', { size: 15 })}</button>` : ''}<button type="button" class="btn sm icon ghost" data-act="lfDel" data-id="${esc(f.id)}" aria-label="เอา ${esc(f.name)} ออก">${icon('x', { size: 15 })}</button></span></li>`;
const addBtn = (slot, label = 'เพิ่มไฟล์') => `<label class="btn sm outline lf-add">${icon('plus', { size: 15 })}<span>${label}</span><input type="file" multiple accept="application/pdf,image/*,.pdf,.heic,.heif" class="vh" data-onchange="lfAddTo" data-slot="${esc(slot)}"></label>`;
const pill = (s) => (s === 'done' ? `<span class="pill ok">ประทับแล้ว</span>` : s === 'stale' ? `<span class="pill warn">ต้องประทับใหม่</span>` : `<span class="pill">ยังไม่ประทับ</span>`);
function tooBig(size) { const mb = +opts().limitMb; return mb > 0 && size > mb * 1048576; }

function evidenceHtml(all) {
  const everyRow = evidenceRows(S.c, true); // ทุกหมายเลข รวมที่ขอหมายเรียก (แสดงเลขไว้ ไม่ต้องอัปโหลด)
  const rows = everyRow.filter((r) => r.submit || slotFiles(`w:${r.id}`).length);
  if (!everyRow.length) return `<div class="panel"><h3>พยานเอกสาร</h3><p class="hint">ยังไม่มีพยานเอกสารในบัญชีพยาน — เพิ่มที่หน้า <a href="#" data-act="goTab" data-tab="witness">บัญชีพยาน</a> ก่อน เลขบนตราจะตามลำดับในบัญชี</p></div>`;
  const have = rows.filter((r) => slotFiles(`w:${r.id}`).length).length;
  const firstObj = everyRow.find((r) => r.kind === 'object');
  const li = everyRow.map((r) => {
    const sub = r === firstObj ? `<li class="lf-sub">พยานวัตถุ</li>` : '';
    // ขอหมายเรียก (ไม่ใช่ นำ/อ้างส่ง): ลงหมายเลขไว้ให้เห็นลำดับ แต่ไม่ต้องอัปโหลดไฟล์
    if (!rows.includes(r)) return `${sub}<li class="lf-row lf-summons"><div class="lf-head"><span class="lf-no">${esc(evidenceNumber(rowPrefix(prefix(), r), r.no))}</span><span class="lf-name">${esc(r.name || 'ไม่มีชื่อ')}</span><span class="pill">หมายเรียก · ไม่ต้องอัปโหลด</span></div></li>`;
    return sub + evidenceRowHtml(r, all);
  }).join('');
  return `<div class="panel lf-panel"><h3>พยานเอกสาร / พยานวัตถุ<span class="pill ${have === rows.length ? 'ok' : ''}">มีไฟล์ ${T(have)}/${T(rows.length)}</span><span class="grow"></span>
    <label class="lf-prefix"><span>อักษรนำ</span><input type="text" value="${esc(prefix())}" data-onchange="lfPrefix" maxlength="6" aria-label="อักษรนำหมายเลขพยานเอกสาร" autocomplete="off"></label></h3>
    <p class="hint panel-note">เลขนับแยกตามชนิด ไม่นับพยานบุคคล: เอกสาร จ.๑ จ.๒ … · วัตถุ วจ.๑ วจ.๒ … (ฝั่งจำเลย ล. / วล.) · อัปโหลดเฉพาะรายการที่หมายเหตุเป็น นำ/อ้างส่ง — รายการที่ขอหมายเรียกลงหมายเลขไว้ให้ ไม่ต้องอัปโหลด · ไฟล์หลายไฟล์ในเลขเดียวรวมเป็น PDF เดียวตามลำดับ</p><ol class="lf-list">${li}</ol></div>`;
}
function evidenceRowHtml(r, all) {
  {
    const fl = slotFiles(`w:${r.id}`), js = all.filter((j) => j.row?.id === r.id);
    const states = js.map(stateOf), s = !fl.length ? '' : states.every((x) => x === 'done') ? 'done' : states.some((x) => x === 'stale') ? 'stale' : 'todo';
    const big = js.some((j) => st.stamped.get(j.key) && tooBig(st.stamped.get(j.key).size));
    const fit = st.fit.get(r.id);
    const pv = fl.length ? `<button type="button" class="btn sm outline" data-act="lfPreview" data-row="${esc(r.id)}"${st.busy ? ' disabled' : ''}>${icon('eye', { size: 15 })}<span>ดูตัวอย่าง</span></button>` : '';
    const dl = s === 'done' ? `<button type="button" class="btn sm outline" data-act="lfDl" data-key="${esc(js[0].key)}">${icon('download', { size: 15 })}<span>ดาวน์โหลด${js.length > 1 ? ` (${T(js.length)} ไฟล์)` : ''}</span></button>`
      : fl.length ? `<button type="button" class="btn sm primary" data-act="lfStampOne" data-row="${esc(r.id)}"${st.busy ? ' disabled' : ''}>${icon('check', { size: 15 })}<span>${s === 'stale' ? 'ประทับใหม่' : 'ประทับ'}</span></button>` : '';
    const showMore = fl.length > 1 || !!st.meta?.stampName?.[r.id] || !!fit?.small;
    const more = fl.length ? disclose(`lf:o:${r.id}`, `<span class="more-t">${fl.length > 1 ? 'ชื่อบนตรา · แยกเลขย่อย' : 'ย่อชื่อบนตรา'}</span>`, `<div class="grid">
        <label class="f s8"><span>ชื่อบนตรา (เว้นว่าง = ชื่อในบัญชีพยาน)</span><input type="text" value="${esc(st.meta?.stampName?.[r.id] || '')}" data-onchange="lfStampName" data-id="${esc(r.id)}" placeholder="${esc(r.name)}" autocomplete="off"></label>
        ${fl.length > 1 ? `<label class="chk s12"><input type="checkbox" data-onchange="lfSplit" data-id="${esc(r.id)}" ${st.meta?.split?.[r.id] ? 'checked' : ''}><span>แยกเลขย่อยทีละไฟล์ (${esc(evidenceNumber(rowPrefix(prefix(), r), r.no, 1))}, ${esc(evidenceNumber(rowPrefix(prefix(), r), r.no, 2))} …)</span></label>` : ''}</div>`, { cls: 'more lf-more', attrs: `data-more="${esc(r.id)}"${showMore ? '' : ' hidden'}` }) : '';
    return `<li class="lf-row${fl.length ? '' : ' lf-none'}" data-drop-slot="w:${esc(r.id)}">
      <div class="lf-head"><span class="lf-no">${esc(evidenceNumber(rowPrefix(prefix(), r), r.no))}</span><span class="lf-name">${esc(r.name || 'ไม่มีชื่อ')}</span>${s ? pill(s) : '<span class="pill warn">ยังไม่มีไฟล์</span>'}${big ? '<span class="pill err">ไฟล์ใหญ่เกิน</span>' : ''}</div>
      <p class="lf-warn" data-fit="${esc(r.id)}"${fit?.small ? '' : ' hidden'}>${fit?.small ? fitMsg(fit.fs) : ''}</p>
      ${fl.length ? `<ol class="lf-files">${fl.map((f, i) => fileChip(f, fl, i)).join('')}</ol>` : ''}
      <div class="lf-acts">${addBtn(`w:${r.id}`, fl.length ? 'เพิ่มไฟล์' : 'แนบไฟล์')}${pv}${dl}</div>${more}</li>`;
  }
}

/** เอกสารที่ระบบสร้างของ “ตัวแม่” ของเอกสารแนบท้าย: คำร้องฉบับนั้น / คำฟ้อง + คำขอท้ายฟ้อง / คำให้การ */
function parentDocs(pid, docs = buildDocuments(S.c, S.data)) {
  if (pid !== 'complaint') return docs.filter((d) => d.id === `motion-${pid.slice(7)}`);
  return sideOf(S.c) === 'defendant' ? docs.filter((d) => d.id === 'answer') : docs.filter((d) => d.id === 'complaint' || d.id === 'prayer');
}
function attachHtml(all) {
  const docs = buildDocuments(S.c, S.data);
  // ทุกคำร้องแสดงเป็นแถวของตัวเอง (มีไฟล์หรือยังไม่มี) — กดแนบไฟล์ที่แถวนั้นได้เลย ไม่ต้องเลือกจากรายการ ; คำฟ้อง/คำให้การแสดงเมื่อมีในชุดเอกสารหรือมีไฟล์แล้ว
  const parents = attachParents(S.c).filter(([pid]) => slotFiles(`a:${pid}`).length || parentDocs(pid, docs).length);
  if (!parents.length) return `<div class="panel lf-panel"><h3 id="lf-attach">เอกสารแนบท้ายคำฟ้อง / คำร้อง</h3><p class="hint">ยังไม่มีคำร้องในคดีนี้ — เพิ่มคำร้องที่หน้า <a href="#" data-act="goTab" data-tab="motions">คำร้อง / คำแถลง</a> ก่อน</p></div>`;
  const groups = parents.map(([pid, label, kind]) => {
    const fl = slotFiles(`a:${pid}`), word = kind || (sideOf(S.c) === 'defendant' ? 'คำให้การ' : 'คำฟ้อง');
    const bundle = fl.length && parentDocs(pid, docs).length ? `<button type="button" class="btn sm primary" data-act="lfAttBundle" data-pid="${esc(pid)}"${st.busy ? ' disabled' : ''}>${icon('download', { size: 15 })}<span>PDF ${esc(word)} + เอกสารแนบท้าย</span></button>` : '';
    const nCp = copyCount(S.c);
    const copies = fl.length && parentDocs(pid, docs).length ? `<span class="lf-cp"><label class="lf-cp-n"><span>ทั้งหมด</span><input type="number" min="0" max="21" inputmode="numeric" data-bind="options.copySets" data-rerender="1" value="${esc(String(copySets(S.c) || ''))}" aria-label="จำนวนชุดทั้งหมด รวมต้นฉบับ"><span>ชุด</span></label><button type="button" class="btn sm outline" data-act="lfAttCopies" data-pid="${esc(pid)}"${st.busy ? ' disabled' : ''}>${icon('copy', { size: 15 })}<span>ต้นฉบับ + สำเนา${nCp ? ` (รวม ${T(nCp + 1)} ชุด)` : ''}</span></button></span>` : '';
    return `<li class="lf-row lf-att${S.ui.lfParent === pid ? ' lf-focus' : ''}${fl.length ? '' : ' lf-none'}" id="lf-a-${esc(pid)}" data-drop-slot="a:${esc(pid)}"><div class="lf-head"><span class="lf-name">${esc(label)}</span>${fl.length ? `<span class="pill">แนบ ${T(fl.length)} ฉบับ</span>` : '<span class="pill">ยังไม่มีเอกสารแนบท้าย</span>'}</div>
      ${fl.length ? '' : `<p class="hint lf-att-ex">ตราด้านบน: “เอกสารแนบท้าย${esc(word)}หมายเลข ๑” …</p>`}
      ${fl.length ? `
      <ol class="lf-files">${fl.map((f, i) => { const j = all.find((x) => x.key === `a:${pid}#${f.id}`); const s = stateOf(j); return `<li class="lf-file"><span class="lf-no sm">${T(i + 1)}</span><span class="lf-fn">${esc(f.name)}</span>${pill(s)}<span class="lf-fa"><button type="button" class="btn sm icon ghost" data-act="lfPreview" data-key="${esc(j.key)}" aria-label="ดูตัวอย่างตรา ${esc(f.name)}" title="ดูตัวอย่างตรา"${st.busy ? ' disabled' : ''}>${icon('eye', { size: 15 })}</button>${s === 'done' ? `<button type="button" class="btn sm icon ghost" data-act="lfDl" data-key="${esc(j.key)}" aria-label="ดาวน์โหลด ${esc(f.name)}">${icon('download', { size: 15 })}</button>` : `<button type="button" class="btn sm icon ghost" data-act="lfStampOne" data-key="${esc(j.key)}" aria-label="ประทับ ${esc(f.name)}" title="ประทับไฟล์นี้"${st.busy ? ' disabled' : ''}>${icon('check', { size: 15 })}</button>`}${fl.length > 1 ? `<button type="button" class="btn sm icon ghost" data-act="lfMove" data-id="${esc(f.id)}" data-dir="-1" aria-label="เลื่อนขึ้น"${i === 0 ? ' disabled' : ''}>${icon('arrowUp', { size: 15 })}</button>` : ''}<button type="button" class="btn sm icon ghost" data-act="lfDel" data-id="${esc(f.id)}" aria-label="เอา ${esc(f.name)} ออก">${icon('x', { size: 15 })}</button></span></li>`; }).join('')}</ol>` : ''}
      <div class="lf-acts">${addBtn(`a:${pid}`, fl.length ? 'เพิ่มไฟล์' : 'แนบไฟล์')}${bundle}${copies}</div></li>`;
  }).join('');
  return `<div class="panel lf-panel"><h3 id="lf-attach">เอกสารแนบท้ายคำฟ้อง / คำร้อง</h3>
    <p class="hint panel-note">กด “แนบไฟล์” ที่คำร้องฉบับนั้น (หรือลากไฟล์มาวางที่แถว) ระบบประทับ “เอกสารแนบท้ายคำร้องหมายเลข …” ที่ด้านบน เรียงเลขตามลำดับไฟล์ · แนบท้ายคำร้องมีเฉพาะตราด้านบน ไม่มี “สำเนาถูกต้อง” และช่องลงชื่อ${opts().certify ? ' · แนบท้ายคำฟ้องมี “สำเนาถูกต้อง” ที่หน้าแรก (ปิดได้ในตั้งค่าการประทับ)' : ''} · ปุ่ม “PDF คำร้อง + เอกสารแนบท้าย” รวมคำร้องกับเอกสารแนบท้ายทุกฉบับเป็นไฟล์เดียว · “ต้นฉบับ + สำเนา” = ต้นฉบับ (คำร้อง + เอกสารแนบท้าย) ตามด้วยสำเนาตามจำนวนชุด หน้าแรกของคำร้องฉบับสำเนามี “สำเนาถูกต้อง” และป้ายการใช้ (ตั้งที่หน้าออกเอกสาร) ทุกชุดเริ่มแผ่นใหม่</p>
    <ol class="lf-list">${groups}</ol></div>`;
}

function courtHtml() {
  const fl = slotFiles('c:court').map((f) => ({ f, m: st.meta?.court?.[f.id] || {} })).sort((a, b) => String(a.m.date || '').localeCompare(String(b.m.date || '')));
  return `<div class="panel lf-panel" data-drop-slot="c:court"><h3>หมายและคำสั่งศาล</h3>
    <p class="hint panel-note">เอกสารที่ได้รับจากศาล เก็บตามวันที่ ไม่ประทับ</p>
    ${fl.length ? `<ol class="lf-files lf-court">${fl.map(({ f, m }) => `<li class="lf-file lf-cf"><input type="date" value="${esc(m.date || '')}" data-onchange="lfCourt" data-id="${esc(f.id)}" data-k="date" aria-label="วันที่ของ ${esc(f.name)}">
      <input type="text" value="${esc(m.title || '')}" placeholder="${esc(f.name.replace(/\.[^.]+$/, ''))}" data-onchange="lfCourt" data-id="${esc(f.id)}" data-k="title" aria-label="ชื่อเอกสาร" autocomplete="off">
      <span class="lf-fa"><button type="button" class="btn sm icon ghost" data-act="lfOpen" data-id="${esc(f.id)}" aria-label="เปิด ${esc(f.name)}">${icon('eye', { size: 15 })}</button><button type="button" class="btn sm icon ghost" data-act="lfDel" data-id="${esc(f.id)}" aria-label="เอา ${esc(f.name)} ออก">${icon('x', { size: 15 })}</button></span></li>`).join('')}</ol>` : ''}
    <div class="lf-acts">${addBtn('c:court', 'เพิ่มหมาย / คำสั่ง')}</div></div>`;
}

// ---------- ทำสำเนาเอกสาร (สำเนาถูกต้อง + ลายเซ็น) ----------
// ไฟล์ที่เลือกอยู่ในหน่วยความจำของหน้านี้เท่านั้น ; รูปลายเซ็นและชื่อผู้รับรองเก็บในเบราว์เซอร์เครื่องนี้ (localStorage) ใช้ได้กับทุกคดี — ไม่ส่งขึ้นเซิร์ฟเวอร์
const CP_KEY = 'lc:copy-cert';
const cp = { files: [], set: null };
function cpSet() {
  if (!cp.set) { try { cp.set = JSON.parse(localStorage.getItem(CP_KEY) || '{}') || {}; } catch { cp.set = {}; } }
  return cp.set;
}
const cpSave = () => { try { localStorage.setItem(CP_KEY, JSON.stringify(cp.set)); } catch { st.err = 'บันทึกลายเซ็นในเครื่องไม่ได้ (พื้นที่เบราว์เซอร์เต็ม)'; } };
function copyHtml() {
  const s = cpSet(), n = cp.files.length;
  return `<div class="panel lf-panel lf-copy"><h3>ทำสำเนาเอกสาร (สำเนาถูกต้อง)</h3>
    <p class="hint panel-note">อัปโหลด PDF หรือรูป ระบบพิมพ์ “สำเนาถูกต้อง” และวางลายเซ็นไว้ด้านบนของหน้า ในที่ว่างที่ไม่ทับเนื้อหา — หน้าไหนไม่มีที่ว่าง ระบบเพิ่มแถบว่างเหนือหน้านั้นให้ · ไฟล์และลายเซ็นอยู่ในเครื่องนี้เท่านั้น</p>
    <div class="grid lf-set">
      <div class="f s6"><span>ลายเซ็น (รูป PNG / JPG พื้นขาวหรือโปร่งใส)</span>
        <div class="lf-sigbox">${s.sig ? `<img src="${esc(s.sig)}" alt="ลายเซ็นที่ใช้" class="lf-sigimg"><button type="button" class="btn sm ghost" data-act="lfCopySigDel">เอาออก</button>` : '<span class="hint">ยังไม่มี — จะพิมพ์เส้น “ลงชื่อ ……” ให้เซ็นด้วยปากกา</span>'}
        <label class="btn sm outline lf-add">${icon('upload', { size: 15 })}<span>${s.sig ? 'เปลี่ยนรูป' : 'เลือกรูปลายเซ็น'}</span><input type="file" accept="image/png,image/jpeg,image/webp" class="vh" data-onchange="lfCopySig"></label></div></div>
      <label class="f s6"><span>ชื่อผู้รับรองสำเนา (ในวงเล็บ ใต้ลายเซ็น)</span><input type="text" value="${esc(s.signer || '')}" data-onchange="lfCopyOpt" data-k="signer" autocomplete="off" placeholder="เว้นว่างได้"></label>
      <label class="f s6"><span>รับรอง</span><select data-onchange="lfCopyOpt" data-k="every"><option value="true" ${s.every !== false ? 'selected' : ''}>ทุกหน้า</option><option value="false" ${s.every === false ? 'selected' : ''}>หน้าแรกหน้าเดียว</option></select></label>
      <label class="f s6"><span>ขนาดไฟล์ / ความคมชัด</span><select data-onchange="lfCopyOpt" data-k="preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${(s.preset || 'balanced') === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
    </div>
    ${n ? `<ol class="lf-files">${cp.files.map((f, i) => `<li class="lf-file"><span class="lf-fn">${esc(f.name)}</span><span class="lf-fs">${fmtBytes(f.size)}</span><span class="lf-fa"><button type="button" class="btn sm icon ghost" data-act="lfCopyDel" data-i="${i}" aria-label="เอา ${esc(f.name)} ออก">${icon('x', { size: 15 })}</button></span></li>`).join('')}</ol>` : ''}
    <div class="lf-acts toolbar"><label class="btn sm outline lf-add">${icon('plus', { size: 15 })}<span>เลือกไฟล์ที่จะทำสำเนา</span><input type="file" multiple accept="application/pdf,image/*,.pdf" class="vh" data-onchange="lfCopyPick"></label>
      <button type="button" class="btn primary" data-act="lfCopyRun"${st.busy || !n ? ' disabled' : ''}>${icon('download', { size: 16 })}<span>${n ? `ทำสำเนา ${T(n)} ไฟล์ แล้วดาวน์โหลด` : 'ทำสำเนา แล้วดาวน์โหลด'}</span></button></div></div>`;
}
actions.lfCopyPick = (el) => { cp.files.push(...el.files); el.value = ''; rerender(); };
actions.lfCopyDel = (el) => { cp.files.splice(+el.dataset.i, 1); rerender(); };
actions.lfCopyOpt = (el) => { const s = cpSet(), k = el.dataset.k; s[k] = k === 'every' ? el.value === 'true' : el.value.trim(); cpSave(); };
actions.lfCopySigDel = () => { delete cpSet().sig; cpSave(); rerender(); };
/** รูปลายเซ็น: ย่อให้กว้าง/สูงไม่เกิน 900 พิกเซล เก็บเป็น PNG (data URL) ในเครื่อง */
actions.lfCopySig = async (el) => {
  const f = el.files[0]; el.value = ''; if (!f) return;
  try {
    const bmp = await createImageBitmap(f), k = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close?.();
    cpSet().sig = cv.toDataURL('image/png'); cpSave(); st.err = '';
  } catch { st.err = 'เปิดรูปลายเซ็นไม่ได้ — ใช้ไฟล์ PNG หรือ JPG'; }
  rerender();
};
actions.lfCopyRun = async () => {
  if (st.busy || !cp.files.length) return;
  const s = cpSet(), list = [...cp.files];
  st.cancel = false; st.err = ''; setBusy('กำลังทำสำเนา…'); rerender();
  try {
    let sig = null;
    if (s.sig) { sig = new Image(); sig.src = s.sig; await sig.decode(); }
    let pages = 0, padded = 0;
    for (let i = 0; i < list.length; i++) {
      const res = await certifyCopyToPdf([list[i]], { signer: s.signer || '', sig, every: s.every !== false, preset: s.preset || 'balanced', onProgress: (m) => setBusy(`ทำสำเนา ${T(i + 1)}/${T(list.length)} · ${m}`), cancelled: () => st.cancel });
      saveBlob(res.blob, `${safeFileBase(list[i].name.replace(/\.[^.]+$/, ''), 120)} (สำเนาถูกต้อง).pdf`);
      pages += res.pages; padded += res.padded;
    }
    cp.files = [];
    setBusy(''); hooks.toast?.(`ทำสำเนาแล้ว ${T(list.length)} ไฟล์ · ${T(pages)} หน้า${padded ? ` — ${T(padded)} หน้าไม่มีที่ว่าง จึงเพิ่มแถบเหนือหน้า` : ''}`, { type: 'success', duration: 6000 });
  } catch (e) { st.err = e?.message || 'ทำสำเนาไม่สำเร็จ'; }
  finally { st.busy = ''; rerender(); }
};

function targetOptions(sel) {
  const ev = evidenceRows(S.c).map((r) => [`w:${r.id}`, `${evidenceNumber(rowPrefix(prefix(), r), r.no)} ${r.name}`]);
  const at = attachParents(S.c).map(([pid, l]) => [`a:${pid}`, `แนบท้าย${l}`]);
  const o = (v, t) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`;
  return `${o('', 'ยังไม่ใส่ (ข้าม)')}${ev.length ? `<optgroup label="พยานเอกสาร">${ev.map(([v, t]) => o(v, t)).join('')}</optgroup>` : ''}<optgroup label="เอกสารแนบท้าย">${at.map(([v, t]) => o(v, t)).join('')}</optgroup><optgroup label="อื่น ๆ">${o('c:court', 'หมายและคำสั่งศาล')}</optgroup>`;
}
const WHY = { number: 'เลขในชื่อไฟล์', name: 'ชื่อคล้ายกัน', order: 'ตามลำดับ' };
function reviewHtml() {
  const r = st.review; if (!r) return '';
  const n = r.items.filter((x) => x.slot).length;
  return `<div class="panel lf-review" role="region" aria-label="ตรวจการจับคู่ไฟล์"><h3>ตรวจการจับคู่ <span class="pill">${T(r.items.length)} ไฟล์</span></h3>
    <ol class="lf-rv">${r.items.map((x, i) => `<li><span class="lf-fn">${esc(x.file.name)}<small>${fmtBytes(x.file.size)}${x.why ? ` · ${WHY[x.why]}` : ''}</small></span>
      <select data-onchange="lfReviewSet" data-i="${i}" aria-label="ใส่ ${esc(x.file.name)} ที่">${targetOptions(x.slot)}</select></li>`).join('')}</ol>
    <div class="toolbar lf-rv-acts"><button type="button" class="btn outline" data-act="lfReviewCancel">ยกเลิก</button><button type="button" class="btn primary" data-act="lfReviewApply"${n ? '' : ' disabled'}>${icon('check', { size: 16 })}<span>ใส่ ${T(n)} ไฟล์</span></button></div></div>`;
}

function settingsHtml() {
  const o = opts(), sel = (k, list) => `<select data-onchange="lfOpt" data-k="${k}">${list.map(([v, l]) => `<option value="${v}" ${String(o[k]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return disclose('lf:set', '<span class="more-t">ตั้งค่าการประทับ</span>', `<div class="grid lf-set">
    <label class="f s6"><span>ประทับ</span>${sel('every', [['true', 'ทุกหน้า'], ['false', 'หน้าแรกหน้าเดียว']])}</label>
    <label class="f s6"><span>ขนาดไฟล์ / ความคมชัด</span>${sel('preset', Object.entries(PRESETS).map(([k, v]) => [k, v.label]))}</label>
    <label class="f s6"><span>ตำแหน่งตรา</span>${sel('pos', [['auto', 'อัตโนมัติ (เพิ่มแถบเมื่อจะทับเนื้อหา)'], ['over', 'ทับขอบบนของหน้า'], ['strip', 'เพิ่มแถบว่างเหนือทุกหน้า']])}</label>
    <label class="f s6"><span>เตือนเมื่อไฟล์ใหญ่เกิน (ตามที่ระบบศาลรับ)</span>${sel('limitMb', LIMITS)}</label>
    <label class="chk s12"><input type="checkbox" data-onchange="lfOpt" data-k="gray" ${o.gray ? 'checked' : ''}><span>ขาวดำ (ไฟล์เล็กลง)</span></label>
    <label class="chk s12"><input type="checkbox" data-onchange="lfOpt" data-k="certify" ${o.certify ? 'checked' : ''}><span>เอกสารแนบท้าย: เพิ่ม “สำเนาถูกต้อง” และช่องลงชื่อที่หน้าแรก</span></label>
    ${o.certify ? `<label class="f s12"><span>ชื่อผู้ลงนามรับรองสำเนา</span><input type="text" value="${esc(o.signer)}" data-onchange="lfOpt" data-k="signer" autocomplete="off" placeholder="เว้นว่าง = จุดไข่ปลา"></label>` : ''}</div>`, { cls: 'more lf-more' });
}

export function tabFiles() {
  if (!S.c) return '';
  if (!st.loaded || st.caseId !== S.c.id) { load(); return `${pageHead('แฟ้มเอกสาร')}<div class="panel"><p class="hint" role="status">กำลังเปิดแฟ้ม…</p></div>`; }
  const all = jobs(), todo = all.filter((j) => stateOf(j) !== 'done').length;
  queueFit();
  return `${pageHead('แฟ้มเอกสาร', 'ไฟล์เก็บในเครื่องนี้ เปิดจากเครื่องอื่นจะไม่เห็นไฟล์ — เอกสารแนบท้ายคำร้องจะขึ้นคลาวด์เมื่อกด “สร้าง PDF แล้วอัปโหลด” ในหน้าออกเอกสารเท่านั้น')}
  ${st.err ? `<p class="ws-err" role="alert">${esc(st.err)}</p>` : ''}
  <label class="lf-drop" id="lf-drop" data-drop-slot="*"><input type="file" multiple accept="application/pdf,image/*,.pdf,.heic,.heif" class="vh" data-onchange="lfPick">
    <span class="lf-drop-i">${icon('upload', { size: 22 })}</span><b>ลากไฟล์มาวาง หรือกดเลือกไฟล์</b><span class="hint">ใส่ได้หลายไฟล์พร้อมกัน ระบบจับคู่กับหมายเลขให้ แล้วให้ตรวจก่อน</span></label>
  ${reviewHtml()}
  ${evidenceHtml(all)}
  ${attachHtml(all)}
  ${courtHtml()}
  ${copyHtml()}
  <div class="panel lf-run"><div class="toolbar lf-run-acts">
    <button type="button" class="btn primary" data-act="lfStampAll"${st.busy || !todo ? ' disabled' : ''}>${icon('check', { size: 16 })}<span>${todo ? `ประทับทั้งหมด (${T(todo)})` : 'ประทับครบแล้ว'}</span></button>
    ${st.busy ? '<button type="button" class="btn ghost" data-act="lfCancel">หยุด</button>' : ''}</div>
    <div class="lf-run-cap">ดาวน์โหลด</div>
    <div class="lf-run-grid">
    <button type="button" class="btn outline" data-act="lfWitBundle" data-mode="ev"${st.busy ? ' disabled' : ''} title="PDF ไฟล์เดียว: ไฟล์พยานเอกสาร/วัตถุที่ประทับแล้วทุกหมายเลข">${icon('download', { size: 16 })}<span>พยานหมาย ${esc(prefix())} ทั้งหมด (PDF)</span></button>
    <button type="button" class="btn outline" data-act="lfWitBundle" data-mode="all"${st.busy ? ' disabled' : ''} title="PDF ไฟล์เดียว: บัญชีพยาน ต่อด้วยไฟล์พยานเอกสาร/วัตถุที่ประทับแล้วทุกหมายเลข">${icon('download', { size: 16 })}<span>${sideOf(S.c) === 'defendant' ? 'บัญชีพยานจำเลย' : 'บัญชีพยาน'} + พยานหมาย ${esc(prefix())} (PDF)</span></button>
    <button type="button" class="btn outline" data-act="lfZip"${st.busy ? ' disabled' : ''}>${icon('download', { size: 16 })}<span>ทั้งคดี (zip)</span></button></div>
    <label class="chk lf-evblank"><input type="checkbox" data-onchange="lfEvBlank" ${evBlank() ? 'checked' : ''}><span>PDF รวม: ใส่แผ่นเปล่าหน้าหลังให้ไฟล์พยานหมาย ${esc(prefix())} ที่มีจำนวนหน้าคี่ (พิมพ์หน้า-หลังแล้วหมายเลขถัดไปขึ้นแผ่นใหม่) — บัญชีพยานใส่ให้เสมอ</span></label>
    <p class="hint lf-msg" role="status" aria-live="polite">${esc(st.busy)}</p>
    ${(() => { const miss = evidenceRows(S.c).filter((r) => !slotFiles(`w:${r.id}`).length); return miss.length ? `<p class="lf-missing">ยังไม่มีไฟล์: ${miss.map((r) => esc(evidenceNumber(rowPrefix(prefix(), r), r.no))).join(', ')} — zip จะลงรายการไว้ในสารบัญ</p>` : ''; })()}
    ${settingsHtml()}</div>`;
}

const fitMsg = (fs) => `ชื่อยาวมาก ตัวอักษรบนตราเหลือ ${T(Math.round(fs * 10) / 10)} พอยต์ — ใส่ชื่อบนตราให้สั้นลงได้`;
let fitTimer = 0;
function queueFit() { // วัดขนาดตัวอักษรบนตราจริง เพื่อเตือนชื่อยาวมาก (ทำทีหลัง ไม่ถ่วงการวาดหน้า)
  clearTimeout(fitTimer);
  fitTimer = setTimeout(async () => {
    for (const j of jobs().filter((x) => x.group === 'evidence')) {
      const prev = st.fit.get(j.row.id); if (prev?.text === j.text) continue;
      const m = await measureStamp(j.text, A4[0], A4[1]); st.fit.set(j.row.id, { text: j.text, fs: m.fs, small: m.small });
      const el = document.querySelector(`.lf-warn[data-fit="${CSS.escape(j.row.id)}"]`); // แก้เฉพาะบรรทัดเตือน ไม่วาดทั้งหน้าใหม่ (กันปุ่มหายใต้นิ้ว)
      if (el) { el.hidden = !m.small; el.textContent = m.small ? fitMsg(m.fs) : ''; }
      const mo = document.querySelector(`[data-more="${CSS.escape(j.row.id)}"]`);
      if (mo && m.small) mo.hidden = false;
    }
  }, 50);
}

// ---------- ใส่ไฟล์ ----------
function startReview(fileList) {
  const files = [...fileList].filter((f) => f && f.size >= 0);
  if (!files.length) return;
  const rows = evidenceRows(S.c), filled = new Set(rows.filter((r) => slotFiles(`w:${r.id}`).length).map((r) => r.id));
  const m = matchFiles(files.map((f) => f.name), rows, filled);
  st.review = { items: m.map((x) => ({ file: files[x.index], slot: x.rowId ? `w:${x.rowId}` : 'a:complaint', why: x.rowId ? x.why : null })) };
  rerender();
  requestAnimationFrame(() => document.querySelector('.lf-review')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
async function addTo(slot, fileList) {
  const files = [...fileList]; if (!files.length || !S.c) return;
  await store.addFiles(S.c.id, files.map((file) => ({ file, slot })));
  await load(true);
  hooks.toast?.(`ใส่ ${T(files.length)} ไฟล์แล้ว`, { type: 'success' });
}
actions.lfPick = (el) => { const f = [...el.files]; el.value = ''; startReview(f); };
actions.lfAddTo = (el) => { const f = [...el.files]; el.value = ''; addTo(el.dataset.slot, f); };
actions.lfAddAttach = (el) => { const f = [...el.files]; el.value = ''; addTo(`a:${document.getElementById('lf-parent')?.value || 'complaint'}`, f); };
actions.lfReviewSet = (el) => { st.review.items[+el.dataset.i].slot = el.value; rerender(); };
actions.lfReviewCancel = () => { st.review = null; rerender(); };
actions.lfReviewApply = async () => {
  const items = st.review?.items.filter((x) => x.slot) || []; st.review = null;
  if (!items.length) return rerender();
  await store.addFiles(S.c.id, items.map((x) => ({ file: x.file, slot: x.slot })));
  await load(true);
  hooks.toast?.(`ใส่ ${T(items.length)} ไฟล์แล้ว`, { type: 'success' });
};
actions.lfDel = async (el) => { await store.deleteFile(el.dataset.id); await load(true); };
actions.lfMove = async (el) => {
  const f = st.files.find((x) => x.id === el.dataset.id); if (!f) return;
  const list = slotFiles(f.slot), i = list.indexOf(f), j = i + (+el.dataset.dir); if (j < 0 || j >= list.length) return;
  await store.updateFile(f.id, { order: list[j].order }); await store.updateFile(list[j].id, { order: f.order }); await load(true);
};
actions.lfOpen = (el) => { const f = st.files.find((x) => x.id === el.dataset.id); if (f) window.open(URL.createObjectURL(f.blob), '_blank', 'noopener'); };
actions.lfPrefix = (el) => { st.meta.prefix = el.value.trim(); saveMeta(); rerender(); };
actions.lfStampName = (el) => { (st.meta.stampName ||= {})[el.dataset.id] = el.value.trim(); saveMeta(); rerender(); };
actions.lfSplit = (el) => { (st.meta.split ||= {})[el.dataset.id] = el.checked; saveMeta(); rerender(); };
actions.lfOpt = (el) => { const k = el.dataset.k; const v = el.type === 'checkbox' ? el.checked : k === 'every' ? el.value === 'true' : el.value; st.meta.opts = { ...opts(), [k]: v }; saveMeta(); rerender(); };
actions.lfCourt = (el) => { const c = (st.meta.court ||= {}); c[el.dataset.id] = { ...(c[el.dataset.id] || {}), [el.dataset.k]: el.value.trim() }; saveMeta(); };
actions.lfCancel = () => { st.cancel = true; };

function saveBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener'; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
actions.lfDl = (el) => {
  const key = el.dataset.key, base = key.replace(/#\d+$/, '');
  const list = jobs().filter((j) => j.key === key || (key.startsWith('w:') && j.key.replace(/#\d+$/, '') === base));
  for (const j of list) { const s = st.stamped.get(j.key); if (s) saveBlob(s.blob, `${j.base}.pdf`); }
};

const setBusy = (m) => { st.busy = m; const e = document.querySelector('.lf-msg'); if (e) e.textContent = m; };
async function stampPending(list) {
  let n = 0;
  for (const j of list) {
    if (st.cancel) throw new Error('หยุดแล้ว');
    n++; await runJob(j, (m) => setBusy(`ประทับ ${T(n)}/${T(list.length)} · ${m}`));
  }
}
actions.lfStampAll = async () => {
  if (st.busy) return;
  const list = jobs().filter((j) => stateOf(j) !== 'done'); if (!list.length) return;
  st.cancel = false; setBusy('เริ่มประทับ…'); rerender();
  try { await stampPending(list); hooks.toast?.(`ประทับแล้ว ${T(list.length)} ไฟล์`, { type: 'success' }); }
  catch (e) { st.err = e?.message || 'ประทับไม่สำเร็จ'; }
  finally { st.busy = ''; rerender(); }
};

/** ประทับทีละรายการ: data-row = พยานเอกสารเลขนั้น (ทุกไฟล์/เลขย่อย) · data-key = ไฟล์เดียว (เอกสารแนบท้าย) */
/** ดูตัวอย่างตราก่อนดาวน์โหลด: ยังไม่ประทับ = ประทับให้ก่อน (ในเครื่อง) แล้วแสดงหน้าแรกที่ประทับแล้วในหน้าต่างบนหน้านี้ — มีปุ่มดาวน์โหลด/เปิด PDF เต็ม */
actions.lfPreview = async (el) => {
  if (st.busy) return;
  const row = el?.dataset?.row, key = el?.dataset?.key;
  const list = jobs().filter((j) => (row ? j.row?.id === row : j.key === key));
  if (!list.length) return;
  const todo = list.filter((j) => stateOf(j) !== 'done');
  if (todo.length) {
    st.cancel = false; st.err = ''; setBusy('กำลังประทับเพื่อดูตัวอย่าง…'); rerender();
    try { await stampPending(todo); } catch (e) { st.err = e?.message || 'ประทับไม่สำเร็จ'; } finally { st.busy = ''; rerender(); }
  }
  const j = list[0], rec = st.stamped.get(j.key);
  if (!rec) return;
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(await rec.blob.arrayBuffer()) }).promise;
  const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1.6 });
  const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
  await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  const url = URL.createObjectURL(rec.blob);
  const box = document.createElement('div');
  box.className = 'lf-pv'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'ตัวอย่างตรา');
  box.innerHTML = `<div class="lf-pv-card"><div class="lf-pv-head"><b>ตัวอย่างตรา · ${esc(j.base || '')}</b><span class="grow"></span><span class="hint">หน้าแรก จาก ${T(doc.numPages)} หน้า</span></div>
    <div class="lf-pv-img"></div>
    <div class="lf-pv-foot"><a class="btn outline" href="${url}" target="_blank" rel="noopener">${icon('eye', { size: 15 })}<span>เปิด PDF เต็ม</span></a><button type="button" class="btn primary" data-pv="dl">${icon('download', { size: 15 })}<span>ดาวน์โหลด</span></button><button type="button" class="btn outline" data-pv="close">ปิด</button></div></div>`;
  box.querySelector('.lf-pv-img').appendChild(cv);
  const close = () => { box.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pv]');
    if (e.target === box || b?.dataset.pv === 'close') close();
    else if (b?.dataset.pv === 'dl') { for (const x of list) { const s = st.stamped.get(x.key); if (s) saveBlob(s.blob, `${x.base}.pdf`); } close(); }
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(box);
  box.querySelector('[data-pv="dl"]').focus();
};actions.lfStampOne = async (el) => {
  if (st.busy) return;
  const row = el?.dataset?.row, key = el?.dataset?.key;
  const list = jobs().filter((j) => (row ? j.row?.id === row : j.key === key) && stateOf(j) !== 'done');
  if (!list.length) return;
  st.cancel = false; st.err = ''; setBusy('เริ่มประทับ…'); rerender();
  try { await stampPending(list); hooks.toast?.(`ประทับแล้ว ${T(list.length)} ไฟล์`, { type: 'success' }); }
  catch (e) { st.err = e?.message || 'ประทับไม่สำเร็จ'; }
  finally { st.busy = ''; rerender(); }
};

/** เติมหน้าเปล่าเมื่อจำนวนหน้าเป็นเลขคี่ — หน้าถัดไปจึงขึ้นหน้าหน้าของกระดาษเมื่อพิมพ์หน้า-หลัง */
const padOddPage = (out) => { const n = out.getPageCount(); if (n % 2) { const z = out.getPage(n - 1).getSize(); out.addPage([z.width, z.height]); } };
/** เอกสารแนบท้ายคำร้อง/คำแถลง/คำขอ พิมพ์หน้าเดียว (หลังว่างทุกหน้า) · แนบท้ายคำฟ้อง/คำให้การ ต่อกันหน้า-หลังตามเดิม */
const oneSided = (pid) => String(pid).startsWith('motion:');

/** PDF เดียว: คำร้อง (หรือคำฟ้อง + คำขอท้ายฟ้อง / คำให้การ) ต่อด้วยเอกสารแนบท้ายทุกฉบับตามลำดับหมายเลข — ประทับที่ยังไม่ได้ทำก่อน */
actions.lfAttBundle = async (el) => {
  if (st.busy) return;
  const pid = el?.dataset?.pid, par = attachParents(S.c).find(([p]) => p === pid);
  if (!par) return;
  st.cancel = false; st.err = ''; setBusy('กำลังเตรียม…'); rerender();
  try {
    const docs = parentDocs(pid);
    if (!docs.length) throw new Error('ไม่พบเอกสารนี้ในชุดเอกสาร — ตรวจว่าเปิดสร้างเอกสารฉบับนี้อยู่');
    const att = () => jobs().filter((j) => j.group === 'attach' && j.pid === pid);
    const pend = att().filter((j) => stateOf(j) !== 'done');
    if (pend.length) await stampPending(pend);
    const g = await generatedPdfs(docs);
    setBusy('กำลังรวมไฟล์…');
    const { PDFDocument } = await loadPdfLib();
    const out = await PDFDocument.create();
    const parts = docs.map((d) => g.byId.get(d.id)).filter(Boolean);
    const nMain = parts.length;
    for (const j of att()) { const s = st.stamped.get(j.key); if (s) parts.push(new Uint8Array(await s.blob.arrayBuffer())); }
    for (let i = 0; i < parts.length; i++) {
      const src = await PDFDocument.load(parts[i], { ignoreEncryption: true });
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => { if (i >= nMain && oneSided(pid)) padOddPage(out); out.addPage(p); });
      // พิมพ์หน้า-หลัง: ตัวคำร้อง/คำฟ้องที่มีหน้าเลขคี่ เติมแผ่นเปล่าให้เอกสารแนบท้ายเริ่มแผ่นใหม่
      if (i < nMain && pages.length % 2 === 1 && i < parts.length - 1) { const last = pages[pages.length - 1].getSize(); out.addPage([last.width, last.height]); }
    }
    const bytes = await out.save();
    const word = par[2] || (sideOf(S.c) === 'defendant' ? 'คำให้การ' : 'คำฟ้อง');
    saveBlob(new Blob([bytes], { type: 'application/pdf' }), `${safeFileBase(`${zipRoot(S.c).replace(/ ชุดเอกสารคดี$/, '')} ${par[1]} พร้อมเอกสารแนบท้าย`, 140)}.pdf`);
    setBusy(''); hooks.toast?.(`ดาวน์โหลด PDF แล้ว: ${word} + เอกสารแนบท้าย ${T(parts.length - nMain)} ฉบับ · ${T(out.getPageCount())} หน้า · ${fmtBytes(bytes.length)}`, { type: 'success', duration: 6000 });
  } catch (e) { st.err = e?.message || 'รวม PDF ไม่สำเร็จ'; }
  finally { st.busy = ''; rerender(); }
};

/**
 * ต้นฉบับ + สำเนา (PDF เดียว): [คำร้อง + เอกสารแนบท้ายทุกฉบับ] = ต้นฉบับ แล้วซ้ำเป็นสำเนาตามจำนวนชุด (c.copies)
 * สำเนา: หน้าแรกของคำร้อง/คำฟ้องพิมพ์ป้ายการใช้ + “สำเนาถูกต้อง” (ชุดเดียวกับหน้าออกเอกสาร) · คำขอท้ายฟ้องไม่พิมพ์ · เอกสารแนบท้ายใช้ไฟล์ที่ประทับแล้ว
 * ทุกชุด และเอกสารแนบท้ายชุดนั้น เริ่มแผ่นใหม่ (เติมแผ่นเปล่าหลังส่วนที่มีหน้าเลขคี่) ให้พิมพ์หน้า-หลังแล้วแยกชุดได้
 */
actions.lfAttCopies = async (el) => {
  if (st.busy) return;
  const pid = el?.dataset?.pid, par = attachParents(S.c).find(([p]) => p === pid);
  if (!par) return;
  const n = copyCount(S.c);
  if (!n) { hooks.toast?.('ระบุจำนวนชุดทั้งหมดก่อน (ช่อง “ทั้งหมด … ชุด” ข้างปุ่ม รวมต้นฉบับ — อย่างน้อย ๒ ชุด)', { type: 'warn' }); return; }
  st.cancel = false; st.err = ''; setBusy('กำลังเตรียม…'); rerender();
  try {
    const docs = parentDocs(pid);
    if (!docs.length) throw new Error('ไม่พบเอกสารนี้ในชุดเอกสาร — ตรวจว่าเปิดสร้างเอกสารฉบับนี้อยู่');
    const att = () => jobs().filter((j) => j.group === 'attach' && j.pid === pid);
    const pend = att().filter((j) => stateOf(j) !== 'done');
    if (pend.length) await stampPending(pend);
    const use = copyUses(S.c, n);
    // ชุดที่ต้องสร้าง: ต้นฉบับ (ไม่มีป้าย) + ป้ายของสำเนาแต่ละแบบ (ป้ายซ้ำกันสร้างครั้งเดียว) — เฉพาะฉบับแรก (คำร้อง/คำฟ้อง) ; คำขอท้ายฟ้องไม่พิมพ์
    const variants = new Map(); // key → flag
    for (let i = 1; i <= n; i++) { const f = copyFlag(use, i); if (f) variants.set(JSON.stringify(f), f); }
    const gDocs = [...docs], gFlags = docs.map(() => null);
    const vPdf = new Map();
    for (const [k, f] of variants) {
      const g = await generatedPdfs([docs[0]], [f]);
      vPdf.set(k, g.byId.get(`${docs[0].id}#copy`));
    }
    const g = await generatedPdfs(gDocs, gFlags);
    const stamped = [];
    for (const j of att()) { const s = st.stamped.get(j.key); if (s) stamped.push(new Uint8Array(await s.blob.arrayBuffer())); }
    setBusy('กำลังรวมไฟล์…');
    const { PDFDocument } = await loadPdfLib();
    const out = await PDFDocument.create();
    const cache = new Map();
    const loadSrc = async (bytes) => { if (!cache.has(bytes)) cache.set(bytes, await PDFDocument.load(bytes, { ignoreEncryption: true })); return cache.get(bytes); };
    const addPart = async (bytes, solo = false) => { const src = await loadSrc(bytes); const pages = await out.copyPages(src, src.getPageIndices()); pages.forEach((p) => { if (solo) padOddPage(out); out.addPage(p); }); return pages; };
    const padOdd = () => padOddPage(out);
    for (let i = 0; i <= n; i++) {
      const f = i === 0 ? null : copyFlag(use, i);
      const main = docs.map((d, k) => (k === 0 && f ? vPdf.get(JSON.stringify(f)) : g.byId.get(d.id))).filter(Boolean);
      for (const b of main) await addPart(b);
      if (stamped.length) padOdd(); // เอกสารแนบท้ายเริ่มแผ่นใหม่
      for (const b of stamped) await addPart(b, oneSided(pid));
      if (i < n) padOdd(); // ชุดถัดไปเริ่มแผ่นใหม่
    }
    const bytes = await out.save();
    const word = par[2] || (sideOf(S.c) === 'defendant' ? 'คำให้การ' : 'คำฟ้อง');
    saveBlob(new Blob([bytes], { type: 'application/pdf' }), `${safeFileBase(`${zipRoot(S.c).replace(/ ชุดเอกสารคดี$/, '')} ${par[1]} พร้อมเอกสารแนบท้าย ${n + 1} ชุด`, 150)}.pdf`);
    setBusy(''); hooks.toast?.(`ดาวน์โหลด PDF แล้ว: ${word} + เอกสารแนบท้าย ${T(stamped.length)} ฉบับ · รวม ${T(n + 1)} ชุด (ต้นฉบับ + สำเนา ${T(n)}) · ${T(out.getPageCount())} หน้า · ${fmtBytes(bytes.length)}`, { type: 'success', duration: 6000 });
  } catch (e) { st.err = e?.message || 'รวม PDF ไม่สำเร็จ'; }
  finally { st.busy = ''; rerender(); }
};

// ---------- zip ----------
/** PDF เอกสารที่ระบบสร้าง แยกรายฉบับ: สร้างในเบราว์เซอร์ (js/pdf-export.js) จากแผ่นชุดเดียวกับหน้าตัวอย่าง ทีละฉบับ */
async function generatedPdfs(docs, flags = null) {
  const [{ buildPdf }, { docHtml }, { paginateHtml }] = await Promise.all([import('./pdf-export.js'), import('./render-html.js'), import('./paginate.js')]);
  const out = new Map();
  for (let i = 0; i < docs.length; i++) {
    if (st.cancel) throw new Error('หยุดแล้ว');
    setBusy(`กำลังสร้าง PDF ${T(i + 1)}/${T(docs.length)}`);
    const src = docHtml(docs[i], S.data.layout);
    const f = flags?.[i] || null, mk = (h) => (f ? markCopyHtml(h, f) : h);
    const blob = await buildPdf(mk(paginateHtml(src)), { title: docs[i].title || S.c.title || 'เอกสาร', repaginate: (doc) => mk(paginateHtml(src, { doc })) });
    out.set(f ? `${docs[i].id}#copy` : docs[i].id, new Uint8Array(await blob.arrayBuffer()));
  }
  return { byId: out };
}

function wrapText(ctx, t, maxW) {
  const seg = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(t)].map((x) => x.segment) : [...t];
  const out = []; let cur = '';
  for (const w of seg) {
    if (cur && ctx.measureText(cur + w).width > maxW) { out.push(cur.trimEnd()); cur = w.trimStart(); } else cur += w;
    while (ctx.measureText(cur).width > maxW && cur.length > 1) { let k = cur.length; while (k > 1 && ctx.measureText(cur.slice(0, k)).width > maxW) k--; out.push(cur.slice(0, k)); cur = cur.slice(k); }
  }
  if (cur) out.push(cur);
  return out;
}
/** สารบัญ: วาดลงหน้า A4 ด้วยฟอนต์ไทยของเว็บ แล้วประกอบเป็น PDF */
async function tocPdf(title, lines) {
  const fam = await loadFont(), sc = 2, W = Math.round(A4[0] * sc), H = Math.round(A4[1] * sc), m = 56 * sc, lh = 21 * sc;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
  const pages = []; let y = 0;
  const flush = async () => { pages.push({ w: A4[0], h: A4[1], iw: W, ih: H, jpeg: await new Promise((r) => cv.toBlob(async (b) => r(new Uint8Array(await b.arrayBuffer())), 'image/jpeg', 0.85)) }); };
  const start = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#000'; y = m; };
  start();
  ctx.font = `700 ${20 * sc}px ${fam}`; ctx.fillText(title, m, y + 20 * sc); y += 40 * sc;
  for (const [t, bold] of lines) {
    if (y + lh > H - m) { await flush(); start(); }
    ctx.font = `${bold ? 700 : 400} ${15 * sc}px ${fam}`;
    const x = m + (bold ? 0 : 14 * sc), maxW = W - m - x;
    for (const ln of wrapText(ctx, t, maxW)) { // บรรทัดยาวขึ้นบรรทัดใหม่ ไม่ตัดทิ้ง
      if (y + lh > H - m) { await flush(); start(); ctx.font = `${bold ? 700 : 400} ${15 * sc}px ${fam}`; }
      ctx.fillText(ln, x, y + 15 * sc); y += lh;
    }
    if (bold) y += lh * 0.15;
  }
  await flush();
  return buildPdfFromJpegs(pages, { title });
}

// ---------- PDF เดียว: บัญชีพยาน + พยานเอกสาร/วัตถุทุกหมายเลข ----------
let pdfLibP = null;
/** pdf-lib (js/vendor) โหลดเมื่อใช้ครั้งแรก — ใช้ต่อหน้า PDF หลายไฟล์เป็นไฟล์เดียวโดยไม่แปลงเป็นภาพ */
export function loadPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  return (pdfLibP ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = '/js/vendor/pdf-lib.min.js';
    s.onload = () => (window.PDFLib ? res(window.PDFLib) : rej(new Error('โหลดตัวรวม PDF ไม่สำเร็จ')));
    s.onerror = () => { pdfLibP = null; rej(new Error('โหลดตัวรวม PDF ไม่สำเร็จ')); };
    document.head.appendChild(s);
  }));
}
/** แผ่นเปล่าหน้าหลังของไฟล์พยานหมาย จ./ล. ใน PDF รวม (ค่าเริ่มต้น = ใส่) — บัญชีพยานใส่เสมอ ไม่ขึ้นกับตัวเลือกนี้ */
const evBlank = () => st.meta?.evBlank !== false;
actions.lfEvBlank = (el) => { st.meta.evBlank = el.checked; saveMeta(); };
/** data-mode="ev" = เฉพาะพยานหมาย จ./ล. · อื่น ๆ = บัญชีพยาน + พยานหมาย จ./ล. */
actions.lfWitBundle = async (el) => {
  if (st.busy) return;
  const withList = el?.dataset?.mode !== 'ev';
  st.cancel = false; st.err = ''; setBusy('กำลังเตรียม…'); rerender();
  try {
    const c = S.c;
    // ๑) บัญชีพยาน (และบัญชีพยานเพิ่มเติม ถ้ามี) จากชุดเอกสาร
    const lists = withList ? buildDocuments(c, S.data).filter((d) => d.id === 'witness' || String(d.id).startsWith('witness-') || String(d.id).startsWith('witnessExtra')) : [];
    if (withList && !lists.length) throw new Error('ยังไม่มีบัญชีพยานในชุดเอกสาร — เพิ่มพยานที่หน้าบัญชีพยานก่อน');
    // ๒) พยานเอกสาร/วัตถุ: ประทับที่ยังไม่ได้ทำก่อน แล้วเรียงตามหมายเลข (เอกสารก่อนวัตถุ)
    const ev = () => jobs().filter((j) => j.group === 'evidence');
    const pend = ev().filter((j) => stateOf(j) !== 'done');
    if (pend.length) await stampPending(pend);
    const g = lists.length ? await generatedPdfs(lists) : { byId: new Map() };
    setBusy('กำลังรวมไฟล์…');
    const { PDFDocument } = await loadPdfLib();
    const out = await PDFDocument.create();
    // พิมพ์หน้า-หลัง: ฉบับที่มีจำนวนหน้าเป็นเลขคี่ เติมแผ่นเปล่า 1 แผ่นต่อท้าย (ยกเว้นฉบับสุดท้าย) ให้ฉบับถัดไปเริ่มแผ่นใหม่ — บัญชีพยานเติมเสมอ · ไฟล์พยานหมาย จ./ล. ตามที่ติ๊ก
    const parts = [], padEv = evBlank();
    for (const d of lists) { const b = g.byId.get(d.id); if (b) parts.push({ bytes: b, pad: true }); }
    let n = 0;
    for (const j of ev()) { const s = st.stamped.get(j.key); if (s) { parts.push({ bytes: new Uint8Array(await s.blob.arrayBuffer()), pad: padEv }); n++; } }
    if (!parts.length) throw new Error('ยังไม่มีไฟล์พยานหมายเลขให้รวม — อัปโหลดไฟล์ก่อน');
    for (let i = 0; i < parts.length; i++) {
      const src = await PDFDocument.load(parts[i].bytes, { ignoreEncryption: true });
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
      if (parts[i].pad && pages.length % 2 === 1 && i < parts.length - 1) { const last = pages[pages.length - 1].getSize(); out.addPage([last.width, last.height]); }
    }
    const bytes = await out.save();
    const listName = sideOf(c) === 'defendant' ? 'บัญชีพยานจำเลย' : 'บัญชีพยาน';
    const name = safeFileBase(`${zipRoot(c).replace(/ ชุดเอกสารคดี$/, '')} ${withList ? `${listName} พร้อมพยานหมายเลข` : 'พยานหมายเลข'} ${prefix()}`, 140);
    saveBlob(new Blob([bytes], { type: 'application/pdf' }), `${name}.pdf`);
    const miss = evidenceRows(c).filter((r) => !slotFiles(`w:${r.id}`).length);
    setBusy(''); hooks.toast?.(`ดาวน์โหลด PDF แล้ว: ${withList ? 'บัญชีพยาน + ' : ''}พยาน ${T(n)} ไฟล์ · ${T(out.getPageCount())} หน้า · ${fmtBytes(bytes.length)}${miss.length ? ` — ยังไม่มีไฟล์ ${miss.map((r) => evidenceNumber(rowPrefix(prefix(), r), r.no)).join(', ')}` : ''}`, { type: miss.length ? 'warn' : 'success', duration: 7000 });
  } catch (e) { st.err = e?.message || 'รวม PDF ไม่สำเร็จ'; }
  finally { st.busy = ''; rerender(); }
};

const coll = new Intl.Collator('th', { numeric: true });
actions.lfZip = async () => {
  if (st.busy) return;
  st.cancel = false; st.err = ''; setBusy('กำลังเตรียม…'); rerender();
  const c = S.c, root = zipRoot(c), entries = [], toc = [], notes = [];
  const add = (dir, name, data) => entries.push({ name: `${root}/${dir}/${name}`, data });
  try {
    // ๑) พยานเอกสาร + เอกสารแนบท้าย (ประทับที่ยังไม่ได้ทำ/ไม่ตรงก่อน)
    const all = jobs(), pend = all.filter((j) => stateOf(j) !== 'done');
    if (pend.length) await stampPending(pend);
    // ๒) เอกสารที่ระบบสร้าง: PDF รายฉบับ + Word
    const docs = buildDocuments(c, S.data), names = generatedDocNames(c, docs);
    if (docs.length) {
      setBusy('กำลังสร้าง PDF เอกสารในชุด…');
      try {
        const g = await generatedPdfs(docs);
        names.forEach((n) => { const b = g.byId.get(n.id); if (b) add(n.dir, `${n.base}.pdf`, b); });
      } catch (e) { notes.push(`PDF เอกสารในชุด: ${e.message}`); }
      for (let i = 0; i < names.length; i++) {
        if (st.cancel) throw new Error('หยุดแล้ว');
        setBusy(`กำลังสร้าง Word ${T(i + 1)}/${T(names.length)}`);
        try { const w = await wordFile(c, names[i].id); add(ZIP_DIRS.word, `${names[i].base}.docx`, new Uint8Array(await w.blob.arrayBuffer())); }
        catch (e) { notes.push(`Word “${names[i].base}”: สร้างไม่สำเร็จ`); }
      }
    }
    setBusy('กำลังรวมไฟล์…');
    const groups = [[ZIP_DIRS.set, 'ชุดคำฟ้อง'], [ZIP_DIRS.motions, 'คำร้อง คำแถลง คำขอ']];
    for (const j of jobs()) { const s = st.stamped.get(j.key); if (s) add(j.dir, `${j.base}.pdf`, new Uint8Array(await s.blob.arrayBuffer())); }
    for (const j of jobs()) for (const f of j.files) add(`${ZIP_DIRS.orig}/${j.base}`, f.name, new Uint8Array(await f.blob.arrayBuffer()));
    for (const f of slotFiles('c:court')) { const m = st.meta?.court?.[f.id] || {}; const d = m.date ? toThaiDigits(m.date.replace(/^(\d{4})/, (y) => String(+y + 543))) : ''; add(ZIP_DIRS.court, `${d ? d + '_' : ''}${safeFileBase(m.title || f.name.replace(/\.[^.]+$/, ''), 120)}${(/\.[a-z0-9]{1,5}$/i.exec(f.name) || [''])[0]}`, new Uint8Array(await f.blob.arrayBuffer())); }
    // ๓) สารบัญ (ตามโฟลเดอร์)
    const dirs = [...groups.map((x) => x[0]), ZIP_DIRS.evidence, ZIP_DIRS.attach, ZIP_DIRS.court, ZIP_DIRS.word, ZIP_DIRS.orig];
    for (const d of dirs) {
      const inDir = entries.filter((e) => e.name.startsWith(`${root}/${d}/`)).sort((x, y) => coll.compare(x.name, y.name));
      if (!inDir.length) continue;
      toc.push([d, true]); inDir.forEach((e) => toc.push([e.name.slice(root.length + d.length + 2), false]));
    }
    const missing = evidenceRows(c).filter((r) => !slotFiles(`w:${r.id}`).length);
    if (missing.length) { toc.push(['ยังไม่มีไฟล์', true]); missing.forEach((r) => toc.push([`${evidenceNumber(rowPrefix(prefix(), r), r.no)} ${r.name}`, false])); }
    if (notes.length) { toc.push(['หมายเหตุ', true]); notes.forEach((n) => toc.push([n, false])); }
    entries.unshift({ name: `${root}/${ZIP_DIRS.toc}.pdf`, data: await tocPdf(`สารบัญ ${root}`, toc) });
    const zip = buildZip(entries);
    saveBlob(new Blob([zip], { type: 'application/zip' }), `${root}.zip`);
    setBusy(''); hooks.toast?.(`ดาวน์โหลด zip แล้ว (${T(entries.length)} ไฟล์ · ${fmtBytes(zip.length)})${notes.length ? ' — ดูหมายเหตุในสารบัญ' : ''}`, { type: notes.length ? 'warn' : 'success', duration: 6000 });
  } catch (e) { st.err = e?.message || 'ทำ zip ไม่สำเร็จ'; }
  finally { st.busy = ''; rerender(); }
};

// ลากไฟล์มาวาง: ที่กล่องใหญ่ = ให้ระบบจับคู่ · ที่แถวพยาน/กลุ่ม = ใส่ที่นั้นเลย
const slotAt = (t) => t?.closest?.('[data-drop-slot]');
document.addEventListener('dragover', (e) => { const z = slotAt(e.target); if (!z || S.tab !== 'files') return; e.preventDefault(); document.querySelectorAll('.drag-over').forEach((x) => x !== z && x.classList.remove('drag-over')); z.classList.add('drag-over'); });
document.addEventListener('dragleave', (e) => { const z = slotAt(e.target); if (z && !z.contains(e.relatedTarget)) z.classList.remove('drag-over'); });
document.addEventListener('drop', (e) => {
  const z = slotAt(e.target); if (!z || S.tab !== 'files') return;
  e.preventDefault(); z.classList.remove('drag-over');
  const files = [...(e.dataTransfer?.files || [])]; if (!files.length) return;
  if (z.dataset.dropSlot === '*') startReview(files); else addTo(z.dataset.dropSlot, files);
});

/** สรุปให้หน้าอื่น (ออกเอกสาร/บัญชีพยาน): จำนวนพยานเอกสารที่ยังไม่มีไฟล์ — null = ยังไม่ได้โหลด */
export function filesSummary() {
  if (!S.c || !st.loaded || st.caseId !== S.c.id) { if (S.c) load(); return null; }
  const rows = evidenceRows(S.c);
  return { rows: rows.length, missing: rows.filter((r) => !slotFiles(`w:${r.id}`).length), count: (id) => slotFiles(`w:${id}`).length, unstamped: jobs().filter((j) => stateOf(j) !== 'done').length };
}

// ---------- เอกสารแนบท้ายคำร้อง ใน PDF รวม (pack-pdf.js) ----------
const attachSlot = (docId) => (String(docId).startsWith('motion-') ? `a:motion:${String(docId).slice(7)}` : '');
/** รอให้ไฟล์ของคดีที่เปิดอยู่โหลดเสร็จ — เปิดคลังไฟล์ไม่ได้ = แจ้งข้อผิดพลาด ไม่ปล่อยให้ออก PDF ที่ขาดเอกสารแนบท้าย */
async function ensureFiles() {
  while (st.loading) await new Promise((r) => setTimeout(r, 30));
  if (st.loaded && st.caseId === S.c?.id && st.meta) return;
  st.err = ''; st.meta = null; await load(true);
  if (!st.meta) throw new Error(st.err || 'เปิดคลังไฟล์ในเครื่องไม่ได้');
}
/** จำนวนไฟล์แนบท้ายของเอกสารฉบับนี้ (ยังไม่ได้โหลด = 0 แล้ววาดหน้าใหม่เมื่อโหลดเสร็จ) */
export function motionAttachCount(docId) {
  const slot = attachSlot(docId);
  if (!slot || !S.c) return 0;
  if (!st.loaded || st.caseId !== S.c.id) { load(); return 0; }
  return slotFiles(slot).length;
}
/** ไฟล์แนบท้ายที่ประทับแล้วตามลำดับหมายเลข (ประทับที่ยังไม่ได้ทำให้ก่อน) */
export async function motionAttachPdfs(docId, say = () => {}) {
  const slot = attachSlot(docId);
  if (!slot) return [];
  await ensureFiles();
  const list = jobs().filter((j) => `a:${j.pid}` === slot), out = [];
  if (list.some((j) => stateOf(j) !== 'done') && st.busy) throw new Error('แฟ้มเอกสารกำลังประทับไฟล์อยู่ — รอให้เสร็จแล้วลองอีกครั้ง');
  st.cancel = false;
  for (const [i, j] of list.entries()) {
    const rec = stateOf(j) === 'done' ? st.stamped.get(j.key) : await runJob(j, (m) => say(`ประทับเอกสารแนบท้าย ${T(i + 1)}/${T(list.length)} · ${m}`));
    out.push(new Uint8Array(await rec.blob.arrayBuffer()));
  }
  return out;
}
export const hasMotionAttach = async (docIds) => { if (!docIds.some(attachSlot)) return false; await ensureFiles(); return docIds.some((id) => motionAttachCount(id)); };
// ทดสอบ
export const _st = st;
