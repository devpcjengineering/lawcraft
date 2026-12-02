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
