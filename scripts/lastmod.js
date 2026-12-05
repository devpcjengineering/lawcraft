// lastmod ของหน้าหลัก = วันที่ (เวลาไทย) ของ commit ล่าสุดที่แก้ไฟล์ต้นทางของหน้านั้น — ไม่ใช่วัน build
// ใช้: `npm run lastmod` (หลัง commit โค้ด/เนื้อหาหน้า) → เขียน data/lastmod.json แล้ว commit ไฟล์นี้ ; build (Vercel ไม่มี .git ที่เชื่อถือได้ — clone แบบตื้น) คัดลอกไฟล์นี้ไป dist/lastmod.json
// api/sitemap.js อ่าน dist/lastmod.json ; test/lastmod.mjs ตรวจว่าไฟล์ไม่ล้าหลัง git
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** path ของหน้า → ไฟล์/โฟลเดอร์ต้นทางที่ถ้าเปลี่ยนแปลว่าเนื้อหาหน้าเปลี่ยน */
export const SOURCES = {
  '/': ['public/index.html'],
  // ฮับข้อมูลกฎหมายสร้างจากแม่แบบ (HTML เปลี่ยนเมื่อแม่แบบเปลี่ยน) — api/sitemap.js ใช้ค่าที่ใหม่กว่าระหว่างนี้กับวันที่ตรวจข้อมูล (seo-urls.json)
  '/jurisdiction/': ['scripts/build-seo-pages.js', 'scripts/seo-template.js'],
  '/laws/': ['scripts/build-seo-pages.js', 'scripts/seo-template.js'],
  '/procedure/': ['scripts/build-seo-pages.js', 'scripts/seo-template.js'],
  '/precedents/': ['scripts/build-seo-pages.js', 'scripts/seo-template.js'],
  '/articles/': ['public/articles', 'data/articles'],
  '/portfolio/': ['public/portfolio'],
  '/contact/': ['public/contact'],
  '/consult/': ['public/consult'],
  '/privacy/': ['public/privacy'],
  '/service-fee/': ['public/service-fee', 'data/service-fees'],
};

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', env: { ...process.env, TZ: 'Asia/Bangkok' }, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
/** วันที่ commit ล่าสุดที่แตะ paths (YYYY-MM-DD เวลาไทย) หรือ '' ถ้าไม่มีประวัติ */
export const gitDay = (paths) => { try { return git('log', '-1', '--format=%cd', '--date=format-local:%Y-%m-%d', '--', ...paths.filter((p) => fs.existsSync(path.join(root, p)))); } catch { return ''; } };
export const isShallow = () => { try { return git('rev-parse', '--is-shallow-repository') !== 'false'; } catch { return true; } };

export function compute() {
  const pages = {};
  for (const [p, src] of Object.entries(SOURCES)) { const d = gitDay(src); if (d) pages[p] = d; }
  return pages;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (isShallow()) { console.error('lastmod: repo ตื้น/ไม่มี git — ไม่เขียนทับ data/lastmod.json'); process.exit(1); }
  const out = path.join(root, 'data', 'lastmod.json');
  fs.writeFileSync(out, JSON.stringify({ note: 'วันที่ commit ล่าสุดของไฟล์ต้นทางแต่ละหน้า (เวลาไทย) — สร้างโดย scripts/lastmod.js', pages: compute() }, null, 2) + '\n');
  console.log('lastmod: เขียน data/lastmod.json', compute());
}
