import { RULED_SIG, resolveLayout, layoutCssVars, formRowLayout, form18Court, form18Cases, FORM18_SIG, ID_BOX_MM, ID_DASH_MM } from '/shared/layout.js';
import { thaiDigitsDoc, toArabicDigits, toThaiDigits } from '/shared/thai.js';
// แปลง blocks → HTML สำหรับพรีวิวและพิมพ์ PDF (ฟอนต์ TH Sarabun IT๙ ตามแบบฟอร์มศาล)

const escRaw = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** ข้อความที่มองเห็นในเอกสาร: เลขไทยเสมอ (เว้นอีเมล/ที่อยู่เว็บ) — buildDocuments แปลงแล้ว ที่นี่กันซ้ำอีกชั้น (idempotent) */
const esc = (s) => escRaw(thaiDigitsDoc(s));

function runHtml(r, o = {}) {
  if (r.kind === 'dots') return `<span class="dots" style="min-width:${(r.len || 20) * 0.28}em"></span>`;
  const cls = ['r'];
  if (r.kind === 'val') cls.push('val');
  else if (o.fillEdge) cls.push('mask');
  if (r.kind === 'ph') cls.push('ph');
  if (r.b) cls.push('b');
  if (r.u) cls.push('u');
  if (r.s) cls.push('strike');
  const text = esc(r.text).replace(/\n/g, '<br>');
  return (cls.length === 1 && !o.fillEdge) ? text : `<span class="${cls.join(' ')}">${text}</span>`;
}

// ปีกกา “{” ประกอบจากชิ้นส่วน: หัว (สูงคงที่) – เส้นตรงยืดได้ – ปลายแหลมกลาง (สูงคงที่) – เส้นตรงยืดได้ – ท้าย (สูงคงที่)
// ปลายหัว/ท้ายอยู่ที่ขอบบน/ล่างของกล่องปีกกาพอดี และ CSS (.brace) เว้นขอบบน/ล่างให้ตรงกึ่งกลางบรรทัดโจทก์/จำเลย; ปลายแหลมอยู่กึ่งกลางกล่องพอดี
const BRACE = [
  // เส้นตั้งอยู่ชิดซ้าย (x=1.5 ของ 10) ปลายแหลมกลางยื่นซ้ายเพียงนิด ปลายหัว/ท้ายโค้งไปทางขวา — ตามปีกกาในต้นแบบ (กว้างรวม ≈ 4.8 มม.)
  // ตัดมาจากรูปต้นแบบ (วัดพิกเซล): กว้างรวม 2.3 มม. · เส้นตั้งห่างปลายแหลมซ้าย 0.9 มม. · ปลายหัว/ท้ายโค้งไปขวา สูง 1.9 มม. · ปลายแหลมกลางสูง 2.6 มม.
  '<svg class="bc" viewBox="0 0 10 10" preserveAspectRatio="none"><path d="M10 0 C6 0 3.9 1.4 3.9 5 L3.9 10"/></svg>',
  '<svg class="bl" viewBox="0 0 10 1" preserveAspectRatio="none"><path d="M3.9 0 L3.9 1"/></svg>',
  '<svg class="bm" viewBox="0 0 10 10" preserveAspectRatio="none"><path d="M3.9 0 L3.9 2.6 C3.9 4.2 2.4 5 0 5 C2.4 5 3.9 5.8 3.9 7.4 L3.9 10"/></svg>',
  '<svg class="bl" viewBox="0 0 10 1" preserveAspectRatio="none"><path d="M3.9 0 L3.9 1"/></svg>',
  '<svg class="bc" viewBox="0 0 10 10" preserveAspectRatio="none"><path d="M3.9 0 L3.9 5 C3.9 8.6 6 10 10 10"/></svg>',
].join('');

const ID_BOX_GROUPS = [1, 4, 5, 2, 1];
/** ช่องเลขประจำตัวประชาชน ๑๓ หลัก ตามแบบ ⬜-⬜⬜⬜⬜-⬜⬜⬜⬜⬜-⬜⬜-⬜ */
function idBoxesHtml(value, small = false) {
  const s = toArabicDigits(value || '').replace(/\D/g, '').slice(0, 13);
  const cells = [];
  let i = 0;
  ID_BOX_GROUPS.forEach((n, gi) => {
    if (gi) cells.push('<span class="idhy" aria-hidden="true">-</span>');
    for (let k = 0; k < n; k++) {
      const ch = s[i] || '';
      i += 1;
      cells.push(`<span class="idb">${ch ? esc(small ? toThaiDigits(ch) : ch) : ''}</span>`);
    }
  });
  return `<span class="idboxes${small ? ' sm' : ''}"${small ? ` style="--idb:${ID_BOX_MM}mm;--idh:${ID_DASH_MM}mm"` : ''}>${cells.join('')}</span>`;
}

/** แถวเลขคดีบนเส้นจุด “……/๒๕……” (แบบ ๑๗/๑๘ และหัวแบบ dh) */
const rows18 = (b) => form18Cases(b).map((x) => `<div class="c18-r"><span>${esc(x.label)}</span><span class="c18-f">${esc(x.no) || '\u200b'}</span><span class="c18-y"><span>${esc(x.yearLabel)}</span><span class="c18-f l">${esc(x.year) || '\u200b'}</span></span></div>`).join('');
const runsHtml = (runs, o = {}) => (runs || []).map((r) => runHtml(r, o)).join('');
const dotField = (v, w = 8) => (v ? `<span class="val">${esc(v)}</span>` : `<span class="dots" style="min-width:${w}em"></span>`);

function blockHtml(b, doc, L) {
  switch (b.t) {
    // แถวช่องกรอกตำแหน่งคงที่ (รายละเอียดโจทก์/จำเลย) — ตำแหน่งมาจาก formRowLayout ชุดเดียวกับ Word
    case 'formrow': {
      const r = formRowLayout(b, L || resolveLayout(null, doc?.id));
      // ความกว้างช่องเป็น % ของเนื้อที่แถว (ไม่ใช่ mm ตายตัว): ตอนส่วนหน้าถูกย่อ (CSS zoom) แถวยังยาวถึงขอบขวาเสมอ ตำแหน่งช่องคงสัดส่วนเดิม
      const rowW = Math.max(1, r.width - r.indent);
      const cells = r.cells.map((c) => {
        const pct = ((c.w / rowW) * 100).toFixed(3);
        const st = `flex:0 0 ${pct}%;width:${pct}%`;
        if (c.id !== undefined) return `<span class="fc" style="${st}"><span class="fc-lab">${esc(c.label)}</span>${idBoxesHtml(c.id, true)}</span>`;
        if (c.plain) return `<span class="fc" style="${st}${c.right ? ';justify-content:flex-end;padding-right:0' : ''}"><span class="fc-lab">${esc(c.label)}</span></span>`;
        return `<span class="fc" style="${st}"><span class="fc-lab">${esc(c.label)}</span><span class="fc-fill${c.left || (c.join && c.value) ? ' l' : ''}${c.join ? ' j' : ''}${c.slack < 0 ? ' long' : ''}"><span class="strut">​</span><span class="fc-v"${c.scale < 1 ? ` style="font-size:${c.scale}em"` : ''}>${esc(c.value || '')}</span></span>${c.after ? `<span class="fc-lab">${esc(c.after)}</span>` : ''}</span>`;
      }).join('');
      return `<div class="formrow" style="${r.indent ? `padding-left:${r.indent}mm;` : ''}${r.k < 1 ? `font-size:calc(var(--fs, 18pt) * ${r.k.toFixed(3)})` : ''}">${cells}</div>`;
    }
    case 'top': {
      if (b.f18) { // แบบ ๑๘: วงกลมนำหน้า เลขแบบกับชื่อแบบตั้งแนวเดียวกัน · เลขคดีดำ/แดงเป็นเส้นจุด “……/๒๕……”
        return `<div class="top"><div class="top-l t18"><span class="circle" aria-hidden="true"></span><div class="t18-t">${esc(b.formNo)}<br>${esc(b.title).replace(/\n/g, '<br>')}</div></div>
        <div class="top-c"><img src="/garuda.png" alt="ตราครุฑ"></div>
        <div class="top-cases c18">${rows18(b)}</div>
        <div class="court-use">สำหรับศาลใช้</div></div>`;
      }
      const kinds = b.kinds
        ? `<div class="top-kinds">${b.kinds.all.map((k) => `<span class="${k === b.kinds.on ? '' : 'strike'}">${esc(k)}</span>`).join(' / ')}</div>`
        : '';
      const title = b.title ? `<div class="top-sub">${esc(b.title).replace(/\n/g, '<br>')}</div>` : '';
      const caseNo = (no) => (no ? `<span class="val">${esc(no)}</span>` : '');
      const caseYr = (year, plainEmpty = false) => (year ? `/${esc(year)}` : (plainEmpty ? '' : '/<span class="dots" style="min-width:2.4em"></span>'));
      const caseRow = (lab, no, year, plainEmpty = false) => `<span class="top-case-lab">${esc(lab)}</span><span class="top-case-no">${caseNo(no)}</span><span class="top-case-yr">${caseYr(year, plainEmpty)}</span>`;
      // “สำหรับศาลใช้” อยู่ใต้เลขคดีในคอลัมน์ขวา — ไม่ดันเลขแบบ/ตราครุฑ/เลขคดีลง ทุกแบบฟอร์มจึงอยู่ตำแหน่งเดียวกัน
      const cases = b.dh ? `<div class="top-cases c18">${rows18(b)}</div>` : b.noCase || (b.noEmblem && !b.black && !b.showRed) ? '' : `<div class="top-cases">${caseRow('คดีหมายเลขดำที่', b.black, b.yearBlack)}${(b.showRed && !b.noEmblem) ? caseRow('คดีหมายเลขแดงที่', b.red, b.yearRed, true) : ''}</div>`;
      const cls = `top${b.kinds ? ' kinds' : ''}${b.noEmblem ? ' no-em' : ''}`;
      return `<div class="${cls}">
        <div class="top-l">
          <div class="top-form"><span class="circle" aria-hidden="true"></span><span class="form-no">${b.formNo ? esc(b.formNo) : '&nbsp;'}</span></div>
          ${kinds || title ? `<div class="top-title">${kinds}${title}</div>` : ''}
          ${b.copyMark ? `<div class="copy-mark${b.noEmblem ? ' low' : ''}">${esc(b.copyMark)}</div>` : ''}
        </div>
        <div class="top-c">${b.noEmblem ? '' : '<img src="/garuda.png" alt="ตราครุฑ">'}</div>
        ${cases}
        ${b.courtUse ? '<div class="court-use">สำหรับศาลใช้</div>' : ''}
      </div>`;
    }
    case 'leader': return `<div class="ldr"><span>${esc(b.label)}</span><span class="ldr-fill"></span></div>`;
    case 'amount': return `<div class="ldr"><span>จำนวนทุนทรัพย์</span><span class="ldr-fill">${esc(b.baht)}</span><span>บาท</span><span class="ldr-fill s">${esc(b.satang)}</span><span>สตางค์</span></div>`;
    case 'subtitle': return `<div class="subtitle">${esc(b.text)}</div>`;
    case 'court':
      if (b.f18 || b.dh) return `<div class="court${b.dh ? ' dh' : ''}">${form18Court(b).map((r) => blockHtml(r, doc, L)).join('')}</div>`;
      return `<div class="court"><div class="court-stack">
        <div class="court-sk">ศาล ${dotField(b.court, 9)}</div>
        <div class="court-date"><span class="court-date-m">วันที่ ${dotField(b.day, 1.5)} เดือน ${dotField(b.month, 6)} พุทธศักราช ${dotField(b.year, 3)}</span></div>
        <div class="court-sk">ความ ${dotField(b.kind, 6)}</div>
      </div></div>`;
    case 'between': {
      const rows = (list, label) => list.length
        ? list.map((x) => `<div class="bt-row"><span class="bt-name">${x.name ? `<span class="val">${esc(x.name)}</span>` : '<span class="dots"></span>'}</span><span class="bt-role">${esc(x.label)}</span></div>`).join('')
        : `<div class="bt-row"><span class="bt-name"><span class="dots"></span></span><span class="bt-role">${label}</span></div>`;
      // คดีฝ่ายเดียว (ผู้ร้องอย่างเดียว): ไม่มีแถวฝ่ายที่สอง (เว้นแต่มีคนที่ตั้งฐานะไว้)
      const second = b.single && !b.df.length ? '' : `<div class="bt-gap"></div>${rows(b.df, esc(b.dfLabel || 'จำเลย'))}`;
      return `<div class="between"><div class="bt-lab">ระหว่าง</div><div class="brace" aria-hidden="true">${BRACE}</div><div class="bt-rows">${rows(b.pl, esc(b.plLabel || 'โจทก์'))}${second}</div></div>`;
    }
    case 'p': {
      const st = [];
      const cls = b.rl ? ['p', 'rl'] : ['p'];
      if (b.hang) st.push(`padding-left:${b.indent}cm;text-indent:-${b.hang}cm`);
      else if (b.indent && !b.fillEdge) st.push(`text-indent:calc(${b.indent}cm + var(--ind-add, 0cm))`);
      if (b.align) st.push(`text-align:${b.align}`);
      if (b.justify) cls.push('just');
      if (b.small) cls.push('small');
      if (b.gap) cls.push('gap');
      if (b.keep) cls.push('keep');
      if (b.fit) cls.push('fit1');
      if (b.fit2) cls.push('fit2');
      if (b.fillEdge) cls.push('edge-fill');
      const ind = (b.fillEdge && b.indent && !b.hang)
        ? `<span class="ind" style="width:calc(${b.indent}cm + var(--ind-add, 0cm))"></span>`
        : '';
      if (b.tailFill) cls.push('tail-fill');
      if (b.footNote) cls.push('foot-note');
      // tailFill: เส้นจุดต่อจากคำสุดท้ายไปถึงขอบขวาของบรรทัดสุดท้าย (ตัดที่ขอบย่อหน้า)
      const tail = b.tailFill ? '<span class="tail-dots" aria-hidden="true"><span></span></span>' : '';
      const body = b.fillEdge
        ? `${ind}<span class="edge-run">${runsHtml(b.runs, { fillEdge: true })}</span>${tail}`
        : b.hang && b.hangNum && b.runs?.length > 1
          // เลขข้ออยู่ในช่องกว้างเท่าระยะแขวน → ข้อความบรรทัดแรกเริ่มตรงกับบรรทัดที่ขึ้นใหม่พอดี
          ? `<span class="hang-n" style="display:inline-block;width:${b.hang}cm;text-indent:0">${runsHtml([b.runs[0]])}</span>${runsHtml(b.runs.slice(1))}${tail}`
          : `${ind}${runsHtml(b.runs)}${tail}`;
      return `<p class="${cls.join(' ')}" style="${st.join(';')}">${body}</p>`;
    }
    case 'center':
      return `<p class="p center${b.big ? ' big' : ''}${b.royal ? ' royal' : ''}${b.mid ? ' mid' : ''}${b.b ? ' b' : ''}${b.u ? ' u' : ''}${b.f18 ? ' r18' : ''}">${esc(b.text)}</p>`;
    case 'kindsig': return `<div class="kindsig"><span class="ks-dots"></span><span>${b.all.map((k) => (k === b.on ? esc(k) : `<span class="strike">${esc(k)}</span>`)).join(' / ')}</span></div>`; // ท้ายหน้าแรกของแบบ ๗
    case 'sig':
      if (b.rl) { // แบบ ๗: ช่องลงชื่ออยู่บนเส้นจุดของหน้า ; ผู้ลงชื่อหลายคนพิมพ์ชื่อในวงเล็บให้รู้ว่าช่องไหนของใคร
        const row = (a, l) => `<p class="p rl rs"><span class="rs-a">${a}</span><span class="rs-b">${esc(l)}</span></p>`;
        return b.lines.map((l) => row('ลงชื่อ', l.label) + (b.lines.length > 1 && l.name ? row('', l.name) : '')).join('');
      }
      if (b.bare) return `<div class="sig compact bare" style="margin-left:${FORM18_SIG}%">${b.lines.map((l) => `<div class="sig-row"><div class="sig-line"><span class="sig-dots"></span><span>${esc(l.label)}</span></div></div>`).join('')}</div>`; // แบบ ๑๘: ไม่มีคำว่า “ลงชื่อ” หน้าเส้น
      return `<div class="sig${b.compact ? ' compact' : ''}${b.tight ? ' tight' : ''}${b.center ? ' sig-c' : ''}">${b.lines.map((l) => `<div class="sig-row"><div class="sig-line"><span>ลงชื่อ</span><span class="sig-dots"></span><span>${esc(l.label)}</span></div>${l.name ? `<div class="sig-name">${esc(l.name)}</div>` : ''}</div>`).join('')}</div>`;
    case 'flip': if (b.runs) return `<div class="flip flip-l"><span>${runsHtml(b.runs)}</span><span>(พลิก)</span></div>`; return b.note ? `<div class="flip flip-n"><span>${esc(b.note)}</span><span>(พลิก)</span></div>` : '<div class="flip">(พลิก)</div>';
    // ป้ายกำกับหมาย (หมายศาล/หมายนำ · ปิดหมาย/ไปรษณีย์): กล่องสูง 0 ลอยชิดซ้าย ไม่ดันเนื้อหา — บรรทัด ๑ ระดับ “ในพระปรมาภิไธย” บรรทัด ๒ ระดับ “ศาล” ; at='sig' = ข้างช่องลงชื่อท้ายใบรับ
    case 'marks': return `<div class="marks${b.at === 'sig' ? ' marks-sig' : ''}">${b.kind ? `<div class="mk1">${esc(b.kind)}</div>` : ''}${b.serve ? `<div class="mk2">${esc(b.serve)}</div>` : ''}</div>`;
    case 'rule': return `<hr class="rule${b.tight ? ' tight' : ''}">`;
    case 'lines': return Array.from({ length: b.n }, () => `<div class="dline${b.center ? ' dline-c' : ''}"></div>`).join('');
    case 'table': {
      const rows = [...b.rows];
      while (rows.length < (b.minRows || 0)) rows.push(b.head.map(() => ''));
      return `<table class="tbl"><colgroup>${b.widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>
        <thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${r.map((cell, i) => {
          let val = cell;
          let cls = '';
          if (cell && typeof cell === 'object' && cell.text !== undefined) {
            val = cell.text;
            if (cell.small) cls = ' class="small"';
          }
          return `<td${cls}>${esc(val)}</td>`;
        }).join('')}</tr>`).join('')}</tbody></table>`;
    }
    case 'slotrow': {
      const st = [];
      if (b.indent) st.push(`padding-left:calc(${b.indent}cm + var(--ind-add, 0cm))`);
      const slots = (b.slots || []).map((s) => {
        // fit: กว้างพอดีค่า + จุดหน้า/หลังเท่ากัน (ว่าง = ยาวตาม emptyLen) ไม่ยืดเต็มแถว
        const padW = s.fit ? `flex:0 0 ${+s.pad || 1}em;min-width:${+s.pad || 1}em;max-width:${+s.pad || 1}em` : '';
        const lead = s.value ? `<span class="dots lead" aria-hidden="true"${padW ? ` style="${padW}"` : ''}></span>` : '';
        const val = s.value ? `<span class="val">${esc(s.value)}</span>` : '';
        const fill = `<span class="dots tail" aria-hidden="true"${s.fit ? ` style="${s.value ? padW : `flex:0 0 ${(s.emptyLen || 16) * 0.28}em`}"` : ''}></span>`;
        return `<span class="slot${s.value ? ' filled' : ''}"${s.fit ? ' style="flex:0 0 auto"' : ''}><span class="slot-lab">${esc(s.label)} </span><span class="slot-fill"><span class="strut">​</span>${lead}${val}${fill}</span></span>`;
      }).join('');
      return `<div class="slotrow${b.nowrap ? ' nowrap' : ''}${b.loose ? ' loose' : ''}" style="${st.join(';')}">${slots}</div>`;
    }
    case 'idrow': return `<div class="idrow${b.loose ? ' loose' : ''}"><span>เลขประจำตัวประชาชน</span> ${idBoxesHtml(b.value, true)}</div>`; // ช่องติดกันเป็นกลุ่ม ๑-๔-๕-๒-๑ คั่นด้วย - ตามแบบพิมพ์ศาล

    case 'pagebreak': return '<div class="pb"></div>';
    default: return '';
  }
}

export function docHtml(doc, layout) {
  const L = resolveLayout(layout, doc.id);
  const style = layoutCssVars(L) + (doc.ruled ? `;--rs-x:${RULED_SIG.x}%;--rs-w:${RULED_SIG.from - RULED_SIG.x}%;--rs-l:${RULED_SIG.to - RULED_SIG.from}%` : '');
  // “ด้านหน้าห้ามล้น”: ส่วนหน้า (บล็อกก่อน pagebreak ตัวแรก; เอกสารแผ่นเดียวที่ตั้ง fitFront = ทั้งฉบับ) ห่อด้วย .fitseg
  // js/paginate.js วัดส่วนนี้แล้วย่อให้พอดีหนึ่งแผ่น A4 (พอดีอยู่แล้ว = ถอดตัวห่อออก ผลเหมือนเดิมทุกไบต์)
  const bi = doc.blocks.findIndex((b) => b.t === 'pagebreak');
  const n = bi > 0 ? bi : bi < 0 && doc.fitFront ? doc.blocks.length : 0;
  // b.grp = กลุ่มที่ต้องอยู่แผ่นเดียวกัน (เช่น ช่องลงชื่อ + บรรทัดผู้เรียงพิมพ์ + ลงชื่อผู้เรียง) — paginate.js ไม่ตัดแผ่นกลางกลุ่ม
  const parts = doc.blocks.map((b) => { const h = blockHtml(b, doc, L); const at = `${b.grp ? ` data-grp="${escRaw(b.grp)}"` : ''}${b.first ? ' data-first="1"' : ''}${b.odd ? ' data-odd="1"' : ''}`; return at && typeof h === 'string' ? (b.rl && b.t === 'sig' ? h.replace(/<p /g, `<p${at} `) : h.replace(/^(\s*<[a-zA-Z][\w-]*)/, `$1${at}`)) : h; });
  // b.foot = ท้ายหน้าที่ต้องมีทุกแผ่น (บัญชีพยาน) — paginate.js ทำซ้ำท้ายเนื้อหาของแต่ละแผ่น
  const fi = doc.blocks.findIndex((b) => b.foot);
  if (fi >= 0) parts.push(`<div class="pgfoot">${parts.splice(fi).join('')}</div>`);
  if (doc.oddTop) parts.push(`<div class="oddtop">${blockHtml(doc.oddTop, doc, L)}</div>`); // หัวของหน้าคี่ตั้งแต่หน้า ๓ (บัญชีพยาน แบบ ๑๕ ทวิ)
  const body = n ? `<div class="fitseg">${parts.slice(0, n).join('')}</div>${parts.slice(n).join('')}` : parts.join('');
  return `<section class="page${doc.f18 ? ' f18' : ''}${doc.ruled ? ' ruled' : ''}" data-doc="${escRaw(doc.id)}" style="${style}">${body}</section>`;
}

export function docsHtml(docs, layout) {
  return docs.map((d) => docHtml(d, layout)).join('');
}

/** เรนเดอร์หน้าแผ่น A4 ตัวอย่างของเอกสารแนบท้าย */
export function attachmentDocHtml(att) {
  if (!att) return '';
  const headerText = att.headerText || 'เอกสารแนบท้าย';
  const headerPos = att.headerPos || 'center';
  const signPos = att.signPos || 'center';
  const signer = att.signer || '';
  const filename = att.filename || 'เอกสารแนบ.pdf';
  const pageCount = att.pageCount || 1;
  const parentLabel = att.parentLabel || '';
  const driveUrl = att.driveUrl || '';
  const blobUrl = att.blobUrl || '';
  const pageImages = att.pageImages || [];

  // 1. หากมีรูปหน้าที่เรนเดอร์จาก PDF ที่ประทับตราแล้ว ให้แสดงเป็นแผ่น A4 มาตรฐาน ไร้ scrollbar ซ้อน และไม่ถูก crop
  if (pageImages && pageImages.length > 0) {
    return pageImages.map((imgUrl, idx) => `
      <section class="page sheet att-preview-sheet" data-doc="att-${escRaw(att.id)}" style="width: 210mm; min-height: 297mm; height: 297mm; padding: 0; margin: 0 auto 18px; background: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,.18), 0 8px 24px rgba(0,0,0,.08); position: relative; overflow: hidden; box-sizing: border-box; display: flex; align-items: center; justify-content: center;">
        <img src="${imgUrl}" style="width: 100%; height: 100%; object-fit: contain; display: block;" alt="หน้า ${idx + 1}" loading="eager">
      </section>
    `).join('');
  }

  // 2. หากเลือกไฟล์แล้วแต่อยู่ระหว่างประมวลผลเรนเดอร์ภาพ
  if (blobUrl) {
    return `<section class="page sheet att-preview-sheet" data-doc="att-${escRaw(att.id)}" style="width: 210mm; min-height: 297mm; height: 297mm; padding: 0; margin: 0 auto 18px; background: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,.18), 0 8px 24px rgba(0,0,0,.08); position: relative; overflow: hidden; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: 'THSarabunIT9', 'Sarabun', sans-serif;">
      <div style="font-size: 18pt; font-weight: bold; color: #1e293b; margin-bottom: 8px;">กำลังประมวลผลตัวอย่างเอกสาร...</div>
      <div style="font-size: 14pt; color: #64748b;">${esc(filename)}</div>
    </section>`;
  }

  return '';
}



