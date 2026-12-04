import { S, esc, actions, hooks } from './store.js';
import { group, field, select, pageHead } from './ui.js';
import { icon } from './icons.js';
import { sideOf, partyLabel, partyName, plaintiffs, defendants } from '/shared/model.js';
import { toThaiDigits } from '/shared/thai.js';
import { modal, confirmBox } from './modal.js';
import { backend } from './api.js';
import { fitStampLine } from '/shared/wit-stamp.js';

// Load pdf-lib and fontkit lazily
async function loadPdfLib() {
  if (!window.PDFLib) {
    await new Promise((r) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js'; s.integrity = 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI'; s.crossOrigin = 'anonymous'; s.onload = r; document.head.appendChild(s); });
    await new Promise((r) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/@pdf-lib/fontkit@0.0.4/dist/fontkit.umd.js'; s.integrity = 'sha384-OGID0IMQDRRpvkUGckxNJMKbBFGLFhuGKuBRIrFjwtRcBsT76BGq8THrrKvb+bng'; s.crossOrigin = 'anonymous'; s.onload = r; document.head.appendChild(s); });
  }
  return window.PDFLib;
}

let fontBytes = null;
async function getFontBytes() {
  if (fontBytes) return fontBytes;
  const res = await fetch('/THSarabunIT9.ttf');
  fontBytes = await res.arrayBuffer();
  return fontBytes;
}

// Load PDF.js for rendering PDF pages to images in the preview pane (no iframe, no cropping, no double scrollbars)
async function loadPdfJs() {
  if (!window.pdfjsLib) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/js/vendor/pdf.min.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js';
    }
  }
  return window.pdfjsLib;
}

export async function renderPdfToPageImages(pdfBytes) {
  try {
    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({ data: pdfBytes, isEvalSupported: false }); // กัน CVE-2024-4367 (pdf.js 3.x รันโค้ดจากฟอนต์ใน PDF ที่ถูกแก้)
    const doc = await loadingTask.promise;
    const numPages = doc.numPages;
    const imageUrls = [];

    for (let i = 1; i <= numPages; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
      imageUrls.push(canvas.toDataURL('image/jpeg', 0.88));
    }
    return imageUrls;
  } catch (err) {
    console.warn('renderPdfToPageImages error:', err);
    return [];
  }
}

/** ตรวจหาผู้ลงลายมือชื่ออัตโนมัติตามฝั่งคดี (ทนายความ -> ผู้รับมอบอำนาจ -> คู่ความตัวจริง) */
export function resolveCaseSigner(c) {
  if (!c) return { name: '', role: '', full: '' };
  const isDef = sideOf(c) === 'defendant';
  const sideWord = isDef ? 'จำเลย' : 'โจทก์';

  // 1. ถ้ามีทนายความและเปิดใช้งาน
  if (c.counsel && c.counsel.enabled && (c.counsel.first || c.counsel.name)) {
    const role = `ทนายความ${sideWord}`;
    const name = `${c.counsel.prefix || ''}${c.counsel.first || c.counsel.name} ${c.counsel.last || ''}`.trim();
    return { name, role, full: `${name} (${role})` };
  }

  // 2. ถ้ามีผู้รับมอบอำนาจ
  if (c.proxy && (c.proxy.holder?.first || c.proxy.holder?.name)) {
    const p = c.proxy.holder;
    const role = `ผู้รับมอบอำนาจ${sideWord}`;
    const name = p.kind === 'juristic' ? (p.name || '').trim() : `${p.prefix || ''}${p.first || p.name} ${p.last || ''}`.trim();
    if (name) return { name, role, full: `${name} (${role})` };
  }

  // 3. คู่ความตัวจริงในฝั่ง (โจทก์ที่ 1 หรือ จำเลยที่ 1)
  const sideParties = isDef ? defendants(c) : plaintiffs(c);
  if (sideParties && sideParties.length > 0) {
    const p = sideParties[0];
    const name = partyName(p);
    const role = partyLabel(c, p);
    if (name) return { name, role, full: `${name} (${role})` };
  }

  // 4. กรณีทั่วไป
  if (c.parties && c.parties.length > 0) {
    const p = c.parties[0];
    const name = partyName(p);
    const role = partyLabel(c, p);
    if (name) return { name, role, full: `${name} (${role})` };
  }

  return { name: '', role: sideWord, full: '' };
}

/** ดึงชื่อเรียกคำร้อง/คำแถลง/คำขอแบบสมบูรณ์ เช่น คำร้องขอให้ศาลตั้งผู้เชี่ยวชาญของศาล, คำแถลงต่อสู้คดี, คำขอปล่อยชั่วคราว */
export function getMotionDocName(m) {
  if (!m) return 'คำร้อง';
  const kind = (m.kind || (m.title?.startsWith('คำแถลง') ? 'คำแถลง' : m.title?.startsWith('คำขอ') ? 'คำขอ' : 'คำร้อง') || 'คำร้อง').trim();
  const rawTitle = (m.title || '').trim();
  if (!rawTitle) return kind;

  // ตัดคำนำหน้าประเภทและเครื่องหมาย : ที่อาจซ้ำ เช่น "คำร้อง: ขอให้..." -> "ขอให้..."
  let cleanTitle = rawTitle.replace(/^(คำร้อง|คำแถลง|คำขอ)\s*[:：\-]\s*/, '').trim();

  // ถ้าชื่อที่สะอาดแล้ว ขึ้นต้นด้วย คำร้อง/คำแถลง/คำขอ อยู่แล้ว ให้ใช้ชื่อนั้นเลย
  if (/^(คำร้อง|คำแถลง|คำขอ)/.test(cleanTitle)) {
    return cleanTitle;
  }

  // ถ้าขึ้นต้นด้วยวงเล็บ เช่น "(ขอให้ศาล...)" ให้เว้นวรรค
  if (cleanTitle.startsWith('(')) {
    return `${kind} ${cleanTitle}`;
  }

  // ถ้ารูปแบบเป็น "คำขอ" และ cleanTitle ขึ้นต้นด้วย "ขอ" ให้ยุบรวม เช่น "คำขอ" + "ขอออกหมายเรียก..." -> "คำขอออกหมายเรียก..."
  if (kind === 'คำขอ' && cleanTitle.startsWith('ขอ')) {
    return `คำขอ${cleanTitle.slice(2)}`;
  }
  // ถ้า cleanTitle ขึ้นต้นด้วยตัวอักษรของ kind เช่น "ร้อง..." หรือ "แถลง..."
  if (kind === 'คำร้อง' && cleanTitle.startsWith('ร้อง')) {
    return `คำร้อง${cleanTitle.slice(4)}`;
  }
  if (kind === 'คำแถลง' && cleanTitle.startsWith('แถลง')) {
    return `คำแถลง${cleanTitle.slice(4)}`;
  }

  // เชื่อมประเภทเข้ากับชื่อเรื่อง เช่น "คำร้อง" + "ขอให้ศาลตั้งผู้เชี่ยวชาญของศาล" -> "คำร้องขอให้ศาลตั้งผู้เชี่ยวชาญของศาล"
  return `${kind}${cleanTitle}`;
}

/** ดึงชื่อประเภทเอกสารหลัก เช่น คำฟ้อง, คำให้การ, คำร้อง..., คำแถลง..., คำขอ..., พยานเอกสาร */
export function getDocTypeName(c, typeRaw) {
  const isDef = sideOf(c) === 'defendant';
  if (typeRaw === 'complaint') {
    return isDef ? 'คำให้การ' : 'คำฟ้อง';
  }
  if (typeRaw.startsWith('motion_')) {
    const mid = typeRaw.replace('motion_', '');
    if (mid === 'statement') return 'คำแถลง';
    if (mid === 'petition') return 'คำขอ';
    if (mid === 'request') return 'คำร้อง';
    const m = (c?.motions || []).find(x => x.id === mid);
    if (m) {
      return getMotionDocName(m);
    }
    return 'คำร้อง';
  }
  if (typeRaw === 'motion') return 'คำร้อง';
  if (typeRaw.startsWith('evidence_') || typeRaw === 'evidence') {
    return 'พยานเอกสาร';
  }
  return 'คำฟ้อง';
}

/** ข้อความหัวเอกสารเริ่มต้นตามประเภทเอกสารที่ระบุ (คำฟ้อง / คำร้อง... / คำแถลง... / คำขอ...) พร้อมเลขไทย */
export function getDefaultHeader(c, typeRaw, num) {
  const docType = getDocTypeName(c, typeRaw);
  const thaiNum = num ? toThaiDigits(num) : '';
  const numSuffix = thaiNum ? ` หมายเลข ${thaiNum}` : ' หมายเลข ';
  if (docType === 'พยานเอกสาร') {
    return thaiNum ? `พยานเอกสาร หมายเลข ${thaiNum}` : 'พยานเอกสาร หมายเลข ';
  }
  if (typeRaw.startsWith('evidence_')) {
    const wid = typeRaw.replace('evidence_', '');
    const w = (c?.witnesses || []).find(x => x.id === wid);
    const prefix = w?.kind === 'object' ? 'พยานวัตถุ' : 'พยานเอกสาร';
    return thaiNum ? `${prefix} หมายเลข ${thaiNum}` : `${prefix} หมายเลข `;
  }
  return `เอกสารแนบท้าย${docType}${numSuffix}`;
}

/** คำอธิบายเอกสารหลักที่เอกสารนี้แนบท้าย */
export function getParentLabel(c, typeRaw) {
  const isDef = sideOf(c) === 'defendant';
  if (typeRaw === 'complaint') {
    return isDef ? 'คำให้การ' : 'คำฟ้อง';
  }
  if (typeRaw.startsWith('motion_')) {
    const mid = typeRaw.replace('motion_', '');
    if (mid === 'statement') return 'คำแถลง';
    if (mid === 'petition') return 'คำขอ';
    if (mid === 'request') return 'คำร้อง';
    const m = (c.motions || []).find(x => x.id === mid);
    if (m) return getMotionDocName(m);
    return 'คำร้อง';
  }
  if (typeRaw === 'motion') {
    return 'คำร้อง/คำแถลง';
  }
  if (typeRaw.startsWith('evidence_')) {
    const wid = typeRaw.replace('evidence_', '');
    const w = (c.witnesses || []).find(x => x.id === wid);
    const wName = (w?.name || w?.holder || 'เอกสาร').trim();
    return `พยานเอกสาร: ${wName}`;
  }
  return 'พยานเอกสาร';
}

/** ฟอร์แมตวันที่แบบไทยตามเวลาประเทศไทย (Asia/Bangkok) */
function formatThaiDateTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    }).formatToParts(d);
    const get = (type) => parts.find((p) => p.type === type)?.value;
    const day = get('day');
    const mNum = parseInt(get('month'), 10) - 1;
    const thMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const month = thMonths[mNum] || '';
    const year = parseInt(get('year'), 10) + 543;
    let hour = get('hour');
    if (hour === '24') hour = '00';
    hour = String(hour).padStart(2, '0');
    const mins = String(get('minute')).padStart(2, '0');
    return `${day} ${month} ${year} ${hour}:${mins}`;
  } catch (e) {
    return d.toLocaleString('th-TH');
  }
}


export function tabAttachments() {
  const c = S.c;
  if (!c) return '';
  if (!Array.isArray(c.attachments)) c.attachments = [];

  const isDef = sideOf(c) === 'defendant';

  // 1. ตัวเลือกประเภทเอกสารแนบ (คำฟ้อง, คำร้อง, คำแถลง, คำขอ, พยานเอกสาร)
  const typeOptions = [];
  typeOptions.push(['complaint', isDef ? 'แนบท้ายคำให้การ' : 'แนบท้ายคำฟ้อง']);

  if (c.motions && c.motions.length > 0) {
    c.motions.forEach(m => {
      const motionName = getMotionDocName(m);
      typeOptions.push([`motion_${m.id}`, `แนบท้าย${motionName}`]);
    });
  } else {
    typeOptions.push(['motion_request', 'แนบท้ายคำร้อง']);
    typeOptions.push(['motion_statement', 'แนบท้ายคำแถลง']);
    typeOptions.push(['motion_petition', 'แนบท้ายคำขอ']);
  }

  let docIdx = 1;
  let hasDocs = false;
  if (c.witnesses && c.witnesses.length > 0) {
    c.witnesses.forEach(w => {
      if (w.kind === 'document' || w.kind === 'object') {
        hasDocs = true;
        const name = (w.name || w.holder || (w.kind === 'document' ? 'เอกสาร' : 'วัตถุ')).trim();
        const prefix = w.kind === 'document' ? 'พยานเอกสาร' : 'พยานวัตถุ';
        typeOptions.push([`evidence_${w.id}`, `${prefix} ลำดับที่ ${docIdx}: ${name}`]);
        docIdx++;
      }
    });
  }
  if (!hasDocs) {
    typeOptions.push(['evidence', 'พยานเอกสาร']);
  }

  if (!S.ui.attachType || !typeOptions.find(o => o[0] === S.ui.attachType)) {
    S.ui.attachType = typeOptions[0][0];
  }

  // 2. ตรวจหาผู้ลงชื่ออัตโนมัติตามฝั่งคดี
  const autoSigner = resolveCaseSigner(c);
  if (S.ui.attachName === undefined || S.ui.attachName === '') {
    S.ui.attachName = autoSigner.name;
  }

  // 3. หมายเลขเอกสาร (ไม่ต้องขึ้นอัตโนมัติ ให้เป็นช่องว่างไว้รอผู้ใช้กรอก)
  if (S.ui.attachNum === undefined) {
    S.ui.attachNum = '';
  }

  // 4. ซิงก์ข้อความหัวเอกสารเริ่มต้น
  const defHeader = getDefaultHeader(c, S.ui.attachType, S.ui.attachNum);
  if (S.ui.attachLastType !== S.ui.attachType) {
    S.ui.attachLastType = S.ui.attachType;
    S.ui.attachHeaderText = defHeader;
  }
  if (!S.ui.attachHeaderText || /^เอกสารแนบท้าย(คำร้อง|คำแถลง|คำขอ)\s*(หมายเลข.*)?$/.test(S.ui.attachHeaderText.trim())) {
    S.ui.attachHeaderText = defHeader;
  }

  // 5. ตำแหน่งเริ่มต้น: กึ่งกลางหน้ากระดาษ หรือ มุมขวาบน
  if (!S.ui.attachHeaderPos) S.ui.attachHeaderPos = 'center';
  if (!S.ui.attachSignPos) S.ui.attachSignPos = 'top-right';

  const headerPosOptions = [
    ['center', 'กึ่งกลางหน้ากระดาษ'],
    ['right', 'มุมขวาบน']
  ];

  const signPosOptions = [
    ['top-right', 'มุมขวาบน'],
    ['center', 'กึ่งกลางหน้ากระดาษ'],
    ['right', 'มุมขวาล่าง']
  ];

  // 6. รายการประวัติเอกสารแนบ
  const attachments = c.attachments || [];
  const isViewingHistory = S.ui.attachCurrentPreview && S.ui.attachCurrentPreview.id !== 'current';

  return `
  ${pageHead('จัดการเอกสารแนบ', 'อัปโหลดไฟล์ PDF หรือรูปภาพ ประทับตราหัวเอกสาร "เอกสารแนบท้าย..." ขนาด 16 พร้อมสำเนาถูกต้องและลงชื่อ')}

  ${isViewingHistory ? `
    <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 12px 18px; margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between; font-size: 0.95em; color: #1e40af; box-shadow: 0 2px 8px rgba(37,99,235,0.06);">
      <div style="display: flex; align-items: center; gap: 8px;">
        ${icon('eye', { size: 18 })}
        <span>กำลังดูตัวอย่างเอกสารที่แนบไปแล้ว: <b>${esc(S.ui.attachCurrentPreview.headerText || S.ui.attachCurrentPreview.filename)}</b></span>
      </div>
      <button type="button" class="btn btn-xs primary" data-act="resetAttachConfig" style="padding: 6px 14px; font-weight: 500;">
        ${icon('plus', { size: 14 })} แนบเอกสารใหม่
      </button>
    </div>
  ` : ''}
  
  <style>
    .attach-panel {
      background: var(--surface, #ffffff);
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.04);
      border: 1px solid var(--border, #e2e8f0);
      margin-bottom: 24px;
      box-sizing: border-box;
      max-width: 100%;
      overflow: hidden;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .attach-panel:hover {
      box-shadow: 0 10px 28px rgba(0,0,0,0.06);
      border-color: #cbd5e1;
    }
    .attach-section-title {
      font-size: 1.15em;
      font-weight: 600;
      color: var(--primary, #ea580c);
      margin-bottom: 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .attach-title-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .attach-badge-count {
      font-size: 0.8em;
      font-weight: 500;
      background: #eff6ff;
      color: #ea580c;
      padding: 4px 12px;
      border-radius: 999px;
      border: 1px solid #bfdbfe;
    }
    .auto-signer-banner {
      display: flex;
      align-items: center;
      gap: 16px;
      background: linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%);
      border: 1px solid #bbf7d0;
      border-radius: 12px;
      padding: 16px 20px;
      margin-bottom: 20px;
    }
    .auto-signer-icon {
      width: 44px;
      height: 44px;
      border-radius: 10px;
      background: white;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #16a34a;
      box-shadow: 0 2px 8px rgba(0,0,0,0.06);
      flex-shrink: 0;
    }
    .auto-signer-body {
      flex: 1;
    }
    .auto-signer-label {
      font-size: 0.86em;
      font-weight: 600;
      color: #047857;
      margin-bottom: 2px;
    }
    .auto-signer-name {
      font-size: 1.1em;
      font-weight: 600;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .auto-signer-role-tag {
      font-size: 0.78em;
      font-weight: 500;
      background: #dcfce7;
      color: #15803d;
      padding: 2px 10px;
      border-radius: 6px;
      border: 1px solid #86efac;
    }
    .upload-box {
      position: relative;
      border: 2px dashed var(--primary-light, #93c5fd);
      border-radius: 16px;
      padding: 40px 24px;
      text-align: center;
      background: var(--bg-50, #eff6ff);
      cursor: pointer;
      transition: all 0.25s ease;
      overflow: hidden;
    }
    .upload-box:hover, .upload-box.drag-over {
      background: #dbeafe;
      border-color: var(--primary, #ea580c);
      transform: translateY(-2px);
    }
    .upload-box input[type="file"] {
      position: absolute;
      top: 0; left: 0; width: 100%; height: 100%;
      opacity: 0; cursor: pointer;
    }
    .upload-icon {
      color: var(--primary, #ea580c);
      margin-bottom: 12px;
      transition: transform 0.3s ease;
    }
    .upload-box:hover .upload-icon {
      transform: scale(1.08);
    }
    .upload-text {
      font-weight: 500;
      color: var(--text, #1e293b);
      font-size: 1.1em;
    }
    .upload-subtext {
      font-size: 0.88em;
      color: var(--text-muted, #64748b);
      margin-top: 6px;
    }
    .attach-actions {
      display: flex;
      gap: 16px;
      margin-top: 24px;
      flex-wrap: wrap;
    }
    .attach-actions .btn {
      flex: 1;
      justify-content: center;
      padding: 13px 20px;
      font-size: 1.02em;
      border-radius: 10px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.05);
      transition: all 0.2s ease;
    }
    .attach-actions .btn.primary {
      background: linear-gradient(135deg, var(--primary, #ea580c), #c2410c);
      color: white;
      border: none;
    }
    .attach-actions .btn.primary:hover {
      box-shadow: 0 6px 16px rgba(37, 99, 235, 0.3);
      transform: translateY(-2px);
    }
    .attach-actions .btn.outline:hover {
      background: var(--bg-50, #f8fafc);
      transform: translateY(-2px);
    }
    
    /* รายการเอกสารแนบ */
    .att-table-wrap {
      border: 1px solid var(--border, #e2e8f0);
      border-radius: 12px;
      margin-top: 14px;
      background: #ffffff;
      overflow-x: auto;
      max-width: 100%;
      box-sizing: border-box;
    }
    .att-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.92em;
      text-align: left;
    }
    .att-table th {
      background: #f8fafc;
      padding: 12px 14px;
      font-weight: 600;
      color: #475569;
      border-bottom: 1px solid #e2e8f0;
      white-space: nowrap;
    }
    .att-table td {
      padding: 14px;
      border-bottom: 1px solid #f1f5f9;
      vertical-align: middle;
    }
    .att-table tr:last-child td {
      border-bottom: none;
    }
    .att-table tr:hover td {
      background: #f8fafc;
    }
    .badge-att-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      color: #c2410c;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      min-width: 32px;
      height: 32px;
      padding: 0 8px;
      border-radius: 8px;
      font-size: 1.05em;
    }
    .badge-att-parent {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 500;
      color: #6b21a8;
      background: #f3e8ff;
      border: 1px solid #e9d5ff;
      padding: 5px 12px;
      border-radius: 8px;
      font-size: 0.88em;
      white-space: nowrap;
    }
    .badge-att-parent-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #9333ea;
    }
    .att-file-title {
      font-weight: 600;
      color: #1e293b;
      margin-bottom: 4px;
      word-break: break-word;
      overflow-wrap: break-word;
      line-height: 1.4;
    }
    .att-file-meta {
      font-size: 0.84em;
      color: #64748b;
    }
    .att-actions-col {
      display: flex;
      align-items: center;
      gap: 8px;
      justify-content: flex-end;
      white-space: nowrap;
    }
    .btn-xs {
      padding: 6px 12px;
      font-size: 0.88em;
      border-radius: 6px;
    }
    .empty-attach-box {
      text-align: center;
      padding: 40px 16px;
      background: #f8fafc;
      border-radius: 12px;
      border: 1px dashed #cbd5e1;
      margin-top: 12px;
    }
    .empty-attach-icon {
      color: #94a3b8;
      margin-bottom: 12px;
    }
    .empty-attach-text {
      font-weight: 600;
      color: #334155;
      font-size: 1.05em;
    }
    .empty-attach-sub {
      font-size: 0.88em;
      color: #64748b;
      margin-top: 4px;
      max-width: 480px;
      margin-left: auto;
      margin-right: auto;
    }
    .attach-title-right {
      font-size: 14px;
      color: var(--text-muted, #64748b);
      font-weight: 500;
    }

    /* ตารางฟอร์มตั้งค่าเอกสารแนบ: จัดช่องไฟให้มีระยะห่างชัดเจน ไม่เบียดชิดกัน */
    .attach-form-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 20px 16px;
    }
    .attach-form-grid .f {
      display: flex;
      flex-direction: column;
      gap: 7px;
      min-width: 0;
    }
    .attach-form-grid .f > span {
      font-size: 14.5px;
      font-weight: 600;
      color: #334155;
      line-height: 1.4;
      display: block;
    }
    .attach-form-grid .f input,
    .attach-form-grid .f select {
      min-height: 46px;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1.5px solid #cbd5e1;
      font-size: 15.5px;
      width: 100%;
      box-sizing: border-box;
      background-color: #fff;
      color: #1e293b;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .attach-form-grid .f input:focus,
    .attach-form-grid .f select:focus {
      border-color: #ea580c;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
      outline: none;
    }

    /* ---------- Responsive มือถือ (< 640px) ---------- */
    @media (max-width: 640px) {
      .attach-panel {
        padding: 18px 16px;
        border-radius: 14px;
        margin-bottom: 18px;
      }
      .attach-section-title {
        font-size: 1.1em;
        margin-bottom: 16px;
        flex-wrap: wrap;
        gap: 8px;
      }
      .attach-title-left {
        font-size: 1.05em;
        white-space: nowrap;
        gap: 8px;
      }
      /* ซ่อนชื่อผู้ลงนามบนแถบหัวข้อบนมือถือ เนื่องจากมีการ์ดแถบเขียวระบุชัดเจนด้านล่างอยู่แล้ว */
      .attach-title-right {
        display: none;
      }
      .auto-signer-banner {
        padding: 14px 16px;
        gap: 12px;
        border-radius: 12px;
        margin-bottom: 22px;
      }
      .auto-signer-icon {
        width: 40px;
        height: 40px;
      }
      .auto-signer-label {
        font-size: 0.84em;
      }
      .auto-signer-name {
        font-size: 1.05em;
        gap: 6px;
      }
      /* จัดฟอร์มบนมือถือ: ขยายเต็ม 100% ทุกช่อง เว้นช่องว่างระหว่างแถว 22px ชัดเจน ป้องกันตัวหนังสือชนขอบกล่อง */
      .attach-form-grid {
        grid-template-columns: 1fr;
        gap: 22px;
      }
      .attach-form-grid > .f {
        grid-column: 1 / -1 !important;
        width: 100%;
        box-sizing: border-box;
      }
      .attach-form-grid .f {
        gap: 8px;
      }
      .attach-form-grid .f > span {
        font-size: 14.5px;
        font-weight: 600;
        color: #334155;
      }
      .attach-form-grid .f input,
      .attach-form-grid .f select {
        min-height: 48px;
        font-size: 16px;
        padding: 11px 14px;
        width: 100%;
        box-sizing: border-box;
      }
      .upload-box {
        padding: 24px 16px;
        border-radius: 12px;
      }
      .upload-icon {
        margin-bottom: 8px;
      }
      .upload-text {
        font-size: 1em;
      }
      .upload-subtext {
        font-size: 0.82em;
        margin-top: 4px;
      }
      .attach-actions {
        flex-direction: column;
        gap: 10px;
        margin-top: 16px;
      }
      .attach-actions .btn {
        width: 100%;
        flex: 1 1 100%;
        min-height: 48px;
        padding: 12px 16px;
        font-size: 1em;
      }
      .att-table th, .att-table td {
        padding: 10px 8px;
        font-size: 0.88em;
      }
      .badge-att-num {
        min-width: 28px;
        height: 28px;
        font-size: 0.95em;
      }
      .badge-att-parent {
        padding: 4px 8px;
        font-size: 0.82em;
      }
      .att-actions-col .btn-xs {
        padding: 5px 8px;
        font-size: 0.82em;
      }
    }
  </style>

  <div class="attach-panel">
    <div class="attach-section-title">
      <div class="attach-title-left">
        ${icon('settings', { size: 22 })} ตั้งค่าเอกสารและคำรับรอง
      </div>
      <div class="attach-title-right">
        ชื่อผู้ลงนามบนเอกสาร: <b style="color: var(--text, #1e293b);">${esc(autoSigner.name || 'ยังไม่ได้ระบุ')}</b> ${autoSigner.role ? `<span style="background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 6px; font-size: 12px; margin-left: 4px;">${esc(autoSigner.role)}</span>` : ''}
      </div>
    </div>

    <!-- บัตรระบุผู้ลงลายมือชื่อ -->
    <div class="auto-signer-banner">
      <div class="auto-signer-icon">${icon('userCheck', { size: 24 })}</div>
      <div class="auto-signer-body">
        <div class="auto-signer-label">ผู้ลงลายมือชื่อรับรองสำเนา</div>
        <div class="auto-signer-name">
          ${esc(autoSigner.name || 'ยังไม่ได้ระบุชื่อในข้อมูลคดี')}
          ${autoSigner.role ? `<span class="auto-signer-role-tag">${esc(autoSigner.role)}</span>` : ''}
        </div>
      </div>
    </div>

    <div class="grid attach-form-grid">
      <label class="f s8">
        <span>ประเภทเอกสารแนบ</span>
        <select data-bind="@ui.attachType" data-onchange="onAttachTypeChange">
          ${typeOptions.map(([val, text]) => `<option value="${esc(val)}" ${String(val) === String(S.ui.attachType) ? 'selected' : ''}>${esc(text)}</option>`).join('')}
        </select>
      </label>

      <label class="f s4">
        <span>หมายเลข</span>
        <input type="text" value="${esc(S.ui.attachNum || '')}" data-bind="@ui.attachNum" data-oninput="onAttachNumChange" placeholder="เช่น 1">
      </label>

      <label class="f s8">
        <span>ข้อความหัวเอกสาร (ขนาด 16)</span>
        <input type="text" value="${esc(S.ui.attachHeaderText || '')}" data-bind="@ui.attachHeaderText" data-oninput="onAttachHeaderTextChange" placeholder="เช่น เอกสารแนบท้ายคำฟ้อง หมายเลข ๑">
      </label>

      <label class="f s4">
        <span>ตำแหน่งหัวเอกสาร</span>
        <select data-bind="@ui.attachHeaderPos" data-onchange="onAttachHeaderPosChange">
          ${headerPosOptions.map(([val, text]) => `<option value="${esc(val)}" ${String(val) === String(S.ui.attachHeaderPos) ? 'selected' : ''}>${esc(text)}</option>`).join('')}
        </select>
      </label>

      <label class="f s8">
        <span>ชื่อผู้ลงนามบนเอกสาร</span>
        <input type="text" value="${esc(S.ui.attachName !== undefined ? S.ui.attachName : autoSigner.name)}" data-bind="@ui.attachName" data-oninput="onAttachNameChange" placeholder="ชื่อ-นามสกุล ผู้ลงลายมือชื่อ">
      </label>

      <label class="f s4">
        <span>ตำแหน่งลายมือชื่อ</span>
        <select data-bind="@ui.attachSignPos" data-onchange="onAttachSignPosChange">
          ${signPosOptions.map(([val, text]) => `<option value="${esc(val)}" ${String(val) === String(S.ui.attachSignPos) ? 'selected' : ''}>${esc(text)}</option>`).join('')}
        </select>
      </label>
    </div>
  </div>

  <div class="attach-panel">
    <div class="attach-section-title">
      <div class="attach-title-left">
        ${icon('fileText', { size: 22 })} อัปโหลดและประทับตรา
      </div>
    </div>
    
    <div class="upload-box" id="drop-zone">
      <div class="upload-icon">${icon('upload', { size: 50, stroke: 1.5 })}</div>
      <div class="upload-text" id="upload-status-text">${S.ui.attachCurrentFile ? `เลือกไฟล์แล้ว: ${esc(S.ui.attachCurrentFile.name)}` : 'ลากไฟล์มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์'}</div>
      <div class="upload-subtext">รองรับไฟล์ PDF, JPG, PNG (ขนาดไม่เกิน 20MB) — เลือกแล้วแสดงตัวอย่างทันที</div>
      <input type="file" id="attachFile" accept="application/pdf,image/png,image/jpeg" data-onchange="onFileSelected">
    </div>

    <div class="attach-actions">
      <button type="button" class="btn outline" data-act="stampAttachment" data-mode="download">
        ${icon('download', { size: 18 })} ดาวน์โหลดลงเครื่อง
      </button>
      <button type="button" class="btn primary" data-act="stampAttachment" data-mode="drive">
        ${icon('cloud', { size: 18 })} ประทับตราและอัปโหลดขึ้น Google Drive
      </button>
    </div>
  </div>

  <!-- ส่วนแสดงรายการเอกสารแนบท้ายทั้งหมดที่แนบไปแล้ว -->
  <div class="attach-panel">
    <div class="attach-section-title">
      <div class="attach-title-left">
        ${icon('paperclip', { size: 22 })} รายการเอกสารแนบท้ายในคดีนี้
      </div>
      <span class="attach-badge-count">${attachments.length} รายการ</span>
    </div>

    ${attachments.length === 0 ? `
      <div class="empty-attach-box">
        <div class="empty-attach-icon">${icon('paperclip', { size: 36 })}</div>
        <div class="empty-attach-text">ยังไม่มีประวัติเอกสารแนบท้ายในคดีนี้</div>
        <div class="empty-attach-sub">เมื่อท่านประทับตราและดาวน์โหลดหรืออัปโหลดขึ้น Google Drive ระบบจะบันทึกลงในรายการนี้อัตโนมัติ เพื่อให้ทราบว่าเอกสารใดแนบท้ายเอกสารใด</div>
      </div>
    ` : `
      <div class="att-table-wrap">
        <table class="att-table">
          <thead>
            <tr>
              <th style="width: 10%; text-align: center;">หมายเลข</th>
              <th style="width: 25%;">แนบท้ายเอกสารหลัก</th>
              <th style="width: 43%;">ชื่อไฟล์และรายละเอียด</th>
              <th style="text-align: right; width: 22%;">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${attachments.map(att => `
              <tr>
                <td style="text-align: center;">
                  <span class="badge-att-num" title="หมายเลข ${esc(toThaiDigits(att.num || '๑'))}">${esc(toThaiDigits(att.num || '๑'))}</span>
                </td>
                <td>
                  <span class="badge-att-parent">
                    <span class="badge-att-parent-dot"></span>
                    ${esc(att.parentLabel || 'เอกสารแนบท้าย')}
                  </span>
                </td>
                <td>
                  <div class="att-file-title">${esc(att.filename || 'เอกสาร.pdf')}</div>
                  <div class="att-file-meta">
                    ${att.pageCount ? `${toThaiDigits(att.pageCount)} หน้า · ` : ''}
                    ลงชื่อ: ${esc(att.signer || 'ไม่ระบุ')} · 
                    ${formatThaiDateTime(att.createdAt)}
                  </div>
                </td>
                <td>
                  <div class="att-actions-col">
                    <button type="button" class="btn btn-xs outline" data-act="viewAttachment" data-id="${esc(att.id)}" title="ดูตัวอย่างเอกสารนี้" style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 9px; font-size: 13px;">
                      ${icon('eye', { size: 14 })} ดู
                    </button>
                    ${att.blobUrl ? `
                      <a href="${esc(att.blobUrl)}" download="${esc(att.outputFile || att.name || 'เอกสารแนบท้าย.pdf')}" class="btn btn-xs outline" title="ดาวน์โหลดไฟล์ PDF นี้" style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 9px; font-size: 13px; text-decoration: none;">
                        ${icon('download', { size: 14 })} โหลด
                      </a>
                    ` : ''}
                    ${att.driveUrl ? `
                      <a href="${esc(att.driveUrl)}" target="_blank" rel="noopener" class="btn btn-xs primary" title="เปิดดูใน Google Drive" style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 9px; font-size: 13px; text-decoration: none;">
                        ${icon('cloud', { size: 14 })} Drive
                      </a>
                    ` : ''}
                    <button type="button" class="btn btn-xs outline text-danger" data-act="delAttachment" data-id="${esc(att.id)}" title="ลบรายการนี้ออกจากประวัติ" style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 9px; font-size: 13px;">
                      ${icon('trash', { size: 14 })} ลบ
                    </button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}
  </div>
  `;
}

// Drag & Drop visual feedback (ลงทะเบียนระดับ document ทำงานได้ตลอดทุกครั้งที่เปิดแท็บ)
if (typeof document !== 'undefined') {
  document.addEventListener('dragover', (e) => {
    const dropZone = e.target.closest('#drop-zone');
    if (dropZone) {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    }
  });

  document.addEventListener('dragleave', (e) => {
    const dropZone = e.target.closest('#drop-zone');
    if (dropZone) {
      dropZone.classList.remove('drag-over');
    }
  });

  document.addEventListener('drop', (e) => {
    const dropZone = e.target.closest('#drop-zone');
    if (dropZone) {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      const dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length) {
        const inp = document.getElementById('attachFile');
        if (inp) {
          inp.files = dt.files;
          const statusEl = document.getElementById('upload-status-text');
          if (statusEl) statusEl.innerText = 'เลือกไฟล์แล้ว: ' + dt.files[0].name;
          actions.onFileSelected(inp);
        }
      }
    }
  });
}

// ---------------- Actions ----------------

actions.onAttachTypeChange = (el) => {
  S.ui.attachType = el.value;
  S.ui.attachHeaderText = getDefaultHeader(S.c, el.value, S.ui.attachNum);
  const hInp = document.querySelector('[data-bind="@ui.attachHeaderText"]');
  if (hInp) hInp.value = S.ui.attachHeaderText;
  if (S.ui.attachCurrentFile) updateAttachPreview(S.ui.attachCurrentFile);
  hooks.rerender();
};

actions.onAttachNumChange = (el) => {
  S.ui.attachNum = el.value;
  S.ui.attachHeaderText = getDefaultHeader(S.c, S.ui.attachType || 'complaint', el.value);
  const hInp = document.querySelector('[data-bind="@ui.attachHeaderText"]');
  if (hInp) hInp.value = S.ui.attachHeaderText;
  if (S.ui.attachCurrentFile) updateAttachPreview(S.ui.attachCurrentFile);
};

actions.onAttachHeaderPosChange = (el) => {
  S.ui.attachHeaderPos = el.value;
  if (S.ui.attachCurrentPreview) {
    S.ui.attachCurrentPreview.headerPos = el.value;
  }
  if (S.ui.attachCurrentFile) {
    updateAttachPreview(S.ui.attachCurrentFile);
  } else {
    hooks.preview();
  }
};

actions.onAttachSignPosChange = (el) => {
  S.ui.attachSignPos = el.value;
  if (S.ui.attachCurrentPreview) {
    S.ui.attachCurrentPreview.signPos = el.value;
  }
  if (S.ui.attachCurrentFile) {
    updateAttachPreview(S.ui.attachCurrentFile);
  } else {
    hooks.preview();
  }
};

let headerTextTimer = null;
actions.onAttachHeaderTextChange = (el) => {
  S.ui.attachHeaderText = el.value;
  if (S.ui.attachCurrentPreview) {
    S.ui.attachCurrentPreview.headerText = toThaiDigits(el.value);
  }
  clearTimeout(headerTextTimer);
  headerTextTimer = setTimeout(() => {
    if (S.ui.attachCurrentFile) updateAttachPreview(S.ui.attachCurrentFile);
  }, 120);
};

let nameTimer = null;
actions.onAttachNameChange = (el) => {
  S.ui.attachName = el.value;
  if (S.ui.attachCurrentPreview) {
    S.ui.attachCurrentPreview.signer = el.value;
  }
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => {
    if (S.ui.attachCurrentFile) updateAttachPreview(S.ui.attachCurrentFile);
  }, 120);
};

actions.onAttachSettingChange = (el) => {
  if (el) {
    if (el.dataset.bind === '@ui.attachHeaderPos') S.ui.attachHeaderPos = el.value;
    else if (el.dataset.bind === '@ui.attachSignPos') S.ui.attachSignPos = el.value;
    else if (el.dataset.bind === '@ui.attachHeaderText') S.ui.attachHeaderText = el.value;
    else if (el.dataset.bind === '@ui.attachName') S.ui.attachName = el.value;
  }
  if (S.ui.attachCurrentFile) updateAttachPreview(S.ui.attachCurrentFile);
  else hooks.preview();
};

actions.onFileSelected = async (el) => {
  const file = el.files?.[0];
  if (!file) return;

  const statusEl = document.getElementById('upload-status-text');
  if (statusEl) statusEl.innerText = 'เลือกไฟล์แล้ว: ' + file.name;

  S.ui.attachCurrentFile = file;
  await updateAttachPreview(file);
};

let isUpdatingPreview = false;
let pendingPreviewFile = null;

export async function updateAttachPreview(file) {
  if (!file) return;
  if (isUpdatingPreview) {
    pendingPreviewFile = file;
    return;
  }
  isUpdatingPreview = true;
  try {
    const typeRaw = S.ui.attachType || 'complaint';
    const num = S.ui.attachNum || '';
    const autoSigner = resolveCaseSigner(S.c);
    const name = S.ui.attachName !== undefined ? S.ui.attachName : autoSigner.name;
    const headerPos = S.ui.attachHeaderPos || 'center';
    const signPos = S.ui.attachSignPos || 'top-right';
    const rawHeaderText = S.ui.attachHeaderText || getDefaultHeader(S.c, typeRaw, num);
    const headerText = toThaiDigits(rawHeaderText);

    // 1. เด้ง preview ขึ้นมาทันที
    S.ui.pvOn = true;
    S.ui.pvDoc = 'att-current';

    if (!S.ui.attachCurrentPreview) {
      S.ui.attachCurrentPreview = {
        id: 'current',
        type: typeRaw,
        parentLabel: getParentLabel(S.c, typeRaw),
        num: num,
        headerText: headerText,
        headerPos: headerPos,
        signPos: signPos,
        filename: file?.name || 'เอกสารแนบ.pdf',
        signer: name,
        pageCount: 1,
        createdAt: new Date().toISOString(),
        blobUrl: '',
      };
    } else {
      S.ui.attachCurrentPreview.headerText = headerText;
      S.ui.attachCurrentPreview.headerPos = headerPos;
      S.ui.attachCurrentPreview.signPos = signPos;
      S.ui.attachCurrentPreview.signer = name;
      S.ui.attachCurrentPreview.num = num;
      S.ui.attachCurrentPreview.parentLabel = getParentLabel(S.c, typeRaw);
      if (file) S.ui.attachCurrentPreview.filename = file.name;
    }

    hooks.preview();

    // 2. ถ้ามีไฟล์ ให้ประทับตราสดในหน่วยความจำ เพื่อให้แสดงตัวอย่างไฟล์จริงทันที
    if (file) {
      try {
        const PDFLib = await loadPdfLib();
        let pdfDoc;
        if (file.type === 'application/pdf') {
          const fileBytes = await file.arrayBuffer();
          pdfDoc = await PDFLib.PDFDocument.load(fileBytes);
        } else if (file.type.startsWith('image/')) {
          pdfDoc = await PDFLib.PDFDocument.create();
          const imageBytes = await file.arrayBuffer();
          let image;
          if (file.type === 'image/jpeg') image = await pdfDoc.embedJpg(imageBytes);
          else if (file.type === 'image/png') image = await pdfDoc.embedPng(imageBytes);

          // วางลงบนหน้ากระดาษ A4 มาตรฐาน (595.28 x 841.89 pt) เพื่อให้ตัวหนังสือขนาด 16 มีขนาดมาตรฐานศาล ไม่เล็กจิ๋ว
          const a4W = 595.28;
          const a4H = 841.89;
          const page = pdfDoc.addPage([a4W, a4H]);

          const marginX = 36;
          const topSpace = 125;
          const bottomMargin = 36;
          const maxW = a4W - (marginX * 2);
          const maxH = a4H - topSpace - bottomMargin;

          const scale = Math.min(maxW / image.width, maxH / image.height);
          const imgW = image.width * scale;
          const imgH = image.height * scale;
          const imgX = (a4W - imgW) / 2;
          const imgY = bottomMargin + (maxH - imgH) / 2;

          page.drawImage(image, { x: imgX, y: imgY, width: imgW, height: imgH });
        }

        if (pdfDoc) {
          pdfDoc.registerFontkit(window.fontkit);
          const customFont = await pdfDoc.embedFont(await getFontBytes());
          const pages = pdfDoc.getPages();
          const firstPage = pages[0];
          const { width, height } = firstPage.getSize();
          const textSize = 16;
          const color = PDFLib.rgb(0, 0, 0);

          const marginR = 40;
          // หัวเอกสารบรรทัดเดียวเสมอ: ยาวเกินความกว้างหน้า (เว้นขอบ 20pt สองข้าง) = ลดขนาดตัวอักษรจนพอดี
          const headSize = fitStampLine(headerText, width - 40, (t, s) => customFont.widthOfTextAtSize(t, s), { fs: textSize, padXRatio: 0 }).fs;
          const hw = customFont.widthOfTextAtSize(headerText, headSize);
          const line1 = 'สำเนาถูกต้อง';
          const line2 = 'ลงชื่อ ..........................................';
          const line3 = name ? `( ${name} )` : '( .......................................... )';
          const w1 = customFont.widthOfTextAtSize(line1, textSize);
          const w2 = customFont.widthOfTextAtSize(line2, textSize);
          const w3 = customFont.widthOfTextAtSize(line3, textSize);
          const signW = Math.max(w1, w2, w3);

          const hY = height - 36;
          let hX;
          if (headerPos === 'center') {
            hX = (width - hw) / 2;
          } else {
            hX = width - hw - marginR;
          }
          if (hX < 20) hX = 20;

          firstPage.drawText(headerText, { x: hX, y: hY, size: headSize, font: customFont, color });

          let signBaseX;
          if (signPos === 'center') {
            signBaseX = (width - signW) / 2;
          } else {
            signBaseX = width - signW - marginR;
          }

          const x1 = signBaseX + (signW - w1) / 2;
          const x2 = signBaseX + (signW - w2) / 2;
          const x3 = signBaseX + (signW - w3) / 2;

          let startY;
          if (signPos === 'top-right') {
            // อยู่ใต้หัวเอกสารแนบท้ายเสมอ ห่างลงมา 26pt ไม่ซ้อนทับกัน
            startY = hY - 26;
          } else {
            startY = 115;
          }

          // ประทับตราสำเนาถูกต้องเฉพาะหน้าแรกตามคำขอ
          firstPage.drawText(line1, { x: x1, y: startY, size: textSize, font: customFont, color });
          firstPage.drawText(line2, { x: x2, y: startY - 22, size: textSize, font: customFont, color });
          firstPage.drawText(line3, { x: x3, y: startY - 44, size: textSize, font: customFont, color });

          const pdfBytes = await pdfDoc.save();
          const blob = new Blob([pdfBytes], { type: 'application/pdf' });
          if (S.ui.attachCurrentPreview?.blobUrl) {
            try { URL.revokeObjectURL(S.ui.attachCurrentPreview.blobUrl); } catch (_) {}
          }
          const blobUrl = URL.createObjectURL(blob);
          if (S.ui.attachCurrentPreview) {
            S.ui.attachCurrentPreview.blobUrl = blobUrl;
            S.ui.attachCurrentPreview.pageCount = pages.length;
          }

          // เรนเดอร์แต่ละหน้าเป็นภาพ เพื่อแสดงเป็นแผ่น A4 ในตัวอย่าง ไม่ใช้ iframe เพื่อไม่ให้เกิด scrollbar ซ้อนและไม่ถูก crop
          const pageImages = await renderPdfToPageImages(pdfBytes);
          if (S.ui.attachCurrentPreview) {
            S.ui.attachCurrentPreview.pageImages = pageImages;
            hooks.preview();
          }
        }
      } catch (err) {
        console.warn('Live preview stamp error:', err);
      }
    }
  } finally {
    isUpdatingPreview = false;
    if (pendingPreviewFile) {
      const nextFile = pendingPreviewFile;
      pendingPreviewFile = null;
      updateAttachPreview(nextFile);
    }
  }
}

actions.viewAttachment = async (el) => {
  const id = el.dataset.id;
  const att = (S.c?.attachments || []).find(a => a.id === id);
  if (!att) return;
  S.ui.attachCurrentPreview = { ...att };
  S.ui.pvOn = true;
  S.ui.pvDoc = 'att-current';
  hooks.rerender();
  hooks.preview();

  if ((!att.pageImages || !att.pageImages.length) && att.blobUrl) {
    try {
      const res = await fetch(att.blobUrl);
      const buf = await res.arrayBuffer();
      const pageImages = await renderPdfToPageImages(new Uint8Array(buf));
      att.pageImages = pageImages;
      if (S.ui.attachCurrentPreview && S.ui.attachCurrentPreview.id === id) {
        S.ui.attachCurrentPreview.pageImages = pageImages;
        hooks.preview();
      }
    } catch (_) {}
  }
};

actions.resetAttachConfig = () => {
  S.ui.attachCurrentPreview = null;
  updateAttachPreview(S.ui.attachCurrentFile || null);
  hooks.rerender();
};

actions.delAttachment = async (el) => {
  const id = el.dataset.id;
  const att = (S.c?.attachments || []).find(a => a.id === id);
  const name = att ? (att.headerText || att.filename || 'เอกสารนี้') : 'เอกสารนี้';

  const ok = await confirmBox(`ต้องการลบประวัติรายการ "${name}" ออกจากคดีหรือไม่?`, {
    title: 'ยืนยันการลบเอกสารแนบ',
    okText: 'ลบรายการ',
    cancelText: 'ยกเลิก',
    danger: true,
  });

  if (!ok) return;

  if (S.c && Array.isArray(S.c.attachments)) {
    const target = S.c.attachments.find(a => a.id === id);
    if (target?.blobUrl) {
      try { URL.revokeObjectURL(target.blobUrl); } catch (_) { }
    }
    S.c.attachments = S.c.attachments.filter(a => a.id !== id);
    if (S.ui.pvDoc === `att-${id}`) {
      S.ui.pvDoc = 'complaint';
    }
    hooks.changed();
    hooks.rerender();
    hooks.preview();
    hooks.toast('ลบรายการเอกสารแนบแล้ว');
  }
};

actions.stampAttachment = async (el) => {
  const fileInput = document.getElementById('attachFile');
  if (!fileInput || !fileInput.files.length) return hooks.toast('กรุณาเลือกไฟล์ที่ต้องการประทับตรา');
  const file = fileInput.files[0];

  const typeRaw = S.ui.attachType || 'complaint';
  const num = S.ui.attachNum || '';
  const name = S.ui.attachName !== undefined ? S.ui.attachName : resolveCaseSigner(S.c).name;
  const headerPos = S.ui.attachHeaderPos || 'center';
  const signPos = S.ui.attachSignPos || 'top-right';
  const rawHeaderText = S.ui.attachHeaderText || getDefaultHeader(S.c, typeRaw, num);
  const headerText = toThaiDigits(rawHeaderText);
  const mode = el.dataset.mode;

  hooks.toast('กำลังประมวลผลไฟล์...');

  try {
    const PDFLib = await loadPdfLib();
    let pdfDoc;

    if (file.type === 'application/pdf') {
      const fileBytes = await file.arrayBuffer();
      pdfDoc = await PDFLib.PDFDocument.load(fileBytes);
    } else if (file.type.startsWith('image/')) {
      pdfDoc = await PDFLib.PDFDocument.create();
      const imageBytes = await file.arrayBuffer();
      let image;
      if (file.type === 'image/jpeg') image = await pdfDoc.embedJpg(imageBytes);
      else if (file.type === 'image/png') image = await pdfDoc.embedPng(imageBytes);

      // วางลงบนหน้ากระดาษ A4 มาตรฐาน (595.28 x 841.89 pt) เพื่อให้ตัวหนังสือขนาด 16 มีขนาดมาตรฐานศาล ไม่เล็กจิ๋ว
      const a4W = 595.28;
      const a4H = 841.89;
      const page = pdfDoc.addPage([a4W, a4H]);

      const marginX = 36;
      const topSpace = 125;
      const bottomMargin = 36;
      const maxW = a4W - (marginX * 2);
      const maxH = a4H - topSpace - bottomMargin;

      const scale = Math.min(maxW / image.width, maxH / image.height);
      const imgW = image.width * scale;
      const imgH = image.height * scale;
      const imgX = (a4W - imgW) / 2;
      const imgY = bottomMargin + (maxH - imgH) / 2;

      page.drawImage(image, { x: imgX, y: imgY, width: imgW, height: imgH });
    } else {
      return hooks.toast('รองรับเฉพาะไฟล์ PDF, JPG และ PNG');
    }

    pdfDoc.registerFontkit(window.fontkit);
    const customFont = await pdfDoc.embedFont(await getFontBytes());
    const pages = pdfDoc.getPages();
    const firstPage = pages[0];
    const { width, height } = firstPage.getSize();

    // 1. ขนาดตัวอักษร 16 ตามแบบศาล
    const textSize = 16;
    const color = PDFLib.rgb(0, 0, 0);

    const marginR = 40;
    // หัวเอกสารบรรทัดเดียวเสมอ: ยาวเกินความกว้างหน้า (เว้นขอบ 20pt สองข้าง) = ลดขนาดตัวอักษรจนพอดี
    const headSize = fitStampLine(headerText, width - 40, (t, s) => customFont.widthOfTextAtSize(t, s), { fs: textSize, padXRatio: 0 }).fs;
    const hw = customFont.widthOfTextAtSize(headerText, headSize);
    const line1 = 'สำเนาถูกต้อง';
    const line2 = 'ลงชื่อ ..........................................';
    const line3 = name ? `( ${name} )` : '( .......................................... )';
    const w1 = customFont.widthOfTextAtSize(line1, textSize);
    const w2 = customFont.widthOfTextAtSize(line2, textSize);
    const w3 = customFont.widthOfTextAtSize(line3, textSize);
    const signW = Math.max(w1, w2, w3);

    const hY = height - 36;
    let hX;
    if (headerPos === 'center') {
      hX = (width - hw) / 2;
    } else {
      hX = width - hw - marginR;
    }
    if (hX < 20) hX = 20;

    firstPage.drawText(headerText, { x: hX, y: hY, size: headSize, font: customFont, color });

    let signBaseX;
    if (signPos === 'center') {
      signBaseX = (width - signW) / 2;
    } else {
      signBaseX = width - signW - marginR;
    }

    const x1 = signBaseX + (signW - w1) / 2;
    const x2 = signBaseX + (signW - w2) / 2;
    const x3 = signBaseX + (signW - w3) / 2;

    let startY;
    if (signPos === 'top-right') {
      // อยู่ใต้หัวเอกสารแนบท้ายเสมอ ห่างลงมา 26pt ไม่ซ้อนทับกัน
      startY = hY - 26;
    } else {
      startY = 115;
    }

    // ประทับตราสำเนาถูกต้องเฉพาะหน้าแรกตามคำขอ
    firstPage.drawText(line1, { x: x1, y: startY, size: textSize, font: customFont, color });
    firstPage.drawText(line2, { x: x2, y: startY - 22, size: textSize, font: customFont, color });
    firstPage.drawText(line3, { x: x3, y: startY - 44, size: textSize, font: customFont, color });

    const pdfBytes = await pdfDoc.save();
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const outputName = `${typeRaw}_${num || '1'}.pdf`;
    const blobUrl = URL.createObjectURL(blob);

    // 4. บันทึกประวัติรายการเอกสารแนบท้ายลงในคดี (แสดงว่าเอกสารไหนแนบท้ายตัวไหน)
    const record = {
      id: Math.random().toString(36).slice(2, 10),
      type: typeRaw,
      parentLabel: getParentLabel(S.c, typeRaw),
      num: num || '1',
      headerText: headerText,
      headerPos: headerPos,
      signPos: signPos,
      filename: file.name,
      signer: name,
      pageCount: pages.length,
      createdAt: new Date().toISOString(),
      mode: mode,
      driveUrl: '',
      driveId: '',
      blobUrl: blobUrl,
      pageImages: S.ui.attachCurrentPreview?.pageImages || [],
    };

    if (!Array.isArray(S.c.attachments)) S.c.attachments = [];
    S.c.attachments.unshift(record);
    if (fileInput) fileInput.value = '';
    if (S.ui.attachCurrentPreview?.blobUrl) {
      try { URL.revokeObjectURL(S.ui.attachCurrentPreview.blobUrl); } catch (_) {}
    }
    S.ui.attachCurrentPreview = null;
    S.ui.attachCurrentFile = null;
    S.ui.pvDoc = '';

    // เลื่อนเลขเอกสารแนบลำดับถัดไปอัตโนมัติ
    const nextNum = String(parseInt(num || '1', 10) + 1);
    S.ui.attachNum = nextNum;
    S.ui.attachHeaderText = getDefaultHeader(S.c, typeRaw, nextNum);

    hooks.changed();
    hooks.rerender();
    hooks.preview();

    if (mode === 'download') {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = outputName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // ไม่ revoke ทันที เพื่อให้ preview pane ยังคงแสดงผลไฟล์จริงในเซสชันได้
      hooks.toast('สร้างและดาวน์โหลดไฟล์สำเร็จ');
    } else if (mode === 'drive') {
      uploadToGoogleDrive(blob, outputName, record);
    }
  } catch (err) {
    console.error(err);
    hooks.toast('เกิดข้อผิดพลาดในการประทับตรา: ' + err.message);
  }
};

// ------ Google Drive API ------
let gTokenClient;
const GOOGLE_API_KEY = window.GOOGLE_API_KEY || 'AIzaSyBIRxZF7obWCoLR4Nd7xUUjAGFxiyHHXe8';

async function uploadToGoogleDrive(blob, filename, record) {
  const b = hooks.api || backend;
  // 1. ดึง provider_token จาก Supabase Auth
  let token = null;
  try {
    if (b && b.providerToken) {
      token = await b.providerToken();
    }
  } catch (err) {
    console.warn('Error reading providerToken:', err);
  }

  if (token) {
    return executeDriveUpload(token, blob, filename, record);
  }

  // 2. ถ้ามี Google OAuth Client ID
  if (window.GOOGLE_CLIENT_ID) {
    if (!window.google) {
      hooks.toast('กำลังโหลด Google API...');
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = () => initDriveAuth(blob, filename, record);
      document.head.appendChild(s);
    } else {
      initDriveAuth(blob, filename, record);
    }
    return;
  }

  // 3. ขอสิทธิ์ผ่านหน้าต่างแจ้งเตือนที่สวยงาม พร้อมตัวเลือกดาวน์โหลดทันที
  await showDriveAuthModal({ blob, filename, record });
}

function initDriveAuth(blob, filename, record) {
  const CLIENT_ID = window.GOOGLE_CLIENT_ID;
  if (!CLIENT_ID) {
    showDriveAuthModal({ blob, filename, record, reason: 'กรุณาระบุ Google Client ID หรือเข้าสู่ระบบ Google ใหม่เพื่อเปิดสิทธิ์ Google Drive' });
    return;
  }

  if (!gTokenClient) {
    gTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (tokenResponse) => {
        if (tokenResponse && tokenResponse.access_token) {
          executeDriveUpload(tokenResponse.access_token, blob, filename, record);
        } else {
          hooks.toast('ไม่ได้รับสิทธิ์เข้าถึง Google Drive');
        }
      },
      error_callback: (err) => {
        console.warn('Google Token Client Error:', err);
        showDriveAuthModal({ blob, filename, record, reason: 'ไม่สามารถเปิดหน้าต่างขอสิทธิ์จาก Google ได้: ' + (err.message || '') });
      }
    });
  }
  gTokenClient.requestAccessToken({ prompt: 'consent' });
}

/**
 * กล่องป๊อปอัปแจ้งเตือนสิทธิ์ Google Drive แบบสวยงาม
 * มีตัวเลือก: ดาวน์โหลดลงเครื่องทันที (ไม่หลุดจากหน้างาน) หรือ เข้าสู่ระบบเพื่อเชื่อมต่อ Drive (จำหน้าเดิมไว้ ไม่เด้งหาย)
 */
async function showDriveAuthModal({ blob, filename, record, reason = '' }) {
  const reasonText = reason || 'บัญชีปัจจุบันยังไม่ได้รับสิทธิ์เข้าถึง <b>Google Drive</b> หรือเซสชันหมดอายุ';
  const messageHtml = `
    <div style="text-align: left; font-size: 14.5px; line-height: 1.6; color: #374151;">
      <p style="margin: 0 0 12px; text-align: center; color: #1e293b;">${reasonText}</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; margin-bottom: 6px; font-size: 13.5px;">
        <div style="font-weight: 600; color: #0f172a; margin-bottom: 8px;">ท่านสามารถเลือกดำเนินการได้ดังนี้:</div>
        <div style="display: flex; flex-direction: column; gap: 8px; color: #475569;">
          <div style="display: flex; align-items: flex-start; gap: 8px;">
            <span style="color: #059669; font-weight: bold; line-height: 1.4;">✓</span>
            <div><b style="color: #0f172a;">ดาวน์โหลดลงเครื่องทันที:</b> รับไฟล์ PDF ที่ประทับตราแล้วลงคอมพิวเตอร์ของคุณทันที โดยไม่ต้องออกจากหน้านี้</div>
          </div>
          <div style="display: flex; align-items: flex-start; gap: 8px;">
            <span style="color: #ea580c; font-weight: bold; line-height: 1.4;">✓</span>
            <div><b style="color: #0f172a;">เข้าสู่ระบบเพื่อเชื่อมต่อ Google Drive:</b> ระบบจะนำท่านไปยืนยันสิทธิ์ และ<b>พากลับมาที่คดีนี้โดยอัตโนมัติ</b></div>
          </div>
        </div>
      </div>
    </div>
  `;

  const choice = await modal({
    title: 'ต้องการสิทธิ์เข้าถึง Google Drive',
    tone: 'info',
    message: messageHtml,
    stacked: true,
    buttons: [
      { label: 'ดาวน์โหลดลงเครื่องทันที', value: 'download', primary: true },
      { label: 'เข้าสู่ระบบเพื่อเชื่อมต่อ Google Drive', value: 'login', outline: true },
      { label: 'ยกเลิก', value: 'cancel' },
    ],
  });

  if (choice === 'download') {
    const url = record?.blobUrl || URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    hooks.toast('สร้างและดาวน์โหลดไฟล์ลงเครื่องสำเร็จ');
    return;
  }

  if (choice === 'login') {
    const b = hooks.api || backend;
    try {
      const here = location.pathname + location.search + location.hash;
      if (here && here.startsWith('/workspace/')) {
        sessionStorage.setItem('lawcraft:return', here);
      }
    } catch (_) {}

    if (b && b.signInWithGoogle) {
      hooks.toast('กำลังนำท่านไปเชื่อมต่อสิทธิ์กับ Google...');
      await b.signInWithGoogle();
    } else {
      hooks.toast('ระบบไม่รองรับการเชื่อมต่อ Google ในโหมดนี้');
    }
  }
}

async function executeDriveUpload(accessToken, blob, filename, record) {
  hooks.toast('กำลังอัปโหลดขึ้น Google Drive...');
  const metadata = { name: filename, mimeType: 'application/pdf' };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob);

  try {
    const uploadUrl = `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart${GOOGLE_API_KEY ? `&key=${GOOGLE_API_KEY}` : ''}&fields=id,name,webViewLink`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + accessToken },
      body: form
    });

    if (res.ok) {
      const data = await res.json();
      if (data && data.id && record) {
        record.driveId = data.id;
        record.driveUrl = data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`;
        hooks.changed();
        hooks.rerender();
        hooks.preview();
      }
      hooks.toast('อัปโหลดขึ้น Google Drive สำเร็จ!');
    } else {
      const err = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        try { sessionStorage.removeItem('lawcraft:google:provider_token'); } catch (_) {}
        const b = hooks.api || backend;
        if (b && b.clearProviderToken) b.clearProviderToken();
        await showDriveAuthModal({
          blob, filename, record,
          reason: 'เซสชันสิทธิ์ Google Drive หมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่ หรือเลือกดาวน์โหลดลงเครื่องแทน'
        });
        return;
      }
      hooks.toast('อัปโหลดไม่สำเร็จ: ' + (err.error?.message || 'Unknown error'));
    }
  } catch (e) {
    hooks.toast('อัปโหลดไม่สำเร็จ: ' + e.message);
  }
}
