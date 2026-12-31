// PDF เอกสารรวม: ชุดเอกสารที่ระบบสร้าง + เอกสารแนบท้ายคำร้อง (ไฟล์ในแฟ้มเอกสาร ประทับแล้ว) ต่อท้ายคำร้องฉบับของตัวเอง
// ใช้ร่วมกัน: ดู PDF ทั้งชุด · PDF ต้นฉบับ + สำเนา · สร้าง PDF แล้วอัปโหลด
import { S } from './store.js';
import { docHtml } from './render-html.js';
import { paginateHtml, countSheets, duplexPad } from './paginate.js';
import { markCopyHtml } from './copy-mark.js';
import { alwaysDuplexDoc } from '/shared/docs.js';
import { motionAttachCount, motionAttachPdfs, loadPdfLib } from './files-tab.js';

export const attachOn = () => S.c?.options?.withAttach !== false;
/** จำนวนเอกสารแนบท้ายที่จะต่อท้ายเอกสารฉบับนี้ใน PDF รวม */
export const attachCount = (docId) => (attachOn() ? motionAttachCount(docId) : 0);

/**
 * ประกอบแผ่นของทุกฉบับ + ตำแหน่งที่ต้องแทรกเอกสารแนบท้าย
 * พิมพ์หน้า-หลัง: ฉบับหน้าคี่เติมแผ่นเปล่าเหมือน joinSheets (ฉบับสุดท้ายไม่เติม เว้นแต่มีเอกสารแนบท้ายต่อ)
 * @returns {{html:string, cuts:{at:number, id:string, last:boolean}[]}} at = แทรกก่อนหน้าที่เท่าไร (นับจาก 0)
 */
export function composeSheets(ids, sheets, { duplex = true, always = [], has = () => false } = {}) {
  let html = '', at = 0; const cuts = [], end = ids.length - 1;
  ids.forEach((id, i) => {
    const att = has(id), h = att || ((duplex || always[i]) && i < end) ? duplexPad(sheets[i]) : sheets[i];
    html += h; at += countSheets(h);
    if (att) cuts.push({ at, id, last: i === end });
  });
  return { html, cuts };
}

/** แทรกไฟล์แนบท้ายลงใน PDF ชุดเอกสาร — เอกสารแนบท้ายคำร้องพิมพ์หน้าเดียว: หน้าเปล่าต่อท้ายทุกหน้า (ท้ายสุดของไฟล์ไม่เติม) : ฉบับที่ซ้ำ (ต้นฉบับ + สำเนา) ใช้ภาพชุดเดียวกัน ไฟล์จึงไม่โตตามจำนวนชุด */
export async function insertAttachments(PDFDocument, baseBytes, cuts, filesOf) {
  const out = await PDFDocument.load(baseBytes), pagesOf = new Map();
  for (const id of new Set(cuts.map((c) => c.id))) {
    const n = cuts.filter((c) => c.id === id).length, sets = Array.from({ length: n }, () => []);
    for (const bytes of filesOf(id)) {
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true }), idx = src.getPageIndices();
      const pages = await out.copyPages(src, Array.from({ length: n }, () => idx).flat());
      sets.forEach((s, k) => s.push(...pages.slice(k * idx.length, (k + 1) * idx.length)));
    }
    pagesOf.set(id, sets);
  }
  for (const c of [...cuts].reverse()) { // จากท้ายไปหน้า ตำแหน่งที่เหลือจึงไม่เลื่อน
    const pages = pagesOf.get(c.id).pop();
    pages.forEach((p, k) => {
      out.insertPage(c.at + k * 2, p);
      if (c.last && k === pages.length - 1) return;
      const z = p.getSize(); out.insertPage(c.at + k * 2 + 1, [z.width, z.height]); // หลังกระดาษว่าง
    });
  }
  return out;
}

/** @returns {Promise<{blob:Blob, pages:number, attached:number}>} attached = จำนวนไฟล์แนบท้ายที่รวม (ไม่นับซ้ำตามจำนวนชุด) */
export async function packPdf(docs, { title, flags = null, onStatus = () => {} } = {}) {
  const ids = docs.map((d) => d.id), files = new Map();
  for (const id of new Set(ids)) if (attachOn()) { const l = await motionAttachPdfs(id, onStatus); if (l.length) files.set(id, l); }
  const duplex = flags ? true : S.c?.options?.duplex !== false, always = docs.map(alwaysDuplexDoc);
  let cuts = [];
  const sheetsOf = (doc) => {
    const r = composeSheets(ids, docs.map((d, i) => markCopyHtml(paginateHtml(docHtml(d, S.data.layout), doc ? { doc } : {}), flags?.[i])), { duplex, always, has: (id) => files.has(id) });
    cuts = r.cuts; return r.html;
  };
  const { buildPdf } = await import('./pdf-export.js');
  let total = 0;
  const base = await buildPdf(sheetsOf(), { title, repaginate: sheetsOf, onProgress: (done, n) => { total = n; onStatus(`กำลังสร้าง PDF… ${done}/${n} แผ่น`); } });
  if (!cuts.length) return { blob: base, pages: total, attached: 0 };
  onStatus('กำลังรวมเอกสารแนบท้ายคำร้อง…');
  const { PDFDocument } = await loadPdfLib();
  const out = await insertAttachments(PDFDocument, new Uint8Array(await base.arrayBuffer()), cuts, (id) => files.get(id));
  const pages = out.getPageCount(), blob = new Blob([await out.save()], { type: 'application/pdf' });
  return { blob, pages, attached: [...files.values()].reduce((n, l) => n + l.length, 0) };
}
