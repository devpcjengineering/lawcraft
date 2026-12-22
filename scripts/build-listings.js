// รายการผลงาน /portfolio/ และรายการบทความ /articles/ (+ /articles/page/N/) เป็น HTML จริงตอน build
//   - อ่านข้อมูลสดแบบอ่านอย่างเดียวจาก law_data 'content-portfolio' / 'content-articles' ผ่านทางสาธารณะเดียวกับที่เว็บใช้ (url + anonKey ใน dist/js/config.js; ไม่พิมพ์ค่าลง log)
//   - อ่านไม่ได้ = ใช้ผลเดิม (บทความตั้งต้นล้วน / ผลงานแสดงโครงรอ JS) และ build ไม่ล้ม
//   - JS ฝั่งเบราว์เซอร์ (portfolio.js / articles.js) ยังดึงข้อมูลสดมาแทนที่/เพิ่มรายการใหม่ตามเดิม
import fs from 'node:fs';
import path from 'node:path';
import { publicItems } from '../public/portfolio/model.js';
import { mergeIndex } from '../public/articles/merge.js';
import { renderPortfolioList, renderArticleCards, renderArticlePager, articlesPagePath, ARTICLES_PAGE_SIZE, portfolioPath, esc, cleanCut } from '../shared/post-seo.js';
import { packArticles } from '../server/articles-pack.js';

const region = (html, name, inner) => {
  const re = new RegExp(`<!--${name}-->[\\s\\S]*?<!--/${name}-->`);
  if (!re.test(html)) return null;
  return html.replace(re, () => `<!--${name}-->${inner}<!--/${name}-->`);
};

async function fetchLive(dist, key) {
  try {
    const cfg = fs.readFileSync(path.join(dist, 'js', 'config.js'), 'utf8');
    const url = /url:\s*'(https:\/\/[^']+)'/.exec(cfg)?.[1], anon = /anonKey:\s*'([^']+)'/.exec(cfg)?.[1];
    if (!url || !anon) return null;
    const r = await fetch(`${url}/rest/v1/law_data?select=data&key=eq.content-${key}`, { headers: { apikey: anon, Authorization: `Bearer ${anon}` }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const rows = await r.json();
    return rows?.[0]?.data || {};
  } catch { return null; }
}

/** ใส่รายการลง dist/portfolio/index.html และ dist/articles/index.html (หน้า 1) — เรียกก่อนขั้นรวม CSS */
export async function buildListings({ dist, site, live = {} }) {
  const out = { pages: 1, articles: [], portfolio: null };
  // ---- ผลงาน ----
  {
    const hp = path.join(dist, 'portfolio/index.html');
    let html = fs.readFileSync(hp, 'utf8');
    const data = 'portfolio' in live ? live.portfolio : await fetchLive(dist, 'portfolio');
    let inner;
    if (data) {
      const list = publicItems(data);
      out.portfolio = list.length;
      inner = renderPortfolioList(list);
      if (list.length) {
        const ld = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'ผลงานที่ผ่านมา', numberOfItems: list.length, itemListElement: list.slice(0, 20).map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.title, url: `${site}${portfolioPath(it.slug)}` })) };
        html = html.replace('</head>', () => `<script type="application/ld+json" id="pf-ld">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n</head>`);
      }
    } else {
      // อ่านข้อมูลสดไม่ได้: คงโครงเดิม (รอ JS) + ลิงก์ธรรมดา ไม่อ้างว่าต้องใช้ JS
      console.warn('portfolio: อ่านข้อมูลผลงานตอน build ไม่ได้ — ใช้ผลเดิม');
      inner = '<div class="pf-skel" id="pfSkel" aria-busy="true"><i></i><i></i><i></i></div><noscript><p class="fine"><a href="/contact/">ติดต่อปรึกษากฎหมาย</a> · <a href="/articles/">อ่านบทความ</a></p></noscript>';
    }
    const r = region(html, 'PF-LIST', inner);
    if (!r) console.warn('portfolio: ไม่พบจุดแทรก PF-LIST'); else fs.writeFileSync(hp, r);
    console.log(`ผลงาน: ${data ? `${out.portfolio} รายการที่เผยแพร่` : 'ไม่ได้ข้อมูล (ใช้ผลเดิม)'}`);
  }
  // ---- บทความ ----
  {
    const hp = path.join(dist, 'articles/index.html');
    let html = fs.readFileSync(hp, 'utf8');
    const data = 'articles' in live ? live.articles : await fetchLive(dist, 'articles');
    const base = packArticles().index;
    const list = data ? mergeIndex(base, data) : base;
    out.articles = list;
    out.pages = Math.max(1, Math.ceil(list.length / ARTICLES_PAGE_SIZE));
    if (!data) console.warn('articles: อ่านข้อมูลสดตอน build ไม่ได้ — ใช้บทความตั้งต้น');
    let r = region(html, 'AR-LIST', renderArticleCards(list.slice(0, ARTICLES_PAGE_SIZE)));
    if (r) r = region(r, 'AR-PAGER', renderArticlePager(1, out.pages));
    if (!r) console.warn('articles: ไม่พบจุดแทรก AR-LIST/AR-PAGER');
    else {
      if (out.pages > 1) r = r.replace('</head>', () => `<link rel="next" href="${site}${articlesPagePath(2)}">\n</head>`);
      fs.writeFileSync(hp, r);
    }
    console.log(`บทความ: ${list.length} รายการ · ${out.pages} หน้า`);
  }
  return out;
}

/** สร้าง dist/articles/page/N/index.html (N ≥ 2) จาก dist/articles/index.html สุดท้าย (หลังรวม CSS) — มีเฉพาะเมื่อบทความเกิน 12 */
export function buildArticlePages({ dist, site, articles, pages }) {
  const hp = path.join(dist, 'articles/index.html');
  const tpl = fs.readFileSync(hp, 'utf8');
  const made = [];
  for (let n = 2; n <= pages; n++) {
    const url = `${site}${articlesPagePath(n)}`;
    let h = tpl;
    h = region(h, 'AR-LIST', renderArticleCards(articles.slice((n - 1) * ARTICLES_PAGE_SIZE, n * ARTICLES_PAGE_SIZE)));
    h = region(h, 'AR-PAGER', renderArticlePager(n, pages));
    h = h.replace('id="argrid-static"', `id="argrid-static" data-page="${n}"`);
    h = h.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`)
      .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`)
      .replace(/<link rel="next" href="[^"]*">\r?\n?/, '');
    const suffix = ` — หน้า ${n}`;
    // คำอธิบายหน้า N: ถอด entity → ตัดที่ขอบวลี ≤155 ไม่ต่อท้าย … → escape กลับ (เหมือนกันทั้ง description/og/twitter)
    const unesc = (t) => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const pdesc = (t) => esc(cleanCut(`หน้า ${n} · ${unesc(t)}`, 155));
    h = h.replace(/<title>([^<]*)<\/title>/, (m, t) => `<title>${t}${suffix}</title>`)
      .replace(/(<meta property="og:title" content=")([^"]*)(")/, (m, a, t, b) => `${a}${t}${suffix}${b}`)
      .replace(/(<meta name="twitter:title" content=")([^"]*)(")/, (m, a, t, b) => `${a}${t}${suffix}${b}`)
      .replace(/(<meta name="description" content=")([^"]*)(")/, (m, a, t, b) => `${a}${pdesc(t)}${b}`)
      .replace(/(<meta property="og:description" content=")([^"]*)(")/, (m, a, t, b) => `${a}${pdesc(t)}${b}`)
      .replace(/(<meta name="twitter:description" content=")([^"]*)(")/, (m, a, t, b) => `${a}${pdesc(t)}${b}`);
    h = h.replace(new RegExp(`"url":"${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/articles/"`), `"url":"${url}"`);
    const links = [n > 2 ? articlesPagePath(n - 1) : articlesPagePath(1), n < pages ? articlesPagePath(n + 1) : ''];
    h = h.replace('</head>', () => `<link rel="prev" href="${site}${links[0]}">${links[1] ? `\n<link rel="next" href="${site}${links[1]}">` : ''}\n</head>`);
    const dir = path.join(dist, 'articles', 'page', String(n));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), h);
    made.push(articlesPagePath(n));
  }
  return made;
}
