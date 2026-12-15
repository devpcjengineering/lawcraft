// ลิงก์ดู PDF ชุดเอกสารแบบไม่ต้องล็อกอิน บนโดเมนของเว็บเอง:  GET /p/<token>/  หรือ  /p/<token>.pdf  (vercel.json rewrite → /api/share-pdf?t=<token>)
//   ต้องมี rewrite ทั้งแบบมี / ท้ายและไม่มี เพราะ trailingSlash: true เด้ง /p/<token> ไป /p/<token>/ — ถ้าไม่มีกฎท้าย / จะตกไปหน้าแรก
//   • ลิงก์คงที่ต่อคดี — อัปโหลด PDF ทับแล้วลิงก์เดิมยังเปิดได้และได้ไฟล์ล่าสุดเสมอ (ปิดลิงก์/ออกลิงก์ใหม่จากหน้าออกเอกสาร → ลิงก์เดิม 404)
//   • ไฟล์จริงอยู่ใน Supabase (Edge Function `pdf` → bucket ส่วนตัว case-pdfs) ฟังก์ชันนี้ดึงมาส่งต่อ ผู้รับไม่เห็นและไม่ต้องใช้ URL ของ Supabase
//   • ตัวดึงภาพตัวอย่างของแอปแชต (LINE / Facebook / Messenger / X …) ได้หน้า HTML ที่มี og:image แทน เพราะบอทเหล่านั้นไม่เปิด PDF ; คนจริงได้ PDF ทันที
//   • Vercel จำกัดขนาดตอบกลับของฟังก์ชัน ~4.5 MB → ไฟล์ใหญ่กว่านั้นส่งต่อ (302) ไปยังไฟล์โดยตรง (ยังเปิดได้ เพียงแต่เห็น URL ของ Supabase)
import config from '../public/js/config.js';

const SITE = (process.env.SITE_URL || 'https://www.law-craft.co').replace(/\/$/, '');
const SB_URL = (process.env.SUPABASE_URL || config.supabase?.url || '').replace(/\/$/, '');
// Cloudflare Workers ส่งต่อไฟล์ใหญ่ได้ — หน้าแสดงผลอ่านไฟล์จากโดเมนเดียวกัน (ถ้า 302 ไป Supabase จะติด CORS)
const MAX_PROXY = 24 * 1024 * 1024;
const BOT_RE = /facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|WhatsApp|\bLine\b|LINE|Googlebot|bingbot|Applebot|Pinterest|Embedly|vkShare|Iframely|SkypeUriPreview|redditbot|Mastodon/i;
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** หน้าพักสำหรับบอทภาพตัวอย่าง และหน้าแสดงรายละเอียดคดีสำหรับผู้ใช้ */
function landing(token, { ok = true, title = 'ชุดเอกสารคดี', date = '', isBot = false } = {}) {
  const file = `/p/${token}.pdf`;
  const displayTitle = esc(title || 'ชุดเอกสารคดี');

  if (!ok) {
    return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ไม่พบเอกสาร · LawCraft by PKT</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500&display=swap');
body{margin:0;min-height:100vh;background:#0f172a;color:#f8fafc;font-family:'Noto Sans Thai',sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;}
.box{background:rgba(30,41,59,0.7);padding:40px;border-radius:20px;border:1px solid rgba(255,255,255,0.1);}
.err{color:#fca5a5;margin-bottom:20px;line-height:1.5;}
a{color:#64748b;text-decoration:none;font-size:14px;}
</style></head>
<body><div class="box"><p class="err">ไม่พบลิงก์นี้ หรือลิงก์ถูกยกเลิกแล้ว<br>กรุณาขอลิงก์ใหม่จากผู้ส่ง</p><a href="/">www.law-craft.co</a></div></body></html>`;
  }

  // สำหรับบอทแสดงภาพตัวอย่าง
  if (isBot) {
    return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${displayTitle} · LawCraft by PKT</title>
<meta name="description" content="เปิดดูชุดเอกสารคดี (PDF) ที่แชร์จากระบบร่างคำฟ้องของ LawCraft by PKT — ดูได้โดยไม่ต้องล็อกอิน ไฟล์ล่าสุดเสมอ">
<meta property="og:type" content="website"><meta property="og:site_name" content="LawCraft by PKT"><meta property="og:locale" content="th_TH">
<meta property="og:title" content="${displayTitle} · LawCraft by PKT"><meta property="og:description" content="เอกสารยื่นศาลตามแบบพิมพ์ศาลยุติธรรม — แตะเพื่อเปิดดูไฟล์ล่าสุด (ไม่ต้องล็อกอิน)">
<meta property="og:url" content="${SITE}/p/${token}/"><meta property="og:image" content="${SITE}/og-pdf.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${displayTitle} · LawCraft by PKT"><meta name="twitter:image" content="${SITE}/og-pdf.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg"><meta http-equiv="refresh" content="0;url=${file}">
</head><body></body></html>`;
  }

  let dateText = '';
  if (date) {
    const d = new Date(date);
    if (!isNaN(d.getTime())) dateText = `อัปเดต: ${d.toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })}`; // เซิร์ฟเวอร์รันเป็น UTC — ต้องระบุเวลาไทย
  }

  // สำหรับผู้ใช้ทั่วไป: วาดทีละหน้าด้วย pdf.js ให้พอดีความกว้างจอ (iframe บน iOS/แอปแชตเห็นแค่หน้าแรกและล้นจอ)
  // ดาวน์โหลดทั้งไฟล์ หรือเลือกหน้า → ตัดไฟล์ใหม่ในเบราว์เซอร์ด้วย pdf-lib
  const fname = (String(title || 'ชุดเอกสารคดี').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'ชุดเอกสารคดี');
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow"><title>${displayTitle} · LawCraft by PKT</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600&display=swap');
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0; min-height: 100%;
  background: #0f172a; color: #f8fafc;
  font-family: 'Noto Sans Thai', system-ui, -apple-system, sans-serif;
  -webkit-text-size-adjust: 100%;
}
.header {
  position: sticky; top: 0; height: 60px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 0 16px; padding-top: env(safe-area-inset-top); background: #1e293b; border-bottom: 1px solid rgba(255,255,255,0.08);
  box-shadow: 0 4px 12px rgba(0,0,0,0.2); z-index: 10;
}
.header-left { display: flex; align-items: center; gap: 12px; overflow: hidden; }
.logo-icon {
  width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #3b82f6, #ea580c); border-radius: 8px; color: #fff; flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(37,99,235,0.4);
}
.title-group { display: flex; flex-direction: column; overflow: hidden; white-space: nowrap; }
.title { font-size: 15px; font-weight: 600; color: #f1f5f9; margin: 0; overflow: hidden; text-overflow: ellipsis; }
.subtitle { font-size: 12px; color: #94a3b8; margin: 0; }
.header-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.btn {
  display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 8px;
  background: rgba(59,130,246,0.1); color: #60a5fa; text-decoration: none; font-size: 13px; font-weight: 500;
  border: 1px solid rgba(59,130,246,0.2); transition: all 0.2s;
}
.btn:hover { background: rgba(59,130,246,0.2); color: #93c5fd; }
button.btn { font-family: inherit; cursor: pointer; }
.btn.primary { background: #2563eb; color: #fff; border-color: #2563eb; }
.btn.primary:hover { background: #1d4ed8; color: #fff; }
.btn[disabled] { opacity: .5; pointer-events: none; }
.content { background: #e2e8f0; min-height: calc(100vh - 60px); padding: 12px 0 calc(24px + env(safe-area-inset-bottom)); }
.pages { width: 100%; max-width: 900px; margin: 0 auto; padding: 0 8px; }
.pg { position: relative; margin: 0 auto 12px; background: #fff; box-shadow: 0 1px 4px rgba(15,23,42,.25); border-radius: 2px; overflow: hidden; }
.pg canvas { display: block; width: 100%; height: 100%; }
.pg .no { position: absolute; right: 6px; bottom: 6px; font-size: 11px; color: #475569; background: rgba(255,255,255,.85); padding: 1px 6px; border-radius: 6px; }
.status { text-align: center; color: #334155; padding: 40px 16px; font-size: 14px; }
.status a { color: #2563eb; }
.sheet-bg { position: fixed; inset: 0; background: rgba(2,6,23,.55); z-index: 20; display: none; }
.sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 21; background: #fff; color: #0f172a; border-radius: 16px 16px 0 0;
  max-height: 88vh; display: none; flex-direction: column; padding-bottom: env(safe-area-inset-bottom); }
.open .sheet-bg { display: block; } .open .sheet { display: flex; }
@media (min-width: 700px) { .sheet { left: 50%; right: auto; bottom: auto; top: 50%; transform: translate(-50%,-50%); width: 560px; border-radius: 16px; } }
.sh-h { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 8px; }
.sh-h h2 { font-size: 16px; margin: 0; }
.x { border: 0; background: none; font-size: 24px; line-height: 1; color: #64748b; cursor: pointer; padding: 4px 8px; }
.sh-b { padding: 0 16px; overflow: auto; }
.opt { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 8px; cursor: pointer; font-size: 14px; }
.opt input[type=radio] { margin-top: 4px; width: 18px; height: 18px; flex-shrink: 0; }
.opt small { display: block; color: #64748b; font-size: 12px; }
.range { width: 100%; font: inherit; font-size: 16px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; margin-top: 6px; }
.quick { display: flex; gap: 6px; margin: 8px 0; flex-wrap: wrap; }
.quick button { font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 999px; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; cursor: pointer; }
.thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; padding: 4px 0 12px; }
.th { position: relative; border: 2px solid #e2e8f0; border-radius: 6px; background: #f8fafc; cursor: pointer; padding: 0; overflow: hidden; aspect-ratio: 1 / 1.414; }
.th canvas { width: 100%; height: 100%; display: block; object-fit: contain; }
.th span { position: absolute; left: 4px; bottom: 4px; font-size: 11px; background: rgba(15,23,42,.75); color: #fff; padding: 0 6px; border-radius: 6px; }
.th i { position: absolute; right: 4px; top: 4px; width: 20px; height: 20px; border-radius: 50%; border: 2px solid #94a3b8; background: #fff; }
.th.on { border-color: #2563eb; }
.th.on i { background: #2563eb; border-color: #2563eb; }
.th.on i::after { content: ''; position: absolute; left: 5px; top: 1px; width: 5px; height: 10px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.sh-f { display: flex; gap: 8px; align-items: center; justify-content: space-between; padding: 12px 16px; border-top: 1px solid #e2e8f0; }
.sh-f .cnt { font-size: 13px; color: #475569; }
.err { color: #b91c1c; font-size: 13px; min-height: 1em; margin: 4px 0; }
@media (max-width: 600px) {
  .header-right .btn span.lg { display: none; }
  .btn { padding: 8px 10px; }
}
</style></head>
<body>
  <div class="header">
    <div class="header-left">
      <div class="logo-icon">
        <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"></path></svg>
      </div>
      <div class="title-group">
        <h1 class="title" title="${displayTitle}">${displayTitle}</h1>
        <div class="subtitle"><span id="pc"></span>${dateText ? `${'<span id="pcsep"></span>'}${dateText}` : ''}</div>
      </div>
    </div>
    <div class="header-right">
      <button type="button" class="btn primary" id="dl" aria-haspopup="dialog">
        <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3"></path></svg>
        <span>ดาวน์โหลด</span>
      </button>
    </div>
  </div>
  <div class="content"><div class="pages" id="pages"><div class="status" id="st">กำลังโหลดเอกสาร…</div></div></div>

  <div class="sheet-bg" id="bg"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sht">
    <div class="sh-h"><h2 id="sht">ดาวน์โหลด PDF</h2><button type="button" class="x" id="close" aria-label="ปิด">×</button></div>
    <div class="sh-b">
      <label class="opt"><input type="radio" name="mode" value="all" checked><div>ทั้งไฟล์<small id="allinfo"></small></div></label>
      <label class="opt"><input type="radio" name="mode" value="pick"><div style="flex:1">เลือกหน้า<small>แตะภาพหน้าที่ต้องการ หรือพิมพ์เลขหน้า เช่น 1-3, 5</small>
        <input class="range" id="range" inputmode="text" autocomplete="off" placeholder="เช่น 1-3, 5"></div></label>
      <div id="pickbox" hidden>
        <div class="quick"><button type="button" data-q="all">เลือกทั้งหมด</button><button type="button" data-q="none">ล้าง</button><button type="button" data-q="odd">หน้าคี่</button><button type="button" data-q="even">หน้าคู่</button></div>
        <div class="thumbs" id="thumbs"></div>
      </div>
      <div class="err" id="err" role="alert"></div>
    </div>
    <div class="sh-f"><span class="cnt" id="cnt"></span><button type="button" class="btn primary" id="go">ดาวน์โหลด</button></div>
  </div>

<script src="/js/vendor/pdf.min.js"></script>
<script>
(function () {
  var FILE = ${JSON.stringify(file)}, NAME = ${JSON.stringify(fname)};
  var $ = function (id) { return document.getElementById(id); };
  var pagesEl = $('pages'), st = $('st');
  var bytes = null, doc = null, N = 0, sel = new Set(), rendered = new Map(), thumbsDone = new Set();

  function fail(msg) {
    st.innerHTML = msg + '<br><br><a href="' + FILE + '">เปิดไฟล์ PDF โดยตรง</a>';
  }
  if (!window.pdfjsLib) { fail('เปิดตัวแสดงเอกสารไม่ได้'); return; }
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js';

  fetch(FILE, { credentials: 'omit' }).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.arrayBuffer();
  }).then(function (buf) {
    bytes = new Uint8Array(buf);
    return pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  }).then(function (d) {
    doc = d; N = d.numPages;
    $('pc').textContent = N + ' หน้า';
    if ($('pcsep')) $('pcsep').textContent = ' · ';
    $('allinfo').textContent = N + ' หน้า';
    return d.getPage(1);
  }).then(function (p1) {
    var vp = p1.getViewport({ scale: 1 });
    st.remove();
    for (var i = 1; i <= N; i++) {
      var box = document.createElement('div');
      box.className = 'pg'; box.dataset.n = i;
      box.style.aspectRatio = vp.width + ' / ' + vp.height;
      box.innerHTML = '<span class="no">' + i + ' / ' + N + '</span>';
      pagesEl.appendChild(box);
      io.observe(box);
    }
  }).catch(function () { fail('โหลดเอกสารไม่สำเร็จ'); });

  // วาดเฉพาะหน้าที่ใกล้จอ — เอกสารยาวไม่กินหน่วยความจำมือถือ
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var n = +e.target.dataset.n;
      if (e.isIntersecting) draw(e.target, n);
      else if (rendered.has(n) && Math.abs(e.boundingClientRect.top) > window.innerHeight * 4) { var c = e.target.querySelector('canvas'); if (c) { c.width = c.height = 0; c.remove(); } rendered.delete(n); }
    });
  }, { rootMargin: '150% 0px' });

  function draw(box, n) {
    if (rendered.has(n)) return;
    var w = box.clientWidth; rendered.set(n, w);
    doc.getPage(n).then(function (pg) {
      var base = pg.getViewport({ scale: 1 });
      box.style.aspectRatio = base.width + ' / ' + base.height;
      var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      var vp = pg.getViewport({ scale: (w / base.width) * dpr });
      var c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () {
        if (rendered.get(n) !== w) return;
        var old = box.querySelector('canvas'); if (old) old.remove();
        box.insertBefore(c, box.firstChild);
      });
    }).catch(function () { rendered.delete(n); });
  }
  var lastW = window.innerWidth, rt;
  window.addEventListener('resize', function () {
    if (Math.abs(window.innerWidth - lastW) < 40) return; // แถบที่อยู่มือถือยืด/หด ไม่ต้องวาดใหม่
    lastW = window.innerWidth; clearTimeout(rt);
    rt = setTimeout(function () { rendered.clear(); pagesEl.querySelectorAll('.pg').forEach(function (b) { io.unobserve(b); io.observe(b); }); }, 250);
  });

  // ---------- ดาวน์โหลด ----------
  var body = document.body, thumbs = $('thumbs'), range = $('range'), err = $('err'), go = $('go');
  function mode() { return document.querySelector('input[name=mode]:checked').value; }
  function openSheet() { body.classList.add('open'); err.textContent = ''; sync(); }
  function closeSheet() { body.classList.remove('open'); }
  $('dl').onclick = function () { if (!N) { location.href = FILE; return; } openSheet(); };
  $('close').onclick = closeSheet; $('bg').onclick = closeSheet;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  function parseRange(s) {
    var out = new Set(), bad = false;
    String(s).replace(/[๐-๙]/g, function (d) { return '๐๑๒๓๔๕๖๗๘๙'.indexOf(d); }).split(/[,\\s]+/).forEach(function (part) {
      if (!part) return;
      var m = part.match(/^(\\d+)(?:[-–](\\d*))?$/);
      if (!m) { bad = true; return; }
      var a = +m[1], b = m[2] === undefined ? a : (m[2] === '' ? N : +m[2]);
      if (a > b) { var t = a; a = b; b = t; }
      if (a < 1 || b > N) { bad = true; return; }
      for (var i = a; i <= b; i++) out.add(i);
    });
    return { set: out, bad: bad };
  }
  function rangeText(set) {
    var a = Array.from(set).sort(function (x, y) { return x - y; }), out = [], i = 0;
    while (i < a.length) { var j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; out.push(j > i ? a[i] + '-' + a[j] : String(a[i])); i = j + 1; }
    return out.join(', ');
  }
  function sync() {
    var pick = mode() === 'pick';
    $('pickbox').hidden = !pick;
    if (pick) buildThumbs();
    thumbs.querySelectorAll('.th').forEach(function (b) { var on = sel.has(+b.dataset.n); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var k = pick ? sel.size : N;
    $('cnt').textContent = pick ? (k ? 'เลือก ' + k + ' จาก ' + N + ' หน้า' : 'ยังไม่ได้เลือกหน้า') : 'ทั้งไฟล์ ' + N + ' หน้า';
    go.disabled = pick && !k;
  }
  document.querySelectorAll('input[name=mode]').forEach(function (r) { r.onchange = function () { err.textContent = ''; sync(); }; });
  range.addEventListener('focus', function () { document.querySelector('input[name=mode][value=pick]').checked = true; sync(); });
  range.addEventListener('input', function () {
    var r = parseRange(range.value);
    err.textContent = r.bad ? 'เลขหน้าต้องอยู่ระหว่าง 1–' + N + ' เช่น 1-3, 5' : '';
    sel = r.set; sync();
  });
  document.querySelectorAll('.quick button').forEach(function (b) {
    b.onclick = function () {
      var q = b.dataset.q; sel = new Set();
      for (var i = 1; i <= N; i++) if (q === 'all' || (q === 'odd' && i % 2) || (q === 'even' && !(i % 2))) sel.add(i);
      range.value = rangeText(sel); err.textContent = ''; sync();
    };
  });

  var tio = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var b = e.target, n = +b.dataset.n; tio.unobserve(b);
      if (thumbsDone.has(n)) return; thumbsDone.add(n);
      doc.getPage(n).then(function (pg) {
        var base = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 180 / base.width });
        var c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () { b.insertBefore(c, b.firstChild); });
      }).catch(function () {});
    });
  }, { root: document.querySelector('.sh-b'), rootMargin: '200px 0px' });
  function buildThumbs() {
    if (thumbs.childElementCount) return;
    for (var i = 1; i <= N; i++) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'th'; b.dataset.n = i; b.setAttribute('aria-label', 'หน้า ' + i);
      b.innerHTML = '<span>' + i + '</span><i></i>';
      b.onclick = function () { var n = +this.dataset.n; if (sel.has(n)) sel.delete(n); else sel.add(n); range.value = rangeText(sel); err.textContent = ''; sync(); };
      thumbs.appendChild(b); tio.observe(b);
    }
  }

  var libP = null;
  function loadLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    return libP || (libP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = '/js/vendor/pdf-lib.min.js';
      s.onload = function () { res(window.PDFLib); }; s.onerror = function () { libP = null; rej(new Error('lib')); };
      document.head.appendChild(s);
    }));
  }
  function save(blob, name) {
    var f = null;
    try { f = new File([blob], name, { type: 'application/pdf' }); } catch (e) {}
    // iPhone/แอปแชต: ลิงก์ดาวน์โหลดจาก blob มักไม่ทำงาน → ใช้หน้าแชร์ของเครื่อง (มี “บันทึกไปยังไฟล์”)
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && f && navigator.canShare && navigator.canShare({ files: [f] })) {
      return navigator.share({ files: [f], title: name }).catch(function () {});
    }
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  go.onclick = function () {
    err.textContent = '';
    if (mode() === 'all') { save(new Blob([bytes], { type: 'application/pdf' }), NAME + '.pdf'); closeSheet(); return; }
    var pages = Array.from(sel).sort(function (a, b) { return a - b; });
    if (!pages.length) return;
    go.disabled = true; go.textContent = 'กำลังเตรียมไฟล์…';
    loadLib().then(function (L) {
      return L.PDFDocument.load(bytes, { ignoreEncryption: true }).then(function (src) {
        return L.PDFDocument.create().then(function (out) {
          return out.copyPages(src, pages.map(function (n) { return n - 1; })).then(function (cp) {
            cp.forEach(function (p) { out.addPage(p); });
            return out.save();
          });
        });
      });
    }).then(function (u8) {
      save(new Blob([u8], { type: 'application/pdf' }), NAME + ' (หน้า ' + rangeText(new Set(pages)) + ').pdf');
      closeSheet();
    }).catch(function () { err.textContent = 'ตัดหน้าไม่สำเร็จ — ลองดาวน์โหลดทั้งไฟล์แทน'; })
      .then(function () { go.textContent = 'ดาวน์โหลด'; sync(); });
  };
})();
</script>
</body></html>`;
}


function send(res, status, html) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  return res.status(status).send(html);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).send('method not allowed'); }
  const u = new URL(req.url || '/', SITE);
  const token = String(u.searchParams.get('t') || '').toLowerCase();
  const wantsPdf = u.searchParams.get('f') === 'pdf';
  if (!/^[a-f0-9]{64}$/.test(token) || !SB_URL) return send(res, 404, landing('', { ok: false }));
  
  const isBot = BOT_RE.test(req.headers['user-agent'] || '');
  if (!wantsPdf && isBot) return send(res, 200, landing(token, { isBot }));
  
  const src = `${SB_URL}/functions/v1/pdf/${token}.pdf`;
  
  if (!wantsPdf) {
    let headRes;
    try { headRes = await fetch(src, { method: 'HEAD', signal: AbortSignal.timeout(5000) }); } catch { headRes = null; }
    if (!headRes || headRes.status === 404) return send(res, 404, landing(token, { ok: false }));
    const dec = (v) => { try { return decodeURIComponent(v || ''); } catch { return ''; } }; // ค่าเสีย (%) ไม่ทำให้ฟังก์ชันล่ม
    const title = dec(headRes.headers.get('X-Case-Title')).slice(0, 200);
    const date = dec(headRes.headers.get('X-Case-Updated')).slice(0, 40);
    return send(res, 200, landing(token, { ok: true, title, date, isBot }));
  }

  let up;
  try { up = await fetch(src, { method: req.method, headers: { Accept: 'application/pdf' }, signal: AbortSignal.timeout(12000) }); } catch { up = null; }
  if (!up || up.status === 404) return send(res, 404, landing(token, { ok: false }));
  if (!up.ok) return send(res, 502, landing(token, { ok: false }));
  const size = Number(up.headers.get('content-length') || 0);
  if (size > MAX_PROXY) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Location', src); return res.status(302).end(); }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', up.headers.get('content-disposition') || `inline; filename*=UTF-8''${encodeURIComponent('ชุดเอกสาร')}.pdf`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'HEAD') { if (size) res.setHeader('Content-Length', String(size)); return res.status(200).end(); }
  const buf = Buffer.from(await up.arrayBuffer());
  if (buf.length > MAX_PROXY + 65536) { res.removeHeader('Content-Type'); res.removeHeader('Content-Disposition'); res.setHeader('Location', src); return res.status(302).end(); }
  res.setHeader('Content-Length', String(buf.length));
  return res.status(200).send(buf);
}
