// Worker หลักของ lawcraft: กฎที่เคยอยู่ใน vercel.json (rewrite / redirect / header)
// + SPA /workspace และ /admin + สำรองไฟล์สถิต + API ที่ย้ายได้
// ไฟล์ Word ยังสร้างที่ Supabase Edge Function ตามเดิม (เบราว์เซอร์เรียกเอง)
// สร้าง PDF ด้วย Chrome บนเซิร์ฟเวอร์ยังไม่รันบน Workers แผนฟรี

const SITE = 'https://www.law-craft.co';
const SLUG = /^[a-z0-9][a-z0-9-]{2,60}$/;
const SHARE_TOKEN = /^[a-f0-9]{64}$/;
const GIFT_HOSTS = new Set(['giftmoney.lawcraft.co', 'giftmoney.law-craft.co']);

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=63072000',
  'Content-Security-Policy': "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://accounts.google.com https://static.cloudflareinsights.com; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests",
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

function withHeaders(res, extra = {}, { workspaceOrAdmin = false } = {}) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY)) {
    if (!h.has(k)) h.set(k, v);
  }
  h.set('X-Frame-Options', workspaceOrAdmin ? 'DENY' : (h.get('X-Frame-Options') || 'SAMEORIGIN'));
  if (workspaceOrAdmin) h.set('X-Robots-Tag', 'noindex, nofollow');
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

function redirect(url, status = 301) {
  return withHeaders(new Response(null, { status, headers: { Location: url } }));
}

function json(status, obj, extra = {}) {
  return withHeaders(new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  }));
}

function cacheFor(url) {
  if (url.searchParams.has('v') && /\.(js|css|json|ttf)$/i.test(url.pathname)) {
    return { 'Cache-Control': 'no-cache' }; // ไม่ใช้ immutable — เหตุผลใน public/_headers
  }
  if (/\.(ttf|png|svg|ico)$/i.test(url.pathname)) {
    return { 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' };
  }
  return {};
}

/** ตัดสินใจเส้นทาง — ส่งออกให้เทสตรวจได้โดยไม่ต้องมี ASSETS */
export function routeRequest(request) {
  const url = new URL(request.url);
  const host = (url.hostname || '').toLowerCase();
  let path = url.pathname || '/';
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

  if (path === '/' && GIFT_HOSTS.has(host)) {
    return { type: 'rewrite-asset', assetPath: '/consult/' };
  }

  const articleQ = url.searchParams.get('a');
  if ((path === '/articles' || path.startsWith('/articles/')) && articleQ && SLUG.test(articleQ)) {
    return { type: 'redirect', location: `/articles/${articleQ}/`, status: 301 };
  }
  const mArt = /^\/articles\/([a-z0-9][a-z0-9-]{2,60})$/.exec(path);
  if (mArt && url.searchParams.has('a')) {
    return { type: 'redirect', location: `/articles/${mArt[1]}/`, status: 301 };
  }

  const portQ = url.searchParams.get('p');
  if ((path === '/portfolio' || path.startsWith('/portfolio/')) && portQ && SLUG.test(portQ)) {
    return { type: 'redirect', location: `/portfolio/${portQ}/`, status: 301 };
  }
  const mPort = /^\/portfolio\/([a-z0-9][a-z0-9-]{2,60})$/.exec(path);
  if (mPort && url.searchParams.has('p')) {
    return { type: 'redirect', location: `/portfolio/${mPort[1]}/`, status: 301 };
  }

  if (path === '/sitemap' || path === '/sitemap.xml') return { type: 'sitemap', part: 'index' };
  if (path === '/sitemap-pages' || path === '/sitemap-pages.xml') return { type: 'sitemap', part: 'pages' };
  const mSm = /^\/sitemap-precedents-(\d+)$/.exec(path) || /^\/sitemap-precedents-(\d+)\.xml$/.exec(path);
  if (mSm) return { type: 'sitemap', part: 'precedents', n: mSm[1] };

  const mShare = /^\/p\/([a-f0-9]{64})(?:\.pdf)?$/.exec(path);
  if (mShare && SHARE_TOKEN.test(mShare[1])) {
    return { type: 'share-pdf', token: mShare[1], asPdf: path.endsWith('.pdf') || url.searchParams.get('f') === 'pdf' };
  }

  // ดึงโฟลเดอร์ /workspace/ หรือ /admin/ จากสินทรัพย์ (อย่าเรียก index.html โดยตรง — force-trailing-slash จะ 307 วน)
  if (path === '/workspace' || path.startsWith('/workspace/')) {
    return { type: 'spa', assetPath: '/workspace/', area: 'workspace' };
  }
  if (path === '/admin' || path.startsWith('/admin/')) {
    return { type: 'spa', assetPath: '/admin/', area: 'admin' };
  }

  // เส้นทางที่เคยเป็น rewrite ไป api/* บน Vercel — ให้ไฟล์สถิตมาก่อน (ถ้าไม่มีไฟล์ค่อยเรียกฟังก์ชัน)
  const mPost = /^\/(articles|portfolio)\/([a-z0-9][a-z0-9-]{2,60})$/.exec(path);
  if (mPost) return { type: 'dynamic', handler: 'post', url: `/api/post?kind=${mPost[1] === 'articles' ? 'article' : 'portfolio'}&slug=${mPost[2]}` };
  if (path === '/precedents/year') return { type: 'dynamic', handler: 'precedent', url: '/api/precedent?list=years' };
  const mYear = /^\/precedents\/year\/(\d{4})(?:\/(\d{1,3}))?$/.exec(path);
  if (mYear) return { type: 'dynamic', handler: 'precedent', url: `/api/precedent?list=year&y=${mYear[1]}${mYear[2] ? `&n=${mYear[2]}` : ''}` };
  const mPrec = /^\/precedents\/([0-9a-z-]+-[0-9a-z]+)$/.exec(path);
  if (mPrec) return { type: 'dynamic', handler: 'precedent', url: `/api/precedent?slug=${mPrec[1]}` };
  if (path === '/api/precedent') return { type: 'api-node', handler: 'precedent' };
  if (path === '/api/precedents') return { type: 'api-node', handler: 'precedents' };
  if (path === '/api/post') return { type: 'api-node', handler: 'post' };

  if (path === '/api/pdf' || path.startsWith('/api/pdf/')) return { type: 'api-pdf' };
  if (path === '/api/draft-petition' || path.startsWith('/api/draft-petition/')) return { type: 'api-draft' };
  if (path === '/api/court-track') return { type: 'api-court-track' };
  if (path === '/api/sitemap') return { type: 'sitemap', part: url.searchParams.get('part') || 'index', n: url.searchParams.get('n') };
  if (path === '/api/share-pdf') {
    const token = (url.searchParams.get('t') || '').toLowerCase();
    return { type: 'share-pdf', token, asPdf: url.searchParams.get('f') === 'pdf' };
  }
  if (path.startsWith('/api/')) return { type: 'api-unknown', path };

  return { type: 'asset' };
}

async function serveAsset(request, env, assetPath, extra = {}, opts = {}) {
  const url = new URL(request.url);
  const dest = new URL(assetPath || url.pathname + url.search, url.origin);
  const res = await env.ASSETS.fetch(new Request(dest, request));
  return withHeaders(res, { ...cacheFor(dest), ...extra }, opts);
}

async function handleSitemap(request, env, route) {
  const name = route.part === 'pages'
    ? '/sitemap-pages.xml'
    : route.part === 'precedents'
      ? `/sitemap-precedents-${route.n}.xml`
      : '/sitemap.xml';
  const res = await env.ASSETS.fetch(new Request(new URL(name, request.url), request));
  if (res.ok) {
    const h = { 'Content-Type': 'application/xml; charset=utf-8' };
    return withHeaders(res, h);
  }
  return json(503, { error: 'sitemap แบบสดต้องใช้ฐานข้อมูล ซึ่งยังไม่ได้ใส่ใน Cloudflare — ไฟล์สถิตยังไม่อยู่ในชุดนี้' });
}





const HANDLERS = {
  post: () => import('../api/post.js'),
  precedent: () => import('../api/precedent.js'),
  precedents: () => import('../api/precedents.js'),
  sitemap: () => import('../api/sitemap.js'),
  share: () => import('../api/share-pdf.js'),
  draft: () => import('../api/draft-petition.js'),
  courtTrack: () => import('../api/court-track.js'),
};

let fetchPatched = false;
/** fetch ไปที่เว็บตัวเอง (เช่น /_px/article.html) → อ่านจากไฟล์สถิตตรง ๆ ไม่วนออกเน็ต */
function patchFetch() {
  if (fetchPatched) return;
  fetchPatched = true;
  const real = globalThis.fetch.bind(globalThis);
  const own = /^(www\.law-craft\.co|law-craft\.co|lawcraft\.[a-z0-9-]+\.workers\.dev)$/i;
  globalThis.fetch = (input, init) => {
    try {
      const u = new URL(typeof input === 'string' ? input : input.url);
      const env = globalThis.__ENV__;
      if (env?.ASSETS && own.test(u.hostname) && (!init?.method || init.method === 'GET')) {
        return env.ASSETS.fetch(new Request(u.origin + u.pathname + u.search));
      }
    } catch { /* ใช้ fetch จริง */ }
    return real(input, init);
  };
}

/** URL ที่ใช้เป็นคีย์แคช: URL เดิม + รุ่นที่ deploy (ไม่มีรุ่น = URL เดิม) */
export function cacheKeyUrl(url, version) {
  const u = new URL(url);
  if (version) u.searchParams.set('__dv', String(version));
  return u.toString();
}

/** เลียนแบบ s-maxage ของ Vercel CDN ด้วย Cache API (เฉพาะ GET ที่ฟังก์ชันตอบ s-maxage) */
async function withEdgeCache(request, ctx, produce) {
  const canCache = request.method === 'GET' && typeof caches !== 'undefined' && caches.default;
  // คีย์แคชผูกกับรุ่นที่ deploy (version_metadata ใน wrangler.jsonc) — deploy ใหม่ = เลิกใช้แคชของรุ่นเก่าทันที (กัน sitemap ชุดเก่าค้างหลังแก้)
  const key = canCache ? new Request(cacheKeyUrl(request.url, globalThis.__ENV__?.CF_VERSION?.id), { method: 'GET' }) : null;
  if (key) { const hit = await caches.default.match(key); if (hit) return hit; }
  const res = await produce();
  const cc = res.headers.get('Cache-Control') || '';
  const m = /s-maxage=(\d+)/.exec(cc);
  if (key && m && (res.status === 200 || res.status === 301 || res.status === 404)) {
    const h = new Headers(res.headers);
    h.set('Cache-Control', `public, max-age=${Math.min(Number(m[1]), 86400)}`);
    const copy = new Response(res.clone().body, { status: res.status, headers: h });
    ctx?.waitUntil?.(caches.default.put(key, copy));
  }
  return res;
}

async function runApi(name, request, env, urlOverride) {
  const mod = await HANDLERS[name]();
  const { runNodeHandler } = await import('./vercel-compat.js');
  const res = await runNodeHandler(mod.default, request, { urlOverride });
  return withHeaders(res);
}

function handlePdf() {
  return json(501, {
    error: 'ไม่มีบริการนี้ — PDF สร้างในเบราว์เซอร์',
    code: 'PDF_CLIENT_SIDE',
  });
}

export async function handleRequest(request, env, ctx) {
  globalThis.__ENV__ = env;
  globalThis.__HYPERDRIVE_URL__ = env?.HYPERDRIVE?.connectionString || '';
  patchFetch();
  const route = routeRequest(request);
  const url = new URL(request.url);
  try {
    if (route.type === 'redirect') return redirect(route.location, route.status);
    if (route.type === 'rewrite-asset') return serveAsset(request, env, route.assetPath);
    if (route.type === 'spa') return serveAsset(request, env, route.assetPath, {}, { workspaceOrAdmin: true });
    if (route.type === 'api-pdf') return handlePdf();
    if (route.type === 'api-unknown') return json(404, { error: 'ไม่พบเส้นทางนี้' });
    if (route.type === 'dynamic') {
      const asset = await env.ASSETS.fetch(new Request(url.origin + url.pathname + (url.pathname.endsWith('/') ? '' : '/'), request));
      if (asset.status !== 404) return withHeaders(asset, cacheFor(url));
      return withEdgeCache(request, ctx, () => runApi(route.handler, request, env, route.url));
    }
    if (route.type === 'api-node') return withEdgeCache(request, ctx, () => runApi(route.handler, request, env));
    if (route.type === 'api-draft') return runApi('draft', request, env);
    if (route.type === 'api-court-track') return runApi('courtTrack', request, env);
    if (route.type === 'share-pdf') {
      const q = `/api/share-pdf?t=${encodeURIComponent(route.token || '')}${route.asPdf ? '&f=pdf' : ''}`;
      return runApi('share', request, env, q);
    }
    if (route.type === 'sitemap') {
      const q = route.part === 'index' ? '/api/sitemap' : route.part === 'pages' ? '/api/sitemap?part=pages' : `/api/sitemap?part=precedents&n=${route.n || 1}`;
      const live = await withEdgeCache(request, ctx, () => runApi('sitemap', request, env, q).catch(() => null)).catch(() => null);
      if (live && live.status < 500) return live;
      return handleSitemap(request, env, route); // ฐานฎีกาล่ม → ไฟล์สถิตสำรอง
    }
  } catch (e) {
    console.error('worker route', route.type, e?.message);
    return json(500, { error: 'เกิดข้อผิดพลาดในระบบ ลองใหม่อีกครั้ง' });
  }
  return serveAsset(request, env, undefined, cacheFor(url));
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};
