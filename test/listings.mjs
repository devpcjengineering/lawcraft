// ตรวจรายการผลงาน/บทความที่สร้างตอน build (scripts/build-listings.js) — ใช้ข้อมูลจำลองในโฟลเดอร์ชั่วคราว ไม่ต่อเน็ต ไม่แตะ dist/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildListings, buildArticlePages } from '../scripts/build-listings.js';
import { ARTICLES_PAGE_SIZE } from '../shared/post-seo.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const bad = (m) => { fails++; console.error('  ✗ ' + m); };
const SITE = 'https://www.law-craft.co';
const mk = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-list-'));
  for (const f of ['articles', 'portfolio']) { fs.mkdirSync(path.join(d, f)); fs.copyFileSync(path.join(root, 'public', f, 'index.html'), path.join(d, f, 'index.html')); }
  return d;
};
// 1) ไม่มีผลงาน: ข้อความ “กำลังรวบรวมผลงาน” ไม่แต่งรายการ ไม่มีข้อความ JS
{
  const d = mk();
  const r = await buildListings({ dist: d, site: SITE, live: { portfolio: {}, articles: {} } });
  const h = fs.readFileSync(path.join(d, 'portfolio/index.html'), 'utf8');
  if (!h.includes('กำลังรวบรวมผลงาน') || /class="pf-card/.test(h) || /ต้องเปิดใช้ JavaScript/.test(h)) bad('ผลงานว่าง: ข้อความไม่ถูกต้อง');
  // จำนวนหน้าตามจำนวนบทความจริง: หน้าเดียว = ไม่มี pager ; หลายหน้า = มี pager
  const wantPages = Math.max(1, Math.ceil(r.articles.length / ARTICLES_PAGE_SIZE));
  const hasPager = /class="ar-pager"/.test(fs.readFileSync(path.join(d, 'articles/index.html'), 'utf8'));
  if (r.pages !== wantPages || hasPager !== (wantPages > 1)) bad(`บทความ ${r.articles.length} รายการต้องมี ${wantPages} หน้า (pager ${wantPages > 1 ? 'มี' : 'ไม่มี'})`);
  if (!/href="\/articles\/[a-z0-9-]+\//.test(fs.readFileSync(path.join(d, 'articles/index.html'), 'utf8'))) bad('ไม่มีลิงก์บทความ');
}
// 2) มีผลงานที่เผยแพร่ + ยินยอม เท่านั้นที่แสดง
{
  const d = mk();
  const mkItem = (id, o = {}) => ({ id, slug: id, title: `ผลงาน ${id}`, category: 'ฉ้อโกง', summary: 'สรุปเรื่อง', body: ['ก'], consent: true, published: true, ...o });
  await buildListings({ dist: d, site: SITE, live: { portfolio: { items: [mkItem('aaa1'), mkItem('bbb2', { published: false }), mkItem('ccc3', { consent: false })], order: ['aaa1', 'bbb2', 'ccc3'] }, articles: {} } });
  const h = fs.readFileSync(path.join(d, 'portfolio/index.html'), 'utf8');
  if (!h.includes('href="/portfolio/aaa1/"') || h.includes('bbb2') || h.includes('ccc3')) bad('ผลงาน: ต้องแสดงเฉพาะ published && consent');
  if (!h.includes('"@type":"ItemList"')) bad('ผลงาน: ไม่มี ItemList');
}
// 3) บทความเกิน 12 → หน้า /articles/page/2/
{
  const d = mk();
  const items = {};
  for (let i = 1; i <= 5; i++) items[`extra-${i}`] = { slug: `extra-${i}`, title: `เพิ่ม ${i}`, category: 'ภาพรวม', subtitle: 'ทดสอบ' };
  const r = await buildListings({ dist: d, site: SITE, live: { portfolio: {}, articles: { items } } });
  if (r.pages !== 2) bad(`ต้องมี 2 หน้า (ได้ ${r.pages})`);
  const made = buildArticlePages({ dist: d, site: SITE, articles: r.articles, pages: r.pages });
  if (made.join() !== '/articles/page/2/') bad('ต้องสร้าง /articles/page/2/');
  const p1 = fs.readFileSync(path.join(d, 'articles/index.html'), 'utf8'), p2 = fs.readFileSync(path.join(d, 'articles/page/2/index.html'), 'utf8');
  if ((p1.match(/class="ar-card"/g) || []).length !== 12 || (p2.match(/class="ar-card"/g) || []).length !== r.articles.length - 12) bad('จำนวนการ์ดต่อหน้าไม่ถูก');
  if (!p1.includes('rel="next"') || !p2.includes('rel="prev"') || !p2.includes(`<link rel="canonical" href="${SITE}/articles/page/2/">`) || !p2.includes('data-page="2"')) bad('หน้า 2: canonical/prev/next/data-page ไม่ครบ');
  if (!/<title>[^<]*หน้า 2<\/title>/.test(p2)) bad('หน้า 2: title ไม่มีเลขหน้า');
}
if (fails) { console.error(`listings: ไม่ผ่าน ${fails}`); process.exit(1); }
console.log('listings: ผ่านทั้งหมด');
