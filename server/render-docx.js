// ตัวสร้าง Word ฝั่งเซิร์ฟเวอร์ (ทดสอบ / npm start / Edge Function) — ตัวแปลงจริงอยู่ที่ shared/render-docx.js ใช้ร่วมกับหน้าเว็บ
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as docx from 'docx';
import { createDocxRenderer } from '../shared/render-docx.js';

let emblem;
function getEmblem() {
  if (globalThis.__EMBLEM__) return globalThis.__EMBLEM__; // Edge Function ฉีดตราครุฑมาให้
  if (emblem === undefined) {
    try { emblem = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'garuda.png')); } catch { emblem = null; }
  }
  return emblem;
}

const R = createDocxRenderer(docx, getEmblem);
export const { fitFactor, estimateFrontMm } = R;
/** layout = ค่าจาก data/layout.json ({all, forms}) — คืนไบต์ไฟล์ .docx (Buffer บน Node, Uint8Array ที่ไม่มี Buffer) */
export async function renderDocx(docs, title, layout) {
  const ab = await (await docx.Packer.toBlob(R.buildDocx(docs, title, layout))).arrayBuffer();
  return globalThis.Buffer ? globalThis.Buffer.from(ab) : new Uint8Array(ab);
}
