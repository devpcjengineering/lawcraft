// ตรวจคุณภาพหน้า SEO ที่ build ไว้ใน dist/ (scripts/build-seo-pages.js): H1/title/description/canonical/JSON-LD/ลิงก์ภายใน/หน้าบาง/seo-urls.json/sitemap
// ถ้ายังไม่มี dist/seo-urls.json จะรัน `node scripts/build-static.js` ให้ก่อน
import fs from 'node:fs';
import { PRECEDENTS_IN_SITEMAP, inSitemap } from '../shared/sitemap-policy.js';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const SITE = (process.env.SITE_URL || 'https://www.law-craft.co').replace(/\/$/, '');
const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
if (!fs.existsSync(path.join(dist, 'seo-urls.json'))) {
  console.log('seo: ยังไม่มี dist/seo-urls.json — รัน build ก่อน');
  execFileSync(process.execPath, [path.join(root, 'scripts/build-static.js')], { cwd: root, stdio: 'inherit' });
}

let fails = 0;
const bad = (m) => { fails++; if (fails <= 60) console.error('  ✗ ' + m); };
const read = (p) => fs.readFileSync(path.join(dist, p), 'utf8');
const plain = (h) => h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const SECTIONS = ['jurisdiction', 'laws', 'procedure', 'precedents'];

const urls = JSON.parse(read('seo-urls.json'));
const listed = new Set(urls.map((u) => u.path));
if (listed.size !== urls.length) bad('seo-urls.json มีพาธซ้ำ');
for (const u of urls) {
  if (!/^\/[a-z0-9\-]+\/([a-z0-9\-]+\/){0,2}$/.test(u.path)) bad(`พาธไม่เป็น ASCII ตามแบบ: ${u.path}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(u.lastmod)) bad(`lastmod ผิดรูปแบบ: ${u.path}`);
  if (/^\/(workspace|admin|api)\b/.test(u.path)) bad(`พาธชนกับเส้นทางระบบ: ${u.path}`);
}
if (urls.some((u, i) => i && Number(urls[i - 1].priority) < Number(u.priority))) bad('seo-urls.json ไม่ได้เรียงตาม priority');

// หน้าทั้งหมดใต้โฟลเดอร์ใหม่ต้องอยู่ใน seo-urls.json และกลับกัน
const onDisk = [];
(function walk(d, rel) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) walk(path.join(d, e.name), `${rel}${e.name}/`);
    else if (e.name === 'index.html') onDisk.push(`/${rel}`);
  }
})(path.join(dist), '');
const seoDisk = onDisk.filter((p) => SECTIONS.some((s) => p.startsWith(`/${s}/`)));
for (const p of seoDisk) if (!listed.has(p)) bad(`มีไฟล์แต่ไม่อยู่ใน seo-urls.json: ${p}`);
for (const p of listed) if (!seoDisk.includes(p)) bad(`อยู่ใน seo-urls.json แต่ไม่มีไฟล์: ${p}`);

// ---- ตรวจรายหน้า ----
const titles = new Map(), descs = new Map(), counts = Object.fromEntries(SECTIONS.map((s) => [s, 0]));
const linkSources = [['/', read('index.html')]];
for (const p of seoDisk) {
  const html = read(`${p.slice(1)}index.html`);
  const sec = p.split('/')[1];
  counts[sec]++;
  linkSources.push([p, html]);
  const h1 = html.match(/<h1[\s>]/g) || [];
  if (h1.length !== 1) bad(`${p}: มี H1 ${h1.length} อัน`);
  const t = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  const d = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const dec = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  if (!t || dec(t).length > 60) bad(`${p}: title ยาว ${dec(t).length} (>60) "${t}"`);
  if (!d || dec(d).length > 155 || dec(d).length < 50) bad(`${p}: description ยาว ${dec(d).length} (50–155)`);
  if (titles.has(t)) bad(`${p}: title ซ้ำกับ ${titles.get(t)}`); else titles.set(t, p);
  if (descs.has(d)) bad(`${p}: description ซ้ำกับ ${descs.get(d)}`); else descs.set(d, p);
  const canon = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  if (canon !== SITE + p) bad(`${p}: canonical ไม่ตรง (${canon})`);
  if (!/<html lang="th">/.test(html)) bad(`${p}: ไม่มี lang="th"`);
  // ยกเว้นเดียว: หน้ามาตราที่มีแค่ตัวบทคัดลอก (ไม่มีองค์ประกอบที่เขียนเอง) = noindex,follow ตั้งใจ (build-seo-pages.js STATUTE_ONLY_ROBOTS)
  const statuteOnly = /^\/laws\/[^/]+-[^/]+\/$/.test(p) && /<meta name="robots" content="noindex,follow">/.test(html);
  if (statuteOnly) { counts.statuteOnly = (counts.statuteOnly || 0) + 1; if (/<h2>องค์ประกอบ/.test(html)) bad(`${p}: มีองค์ประกอบที่เขียนเองแต่ตั้ง noindex`); }
  else if (!/<meta name="robots" content="index, ?follow[^"]*">/.test(html)) bad(`${p}: ไม่มี robots index,follow`);
  for (const k of ['og:title', 'og:description', 'og:url', 'twitter:card']) if (!html.includes(`"${k}"`)) bad(`${p}: ไม่มี ${k}`);
  let types = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { const j = JSON.parse(m[1]); types.push(...(j['@graph'] || [j]).map((x) => x['@type'])); } catch (e) { bad(`${p}: JSON-LD parse ไม่ได้ (${e.message})`); }
  }
  if (!types.includes('BreadcrumbList') || !types.includes('WebPage')) bad(`${p}: JSON-LD ไม่มี WebPage/BreadcrumbList`);
  const main = (html.match(/<main[\s\S]*?<\/main>/) || [''])[0];
  if (plain(main).length < 300) bad(`${p}: เนื้อหาหลักบาง (${plain(main).length} ตัวอักษร)`);
  if (!/class="bc"/.test(main)) bad(`${p}: ไม่มี breadcrumb`);
  if ((html.match(/<nav class="nav"/g) || []).length !== 1 || (html.match(/id="siteFooter"/g) || []).length !== 1) bad(`${p}: เมนู/ท้ายเว็บไม่ครบหรือซ้ำ`);
  if (!/class="sf-grid"/.test(html)) bad(`${p}: ท้ายเว็บไม่ใช่ HTML สถิต`);
  if (!/\/css\/bundle-seo\.css\?v=/.test(html)) bad(`${p}: ไม่มี bundle-seo.css ที่ใส่เวอร์ชัน`);
  if (sec === 'laws' && /\/laws\/[a-z0-9-]+-\d/.test(p) && /ยังไม่ผ่านการตรวจกับแหล่งทางการ/.test(main) !== /note warn"><p><b>ยังไม่ผ่าน/.test(main)) bad(`${p}: ป้าย verified ไม่สอดคล้อง`);
}
// หน้าแรกต้องมีส่วนสารบัญและ JSON-LD
{
  const h = read('index.html');
  if (!/id="directory"/.test(h)) bad('หน้าแรกไม่มีสารบัญข้อมูลกฎหมาย');
  for (const l of ['/laws/', '/jurisdiction/', '/procedure/', '/precedents/']) if (!h.includes(`href="${l}"`)) bad(`หน้าแรกไม่ลิงก์ ${l}`);
  if (/<!--SEO-(HEAD|DIRECTORY)-->/.test(h)) bad('หน้าแรกยังมีจุดแทรกที่ไม่ได้แทนที่');
  const types = [];
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { const j = JSON.parse(m[1]); types.push(...(j['@graph'] || [j]).map((x) => x['@type'])); } catch { bad('หน้าแรก: JSON-LD parse ไม่ได้'); } }
  const flat = types.flatMap((x) => Array.isArray(x) ? x : [x]);
  if (!flat.includes('Organization') || !flat.includes('LegalService') || !flat.includes('WebSite')) bad('หน้าแรก: JSON-LD ต้องมี Organization, LegalService และ WebSite');
  if (!h.includes(`<link rel="canonical" href="${SITE}/">`)) bad('หน้าแรกไม่มี canonical');
  const dec = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const t = (h.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  const d = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  if (!t || dec(t).length > 60) bad(`หน้าแรก: title ยาว ${dec(t).length} (>60)`);
  if (!d || dec(d).length > 155 || dec(d).length < 50) bad(`หน้าแรก: description ยาว ${dec(d).length} (50–155)`);
  if (!fs.existsSync(path.join(dist, 'favicon.ico'))) bad('ไม่มี favicon.ico ใน dist/');
}
// หน้าสาธารณะที่ไม่ได้สร้างจากแม่แบบ SEO (บทความ/ติดต่อ/นโยบาย/ผลงาน)
{
  const dec = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  for (const [p, f] of [['/articles/', 'articles/index.html'], ['/contact/', 'contact/index.html'], ['/consult/', 'consult/index.html'], ['/privacy/', 'privacy/index.html'], ['/portfolio/', 'portfolio/index.html']]) {
    const h = read(f);
    const t = (h.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    const d = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
    if (!t || dec(t).length > 60) bad(`${p}: title ยาว ${dec(t).length} (>60)`);
    if (!d || dec(d).length > 155 || dec(d).length < 50) bad(`${p}: description ยาว ${dec(d).length} (50–155)`);
    if (!h.includes(`<link rel="canonical" href="${SITE}${p}">`)) bad(`${p}: canonical ไม่ตรง`);
    if (!/<html lang="th">/.test(h)) bad(`${p}: ไม่มี lang="th"`);
    if (!/<meta name="robots" content="index, ?follow[^"]*">/.test(h)) bad(`${p}: ไม่มี robots index,follow`);
    for (const k of ['og:title', 'og:description', 'og:url', 'twitter:card', 'twitter:title', 'twitter:description']) if (!h.includes(`"${k}"`)) bad(`${p}: ไม่มี ${k}`);
    const types = [];
    for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try { const j = JSON.parse(m[1]); types.push(...(j['@graph'] || [j]).map((x) => x['@type'])); } catch (e) { bad(`${p}: JSON-LD parse ไม่ได้ (${e.message})`); }
    }
    if (!types.includes('BreadcrumbList') || !types.some((x) => x === 'WebPage' || x === 'CollectionPage' || x === 'ContactPage')) bad(`${p}: JSON-LD ไม่มีหน้าเว็บ + BreadcrumbList`);
    if ((h.match(/<h1[\s>]/g) || []).length !== 1) bad(`${p}: มี H1 ${(h.match(/<h1[\s>]/g) || []).length} อัน`);
  }
  const arts = read('articles/index.html');
  if (!/id="argrid-static"/.test(arts) || !/href="\/articles\/[a-z0-9-]+\//.test(arts)) bad('/articles/: ไม่มีรายการบทความสถิตให้เสิร์ชเอนจิน');
}
// ฮับเขตอำนาจศาล: head, JSON-LD, รายชื่อศาลรายจังหวัดใน HTML สถิต, FAQ ตรงกับข้อความที่เห็น
{
  const h = read('jurisdiction/index.html');
  const dec2 = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const t = dec2((h.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ''), d = dec2((h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  if (t.length > 60 || !/เขตอำนาจศาล/.test(t) || !/ฟ้องคดีแพ่ง/.test(t) || !/คดีอาญา/.test(t)) bad(`/jurisdiction/: title ไม่ตามสเปก (${t.length})`);
  if (d.length < 140 || d.length > 155) bad(`/jurisdiction/: description ยาว ${d.length} (140–155)`);
  if (!h.includes('content="index, follow, max-snippet:-1, max-image-preview:large"')) bad('/jurisdiction/: robots ไม่ครบ');
  if ((h.match(/<details class="jx"/g) || []).length < 77) bad('/jurisdiction/: <details> รายจังหวัดไม่ครบ 77');
  if (!/โทร 0 /.test(h)) bad('/jurisdiction/: ไม่มีเบอร์โทรศัพท์ศาลใน HTML');
  if (!h.includes('<h2 id="related">บทความและเครื่องมือที่เกี่ยวข้อง</h2>')) bad('/jurisdiction/: ไม่มีส่วนบทความและเครื่องมือที่เกี่ยวข้อง');
  for (const l of ['/procedure/', '/service-fee/', '/laws/']) if (!h.includes(`<a href="${l}">`)) bad(`/jurisdiction/: ไม่ลิงก์ ${l}`);
  let g = [];
  try { g = JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']; } catch (e) { bad(`/jurisdiction/: JSON-LD parse ไม่ได้ (${e.message})`); }
  for (const ty of ['BreadcrumbList', 'WebApplication', 'FAQPage']) if (!g.some((x) => x['@type'] === ty)) bad(`/jurisdiction/: JSON-LD ไม่มี ${ty}`);
  const vis = dec2(h.replace(/<[^>]+>/g, ''));
  for (const q of (g.find((x) => x['@type'] === 'FAQPage') || { mainEntity: [] }).mainEntity) if (!vis.includes(q.name) || !vis.includes(dec2(q.acceptedAnswer.text))) bad(`/jurisdiction/: FAQ ในสคีมาไม่ตรงข้อความที่เห็น — ${q.name}`);
}
// เมนูหลักของทุกหน้าสาธารณะต้องลิงก์ฮับทั้ง 4
for (const f of ['index.html', 'articles/index.html', 'contact/index.html', 'privacy/index.html']) {
  const h = read(f);
  const nav = (h.match(/<div class="nav-links"[\s\S]*?<\/div>/) || [''])[0];
  for (const l of ['/laws/', '/jurisdiction/', '/procedure/', '/precedents/']) if (!nav.includes(`href="${l}"`)) bad(`${f}: เมนูไม่มี ${l}`);
  linkSources.push([`/${f.replace(/index\.html$/, '')}`, h]);
}

// ฮับสาธารณะต้องมี breadcrumb ที่มองเห็น (หน้าแรก › หมวด) ให้สอดคล้องกับ BreadcrumbList ใน JSON-LD
for (const [f, label] of [['articles/index.html', 'บทความ'], ['portfolio/index.html', 'ผลงาน'], ['contact/index.html', 'ติดต่อ'], ['consult/index.html', 'ปรึกษากฎหมาย'], ['privacy/index.html', 'นโยบายความเป็นส่วนตัว'], ['service-fee/index.html', 'เช็กอัตราค่านำหมาย']]) {
  const h = read(f);
  const bc = (h.match(/<nav class="bc"[\s\S]*?<\/nav>/) || [''])[0];
  if (!bc) bad(`${f}: ไม่มี breadcrumb ที่มองเห็น`);
  else {
    if (!bc.includes('href="/"') || !bc.includes(label)) bad(`${f}: breadcrumb ไม่ครบ (หน้าแรก › ${label})`);
    if (!/aria-current="page"/.test(bc)) bad(`${f}: breadcrumb ไม่มี aria-current`);
  }
}

// ---- ลิงก์ภายในต้องมีปลายทางจริง ----
const exists = (u) => {
  let p = decodeURIComponent(u.split('#')[0].split('?')[0]);
  if (p.startsWith('/workspace/') || p.startsWith('/admin/') || p === '/workspace' || p === '/admin') return true; // vercel rewrite → /workspace/index.html
  if (p === '/sitemap.xml') return true; // rewrite → /api/sitemap
  if (/^\/precedents\/year\/(\d{4}\/(\d{1,3}\/)?)?$/.test(p)) return true; // rewrite → /api/precedent?list=… (เรียกดูฎีกาตามปี SSR)
  // หน้าโพสต์ SSR (rewrite → /api/post): บทความต้องมีไฟล์ข้อมูลตั้งต้น · ผลงานมาจาก Supabase ตอนรัน (ตรวจรูปแบบพาธอย่างเดียว)
  const post = /^\/(articles|portfolio)\/([a-z0-9][a-z0-9-]*)\/$/.exec(p);
  if (post) return post[1] === 'portfolio' || fs.existsSync(path.join(dist, 'articles-data', `${post[2]}.json`));
  const f = path.join(dist, p);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) return true;
  return fs.existsSync(path.join(f, 'index.html'));
};
let nLinks = 0;
const seen = new Set();
for (const [from, html] of linkSources) {
  for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    const u = m[1];
    if (u.startsWith('//')) continue;
    nLinks++;
    const key = u;
    if (seen.has(key)) continue; seen.add(key);
    if (!exists(u)) bad(`${from}: ลิงก์ไม่มีปลายทาง ${u}`);
  }
}

// ---- sitemap (api/sitemap.js) รวมหน้าใหม่ และทนต่อความล้มเหลว ----
{
  const real = globalThis.fetch;
  // sitemap เป็นดัชนี: /sitemap.xml → sitemap-pages.xml (หน้า/บทความ/ข้อมูลกฎหมาย) + sitemap-precedents-N.xml (ฎีกาจาก Aiven)
  const run = async (url = '/api/sitemap?part=pages') => {
    const { default: handler } = await import(pathToFileURL(path.join(root, 'api/sitemap.js')).href);
    let body = '';
    await handler({ headers: { host: 'test.local' }, url }, { setHeader() {}, end(b) { body = b; }, set statusCode(_) {} });
    return body;
  };
  {
    const idx = await run('/api/sitemap');
    if (!idx.includes('<sitemapindex') || !idx.includes(`<loc>${SITE}/sitemap-pages.xml</loc>`)) bad('sitemap.xml ต้องเป็นดัชนีที่ชี้ sitemap-pages.xml');
    {
      const mods = [...idx.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
      if (mods.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > TODAY)) bad('sitemap.xml lastmod ผิดรูปแบบหรือเป็นวันในอนาคต');
      const entries = [...idx.matchAll(/<sitemap><loc>([^<]+)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?<\/sitemap>/g)];
      if (entries.some((m) => !m[2])) bad('ดัชนี sitemap ต้องมี lastmod ครบทุกไฟล์ย่อย (ห้ามว่าง)');
    }
    if (idx.indexOf('sitemap-pages.xml') > idx.indexOf('sitemap-precedents-')) if (idx.includes('sitemap-precedents-')) bad('ดัชนีต้องใส่ไฟล์หน้าหลัก (sitemap-pages.xml) ก่อนไฟล์ฎีกา');
    const nFiles = (idx.match(/sitemap-precedents-\d+\.xml/g) || []).length;
    if (process.env.AIVEN_READER_URL) {
      const idxMods = Object.fromEntries([...idx.matchAll(/<loc>(https?:\/\/[^<]+\/sitemap-precedents-(\d+)\.xml)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[2], m[3]]));
      if (Object.keys(idxMods).length !== nFiles) bad('ดัชนีต้องมี lastmod ของทุกไฟล์ฎีกา');
      // จะเทียบกับ max ในไฟล์ย่อยด้านล่างหลังดึงไฟล์
      globalThis.__pxIndexLastmod = idxMods;
    }
    if (process.env.AIVEN_READER_URL) {
      if (PRECEDENTS_IN_SITEMAP && nFiles < 1) bad('sitemap index ไม่มีไฟล์ฎีกาแม้มีฐาน Aiven');
      if (!PRECEDENTS_IN_SITEMAP && nFiles > 1) bad('ไม่ส่งฎีกาทั้งคลัง: ดัชนีมีไฟล์ฎีกาได้ไฟล์เดียว (เฉพาะที่มีบทวิเคราะห์)');
      let total = 0;
      for (let i = 1; i <= nFiles; i++) {
        const pi = await run(`/sitemap-precedents-${i}.xml`);
        const ni = (pi.match(/<loc>/g) || []).length;
        total += ni;
        if (ni < 1 || ni > 50000) bad(`sitemap-precedents-${i}.xml มี ${ni} URL`);
        if (!/<loc>https?:\/\/[^<]+\/precedents\/[0-9-]+-\d+-[0-9a-z]+\/<\/loc>/.test(pi)) bad('URL ฎีกาใน sitemap ไม่ตรงรูปแบบ /precedents/<เลข>-<ปี>-<รหัส>/');
        const mods = [...pi.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
        const niMods = mods.length;
        if (ni && niMods === 0) bad(`sitemap-precedents-${i}.xml ไม่มี lastmod (ต้องใช้ retrieved_at รายแถว)`);
        if (niMods && niMods !== ni) bad(`sitemap-precedents-${i}.xml lastmod ไม่ครบ (${niMods}/${ni})`);
        if (mods.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > TODAY)) bad(`sitemap-precedents-${i}.xml lastmod ผิดรูปแบบหรือเป็นวันในอนาคต`);
        if (mods.length && mods.every((d) => d === TODAY) && new Set(mods).size === 1) bad(`sitemap-precedents-${i}.xml lastmod เป็นวันนี้อันเดียว — น่าจะใช้วัน build แทน retrieved_at`);
        const idxMod = (globalThis.__pxIndexLastmod || {})[String(i)];
        if (idxMod) {
          const mx = mods.slice().sort().pop();
          if (idxMod !== mx) bad(`ดัชนี lastmod ของ sitemap-precedents-${i}.xml คือ ${idxMod} ต้องเท่ากับ max(retrieved_at) ของชิ้นนี้ (${mx})`);
        }
        // canonical ของหน้า = URL ใน sitemap (ท้าย / และเป็นพาธ ASCII ตาม precedentPath)
        if ([...pi.matchAll(/<loc>([^<]+)<\/loc>/g)].some((m) => m[1] !== SITE + m[1].replace(SITE, '') || !m[1].endsWith('/') || /%/.test(m[1]))) bad(`sitemap-precedents-${i}.xml มี URL ที่ไม่ตรงรูปแบบ canonical (ท้าย / / ไม่ encode)`);
      }
      console.log(`sitemap: ฎีกา ${nFiles} ไฟล์ · รวม ${total} URL`);
    } else console.log('sitemap: ไม่มี AIVEN_READER_URL — ข้ามตรวจไฟล์ฎีกา');
  }
  globalThis.fetch = async (u) => {
    const s = String(u);
    const m = s.match(/\/(seo-urls\.json|articles-data\/index\.json|lastmod\.json)$/);
    if (m) return { ok: true, json: async () => JSON.parse(read(m[1])) };
    throw new Error('offline'); // Supabase ใช้ไม่ได้ → ต้องยังคืนผลได้
  };
  const ok = await run();
  for (const sample of ['/laws/', '/jurisdiction/bangkok/', '/jurisdiction/court/provincial-court-mae-sariang/', '/procedure/', '/precedents/']) if (!ok.includes(`<loc>${SITE}${sample}</loc>`)) bad(`sitemap ไม่มี ${sample}`);
  // หน้าย่อยข้อกฎหมาย/ขั้นตอน/ฎีกาไม่ส่งใน sitemap (shared/sitemap-policy.js) — เหลือเฉพาะหน้าหลักของกลุ่ม
  if (/<loc>[^<]*\/(laws|procedure|precedents)\/[^/<]/.test(ok)) bad('sitemap ต้องไม่มีหน้าย่อยของ /laws/ /procedure/ /precedents/');
  if (/<loc>[^<]*\/jurisdiction\/(?!court\/)[^/<]+\/[^/<]+/.test(ok)) bad('sitemap ต้องไม่มีหน้าเขตอำนาจรายอำเภอ/เขต (/jurisdiction/<จังหวัด>/<อำเภอ>/)');
  const smUrls = urls.filter((u) => inSitemap(u.path));
  const locs = (ok.match(/<loc>/g) || []).length;
  const pageMods = [...ok.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  if (pageMods.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > TODAY)) bad('sitemap-pages.xml lastmod ผิดรูปแบบหรือเป็นวันในอนาคต');
  if (pageMods.length < smUrls.length) bad(`sitemap-pages.xml lastmod จากข้อมูลจริงหายไป (${pageMods.length}/${smUrls.length})`);
  if (locs < smUrls.length) bad(`sitemap มี ${locs} URL น้อยกว่า seo-urls ที่ส่งได้ (${smUrls.length})`);
  if (locs > 50000) bad('sitemap เกิน 50,000 URL');
  {
    const lm = JSON.parse(read('lastmod.json')).pages;
    const modOf = (u) => (new RegExp(`<loc>${SITE}${u.replace(/[/]/g, '\\/')}</loc>(?:<lastmod>([^<]*)</lastmod>)?`).exec(ok) || [])[1] || '';
    for (const u of ['/', '/contact/', '/consult/', '/privacy/', '/service-fee/']) if (modOf(u) !== lm[u]) bad(`lastmod ของ ${u} ต้องมาจาก data/lastmod.json (${lm[u]}) ไม่ใช่วัน build: ได้ "${modOf(u)}"`);
    if (new Set(pageMods).size < 2) bad('lastmod ทุก URL เป็นวันเดียวกัน — น่าจะใช้วัน build แทนวันแก้ไขจริง');
    if (/precedents\/year\/[^<]*<\/loc><lastmod>/.test(ok)) bad('หน้ารายปีต้องไม่มี lastmod');
    const order = [...ok.matchAll(/<loc>[^<]*<\/loc>/g)].map((m) => m[0].replace(/<\/?loc>/g, '').replace(SITE, ''));
    if (order[0] !== '/' || order.indexOf('/privacy/') > 12) bad('หน้าหลัก/ฮับ/เครื่องมือต้องอยู่หัวไฟล์ sitemap-pages.xml');
  }
  globalThis.fetch = async () => { throw new Error('offline'); };
  const fb = await run();
  for (const base of ['/', '/articles/', '/contact/', '/privacy/']) if (!fb.includes(`<loc>${SITE}${base}</loc>`)) bad(`sitemap (ล้มเหลว) ไม่มี ${base}`);
  globalThis.fetch = real;
  console.log(`sitemap: ${locs} URL (ปกติ) · ${(fb.match(/<loc>/g) || []).length} URL (ดึงข้อมูลไม่ได้)`);
}

// noindex ต้องเป็นส่วนน้อยของหน้ามาตรา — กันพลาดตั้ง noindex ทั้งหมด (หน้ามาตราที่มีเนื้อหาเขียนเองต้องยัง index ได้ไม่น้อยกว่า 150 หน้า)
if (counts.laws - (counts.statuteOnly || 0) < 150) bad(`หน้า /laws/ ที่ index ได้เหลือ ${counts.laws - (counts.statuteOnly || 0)} หน้า — น้อยผิดปกติ`);
console.log(`seo: ตรวจ ${seoDisk.length} หน้า (มาตราที่มีแค่ตัวบท noindex ${counts.statuteOnly || 0}) —${SECTIONS.map((s) => `${s} ${counts[s]}`).join(' · ')} · ลิงก์ภายในที่ตรวจ ${nLinks} (ไม่ซ้ำ ${seen.size})`);
if (fails) { console.error(`seo: ไม่ผ่าน ${fails} รายการ`); process.exit(1); }
console.log('seo: ผ่านทั้งหมด');
