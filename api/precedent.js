// หน้าเฉพาะของแต่ละฎีกา (SSR): /precedents/<เลขฎีกา>-<ปี>-<docId>/  — vercel.json rewrite มาที่ /api/precedent?slug=…
// อ่านฎีกาจาก Aiven (api/_aiven.js, บทบาทอ่านอย่างเดียว) แล้วเติมลงแม่แบบหน้า dist/_px/precedent.html (สร้างตอน build โดย scripts/build-seo-pages.js; มีเมนู/ท้ายเว็บเหมือนหน้าอื่น)
// ค่าที่แทนในแม่แบบ: @@PX_TITLE@@ @@PX_DESC@@ @@PX_SLUG@@ @@PX_CRUMB@@ (escape ตามบริบท: HTML / JSON-LD) และ @@PX_MAIN@@ (HTML ที่ประกอบและ escape แล้วที่นี่)
// ทดสอบในเครื่อง: PX_SHELL_FILE=<ไฟล์แม่แบบ> (อ่านไฟล์แทนการดึงจากเว็บ)
import fs from 'node:fs';
import { linkLawsInText, issueOf, statuteItems, applyHtml } from './_px-context.js';
import ANALYSIS_IDS from './_analysis-ids.js';
import { AUTHOR, authorLd } from '../shared/post-seo.js';
import { getPool, precedentSlug, precedentPath as precedentPathOf, docIdFromSlug, isDbDown, STALE_IF_ERROR as SIE } from './_aiven.js';

const SITE = (process.env.SITE_URL || 'https://www.law-craft.co').replace(/\/$/, '');
// กัน Host header ปลอมพา fetch ไปที่อื่น (SSRF/แคชแม่แบบปลอม): โดเมนจริง + พรีวิวของโปรเจกต์นี้บน vercel.app ; localhost เฉพาะตอนรันในเครื่อง (ไม่ใช่บน Vercel)
const ALLOWED_HOST = process.env.VERCEL
  ? /^(www\.law-craft\.co|law-craft\.co|(lawcraft|law-craft|court-doc-builder)[a-z0-9-]*\.vercel\.app)$/i
  : /^(www\.law-craft\.co|law-craft\.co|localhost(:\d+)?|127\.0\.0\.1(:\d+)?)$/i;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const para = (s, idx) => String(s ?? '').split(/\n{2,}/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${linkLawsInText(x, idx, esc)}</p>`).join('');
export const MIN_BODY_CHARS = 300; // ข้อความคำพิพากษาย่อ (สั้น+ยาว) รวมต่ำกว่านี้ถือว่าบาง → noindex,follow (และไม่อยู่ใน sitemap: api/sitemap.js)
export const isThin = (it) => String(it?.headnote ?? '').trim().length + String(it?.full_text ?? '').trim().length < MIN_BODY_CHARS;
/** ให้ Google ทำดัชนีเฉพาะฎีกาที่มีบทสรุป/วิเคราะห์ที่เขียนเอง — ที่เหลือเป็นตัวบทย่อของศาลล้วน (ซ้ำกับเว็บศาล) จึง noindex,follow ; ดูจากรายการตอน build ไม่ขึ้นกับว่าโหลดบทวิเคราะห์สำเร็จหรือไม่ */
export const isIndexable = (it, ids = ANALYSIS_IDS) => ids.has(String(it?.source_doc_id ?? ''));
const noindex = (html) => html.replace('content="index,follow"', 'content="noindex,follow"');
const PREC_SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const trunc = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').replace(/\s*…+\s*/g, ' ').replace(/\.{3,}/g, '').replace(/[\s,;:(/\-—–·]+$/, '').trim();
  if (t.length <= n) return t;
  let out = '';
  if (PREC_SEG) {
    for (const { segment } of PREC_SEG.segment(t)) {
      if (out.length + segment.length > n) break;
      out += segment;
    }
  } else out = t.slice(0, n);
  return out.replace(/[\s,;:(/\-—–·]+$/, '').trim() || t.slice(0, n).trim();
};

/** แทนค่าในแม่แบบ: ข้อความล้วนที่ escape ตามบริบท (JSON-LD ใช้ JSON escape), main = HTML สำเร็จรูป
 *  v.mid = [[ชื่อ, พาธ], …] ระดับกลางของ breadcrumb (ต่อจาก "ฎีกา" ก่อนหน้าสุดท้าย) — ทั้งที่เห็นบนหน้าและใน BreadcrumbList JSON-LD (หน้าแรก › ฎีกา › … › หน้านี้) */
export function fillShell(shell, v) {
  const mid = Array.isArray(v.mid) ? v.mid : [];
  return shell.split(/(<script type="application\/ld\+json">[\s\S]*?<\/script>)/).map((part, i) => {
    let t = part.replace(/@@PX_(SLUG|TITLE|DESC|CRUMB|MAIN)@@/g, (m, k) => {
      const val = v[k.toLowerCase()] ?? '';
      if (k === 'MAIN') return val;
      return i % 2 ? JSON.stringify(String(val)).slice(1, -1).replace(/</g, '\\u003c') : esc(val);
    });
    if (!mid.length) return t;
    if (i % 2) { // JSON-LD: แทรกรายการ breadcrumb ต่อจาก "ฎีกา" แล้วเรียงลำดับใหม่
      return t.replace(/^(<script type="application\/ld\+json">)([\s\S]*)(<\/script>)$/, (m, a, json, c) => {
        try {
          const j = JSON.parse(json);
          const bl = (j['@graph'] || []).find((x) => x['@type'] === 'BreadcrumbList');
          if (bl) {
            const base = bl.itemListElement[0]?.item?.replace(/\/$/, '') || SITE;
            bl.itemListElement.splice(2, 0, ...mid.map(([name, p]) => ({ '@type': 'ListItem', name, item: base + p })));
            bl.itemListElement.forEach((x, k) => { x.position = k + 1; });
          }
          return a + JSON.stringify(j).replace(/</g, '\\u003c') + c;
        } catch { return m; }
      });
    }
    return t.replace('<li><a href="/precedents/">ฎีกา</a></li>', `<li><a href="/precedents/">ฎีกา</a></li>${mid.map(([name, p]) => `<li><a href="${esc(p)}">${esc(name)}</a></li>`).join('')}`);
  }).join('');
}

export function titleOf(it) {
  const no = `ฎีกาที่ ${it.case_no}/${it.year}`;
  const hint = issueOf(it, 38);
  return hint ? `${no} ${hint} | LawCraft by PKT` : `${no} | LawCraft by PKT`;
}
export { issueOf };


const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const thDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? `${Number(m[3])} ${TH_MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}` : ''; };
const ldSafe = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
/** บทวิเคราะห์ฎีกา (data/precedent-analysis/<docId>.json → dist/_px/an/) แทนประโยคสรุปแม่แบบ — ทุกค่าผ่าน esc()/linkLawsInText */
export function analysisHtml(it, an, items, idx) {
  const p = (t) => String(t ?? '').split(/\n{2,}/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${linkLawsInText(x, idx, esc)}</p>`).join('');
  const ul = (a) => (Array.isArray(a) && a.length ? `<ul>${a.map((x) => `<li>${linkLawsInText(String(x), idx, esc)}</li>`).join('')}</ul>` : '');
  const laws = (items || []).filter((x) => x.law);
  const faq = (Array.isArray(an.faq) ? an.faq : []).filter((f) => f && f.q && f.a);
  const no = `ฎีกาที่ ${it.case_no}/${it.year}`;
  const url = `${SITE}${precedentPathOf(it.case_no, it.year, it.source_doc_id)}`;
  const ldAuthor = authorLd(SITE); // ผู้เขียนเดียวกับบทความ (shared/post-seo.js AUTHOR) — ตรงกับบรรทัด "วิเคราะห์โดย" ด้านล่าง
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', headline: `บทวิเคราะห์${no}`, description: trunc(String(an.summary || ''), 155), inLanguage: 'th-TH', ...(an.dateModified ? { dateModified: an.dateModified, datePublished: an.dateModified } : {}), mainEntityOfPage: url, author: ldAuthor, publisher: { '@type': 'Organization', name: 'LawCraft by PKT', url: SITE } },
    ...(faq.length ? [{ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: String(f.q), acceptedAnswer: { '@type': 'Answer', text: String(f.a) } })) }] : []),
  ] };
  return `<section class="px-principles px-analysis" aria-labelledby="px-an">
    <h2 id="px-an">บทวิเคราะห์${esc(no)}</h2>
    ${p(an.summary)}
    ${Array.isArray(an.issues) && an.issues.length ? `<h3>ประเด็นที่ศาลวินิจฉัย</h3>${ul(an.issues)}` : ''}
    ${an.facts ? `<h3>ข้อเท็จจริงโดยย่อ</h3>${p(an.facts)}` : ''}
    ${an.holding ? `<h3>ศาลตัดสินว่าอย่างไรและเพราะเหตุใด</h3>${p(an.holding)}` : ''}
    ${an.principle ? `<h3>หลักกฎหมายที่ได้</h3>${p(an.principle)}` : ''}
    ${Array.isArray(an.application) && an.application.length ? `<h3>นำไปใช้กับกรณีแบบไหน และข้อควรระวัง</h3>${ul(an.application)}` : ''}
    ${laws.length ? `<h3>มาตราที่เกี่ยวข้อง</h3><ul>${laws.map((x) => `<li><a href="${esc(x.law[0])}">${esc(x.short)} ${esc(x.label)}</a> — ${esc(x.law[1])}</li>`).join('')}</ul>` : ''}
    ${faq.length ? `<h3>คำถามที่พบบ่อย</h3><dl class="px-faq">${faq.map((f) => `<dt>${esc(f.q)}</dt><dd>${linkLawsInText(String(f.a), idx, esc)}</dd>`).join('')}</dl>` : ''}
    <p class="fine">วิเคราะห์โดย <a href="${AUTHOR.path}">${esc(AUTHOR.display)}</a> ${esc(AUTHOR.jobTitle)} · บทวิเคราะห์นี้เป็นคำอธิบายทั่วไปจากคำพิพากษาย่อที่ศาลเผยแพร่ ไม่ใช่คำแนะนำทางกฎหมายสำหรับเรื่องของคุณ ข้อเท็จจริงต่างกันผลอาจต่างกัน ควรอ่านคำพิพากษาด้านล่างและปรึกษาทนายความ${an.dateModified ? ` · ปรับปรุงล่าสุด ${esc(thDate(an.dateModified))}` : ''}</p>
    <script type="application/ld+json">${ldSafe(ld)}<\/script>
  </section>`;
}

let anCache = new Map();
async function getAnalysis(req, id) {
  if (!ANALYSIS_IDS.has(String(id))) return null;
  if (process.env.PX_ANALYSIS_DIR) { try { return JSON.parse(fs.readFileSync(`${process.env.PX_ANALYSIS_DIR}/${id}.json`, 'utf8')); } catch { return null; } }
  const c = anCache.get(id);
  if (c && Date.now() - c.at < 10 * 60_000) return c.an;
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
  const proto = /^(localhost|127\.)/.test(host) ? 'http' : 'https';
  for (const b of [...new Set([ALLOWED_HOST.test(host) ? `${proto}://${host}` : '', SITE].filter(Boolean))]) {
    try {
      const r = await fetch(`${b}/_px/an/${id}.json`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) { const an = await r.json(); if (an && an.summary) { if (anCache.size > 300) anCache = new Map(); anCache.set(id, { an, at: Date.now() }); return an; } }
    } catch { /* ลองที่ถัดไป */ }
  }
  return null;
}

/** เนื้อหาหน้า (main) — ทุกค่าจากฐานผ่าน esc() / ลิงก์มาตราเฉพาะที่มีหน้าในดัชนี */
export function renderMain(it, extra = {}) {
  const idx = extra.idx || null;
  const typeTag = it.case_type ? `<span class="tag ${it.case_type === 'แพ่ง' ? 'civil' : 'crim'}">${esc(it.case_type)}</span>` : '';
  const issue = issueOf(it);
  const h1 = issue ? `ฎีกาที่ ${esc(it.case_no)}/${esc(it.year)} — ${esc(issue)}` : `ฎีกาที่ ${esc(it.case_no)}/${esc(it.year)}`;
  const items = statuteItems(it, idx);
  const li = (x) => `<li>${x.law ? `<a href="${esc(x.law[0])}">${esc(x.short)} ${esc(x.label)}</a>` : `${esc(x.short)} ${esc(x.label)}`}${x.law ? ` — ${esc(x.law[1])}` : ''}${x.proc ? ` · <a href="${esc(x.proc[0])}">ขั้นตอน: ${esc(x.proc[1])}</a>` : ''}</li>`;
  const fact = (k, arr) => (arr && arr.length ? `<dt>${k}</dt><dd>${arr.join('<br>')}</dd>` : '');
  const list = (a) => (a || []).map(esc);
  const lawBits = [];
  const seenLaw = new Set();
  for (const x of items) {
    if (seenLaw.has(x.short)) continue;
    seenLaw.add(x.short);
    const href = x.law?.[0] || x.proc?.[0] || '';
    lawBits.push(href ? `<a href="${esc(href)}">${esc(x.lname || x.short)}</a>` : esc(x.lname || x.short));
  }
  const principles = extra.analysis ? analysisHtml(it, extra.analysis, items, idx) : `<section class="px-principles" aria-labelledby="px-law">
    <h2 id="px-law">สรุปหลักกฎหมายสำคัญ</h2>
    <p>จากระเบียนของศาล ฎีกาที่ ${esc(it.case_no)}/${esc(it.year)} เป็นคำพิพากษาศาลฎีกาปี พ.ศ. ${esc(it.year)}${it.case_type ? ` คดี${esc(it.case_type)}` : ''}${lawBits.length ? ` โดยอ้าง ${lawBits.join(' · ')} รวม ${items.length} มาตรา (ดูรายการพร้อมลิงก์ในหัวข้อมาตราที่เกี่ยวข้อง)` : ' โดยระเบียนไม่ได้ระบุบทบัญญัติที่อ้างไว้ในช่องกฎหมายที่อ้าง'} — สรุปนี้คัดจากข้อมูลในระเบียนเท่านั้น ไม่ใช่การวินิจฉัยเพิ่มเติม</p>
    ${it.case_type ? '<p class="fine">ประเภทคดีจัดจากกฎหมายที่ระเบียนอ้าง ไม่ใช่ข้อมูลที่ศาลระบุ</p>' : ''}
  </section>`;
  const judgment = `<section class="px-judgment" aria-labelledby="px-facts">
    <h2 id="px-facts">ข้อเท็จจริงและคำวินิจฉัย</h2>
    ${it.headnote ? `<h3>คำพิพากษาย่อ (ย่อสั้น)</h3><div class="px-text">${para(it.headnote, idx)}</div>` : '<p class="fine">ไม่มีคำพิพากษาย่อสั้นในแหล่งข้อมูล</p>'}
    ${it.full_text ? `<h3>คำพิพากษาย่อ (ย่อยาว)</h3><div class="px-text">${para(it.full_text, idx)}</div>` : ''}
    <h3>ข้อมูลในระเบียน</h3>
    <dl class="facts">${fact('คู่ความ', list(it.litigants))}${fact('องค์คณะ', list(it.judges))}${fact('ศาลชั้นต้น/อุทธรณ์', list(it.lower_courts))}${fact('หมายเลขคดี', list(it.primary_court_nos))}${fact('แผนก', list(it.departments))}</dl>
  </section>`;
  const relatedLaws = items.length ? `<section class="px-statutes" aria-labelledby="px-secs">
    <h2 id="px-secs">มาตราที่เกี่ยวข้อง</h2>
    <ul class="px-ctx-list">${items.map(li).join('')}</ul>
  </section>` : '';
  return `
    <p class="sp-eyebrow"><span class="tag">ฎีกา</span> <span>ปี พ.ศ. ${esc(it.year)}</span> ${typeTag}</p>
    <h1>${h1}</h1>
    ${principles}
    ${judgment}
    ${relatedLaws}
    ${applyHtml(it, idx, esc)}
    <div class="note src"><p><b>ที่มาของข้อมูล</b> — ศูนย์เทคโนโลยีสารสนเทศและการสื่อสารในศาลฎีกา<br>ศาลฎีกา เลขที่ 6 ถนนราชดำเนินใน แขวงพระบรมมหาราชวัง เขตพระนคร กรุงเทพมหานคร 10200 <span class="tag ok">✓ ตรวจสอบแล้ว</span></p>
    <p class="fine"><a href="https://deka.supremecourt.or.th/" rel="noopener noreferrer" target="_blank">ระบบสืบค้นคำพิพากษาศาลฎีกา</a></p></div>
    <div class="note contact"><p><b>ปรึกษาทนายเพ็ช</b> — มีคำถามเกี่ยวกับเรื่องของคุณ ปรึกษาทนายความได้โดยตรง โทร <a href="tel:0962963999">096-296-3999</a></p></div>
    ${relatedHtml(extra.related)}
    ${pnHtml(extra.prev, extra.next)}
    <p class="sp-bar"><a class="link-arrow" href="/precedents/year/${esc(it.year)}/">ฎีกาปี พ.ศ. ${esc(it.year)} ทั้งหมด</a><a class="link-arrow" href="/precedents/">ค้นหาฎีกาอื่น</a><a class="link-arrow" href="/laws/">ข้อกฎหมายและมาตรา</a><a class="link-arrow" href="/procedure/">ขั้นตอนฟ้องคดี</a><a class="link-arrow" href="/jurisdiction/">เขตอำนาจศาล</a><a class="link-arrow" href="/service-fee/">ค่านำหมาย</a></p>`;
}

const pPath = (x) => precedentPathOf(x.case_no, x.year, x.source_doc_id);
/** ลิงก์ภายในแบบ HTML จริง (ไม่ต้องรัน JS) ให้บอทเดินถึงฎีกาอื่นได้: ฎีกาที่อ้างมาตราเดียวกัน */
export function relatedHtml(rows) {
  if (!rows || !rows.length) return '';
  const list = rows.slice(0, 6);
  return `<h2>คำพิพากษาศาลฎีกาในประเด็นใกล้เคียง</h2>
    <ul class="px-list px-rel">${list.map((x) => `<li class="px-item"><div class="px-head"><a class="px-link" href="${esc(pPath(x))}"><b>ฎีกาที่ ${esc(x.case_no)}/${esc(x.year)}</b></a></div>${x.snip ? `<p class="px-snip">${esc(trunc(x.snip, 150))}</p>` : ''}</li>`).join('')}</ul>`;
}
export function pnHtml(prev, next) {
  if (!prev && !next) return '';
  return `<nav class="px-pn" aria-label="ฎีกาก่อนหน้าและถัดไป">${prev ? `<a rel="prev" href="${esc(pPath(prev))}">‹ ฎีกาที่ ${esc(prev.case_no)}/${esc(prev.year)}</a>` : '<span></span>'}${next ? `<a rel="next" href="${esc(pPath(next))}">ฎีกาที่ ${esc(next.case_no)}/${esc(next.year)} ›</a>` : ''}</nav>`;
}

/** ข้อมูลลิงก์ภายในของหน้าฎีกา (คำสั่งเดียว = ใช้ connection ครั้งเดียว ; โควตา connection ของบทบาทอ่านมีจำกัด) — ล้มเหลว = คืนค่าว่าง (หน้าฎีกายังเปิดได้ตามปกติ) */
async function linksFor(p, it) {
  const secs = (it.sections || []).filter(Boolean).slice(0, 4);
  const r = await p.query(`
    (select source_doc_id, case_no, year, 'prev' as k, null as snip from precedents_full where canonical and year = $1 and id < $2 order by year desc, id desc limit 1)
    union all (select source_doc_id, case_no, year, 'next', null from precedents_full where canonical and year = $1 and id > $2 order by year asc, id asc limit 1)
    union all (select source_doc_id, case_no, year, 'rel', snip from (
      select source_doc_id, case_no, year, id, left(headnote, 200) as snip from (select id, source_doc_id, case_no, year, headnote from precedents_full where cardinality($3::text[]) > 0 and canonical and sections && $3::text[] and id <> $2 limit 200) m
      order by year desc, id desc limit 6) rr)`, [it.year, it.id, secs]);
  return { related: r.rows.filter((x) => x.k === 'rel'), prev: r.rows.find((x) => x.k === 'prev') || null, next: r.rows.find((x) => x.k === 'next') || null };
}

const LIST_PER = 100;
const thNum = (n) => Number(n).toLocaleString('th-TH');
/** หน้าเรียกดูฎีกาตามปี (HTML ล้วน มีลิงก์ <a href> จริงทุกหน้า): /precedents/year/ และ /precedents/year/<ปี>/[<หน้า>/] */
async function listPage(req, res, p, q) {
  const cache = `public, s-maxage=86400, stale-while-revalidate=604800, ${SIE}`;
  const shell = await getShell(req);
  if (!shell) return out(res, 503, plainPage('ยังไม่พร้อมใช้งาน', 'โหลดแม่แบบหน้าไม่สำเร็จ ลองใหม่อีกครั้ง'), 'no-store');
  const notFound = () => out(res, 404, fillShell(shell, { slug: 'year', title: 'ไม่พบหน้านี้ | LawCraft by PKT', desc: 'ไม่พบหน้าที่ระบุ', crumb: 'ไม่พบหน้า', main: '<h1>ไม่พบหน้านี้</h1><p><a href="/precedents/year/">เรียกดูฎีกาตามปี</a></p>' }).replace('content="index,follow"', 'content="noindex,follow"'), 'public, s-maxage=300');
  if (q.get('list') === 'years') {
    const r = await p.query('select year, count(*)::int n from precedents_full where canonical group by 1 order by 1 desc');
    const total = r.rows.reduce((a, x) => a + x.n, 0);
    const main = `
    <p class="sp-eyebrow"><span class="tag">ฎีกา</span></p>
    <h1>เรียกดูคำพิพากษาศาลฎีกาตามปี</h1>
    <p class="sp-lead">คำพิพากษาศาลฎีกา (คำพิพากษาย่อที่ศาลเผยแพร่) ทั้งหมด ${thNum(total)} เรื่อง แยกตามปี พ.ศ. ${r.rows.length ? `${esc(r.rows[r.rows.length - 1].year)}–${esc(r.rows[0].year)}` : ''} เลือกปีเพื่อดูรายการฎีกาทั้งหมดของปีนั้น</p>
    <ul class="px-years">${r.rows.map((x) => `<li><a href="/precedents/year/${esc(x.year)}/">ฎีกาปี ${esc(x.year)}</a> <span class="fine">${thNum(x.n)} เรื่อง</span></li>`).join('')}</ul>
    <p class="sp-bar"><a class="link-arrow" href="/precedents/">ค้นหาฎีกา</a><a class="link-arrow" href="/laws/">ข้อกฎหมายและมาตรา</a></p>`;
    return out(res, 200, req.method === 'HEAD' ? '' : noindex(fillShell(shell, { slug: 'year', title: 'เรียกดูฎีกาตามปี พ.ศ. | LawCraft by PKT', desc: `เรียกดูคำพิพากษาศาลฎีกาทั้งหมด ${thNum(total)} เรื่อง แยกตามปี พ.ศ. พร้อมลิงก์ไปยังหน้าของแต่ละฎีกา`, crumb: 'เรียกดูตามปี', main })), cache);
  }
  const y = Number(q.get('y')), n = Number(q.get('n') || 1);
  if (!Number.isInteger(y) || y < 2400 || y > 2700 || !Number.isInteger(n) || n < 1 || n > 999) return notFound();
  if (q.get('n') === '1') return out(res, 301, '', cache, { Location: `/precedents/year/${y}/` });
  const [cnt, rows] = await Promise.all([
    p.query('select count(*)::int n from precedents_full where canonical and year = $1', [y]),
    p.query(`select source_doc_id, case_no, year, case_type, left(headnote, 220) as snip from precedents_full where canonical and year = $1
             order by substring(case_no::text from '^[0-9]+')::bigint nulls last, case_no, id limit ${LIST_PER} offset $2`, [y, (n - 1) * LIST_PER]),
  ]);
  const total = cnt.rows[0].n, pages = Math.max(1, Math.ceil(total / LIST_PER));
  if (!total || n > pages || !rows.rowCount) return notFound();
  const href = (k) => (k === 1 ? `/precedents/year/${y}/` : `/precedents/year/${y}/${k}/`);
  const first = rows.rows[0], last = rows.rows[rows.rows.length - 1];
  const range = `ฎีกาที่ ${first.case_no}/${y} ถึง ${last.case_no}/${y}`;
  const pager = pages > 1 ? `<nav class="px-pager" aria-label="หน้ารายการ">${n > 1 ? `<a rel="prev" href="${href(n - 1)}">‹ ก่อนหน้า</a>` : ''}${Array.from({ length: pages }, (_, i) => i + 1).map((k) => (k === n ? `<span aria-current="page">${k}</span>` : `<a href="${href(k)}">${k}</a>`)).join('')}${n < pages ? `<a rel="next" href="${href(n + 1)}">ถัดไป ›</a>` : ''}</nav>` : '';
  const main = `
    <p class="sp-eyebrow"><span class="tag">ฎีกา</span> <span>ปี พ.ศ. ${y}</span></p>
    <h1>คำพิพากษาศาลฎีกาปี พ.ศ. ${y}${pages > 1 ? ` (หน้า ${n}/${pages})` : ''}</h1>
    <p class="sp-lead">ฎีกาปี ${y} ทั้งหมด ${thNum(total)} เรื่อง หน้านี้แสดง${range} เรียงตามเลขฎีกา กดเลขฎีกาเพื่ออ่านคำพิพากษาย่อ</p>
    ${pager}
    <ul class="px-list">${rows.rows.map((x) => `<li class="px-item"><div class="px-head"><a class="px-link" href="${esc(pPath(x))}"><b>ฎีกาที่ ${esc(x.case_no)}/${esc(x.year)}</b></a>${x.case_type ? `<span class="tag ${x.case_type === 'แพ่ง' ? 'civil' : 'crim'}">${esc(x.case_type)}</span>` : ''}</div>${x.snip ? `<p class="px-snip">${esc(trunc(x.snip, 180))}</p>` : ''}</li>`).join('')}</ul>
    ${pager}
    <p class="sp-bar"><a class="link-arrow" href="/precedents/year/">ฎีกาปีอื่น</a><a class="link-arrow" href="/precedents/">ค้นหาฎีกา</a></p>`;
  const slug = n === 1 ? `year/${y}` : `year/${y}/${n}`;
  const title = `ฎีกาปี พ.ศ. ${y}${pages > 1 ? ` หน้า ${n}` : ''} รายการคำพิพากษาศาลฎีกา | LawCraft by PKT`;
  const desc = `รายการคำพิพากษาศาลฎีกาปี พ.ศ. ${y} ทั้งหมด ${thNum(total)} เรื่อง${pages > 1 ? ` หน้า ${n} จาก ${pages}` : ''}: ${range} พร้อมคำพิพากษาย่อของแต่ละเรื่อง`;
  return out(res, 200, req.method === 'HEAD' ? '' : noindex(fillShell(shell, { slug, title, desc, crumb: `ปี พ.ศ. ${y}${n > 1 ? ` หน้า ${n}` : ''}`, mid: [['เรียกดูตามปี', '/precedents/year/']], main })), cache);
}

let shellCache = null;
async function getShell(req) {
  if (process.env.PX_SHELL_FILE) return fs.readFileSync(process.env.PX_SHELL_FILE, 'utf8');
  if (shellCache && Date.now() - shellCache.at < 10 * 60_000) return shellCache.text;
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
  const proto = /^(localhost|127\.)/.test(host) ? 'http' : 'https';
  const bases = [...new Set([ALLOWED_HOST.test(host) ? `${proto}://${host}` : '', SITE].filter(Boolean))];
  for (const b of bases) {
    try {
      const r = await fetch(`${b}/_px/precedent.html`, { signal: AbortSignal.timeout(4000) });
      if (r.ok) { const text = await r.text(); if (text.includes('@@PX_MAIN@@')) { shellCache = { text, at: Date.now() }; return text; } }
    } catch { /* ลองที่ถัดไป */ }
  }
  return null;
}

let indexCache = null;
/** ดัชนีลิงก์ข้อกฎหมาย/ขั้นตอน (dist/_px/law-index.json จาก build) — แคช 10 นาที ; โหลดไม่ได้ = ใช้ฉบับเก่าหรือ null (หน้ายังเปิดได้ แค่ไม่มีลิงก์ในบล็อกบริบท) */
async function getIndex(req) {
  if (process.env.PX_INDEX_FILE) { try { return JSON.parse(fs.readFileSync(process.env.PX_INDEX_FILE, 'utf8')); } catch { return null; } }
  if (indexCache && Date.now() - indexCache.at < 10 * 60_000) return indexCache.idx;
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
  const proto = /^(localhost|127\.)/.test(host) ? 'http' : 'https';
  for (const b of [...new Set([ALLOWED_HOST.test(host) ? `${proto}://${host}` : '', SITE].filter(Boolean))]) {
    try {
      const r = await fetch(`${b}/_px/law-index.json`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) { const idx = await r.json(); if (Array.isArray(idx?.laws)) { indexCache = { idx, at: Date.now() }; return idx; } }
    } catch { /* ลองที่ถัดไป */ }
  }
  return indexCache?.idx || null;
}

const out = (res, status, html, cache, extra = {}) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(html);
};
const plainPage = (title, msg) => `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title></head><body style="font-family:system-ui,sans-serif;max-width:40em;margin:12vh auto;padding:0 20px"><h1>${esc(title)}</h1><p>${esc(msg)}</p><p><a href="/precedents/">ค้นหาฎีกา</a> · <a href="/">หน้าแรก</a></p></body></html>`;

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return out(res, 405, plainPage('ไม่รองรับ', 'method not allowed'), 'no-store'); }
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('list')) {
    const p = getPool();
    if (!p) return out(res, 503, plainPage('ยังไม่พร้อมใช้งาน', 'ระบบอ่านฎีกายังไม่พร้อมใช้งาน ลองใหม่ภายหลัง'), 'no-store');
    try { return await listPage(req, res, p, q); } catch (e) {
      console.error('precedent list:', e.code || '', e.message);
      return out(res, 503, plainPage('ยังไม่พร้อมใช้งาน', 'โหลดรายการฎีกาไม่สำเร็จ ลองใหม่ภายหลัง'), 'no-store', { 'Retry-After': '600' });
    }
  }
  const slug = String(q.get('slug') || '').replace(/\/+$/, '');
  const docId = docIdFromSlug(slug);
  if (!docId || !/^[0-9a-z-]{3,80}$/i.test(slug)) return out(res, 404, plainPage('ไม่พบหน้านี้', 'ที่อยู่ของฎีกาไม่ถูกต้อง'), 'public, s-maxage=300');
  const p = getPool();
  if (!p) return out(res, 503, plainPage('ยังไม่พร้อมใช้งาน', 'ระบบอ่านฎีกายังไม่พร้อมใช้งาน (ยังไม่ได้ตั้งค่าฐานข้อมูล) ลองใหม่ภายหลัง'), 'no-store');
  try {
    const [shell, idx, an, r] = await Promise.all([getShell(req), req.method === 'HEAD' ? null : getIndex(req), req.method === 'HEAD' ? null : getAnalysis(req, docId).catch(() => null), p.query('select id, source_doc_id, case_no, year, case_type, headnote, full_text, sections, laws, litigants, judges, lower_courts, primary_court_nos, departments, canonical, canonical_doc_id from precedents_full where source_doc_id = $1', [docId])]);
    if (!shell) return out(res, 503, plainPage('ยังไม่พร้อมใช้งาน', 'โหลดแม่แบบหน้าไม่สำเร็จ ลองใหม่อีกครั้ง'), 'no-store');
    if (!r.rowCount) {
      const html = fillShell(shell, { slug, title: 'ไม่พบฎีกานี้ | LawCraft by PKT', desc: 'ไม่พบฎีกาที่ระบุ', crumb: 'ไม่พบฎีกา', main: '<h1>ไม่พบฎีกานี้</h1><p>ไม่พบฎีกาตามที่อยู่นี้ ลอง <a href="/precedents/">ค้นหาฎีกา</a> ใหม่อีกครั้ง</p>' }).replace('content="index,follow"', 'content="noindex,follow"');
      return out(res, 404, html, 'public, s-maxage=300');
    }
    const it = r.rows[0];
    // ระเบียนซ้ำของศาล (คดีเดียวกันหลายเวอร์ชัน) → เด้งไปหน้าระเบียนหลักของคดีนั้น ; slug ที่ส่วนหน้าไม่ตรง → เด้งไป URL หลักของระเบียนเดียวกัน
    const canonical = precedentSlug(it.case_no, it.year, it.canonical === false && it.canonical_doc_id ? it.canonical_doc_id : it.source_doc_id);
    if (slug !== canonical) return out(res, 301, '', `public, s-maxage=86400, ${SIE}`, { Location: `/precedents/${canonical}/` });
    const desc = trunc((an && an.summary) || it.headnote || `คำพิพากษาศาลฎีกาที่ ${it.case_no}/${it.year}`, 155);
    const extra = req.method === 'HEAD' ? {} : { ...(await linksFor(p, it).catch(() => ({}))) };
    if (req.method !== 'HEAD') extra.idx = idx;
    if (an) extra.analysis = an;
    let html = fillShell(shell, { slug: canonical, title: titleOf(it), desc, crumb: `${it.case_no}/${it.year}`, mid: [['เรียกดูตามปี', '/precedents/year/'], [`ปี พ.ศ. ${it.year}`, `/precedents/year/${it.year}/`]], main: renderMain(it, extra) });
    if (!isIndexable(it)) html = noindex(html);
    return out(res, 200, req.method === 'HEAD' ? '' : html, `public, s-maxage=86400, stale-while-revalidate=604800, ${SIE}`);
  } catch (e) {
    console.error('precedent page:', e.code || '', e.message);
    if (isDbDown(e)) return out(res, 503, plainPage('ปิดปรับปรุงชั่วคราว', 'ฐานข้อมูลฎีกาปิดปรับปรุงชั่วคราว ลองใหม่ภายหลัง'), 'no-store', { 'Retry-After': '3600' });
    if (e.code === '53300') return out(res, 503, plainPage('ผู้ใช้งานหนาแน่น', 'มีผู้ใช้งานหนาแน่นชั่วคราว ลองใหม่อีกครั้งในอีกสักครู่'), 'no-store', { 'Retry-After': '120' });
    return out(res, e.code === '57014' ? 504 : 500, plainPage('เกิดข้อผิดพลาด', 'โหลดฎีกาไม่สำเร็จ ลองใหม่อีกครั้ง'), 'no-store');
  }
}
