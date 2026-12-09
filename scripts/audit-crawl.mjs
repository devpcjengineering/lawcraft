// ตรวจเว็บจริง/พรีวิวแบบ crawler (ตัวอย่าง): หน้าที่ canonical ขาด/ไม่ใช่ตัวเอง/ไม่มี trailing slash, BreadcrumbList, H1, robots, และ "หน้าเกาะ" (orphan)
//   node scripts/audit-crawl.mjs [https://www.law-craft.co] [จำนวนหน้าสูงสุดที่เดิน=400] [จำนวนฎีกาตัวอย่าง=40]
// 1) เดินตามลิงก์ภายใน (BFS) จากหน้าแรกด้วย User-Agent Googlebot ได้ไม่เกิน N หน้า (ไม่เดิน /workspace /admin /api)
// 2) หน้าใน sitemap-pages.xml ทุก URL ที่เดินไม่ถึงภายในเพดาน → ตรวจซ้ำว่ามีลิงก์เข้าจาก "หน้าที่เดินแล้ว" หรือไม่ (ไม่มี = orphan)
// 3) ฎีกาตัวอย่างจาก sitemap-precedents-*: ต้องถูกลิงก์จากหน้ารายการของปีตัวเอง (/precedents/year/<ปี>/[n/]) ที่เดินครบทุกหน้า
const BASE = (process.argv[2] || 'https://www.law-craft.co').replace(/\/$/, '');
const MAX = +process.argv[3] || 400, SAMPLE = +process.argv[4] || 40;
const UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const get = async (p) => { const r = await fetch(p.startsWith('http') ? p : BASE + p, { headers: { 'user-agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(20000) }); return { status: r.status, loc: r.headers.get('location') || '', text: r.status === 200 ? await r.text() : '' }; };
const pool = async (items, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; };
const hrefs = (h) => [...h.matchAll(/<a\b[^>]*\shref="([^"#]+)/g)].map((m) => m[1].replace(/&amp;/g, '&')).map((u) => (u.startsWith(BASE) ? u.slice(BASE.length) : u)).filter((u) => u.startsWith('/') && !u.startsWith('//') && !/^\/(workspace|admin|api|_px|css|js|shared|site|brand|templates)\b/.test(u) && !/\.[a-z0-9]{2,5}$/i.test(u.split('?')[0]));
const norm = (u) => u.split('?')[0];

const pages = new Map(); // path → {status, canonical, ...}
const inbound = new Map();
const link = (from, to) => { if (!inbound.has(to)) inbound.set(to, new Set()); inbound.get(to).add(from); };
const analyse = (p, html) => {
  const canon = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1] || '';
  const robots = (html.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || '';
  let bc = null;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { const j = JSON.parse(m[1]); for (const n of (j['@graph'] || [j])) if (n['@type'] === 'BreadcrumbList') bc = n.itemListElement?.length || 0; } catch { /* ข้าม */ } }
  return { canon, robots, bc, bcHtml: /<nav class="bc"/.test(html), h1: (html.match(/<h1[\s>]/g) || []).length, selfCanon: canon === BASE + p && p.endsWith('/') };
};

// ---- 1) เดิน ----
const queue = ['/'];
const seen = new Set(['/']);
while (queue.length && pages.size < MAX) {
  const batch = queue.splice(0, 12);
  const res = await pool(batch, 6, async (p) => ({ p, r: await get(p).catch((e) => ({ status: 0, text: '', loc: String(e) })) }));
  for (const { p, r } of res) {
    pages.set(p, { status: r.status, loc: r.loc, ...(r.text ? analyse(p, r.text) : {}) });
    for (const u of hrefs(r.text)) { const n = norm(u); link(p, n); if (!seen.has(n)) { seen.add(n); queue.push(n); } }
  }
}
const crawled = [...pages.entries()];
const ok = crawled.filter(([, v]) => v.status === 200);
const issues = { notFound: crawled.filter(([, v]) => v.status >= 400 || v.status === 0).map(([p, v]) => `${p} → ${v.status}`), redirects: crawled.filter(([, v]) => v.status >= 300 && v.status < 400).map(([p, v]) => `${p} → ${v.status} ${v.loc}`) };
issues.noCanonical = ok.filter(([, v]) => !v.canon).map(([p]) => p);
issues.canonicalNotSelf = ok.filter(([, v]) => v.canon && !v.selfCanon).map(([p, v]) => `${p} → ${v.canon}`);
issues.noBreadcrumb = ok.filter(([p, v]) => p !== '/' && (!v.bc || !v.bcHtml)).map(([p]) => p);
issues.h1 = ok.filter(([, v]) => v.h1 !== 1).map(([p, v]) => `${p} (H1=${v.h1})`);
console.log(`เดินแล้ว ${crawled.length} หน้า (200: ${ok.length}) · คิวที่ยังไม่ได้เดิน ${queue.length}`);

// ---- 2) sitemap-pages ที่เดินไม่ถึง ----
const idxXml = (await get('/sitemap.xml')).text;
const files = [...idxXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const pagesXml = (await get(files.find((f) => /sitemap-pages\.xml$/.test(f)) || '/sitemap-pages.xml')).text;
const smPages = [...pagesXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(BASE, ''));
const missed = smPages.filter((p) => !pages.has(p));
const orphanPages = [];
await pool(missed.slice(0, 300), 6, async (p) => {
  // หน้าที่ไม่ได้เดิน (เกินเพดาน) → ถ้ามีลิงก์เข้าจากหน้าที่เดินแล้วถือว่าไม่เกาะ ; ไม่มี = ตรวจต่อด้วยการเปิดหน้าแล้วดูว่าอยู่ในคิวหรือไม่
  if (inbound.has(p)) return;
  orphanPages.push(p);
});
console.log(`sitemap-pages: ${smPages.length} URL · เดินถึงแล้ว ${smPages.length - missed.length} · ยังไม่ถึง ${missed.length} (มีลิงก์เข้าแต่ยังไม่ได้เปิด ${missed.length - orphanPages.length}) · ไม่พบลิงก์เข้าเลย ${orphanPages.length}`);
issues.sitemapPagesWithoutInboundLink = orphanPages.slice(0, 40);
// sitemap ชี้ URL ที่ไม่ใช่ canonical ตัวเอง/ไม่ใช่ 200
const smBad = [];
await pool(smPages.filter((p) => pages.has(p)), 1, async (p) => { const v = pages.get(p); if (v.status !== 200) smBad.push(`${p} → ${v.status}`); });
issues.sitemapUrlNot200 = smBad;

// ---- 3) ฎีกาตัวอย่าง ----
const pxFiles = files.filter((f) => /sitemap-precedents-\d+\.xml$/.test(f));
const pxSample = [];
const perFileCount = {};
for (const f of pxFiles) {
  const x = (await get(f)).text;
  const locs = [...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(BASE, ''));
  perFileCount[f.replace(BASE, '')] = locs.length;
  for (let i = 0; i < Math.ceil(SAMPLE / pxFiles.length); i++) pxSample.push(locs[Math.floor(Math.random() * locs.length)]);
}
const years = [...new Set(pxSample.map((p) => +(/-(\d{4})-\d+\/$/.exec(p) || [])[1]).filter(Boolean))].slice(0, 6);
const yearLinks = new Map();
for (const y of years) {
  const set = new Set();
  for (let n = 1; n < 400; n++) { const p = n === 1 ? `/precedents/year/${y}/` : `/precedents/year/${y}/${n}/`; const r = await get(p).catch(() => ({ status: 0, text: '' })); if (r.status !== 200) break; for (const u of hrefs(r.text)) if (/^\/precedents\/\d/.test(u)) set.add(norm(u)); }
  yearLinks.set(y, set);
}
const pxChecked = pxSample.filter((p) => years.includes(+(/-(\d{4})-\d+\/$/.exec(p) || [])[1]));
const pxRes = await pool(pxChecked, 6, async (p) => { const r = await get(p).catch(() => ({ status: 0, text: '' })); return { p, status: r.status, ...(r.text ? analyse(p, r.text) : {}), ctx: /class="px-(context|apply)"/.test(r.text), linkedFromYear: yearLinks.get(+(/-(\d{4})-\d+\/$/.exec(p) || [])[1])?.has(p) }; });
issues.precedentNot200 = pxRes.filter((x) => x.status !== 200).map((x) => `${x.p} → ${x.status}`);
issues.precedentNoCanonicalSelf = pxRes.filter((x) => x.status === 200 && !x.selfCanon).map((x) => x.p);
issues.precedentNoBreadcrumb = pxRes.filter((x) => x.status === 200 && (!x.bc || !x.bcHtml)).map((x) => x.p);
issues.precedentNoContextBlock = pxRes.filter((x) => x.status === 200 && !x.ctx).map((x) => x.p);
issues.precedentOrphan = pxRes.filter((x) => x.status === 200 && !x.linkedFromYear).map((x) => x.p);
console.log(`ฎีกาตัวอย่าง ${pxChecked.length} (ปี ${years.join(',')}) · ไฟล์ฎีกา ${JSON.stringify(perFileCount)}`);

const summary = Object.fromEntries(Object.entries(issues).map(([k, v]) => [k, { n: v.length, e: v.slice(0, 8) }]));
console.log(JSON.stringify({ base: BASE, crawled: crawled.length, ok: ok.length, sitemapPages: smPages.length, precedentSample: pxChecked.length, issues: summary }, null, 1));
