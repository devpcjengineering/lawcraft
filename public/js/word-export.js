// สร้างไฟล์ Word (.docx) ในเครื่องผู้ใช้ — ไม่ส่งข้อมูลคดีออกไปเซิร์ฟเวอร์ และใช้โค้ดชุดเดียวกับหน้าเว็บเสมอ (ไม่ต้อง deploy แยก)
import { S } from './store.js';
import { buildDocuments } from '/shared/docs.js';
import { caseTitle } from '/shared/model.js';
import { createDocxRenderer } from '/shared/render-docx.js';

let ready;
/** ไลบรารี docx (js/vendor/docx.js = docx 9.8.1) + ตราครุฑ โหลดเมื่อใช้ครั้งแรก ; โหลดพลาด = ลองใหม่ครั้งหน้าได้ */
function load() {
  return ready ||= Promise.all([
    import('/js/vendor/docx.js'),
    fetch('/garuda.png').then((r) => { if (!r.ok) throw new Error('โหลดตราครุฑไม่สำเร็จ'); return r.arrayBuffer(); }),
  ]).then(([docx, png]) => { const em = new Uint8Array(png); return { docx, r: createDocxRenderer(docx, () => em) }; })
    .catch((e) => { ready = null; throw e; });
}

/** docId ว่าง = ทั้งชุด */
export async function wordFile(c, docId) {
  const data = S.data || {};
  let docs = buildDocuments(c, data);
  if (docId) docs = docs.filter((d) => d.id === docId);
  if (!docs.length) throw new Error('ไม่มีเอกสารที่เลือก');
  const { docx, r } = await load();
  const blob = await docx.Packer.toBlob(r.buildDocx(docs, c.title || caseTitle(c), data.layout || null));
  const name = docId ? docs[0].title : c.type === 'letter' ? (c.title || 'หนังสือ') : 'ชุดเอกสารยื่นศาล';
  return { blob, filename: `${name}.docx` };
}
