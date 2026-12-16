// sitemap แบบสร้างตอนมีคนขอ (Vercel serverless) — เป็น "sitemap index" ชี้ไปยังไฟล์ย่อย (vercel.json rewrite):
//   /sitemap.xml                 → ดัชนี: sitemap-pages.xml + sitemap-precedents-1..N.xml
//   /sitemap-pages.xml           → หน้าสาธารณะ + บทความ /articles/<slug>/ (ตั้งต้น + ที่แอดมินสร้าง/แก้/ซ่อนใน law_data 'content-articles')
//                                  + ผลงาน /portfolio/<slug>/ (law_data 'content-portfolio' เฉพาะ published && consent) + หน้าข้อมูลกฎหมายสถิต (seo-urls.json)
//   /sitemap-precedents-N.xml    → หน้าฎีกาแต่ละฉบับ (/precedents/<เลข>-<ปี>-<รหัส>/) จากฐาน Aiven ทีละ PER_FILE รายการ — ทุกฉบับที่ index ได้ (ระเบียนหลัก + ไม่บาง) ; ไฟล์หน้าหลักมาก่อนในดัชนีเสมอ
// lastmod = วันที่แก้เนื้อหาจริงเท่านั้น: หน้าหลัก = วันที่ commit ล่าสุดของไฟล์ต้นทาง (data/lastmod.json จาก scripts/lastmod.js) · บทความ = ฟิลด์ updated · ผลงาน = updatedAt
//   หน้าข้อมูลกฎหมาย = วันที่ตรวจข้อมูล (seo-urls.json) · ฎีกา = retrieved_at ของแต่ละแถว (วันที่ดึงจากแหล่งศาล — ตารางนี้ไม่มี updated_at; created_at คือวันที่โหลดเข้าฐาน)
//   ดัชนี: lastmod ของ sitemap-pages.xml = วันล่าสุดในไฟล์หน้า ; ของ sitemap-precedents-N.xml = max(retrieved_at) ของชิ้นนั้น (คำสั่งเดียว) · หน้ารายปีไม่ใส่ · ไม่ใช้วัน build/วันปัจจุบันแทน และไม่ปล่อยว่างในดัชนี
// หน้า/บทความอ่านไม่ได้ = คืนเท่าที่มี (หน้าหลักแบบตายตัว) ; ฐานฎีกาล่ม = 503 no-store ให้ CDN ใช้ฉบับเก่าในแคช (stale-if-error) แทน sitemap ที่ไม่มีฎีกา
// ค่า Supabase ด้านล่างเป็นค่าสาธารณะเดียวกับ public/js/config.js (คีย์ anon อ่านอย่างเดียวผ่าน RLS) — ห้ามใส่ service_role key
import { mergeIndex } from '../public/articles/merge.js';
import { publicItems } from '../public/portfolio/model.js';
import { getPool, precedentPath, STALE_IF_ERROR } from './_aiven.js';
import { PRECEDENTS_IN_SITEMAP, inSitemap } from '../shared/sitemap-policy.js';
import * as ANALYSIS from './_analysis-ids.js';

/** ฎีกาที่มีบทสรุป/วิเคราะห์ (หน้าเดียวกับที่ api/precedent.js เปิด index): [[path, dateModified]] จาก build */
export const analysisRows = () => (ANALYSIS.PAGES || []).map(([p, d]) => [p, dayOf(d), '', '0.6']);

const SB_URL = process.env.SUPABASE_URL || 'https://rertcaxuqeuytleaqqft.supabase.co';
const SB_ANON = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJlcnRjYXh1cWV1eXRsZWFxcWZ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTExMTk2NjgsImV4cCI6MjEwNjY5NTY2OH0.CtIOkb9shagUgYXb2X5CkiZkRto-JZJpQz4xpcUpgbM';
const SITE = (process.env.SITE_URL || 'https://www.law-craft.co').replace(/\/$/, ''); // ให้ตรงกับ scripts/build-static.js
const TIMEOUT = 4000;
// ฎีกาที่ข้อความย่อบางมากไม่ลงดัชนี (หน้าเป็น noindex — api/precedent.js isThin) จึงไม่ใส่ใน sitemap ; ใช้ pg_column_size (ไม่ต้องคลายข้อมูลใหญ่) ≈ 900 ไบต์ = ~300 ตัวอักษรไทย
export const NOT_THIN = 'coalesce(pg_column_size(headnote), 0) + coalesce(pg_column_size(full_text), 0) >= 900';

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const day = (s, fallback) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : fallback);
const urlset = (rows) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.map(([p, m, f, pr]) => `  <url><loc>${xml(SITE + p)}</loc>${m ? `<lastmod>${m}</lastmod>` : ''}${f ? `<changefreq>${f}</changefreq>` : ''}${pr ? `<priority>${pr}</priority>` : ''}</url>`).join('\n')}\n</urlset>\n`;

async function getJson(url, init = {}) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** ไฟล์ JSON (อาร์เรย์) ที่ build ไว้ในไซต์เดียวกัน เช่น articles-data/index.json, seo-urls.json (ถ้าอ่านไม่ได้ ลองโดเมนหลัก) */
async function staticList(host, file) {
  const bases = [host ? `https://${host}` : '', SITE].filter(Boolean);
  for (const b of [...new Set(bases)]) {
    try { const j = await getJson(`${b}/${file}`); if (j && typeof j === 'object') return j; } catch { /* ลองที่ถัดไป */ }
  }
  return [];
}
const staticIndex = (host) => staticList(host, 'articles-data/index.json');
/** หน้าข้อมูลกฎหมายสถิต (เขตอำนาจศาล/ข้อกฎหมาย/ขั้นตอน/ฎีกา) จาก scripts/build-seo-pages.js: [{path,lastmod,priority}] */
// วันที่ตามเวลาไทย (UTC+7 ไม่มีเวลาออมแสง) คำนวณตรง — ห้ามใช้ toLocaleDateString(timeZone) ต่อแถว:
// ช้ามาก (~0.1 ms/ครั้ง) sitemap ฎีกา 10,000 แถวใช้ CPU ~1 วินาที จน Cloudflare Worker ตอบ 503 (error 1102 เกินโควตา CPU)
const BKK_MS = 7 * 3600e3;
const bkkDay = (ms) => new Date(ms + BKK_MS).toISOString().slice(0, 10);
const TODAY = () => bkkDay(Date.now());
/** วันที่ (YYYY-MM-DD, เวลาไทย) จากสตริงวันที่/ISO — ผิดรูปแบบหรืออยู่ในอนาคต = '' (ไม่แต่งวันที่) */
export function dayOf(v) {
  let d = '';
  if (v instanceof Date) { if (!isNaN(v)) d = bkkDay(v.getTime()); }
  else {
    const t = String(v || '').trim();
    d = /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : '';
    if (!d && /^\d{4}-\d{2}-\d{2}T/.test(t)) { const x = new Date(t); if (!isNaN(x)) d = bkkDay(x.getTime()); }
  }
  return d && d <= TODAY() ? d : '';
}
export const maxDay = (...ds) => ds.map(dayOf).filter(Boolean).sort().pop() || '';
/** data/lastmod.json (สร้างโดย scripts/lastmod.js จาก git log ของไฟล์ต้นทางแต่ละหน้า) ที่ build ไว้ใน dist/lastmod.json — อ่านไม่ได้ = {} (ไม่ใส่ lastmod ดีกว่าใส่วันที่ไม่จริง) */
async function pageDates(host) {
  try { const j = await staticList(host, 'lastmod.json'); return j && typeof j === 'object' && j.pages ? j.pages : {}; } catch { return {}; }
}
const seoUrls = (host) => staticList(host, 'seo-urls.json');

async function liveArticles() {
  try {
    const rows = await getJson(`${SB_URL}/rest/v1/law_data?select=data&key=eq.content-articles`, { headers: { apikey: SB_ANON, Authorization: `Bearer ${SB_ANON}` } });
    return rows?.[0]?.data || {};
  } catch { return {}; }
}
/** ผลงานทั้งหมดจากหลังบ้าน (law_data 'content-portfolio') — คัดเฉพาะที่เผยแพร่ได้ด้วย publicItems() ตอนใช้ (อ่านไม่ได้ = {}) */
async function livePortfolio() {
  try {
    const rows = await getJson(`${SB_URL}/rest/v1/law_data?select=data&key=eq.content-portfolio`, { headers: { apikey: SB_ANON, Authorization: `Bearer ${SB_ANON}` } });
    return rows?.[0]?.data || {};
  } catch { return {}; }
}

/** หน้าหลัก/เครื่องมือที่ต้องมาก่อนในไฟล์ (ลำดับ = ความสำคัญ) — ฮับข้อมูลกฎหมายใช้ lastmod จาก seo-urls.json ส่วนที่เหลือจาก data/lastmod.json */
const CORE_ORDER = ['/', '/jurisdiction/', '/laws/', '/procedure/', '/precedents/', '/precedents/year/', '/articles/', '/service-fee/', '/portfolio/', '/contact/', '/consult/', '/privacy/'];
const CORE_META = { '/': ['weekly', '1.0'], '/jurisdiction/': ['monthly', '0.9'], '/laws/': ['monthly', '0.9'], '/procedure/': ['monthly', '0.9'], '/precedents/': ['monthly', '0.9'], '/precedents/year/': ['monthly', '0.6'], '/articles/': ['weekly', '0.8'], '/service-fee/': ['monthly', '0.7'], '/portfolio/': ['weekly', '0.7'], '/contact/': ['monthly', '0.6'], '/consult/': ['monthly', '0.5'], '/privacy/': ['yearly', '0.3'] };

/** รายการหน้าทั้งหมดของ sitemap-pages.xml: [[path, lastmod, changefreq, priority]] (ฐานฎีกาอ่านไม่ได้ = ไม่มีหน้ารายปี) */
export async function pageRows(host, { years = true } = {}) {
  const dates = await pageDates(host);
  const rows = [];
  let idx = [], live = {}, pf = {}, seo = [];
  try { [idx, live, pf, seo] = await Promise.all([staticIndex(host), liveArticles(), livePortfolio(), seoUrls(host).catch(() => [])]); } catch { /* เหลือเฉพาะหน้าหลัก */ }
  const seoList = Array.isArray(seo) ? seo.filter((u) => typeof u?.path === 'string' && u.path.startsWith('/') && inSitemap(u.path)) : []; // หน้าย่อยข้อกฎหมาย/ขั้นตอน/ฎีกาไม่ส่ง (shared/sitemap-policy.js)
  const seoBy = new Map(seoList.map((u) => [u.path, u]));
  const arts = Array.isArray(idx) ? mergeIndex(idx, live).filter((a) => a?.slug) : [];
  const artMod = (a) => dayOf(a.updated) || dayOf(a.updatedAt);
  let pubs = [];
  try { pubs = publicItems(pf); } catch { /* ข้าม */ }
  const rawPf = new Map((Array.isArray(pf?.items) ? pf.items : []).map((i) => [String(i?.id), i]));
  const pfMod = (it) => { const r = rawPf.get(String(it.id)); return dayOf(r?.updatedAt) || dayOf(r?.createdAt); }; // ใช้ค่าดิบ — cleanItem เติม "ตอนนี้" ให้ถ้าไม่มี
  const have = new Set();
  const push = (p, m, f, pr) => { if (have.has(p)) return; have.add(p); rows.push([p, m, f, pr]); };
  for (const p of CORE_ORDER) {
    if (p === '/precedents/year/') continue; // ใส่ต่อท้ายเมื่อรู้ว่ามีฐานฎีกา (ด้านล่าง)
    const sd = seoBy.get(p);
    if (/^\/(jurisdiction|laws|procedure|precedents)\/$/.test(p) && !sd) continue; // ฮับที่ build ไม่ผ่านเกณฑ์เนื้อหา = ไม่ใส่
    let m = maxDay(sd?.lastmod, dates[p]);
    if (p === '/articles/') m = maxDay(m, ...arts.map(artMod));
    if (p === '/portfolio/') m = maxDay(m, ...pubs.map(pfMod));
    push(p, m, CORE_META[p][0], CORE_META[p][1]);
  }
  for (const a of arts) push(`/articles/${encodeURIComponent(a.slug)}/`, artMod(a), 'monthly', '0.7');
  // หน้าแบ่งหน้าบทความ (/articles/page/N/ สร้างตอน build เมื่อมีเกิน 12 บทความ) — ใส่ตามจำนวนบทความที่แสดงจริงตอนนี้
  for (let n = 2; n <= Math.ceil(arts.length / 12); n++) push(`/articles/page/${n}/`, maxDay(...arts.map(artMod)), 'weekly', '0.5');
  for (const it of pubs) if (it?.slug) push(`/portfolio/${encodeURIComponent(it.slug)}/`, pfMod(it), 'monthly', '0.6');
  // หน้าข้อมูลกฎหมายสถิต: เรียงตามความสำคัญ (priority มากไปน้อย) lastmod = วันที่ตรวจข้อมูลของชุดข้อมูลนั้น (seo-urls.json)
  for (const u of [...seoList].sort((x, y) => Number(y.priority) - Number(x.priority))) push(u.path, dayOf(u.lastmod), 'monthly', /^[01](\.\d)?$/.test(String(u.priority)) ? String(u.priority) : '0.5');
  // หน้าเรียกดูฎีกาตามปี (ลิงก์ภายในถึงฎีกาทุกเรื่อง): ไม่ใส่ lastmod — ฐานฎีกาไม่มีวันที่แก้ไขของรายการในปีนั้นที่เชื่อถือได้ ; ฐานอ่านไม่ได้ = ข้าม
  try {
    const p = years && PRECEDENTS_IN_SITEMAP ? getPool() : null;
    if (p) {
      const r = await p.query('select distinct year from precedents_full where canonical order by 1 desc');
      push('/precedents/year/', '', CORE_META['/precedents/year/'][0], CORE_META['/precedents/year/'][1]);
      for (const x of r.rows) push(`/precedents/year/${Number(x.year)}/`, '', 'monthly', '0.5');
    }
  } catch { /* ข้าม */ }
  return rows;
}
export async function pagesSitemap(host) { return urlset(await pageRows(host)); }

/** ฎีกาที่เข้า sitemap: ระเบียนหลัก (canonical) ที่ข้อความไม่บาง — ตรงกับที่หน้าฎีกาเปิด index (บาง = noindex จึงไม่ใส่) */
export const INDEXABLE = `canonical and ${NOT_THIN}`;
/** จำนวน URL ต่อไฟล์ (≤ 50,000 ตามข้อกำหนด; 10,000 ให้ฟังก์ชัน serverless ตอบทันเวลา) และเพดานรวม (0 = ไม่จำกัด; ใช้ถอยกลับได้ทันทีโดยตั้ง SITEMAP_PRECEDENTS_MAX=5000) */
// ไฟล์ละ 2,000 URL (เดิม 10,000): Cloudflare Worker แผนฟรีจำกัด CPU ~10 ms ต่อคำขอ — ไฟล์เล็กสร้างทันในโควตา ไม่ตอบ 503 (error 1102)
export const PER_FILE = Math.min(50000, Math.max(1000, parseInt(process.env.SITEMAP_PRECEDENTS_PER_FILE || '2000', 10) || 2000));
export const CAP = Math.max(0, parseInt(process.env.SITEMAP_PRECEDENTS_MAX || '0', 10) || 0);
/** จำนวนไฟล์ฎีกาจากจำนวนฎีกา */
export const fileCount = (total, per = PER_FILE, cap = CAP) => Math.ceil((cap ? Math.min(total, cap) : total) / per);

/** จำนวนฎีกาที่ index ได้ (0 = ยังไม่ได้ตั้งค่าฐาน) — ฐานล่ม/อ่านไม่ได้ = โยนข้อผิดพลาด (handler ตอบ 503 ให้ CDN ใช้ฉบับเก่า) */
export async function precedentTotal() {
  const p = getPool();
  if (!p) return 0;
  const r = await p.query(`select count(*)::int as n from precedents_full where ${INDEXABLE}`);
  return r.rows[0]?.n || 0;
}

/** ไฟล์ฎีกาที่ n (1..N) — เรียงตาม id (คงที่ระหว่างรอบโหลด) ; lastmod ราย URL = retrieved_at ; เกินจำนวนไฟล์ = null (404) */
export async function precedentsSitemap(n) {
  if (!PRECEDENTS_IN_SITEMAP) { const rows = analysisRows(); return n === 1 && rows.length ? urlset(rows) : null; } // ส่งเฉพาะฎีกาที่มีบทวิเคราะห์ (ไฟล์เดียว)
  const p = getPool();
  if (!p) return n === 1 ? urlset([]) : null;
  const total = await precedentTotal();
  if (n > Math.max(1, fileCount(total))) return null;
  const limit = CAP ? Math.max(0, Math.min(PER_FILE, CAP - (n - 1) * PER_FILE)) : PER_FILE;
  const r = await p.query(`select source_doc_id, case_no, year, retrieved_at from precedents_full where ${INDEXABLE} order by id limit $1 offset $2`, [limit, (n - 1) * PER_FILE]);
  // lastmod = retrieved_at รายแถว (วันตามเวลาไทย) — ไม่มี updated_at; ไม่ใส่ถ้าแปลงวันที่ไม่ได้
  return urlset(r.rows.map((x) => [precedentPath(x.case_no, x.year, x.source_doc_id), dayOf(x.retrieved_at), '', '0.5']));
}

/** max(retrieved_at) ของแต่ละไฟล์ฎีกา — ชุดเดียวกับ order by id แล้วแบ่งทีละ PER_FILE (คำสั่งเดียวทั้งชุด ใช้ในดัชนี) */
export async function precedentChunkMods(total) {
  const p = getPool();
  const n = fileCount(total);
  if (!p || n < 1) return [];
  const cap = CAP ? Math.min(total, CAP) : total;
  const r = await p.query(
    `with ranked as (
       select retrieved_at, row_number() over (order by id) as rn
       from precedents_full where ${INDEXABLE}
     )
     select ((rn - 1) / $1)::int as chunk, max(retrieved_at) as m
     from ranked
     where rn <= $2
     group by 1
     order by 1`,
    [PER_FILE, cap],
  );
  const mods = Array.from({ length: n }, () => '');
  for (const row of r.rows) {
    const i = Number(row.chunk);
    if (i >= 0 && i < n) mods[i] = dayOf(row.m);
  }
  return mods;
}

/** ดัชนี sitemap: ไฟล์หน้าหลัก (มาก่อน) แล้วไฟล์ฎีกา 1..N — lastmod ครบทุกไฟล์จากวันที่จริงของชุดนั้น (ไฟล์หน้า = วันล่าสุดในไฟล์, ไฟล์ฎีกา = max(retrieved_at) ของชิ้นนั้น) ไม่ใช้วันปัจจุบันแทน และไม่ปล่อยว่าง */
export async function indexSitemap(host) {
  const total = PRECEDENTS_IN_SITEMAP ? await precedentTotal() : 0;
  const [rows, chunkMods] = await Promise.all([
    pageRows(host, { years: false }),
    total ? precedentChunkMods(total) : Promise.resolve([]),
  ]);
  const pagesMod = maxDay(...rows.map((r) => r[1]));
  if (!pagesMod) throw new Error('sitemap index: ไม่มี lastmod จริงของไฟล์หน้า');
  const files = [['/sitemap-pages.xml', pagesMod]];
  const anMod = PRECEDENTS_IN_SITEMAP ? '' : maxDay(...analysisRows().map((r) => r[1]));
  if (anMod) files.push(['/sitemap-precedents-1.xml', anMod]);
  const n = fileCount(total);
  for (let i = 0; i < n; i++) {
    const m = chunkMods[i];
    if (!m) throw new Error(`sitemap index: ไม่มี lastmod ของไฟล์ฎีกาที่ ${i + 1}`);
    files.push([`/sitemap-precedents-${i + 1}.xml`, m]);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map(([f, m]) => `  <sitemap><loc>${xml(SITE + f)}</loc><lastmod>${m}</lastmod></sitemap>`).join('\n')}\n</sitemapindex>\n`;
}

/** แยกว่าขอไฟล์ไหน: จาก query (?part=pages | ?part=precedents&n=3) หรือจากพาธเดิม (/sitemap-precedents-3.xml) */
export function partOf(req) {
  const raw = String(req?.url || '');
  const u = new URL(raw, 'http://x');
  const part = u.searchParams.get('part') || '';
  if (part === 'pages' || /\/sitemap-pages\.xml$/.test(u.pathname)) return { part: 'pages' };
  const m = /\/sitemap-precedents-(\d+)\.xml$/.exec(u.pathname);
  if (part === 'precedents' || m) return { part: 'precedents', n: Math.max(1, parseInt(u.searchParams.get('n') || (m ? m[1] : '1'), 10) || 1) };
  return { part: 'index' };
}

export default async function handler(req, res) {
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  const { part, n } = partOf(req);
  let body, cache = `s-maxage=600, stale-while-revalidate=86400, ${STALE_IF_ERROR}`;
  try {
    if (part === 'pages') body = await pagesSitemap(host);
    else if (part === 'precedents') { body = await precedentsSitemap(n); if (body === null) { res.statusCode = 404; res.setHeader('Cache-Control', 'public, s-maxage=300'); res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.end('no such sitemap'); } cache = `s-maxage=86400, stale-while-revalidate=604800, ${STALE_IF_ERROR}`; } // ฎีกาเปลี่ยนไม่บ่อย
    else { body = await indexSitemap(host); cache = `s-maxage=3600, stale-while-revalidate=86400, ${STALE_IF_ERROR}`; }
  } catch (e) {
    // ฐานฎีกาล่ม: 503 + no-store → CDN ส่งฉบับเก่าที่แคชไว้ (stale-if-error) ; บอทค้นหาเข้าใจ 503 ว่าชั่วคราว ไม่ลบ URL ออกจากดัชนี
    console.error('sitemap:', e?.code || '', e?.message);
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '3600');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('sitemap temporarily unavailable');
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(body);
}
