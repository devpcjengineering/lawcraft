// บล็อก "สรุปประเด็นและข้อสังเกต" ของหน้าฎีกา — สร้างแบบกำหนดผลได้ (deterministic) จากข้อมูลในระเบียนฎีกานั้นเองเท่านั้น:
//   ประเภทคดี · ปี · ศาลชั้นต้น · คู่ความ(ตำแหน่ง) · กฎหมาย/มาตราที่ระเบียนระบุ · มาตราที่ปรากฏในข้อความย่อ (จับด้วยรูปแบบ "<ชื่อ/ตัวย่อกฎหมาย> มาตรา <เลข>")
// แล้วโยงไปหน้าข้อกฎหมาย (/laws/…) หน้าขั้นตอน (/procedure/…) และหน้าเขตอำนาจศาลของจังหวัดที่ศาลชั้นต้นตั้งอยู่ จากดัชนี dist/_px/law-index.json (scripts/px-index.js)
// ไม่มี LLM ไม่ส่งข้อมูลออกนอกระบบ ไม่เขียนฐานข้อมูล ไม่สรุปผลทางกฎหมาย — ไม่มีดัชนี = ยังแสดงข้อเท็จจริงจากระเบียน เพียงไม่มีลิงก์
const TH_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const arabic = (s) => String(s ?? '').replace(/[๐-๙]/g, (d) => String(TH_DIGITS.indexOf(d)));
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const secKey = (s) => arabic(s).replace(/^\s*(มาตรา|ม\.)\s*/, '').replace(/\s+/g, '');
const baseNo = (k) => (/^\d+(?:\/\d+)?/.exec(k) || [''])[0];
const THAI = '฀-๿';
const lawNameClean = (n) => String(n ?? '').replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().replace(/\s*พ\.ศ\.\s*\d+\s*$/, '');
const uniq = (a) => [...new Set(a)];

const cache = new WeakMap();
function matcher(idx) {
  let m = cache.get(idx);
  if (m) return m;
  const names = uniq(idx.laws.flatMap((l) => [l.short, l.name]).filter((x) => x && x.length >= 3)).sort((a, b) => b.length - a.length);
  const byName = new Map(idx.laws.flatMap((l) => [[l.short, l], [l.name, l]]));
  const NUM = '\\d+(?:/\\d+)?(?:\\s*\\(\\d+\\))?';
  const re = new RegExp(`(${names.map((n) => escRe(n).replace(/\s+/g, '\\s*')).join('|')})\\s*(?:\\(?ฉบับที่\\s*\\d+\\)?\\s*)?(?:พ\\.ศ\\.\\s*\\d+\\s*)?(?:และที่แก้ไขเพิ่มเติม\\s*)?มาตรา\\s*(${NUM}(?:\\s*(?:,|และ)\\s*${NUM})*)`, 'g');
  m = { re, byName };
  cache.set(idx, m);
  return m;
}

/** หน้า /laws/ ของ "กฎหมาย + เลขมาตรา" (ตรงทั้งมาตรา เช่น 158(5) ก่อน แล้วค่อยลองเลขมาตราหลัก) หรือ null */
export function lookupSection(idx, short, sec) {
  const k = secKey(sec);
  return idx?.secs?.[`${short}|${k}`] || idx?.secs?.[`${short}|${baseNo(k)}`] || null;
}
export function lookupProc(idx, short, sec) {
  const k = secKey(sec);
  return idx?.proc?.[`${short}|${k}`] || idx?.proc?.[`${short}|${baseNo(k)}`] || null;
}

/** กฎหมายในดัชนีที่ตรงกับ {name, abbr} ของระเบียน */
function resolveLaw(idx, l) {
  if (!idx) return null;
  const nm = lawNameClean(l.name);
  return idx.laws.find((x) => (l.abbr && x.short === l.abbr) || (nm && (x.name === nm || x.name.startsWith(nm)))) || null;
}

/** มาตราที่อ้างในข้อความ → [{ short, sec }] (ตามลำดับที่พบ ไม่ซ้ำ) — เฉพาะกฎหมายที่เรามีหน้า */
export function extractCitations(text, idx) {
  if (!idx || !text) return [];
  const { re, byName } = matcher(idx);
  re.lastIndex = 0;
  const out = [], seen = new Set();
  const t = arabic(text).replace(/\s+/g, ' ');
  for (const m of t.matchAll(re)) {
    const law = byName.get(m[1].replace(/\s+/g, ' ')) || idx.laws.find((l) => l.short.replace(/\s+/g, '') === m[1].replace(/\s+/g, '') || l.name.replace(/\s+/g, '') === m[1].replace(/\s+/g, ''));
    if (!law) continue;
    for (const part of m[2].split(/\s*(?:,|และ)\s*/)) {
      const sec = part.replace(/\s+/g, '');
      if (!sec) continue;
      const key = `${law.short}|${sec}`;
      if (!seen.has(key)) { seen.add(key); out.push({ short: law.short, sec }); }
    }
  }
  return out;
}

const roleOf = (s) => String(s ?? '').split(' - ')[0].trim();
const courtOf = (s) => String(s ?? '').split(' - ')[0].trim();
/** จังหวัดที่ปรากฏในชื่อศาลชั้นต้น (ชื่อยาวสุดก่อน; ต้องไม่ต่อด้วยตัวอักษรไทย) */
export function provinceOf(idx, courts) {
  if (!idx?.prov) return null;
  const sorted = [...idx.prov].sort((a, b) => b[0].length - a[0].length);
  for (const c of courts) {
    if (!/^ศาล(จังหวัด|แขวง|เยาวชน|แรงงาน|ภาษี|ทรัพย์สิน|ล้มละลาย|ชำนัญ)/.test(c)) continue;
    for (const [name, path] of sorted) if (name !== 'กรุงเทพมหานคร' && new RegExp(`${name}(?![${THAI}])`).test(c)) return { name, path };
  }
  return null;
}

/** HTML ของบล็อกบริบท (escape ทุกค่า) — es = ฟังก์ชัน escape ของหน้า */
export function renderContext(it, idx, es) {
  const laws = Array.isArray(it.laws) ? it.laws : [];
  const items = []; // มาตราที่ระเบียนระบุ
  const seen = new Set();
  for (const l of laws) {
    const rl = resolveLaw(idx, l);
    const lname = lawNameClean(l.name) || l.abbr || '';
    for (const s of (l.sections || [])) {
      const short = rl?.short || l.abbr || lname;
      const key = `${short}|${secKey(s)}`;
      if (seen.has(key)) continue;
      seen.add(key); seen.add(`${short}|${baseNo(secKey(s))}`);
      items.push({ short, lname, label: String(s).replace(/^\s*ม\.?\s*/, 'ม.'), law: rl ? lookupSection(idx, rl.short, s) : null, proc: lookupProc(idx, short, s) });
    }
  }
  const cited = extractCitations(`${it.headnote || ''}\n${it.full_text || ''}`, idx).filter((c) => !seen.has(`${c.short}|${c.sec}`) && !seen.has(`${c.short}|${baseNo(c.sec)}`)).slice(0, 14)
    .map((c) => ({ ...c, label: `ม.${c.sec}`, law: lookupSection(idx, c.short, c.sec), proc: lookupProc(idx, c.short, c.sec) })).filter((c) => c.law || c.proc);
  const lawCount = uniq(items.map((x) => x.short)).length;
  const roles = uniq((it.litigants || []).map(roleOf).filter(Boolean)).slice(0, 6);
  const courts = uniq((it.lower_courts || []).map(courtOf).filter(Boolean)).slice(0, 4);
  const prov = provinceOf(idx, courts);
  const type = it.case_type ? `คดี${it.case_type}` : '';
  const lawPages = uniq(items.concat(cited).map((x) => x.law?.[0]).filter(Boolean));
  const linked = items.filter((x) => x.law || x.proc).length;
  const names = uniq(items.concat(cited).map((x) => x.law?.[1]).filter(Boolean)).slice(0, 8);
  const keywords = uniq([type, ...names, ...uniq(items.map((x) => x.lname)).filter(Boolean).slice(0, 3), `ฎีกาปี พ.ศ. ${it.year}`].filter(Boolean)).slice(0, 12);

  const link = (p, t) => `<a href="${es(p)}">${es(t)}</a>`;
  const li = (x) => `<li>${x.law ? link(x.law[0], `${x.short} ${x.label}`) : `${es(x.short)} ${es(x.label)}`}${x.law ? ` — ${es(x.law[1])}` : ''}${x.proc ? ` · ${link(x.proc[0], `ขั้นตอน: ${x.proc[1]}`)}` : ''}</li>`;

  const facts = [`ฎีกาที่ ${es(it.case_no)}/${es(it.year)} เป็นคำพิพากษาศาลฎีกาปี พ.ศ. ${es(it.year)}${type ? ` ${es(type)}` : ''}`];
  facts[0] += '.';
  if (courts.length) facts.push(`ศาลชั้นต้น/ศาลอุทธรณ์ที่ปรากฏในระเบียน: ${courts.map(es).join(' · ')}.`);
  if (items.length) facts.push(`ระเบียนของศาลระบุว่าฎีกานี้อ้างบทบัญญัติ ${lawCount} ฉบับ รวม ${items.length} มาตรา${linked ? ` โดยมี ${linked} มาตราที่มีหน้าอธิบายตัวบทหรือขั้นตอนในเว็บนี้` : ''}.`);
  else facts.push('ระเบียนของศาลไม่ได้ระบุบทบัญญัติที่อ้างไว้ในช่อง "กฎหมายที่อ้าง".');
  if (roles.length) facts.push(`ฝ่ายที่ปรากฏในคู่ความ: ${roles.map(es).join(' · ')}${(it.judges || []).length ? ` · องค์คณะ ${(it.judges || []).length} ท่าน` : ''}.`);

  const caseNote = it.case_type ? 'ประเภทคดีจัดจากกฎหมายที่ระเบียนอ้าง ไม่ใช่ข้อมูลที่ศาลระบุ' : '';
  const more = [
    link('/laws/', 'ข้อกฎหมายและมาตรา (ระวางโทษ อายุความ)'),
    link('/procedure/', 'ขั้นตอนฟ้องคดีและวิธีพิจารณาความ'),
    link('/service-fee/', 'อัตราค่านำหมายศาลทั่วประเทศ'),
    prov ? link(prov.path, `เขตอำนาจศาลจังหวัด${prov.name}`) : link('/jurisdiction/', 'ตรวจสอบเขตอำนาจศาล'),
    link(`/precedents/year/${it.year}/`, `ฎีกาปี พ.ศ. ${it.year} ทั้งหมด`),
  ];
  return `<section class="px-context" aria-labelledby="px-ctx">
    <h2 id="px-ctx">สรุปประเด็นและข้อสังเกตจากข้อมูลฎีกานี้</h2>
    <p>${facts.join(' ')}</p>
    ${items.length ? `<h3>บทบัญญัติที่ระเบียนอ้าง</h3><ul class="px-ctx-list">${items.map(li).join('')}</ul>` : ''}
    ${cited.length ? `<h3>มาตราอื่นที่ปรากฏในคำพิพากษาย่อ</h3><ul class="px-ctx-list">${cited.map(li).join('')}</ul>` : ''}
    ${keywords.length ? `<h3>คำสำคัญ</h3><p>${keywords.map(es).join(' · ')}</p>` : ''}
    <h3>ข้อมูลที่เกี่ยวข้อง</h3><ul class="px-ctx-list">${more.map((x) => `<li>${x}</li>`).join('')}</ul>
    <p class="fine">สรุปนี้ประกอบอัตโนมัติจากข้อมูลในระเบียนฎีกาและข้อความย่อเท่านั้น ไม่ใช่การวินิจฉัยหรือความเห็นทางกฎหมาย${caseNote ? ` · ${es(caseNote)}` : ''}</p>
  </section>`;
}


const PX_SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
/** ประเด็นหลักของหัวข้อ H1 — จากบทบัญญัติที่ระเบียนอ้าง หรือประโยคแรกของย่อสั้น (ตัดที่ขอบเขตคำภาษาไทยโดยไม่ต่อท้าย …) ไม่แต่งข้อความใหม่ */
export function issueOf(it, max = 48) {
  const fromLaws = [];
  for (const l of (it.laws || [])) {
    const short = l.abbr || lawNameClean(l.name);
    if (!short) continue;
    for (const sec of (l.sections || [])) {
      const lab = String(sec).replace(/^\s*ม\.?\s*/, 'ม.');
      fromLaws.push(fromLaws.length && fromLaws[0].startsWith(short) ? lab : `${short} ${lab}`);
    }
  }
  if (fromLaws.length) return fromLaws.slice(0, 3).join(', ');
  const t = String(it.headnote || '').replace(/\s+/g, ' ').replace(/\s*…+\s*/g, ' ').replace(/\.{3,}/g, '').trim();
  if (!t) return '';
  const sent = t.split(/[。.]\s/)[0] || t;
  if (sent.length <= max) return sent;
  let out = '';
  if (PX_SEG) {
    for (const { segment } of PX_SEG.segment(sent)) {
      if (out.length + segment.length > max) break;
      out += segment;
    }
  } else out = sent.slice(0, max);
  return out.replace(/[\s,;:(/\-—–·]+$/, '').trim() || sent.slice(0, max).trim();
}

/** ใส่ลิงก์ไปหน้า /laws/ หรือ /procedure/ ให้ข้อความ "ชื่อกฎหมาย มาตรา <เลข>" เฉพาะมาตราที่มีหน้าในดัชนี — ไม่เดาจากเลขลอย */
export function linkLawsInText(text, idx, es) {
  const raw = String(text ?? '');
  if (!raw) return '';
  if (!idx?.laws?.length) return es(raw).replace(/\n/g, '<br>');
  const names = uniq(idx.laws.flatMap((l) => [l.short, l.name]).filter((x) => x && x.length >= 3)).sort((a, b) => b.length - a.length);
  const byName = new Map(idx.laws.flatMap((l) => [[l.short, l], [l.name, l]]));
  const NUM = '[0-9๐-๙]+(?:/[0-9๐-๙]+)?(?:\\s*\\([0-9๐-๙]+\\))?';
  const re = new RegExp(`(${names.map((n) => escRe(n).replace(/\\s+/g, '\\s*')).join('|')})\\s*(?:\\(?ฉบับที่\\s*\\d+\\)?\\s*)?(?:พ\\.ศ\\.\\s*\\d+\\s*)?(?:และที่แก้ไขเพิ่มเติม\\s*)?มาตรา\\s*(${NUM}(?:\\s*(?:,|และ)\\s*${NUM})*)`, 'g');
  let out = '', last = 0;
  for (const m of raw.matchAll(re)) {
    out += es(raw.slice(last, m.index)).replace(/\n/g, '<br>');
    const law = byName.get(m[1].replace(/\s+/g, ' ')) || idx.laws.find((l) => l.short.replace(/\s+/g, '') === m[1].replace(/\s+/g, '') || l.name.replace(/\s+/g, '') === m[1].replace(/\s+/g, ''));
    if (!law) { out += es(m[0]).replace(/\n/g, '<br>'); last = m.index + m[0].length; continue; }
    const head = m[0].slice(0, m[0].indexOf(m[2]));
    out += es(head);
    const bits = m[2].split(/(\s*(?:,|และ)\s*)/);
    for (const bit of bits) {
      if (!bit || /^\s*(?:,|และ)\s*$/.test(bit)) { out += es(bit); continue; }
      const href = lookupSection(idx, law.short, bit) || lookupProc(idx, law.short, bit);
      out += href ? `<a href="${es(href[0])}">${es(bit)}</a>` : es(bit);
    }
    last = m.index + m[0].length;
  }
  out += es(raw.slice(last)).replace(/\n/g, '<br>');
  return out;
}

/** รายการมาตราที่ไม่ซ้ำ จากระเบียน + ที่พบในข้อความ เฉพาะที่มีหน้าในเว็บหรือที่ระเบียนระบุ */
export function statuteItems(it, idx) {
  const items = [], seen = new Set();
  for (const l of (it.laws || [])) {
    const rl = resolveLaw(idx, l);
    const lname = lawNameClean(l.name) || l.abbr || '';
    const short = rl?.short || l.abbr || lname;
    for (const s of (l.sections || [])) {
      const key = `${short}|${secKey(s)}`;
      if (seen.has(key) || seen.has(`${short}|${baseNo(secKey(s))}`)) continue;
      seen.add(key); seen.add(`${short}|${baseNo(secKey(s))}`);
      items.push({ short, lname, label: String(s).replace(/^\s*ม\.?\s*/, 'ม.'), law: rl ? lookupSection(idx, rl.short, s) : null, proc: lookupProc(idx, short, s) });
    }
  }
  for (const c of extractCitations(`${it.headnote || ''}\n${it.full_text || ''}`, idx)) {
    if (seen.has(`${c.short}|${c.sec}`) || seen.has(`${c.short}|${baseNo(c.sec)}`)) continue;
    seen.add(`${c.short}|${c.sec}`);
    const law = lookupSection(idx, c.short, c.sec), proc = lookupProc(idx, c.short, c.sec);
    if (!law && !proc) continue;
    items.push({ short: c.short, lname: c.short, label: `ม.${c.sec}`, law, proc });
  }
  return items;
}

export function applyHtml(it, idx, es) {
  const courts = uniq((it.lower_courts || []).map((s) => String(s ?? '').split(' - ')[0].trim()).filter(Boolean));
  const prov = provinceOf(idx, courts);
  const items = [
    prov ? `<a href="${es(prov.path)}">ตรวจสอบเขตอำนาจศาลจังหวัด${es(prov.name)}</a> (หรือดูทุกจังหวัดที่ <a href="/jurisdiction/">เขตอำนาจศาล</a>)` : `<a href="/jurisdiction/">ตรวจสอบเขตอำนาจศาล</a> ว่าจะยื่นฟ้องที่ศาลใด`,
    `<a href="/service-fee/">เช็กอัตราค่านำหมาย</a> ของศาลทั่วประเทศ`,
    `<a href="/procedure/">ขั้นตอนฟ้องคดีและวิธีพิจารณาความ</a>`,
  ];
  return `<section class="px-apply" aria-labelledby="px-apply">
    <h2 id="px-apply">การนำไปปรับใช้ในการฟ้องหรือต่อสู้คดี</h2>
    <p>ข้อความในหน้านี้เป็นคำพิพากษาย่อตามที่ศาลเผยแพร่ ใช้ประกอบการตรวจตัวบทและขั้นตอนได้จากเครื่องมือของเว็บนี้ ไม่ใช่คำแนะนำเฉพาะเรื่องของคุณและไม่ใช่การวินิจฉัยเพิ่มเติม</p>
    <ul class="px-ctx-list">${items.map((x) => `<li>${x}</li>`).join('')}</ul>
  </section>`;
}
