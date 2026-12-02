// sitemap แบบสร้างตอนมีคนขอ (Vercel serverless) — เป็น "sitemap index" ชี้ไปยังไฟล์ย่อย (vercel.json rewrite):
//   /sitemap.xml                 → ดัชนี: sitemap-pages.xml + sitemap-precedents-1..N.xml
//   /sitemap-pages.xml           → หน้าสาธารณะ + บทความ /articles/<slug>/ (ตั้งต้น + ที่แอดมินสร้าง/แก้/ซ่อนใน law_data 'content-articles')
//                                  + ผลงาน /portfolio/<slug>/ (law_data 'content-portfolio' เฉพาะ published && consent) + หน้าข้อมูลกฎหมายสถิต (seo-urls.json)
//   /sitemap-precedents-N.xml    → หน้าฎีกาแต่ละฉบับ (/precedents/<เลข>-<ปี>-<รหัส>/) จากฐาน Aiven ทีละ PRECEDENTS_PER_FILE รายการ
// หน้า/บทความอ่านไม่ได้ = คืนเท่าที่มี (หน้าหลักแบบตายตัว) ; ฐานฎีกาล่ม = 503 no-store ให้ CDN ใช้ฉบับเก่าในแคช (stale-if-error) แทน sitemap ที่ไม่มีฎีกา
// ค่า Supabase ด้านล่างเป็นค่าสาธารณะเดียวกับ public/js/config.js (คีย์ anon อ่านอย่างเดียวผ่าน RLS) — ห้ามใส่ service_role key
import { mergeIndex } from '../public/articles/merge.js';
import { publicItems } from '../public/portfolio/model.js';
import { getPool, precedentPath, STALE_IF_ERROR } from './_aiven.js';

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
    try { const j = await getJson(`${b}/${file}`); if (Array.isArray(j)) return j; } catch { /* ลองที่ถัดไป */ }
  }
  return [];
}
const staticIndex = (host) => staticList(host, 'articles-data/index.json');
/** หน้าข้อมูลกฎหมายสถิต (เขตอำนาจศาล/ข้อกฎหมาย/ขั้นตอน/ฎีกา) จาก scripts/build-seo-pages.js: [{path,lastmod,priority}] */
/** วันที่ deploy ล่าสุด (dist/build-info.json) — ไม่มี = ไม่ใส่ lastmod (ดีกว่าใส่วันที่ไม่จริง) */
async function buildDate(host) {
  for (const b of [...new Set([host ? `https://${host}` : '', SITE].filter(Boolean))]) {
    try { const j = await getJson(`${b}/build-info.json`); if (/^\d{4}-\d{2}-\d{2}$/.test(j?.date || '')) return j.date; } catch { /* ลองที่ถัดไป */ }
  }
  return '';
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

/** หน้าสาธารณะ + บทความ + ผลงาน + หน้าข้อมูลกฎหมายสถิต */
export async function pagesSitemap(host) {
  const today = await buildDate(host); // lastmod = วันที่ deploy จริง (ไม่ใช่วันนี้ทุกวัน) ; ไม่มีข้อมูล = ไม่ใส่
  const urls = [['/', today, 'weekly', '1.0'], ['/articles/', today, 'weekly', '0.8'], ['/portfolio/', today, 'weekly', '0.7'], ['/contact/', today, 'monthly', '0.6'], ['/privacy/', today, 'yearly', '0.3'], ['/service-fee/', today, 'monthly', '0.7']];
  try {
    const [idx, live, pf, seo] = await Promise.all([staticIndex(host), liveArticles(), livePortfolio(), seoUrls(host).catch(() => [])]);
    for (const a of mergeIndex(idx, live)) {
      if (a?.slug) urls.push([`/articles/${encodeURIComponent(a.slug)}/`, today, 'monthly', '0.7']);
    }
    // ผลงาน: เฉพาะ published && consent (publicItems คัดให้) — lastmod = วันนี้ (เวลาไทย) เหมือนทุก URL ใน sitemap
    for (const it of publicItems(pf)) {
      if (it?.slug) urls.push([`/portfolio/${encodeURIComponent(it.slug)}/`, today, 'monthly', '0.6']);
    }
    // หน้าสถิตจากชุดข้อมูลกฎหมาย: เรียงตามความสำคัญ (priority มากไปน้อย) ต่อท้ายหน้าหลัก/บทความ
    const have = new Set(urls.map((u) => u[0]));
    const extra = (Array.isArray(seo) ? seo : []).filter((u) => typeof u?.path === 'string' && u.path.startsWith('/') && !have.has(u.path))
      .map((u) => [u.path, day(u.lastmod, today), 'monthly', /^[01](\.\d)?$/.test(String(u.priority)) ? String(u.priority) : '0.5'])
      .sort((a, b) => Number(b[3]) - Number(a[3]));
    urls.push(...extra);
  } catch { /* เหลือเฉพาะหน้าหลัก */ }
  // หน้าเรียกดูฎีกาตามปี (/precedents/year/ + หน้าแรกของแต่ละปี) — ลิงก์ภายในไปถึงหน้าฎีกาทุกเรื่อง ; ฐานอ่านไม่ได้ = ข้าม
  try {
    const p = getPool();
    if (p) {
      const r = await p.query('select distinct year from precedents_full where canonical order by 1 desc');
      urls.push(['/precedents/year/', today, 'monthly', '0.6'], ...r.rows.map((x) => [`/precedents/year/${Number(x.year)}/`, '', 'monthly', '0.5']));
    }
  } catch { /* ข้าม */ }
  return urlset(urls);
}

/** ฎีกาคัดเด่นใน sitemap: เฉพาะระเบียนหลักที่มีย่อยาวและข้อความมาก เรียงปีใหม่สุดก่อน สูงสุด FEATURED_MAX เรื่อง
 *  (ฎีกาที่เหลือ ~38,000 เรื่องยังเปิดอ่าน/ติดดัชนีได้และเข้าถึงจากหน้าเรียกดูตามปี แต่ไม่ดัน sitemap ให้ Google เสียงบ crawl) */
export const FEATURED_MAX = 5000;
const FEATURED = `canonical and full_text is not null and pg_column_size(full_text) >= 3000 and ${NOT_THIN}`;

/** มีฎีกาคัดเด่นหรือไม่ (0 = ยังไม่ได้ตั้งค่าฐาน) — ฐานล่ม/อ่านไม่ได้ = โยนข้อผิดพลาด (handler ตอบ 503 ให้ CDN ใช้ฉบับเก่า) */
export async function precedentCount() {
  const p = getPool();
  if (!p) return 0;
  const r = await p.query(`select 1 as x from precedents_full where ${FEATURED} limit 1`);
  return r.rowCount ? 1 : 0;
}

/** ไฟล์ฎีกา: มีไฟล์เดียว (n=1) = ฎีกาคัดเด่น ; ไม่ใส่ lastmod เพราะเนื้อหาฎีกาไม่เปลี่ยน (วันที่ไม่จริงทำให้ Google เลิกเชื่อวันที่) */
export async function precedentsSitemap(n) {
  const rows = [];
  const p = getPool();
  if (p && n === 1) {
    const r = await p.query(`select source_doc_id, case_no, year from precedents_full where ${FEATURED} order by year desc, id desc limit $1`, [FEATURED_MAX]);
    for (const x of r.rows) rows.push([precedentPath(x.case_no, x.year, x.source_doc_id), '', '', '0.5']);
  }
  return urlset(rows);
}

/** ดัชนี sitemap: ไฟล์หน้าหลัก (มาก่อน) + ไฟล์ฎีกาคัดเด่น */
export async function indexSitemap(host) {
  const today = await buildDate(host);
  const n = await precedentCount();
  const files = ['/sitemap-pages.xml'];
  if (n) files.push('/sitemap-precedents-1.xml');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((f) => `  <sitemap><loc>${xml(SITE + f)}</loc>${today ? `<lastmod>${today}</lastmod>` : ''}</sitemap>`).join('\n')}\n</sitemapindex>\n`;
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
    else if (part === 'precedents') { body = await precedentsSitemap(n); cache = `s-maxage=86400, stale-while-revalidate=604800, ${STALE_IF_ERROR}`; } // ฎีกาเปลี่ยนไม่บ่อย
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
