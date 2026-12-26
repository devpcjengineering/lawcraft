// เราเตอร์ของหลังบ้าน (/workspace/…) ด้วย History API — ไม่มีไลบรารี
//   /workspace/                         รายการคดี
//   /workspace/new/criminal|civil       เปิดคดีใหม่ (?charge=<id> เลือกข้อหาไว้ให้) แล้วเปลี่ยนเป็น /case/<id>/case
//   /workspace/case/<id>/<tab>          พื้นที่ทำงานของคดี (tab = case parties counsel … ดู CASE_TABS)
//   /workspace/contacts | inbox | site  สมุดรายชื่อ · กล่องข้อความปรึกษา · จัดการเว็บไซต์
//   /workspace/content/articles[/<slug>] | laws | pages   จัดการเนื้อหา
//   /workspace/login | setup            เข้าสู่ระบบ · ตั้งผู้ดูแลคนแรก
// ผู้ใช้กดไปหน้าอื่น = pushState, ปรับ URL ให้ถูกรูป/ย้ายเส้นทาง = replaceState, ปุ่มย้อนกลับ/ไปข้างหน้า = popstate
// ชื่อหน้า (routeLabel) ใช้ทั้งหน้าโหลด “กำลังโหลด…ชื่อหน้า” และชื่อแท็บเบราว์เซอร์ — ตารางเดียวกันถูกย่อไว้ใน <script> ตั้งต้นของ workspace/index.html
export const BASE = '/workspace';

export const TAB_NAMES = {
  case: 'ข้อมูลคดี', people: 'บุคคลในคดี', parties: 'คู่ความ', counsel: 'ทนายความ', complaint: 'คำฟ้อง', prayer: 'คำขอท้ายคำฟ้อง', service: 'คำร้องส่งหมาย',
  witness: 'บัญชีพยาน', summons: 'หมายนัดไต่สวน / หมายเรียกจำเลย', freeze: 'หมายอายัดชั่วคราว', motions: 'คำร้อง / คำแถลง', extras: 'คำให้การ · สัญญา · อุทธรณ์', export: 'ออกเอกสาร',
  ref: 'ตำรากฎหมาย', formtext: 'ข้อความในแบบฟอร์ม', layout: 'ตัวหนังสือ & ตราครุฑ', forms: 'แบบพิมพ์ศาล', files: 'แฟ้มเอกสาร',
};
export const CASE_TABS = Object.keys(TAB_NAMES);
const TAB_ALIAS = { charges: 'complaint', facts: 'complaint', attachments: 'files' };
export const CONTENT_TABS = ['articles', 'laws', 'procedure', 'pages', 'portfolio'];
const CONTENT_NAMES = { articles: 'บทความ', laws: 'ข้อกฎหมาย', procedure: 'ขั้นตอนฟ้องคดี', pages: 'ข้อความหน้าเว็บ', portfolio: 'ผลงาน' };
const CONTENT_WITH_SLUG = new Set(['articles', 'portfolio']); // แท็บที่มีหน้าแก้รายการ /content/<tab>/<slug|id>
const SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export const urls = {
  home: () => BASE + '/',
  login: () => BASE + '/login',
  setup: () => BASE + '/setup',
  // side = 'defendant' → เปิดคดีฝั่งจำเลย (1 คดีเป็นโจทก์หรือจำเลยอย่างใดอย่างหนึ่งเท่านั้น เลือกตอนสร้างแล้วสลับไม่ได้)
  // ไม่ระบุ side (และไม่มี charge) = หน้าเลือกฝั่งก่อนสร้างคดี
  newCase: (type, charge, side) => `${BASE}/new/${type === 'civil' ? 'civil' : 'criminal'}${charge ? '?charge=' + encodeURIComponent(charge) : side === 'defendant' || side === 'plaintiff' ? '?side=' + side : ''}`,
  caseTab: (id, tab = 'case') => `${BASE}/case/${encodeURIComponent(id)}/${tab}`,
  contacts: () => BASE + '/contacts',
  letters: (tpl = '') => BASE + '/letters' + (tpl ? '?tpl=' + encodeURIComponent(tpl) : ''),
  letterGroup: (g) => BASE + '/letters?group=' + encodeURIComponent(g),
  letter: (id) => `${BASE}/letters/${encodeURIComponent(id)}`,
  inbox: () => BASE + '/inbox',
  lawyers: () => BASE + '/lawyers',
  site: () => BASE + '/site',
  content: (tab = 'articles', slug = '') => `${BASE}/content/${tab}${CONTENT_WITH_SLUG.has(tab) && slug ? '/' + encodeURIComponent(slug) : ''}`,
};

/** URL → { name, …พารามิเตอร์, canonical (พาธที่ถูกรูป) } ; พาธที่ไม่รู้จัก = หน้ารายการคดี */
export function parseRoute(pathname = location.pathname, search = location.search) {
  let parts = String(pathname).replace(/\/+$/, '').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (parts[0] === 'workspace') parts = parts.slice(1);
  const q = new URLSearchParams(search);
  const r = (o) => ({ ...o, canonical: o.canonical });
  const [a, b, c] = parts;
  if (!a) return r({ name: 'home', canonical: urls.home() });
  if (a === 'login' && !b) return r({ name: 'login', canonical: urls.login() });
  if (a === 'setup' && !b) return r({ name: 'setup', canonical: urls.setup() });
  if (a === 'new' && (b === 'criminal' || b === 'civil') && !c) {
    const charge = q.get('charge') || '', qs = q.get('side');
    // มีข้อหาจากบทความ = ฝั่งโจทก์ ; ไม่ระบุฝั่ง = หน้าเลือกฝั่ง (pickSide)
    const side = qs === 'defendant' || qs === 'plaintiff' ? qs : (charge ? 'plaintiff' : '');
    if (!side) return r({ name: 'pickSide', type: b, canonical: urls.newCase(b) });
    return r({ name: 'new', type: b, charge, side, canonical: urls.newCase(b, charge, side) });
  }
  if (a === 'case' && b && ID.test(b)) {
    let tab = TAB_ALIAS[c] || c || 'case';
    if (!CASE_TABS.includes(tab)) tab = 'case';
    return r({ name: 'case', id: b, tab, canonical: urls.caseTab(b, tab) });
  }
  if (a === 'contacts' && !b) return r({ name: 'contacts', canonical: urls.contacts() });
  if (a === 'letters' && !b) return r({ name: 'letterNew', tpl: q.get('tpl') || '', group: q.get('group') || '', canonical: q.get('group') ? urls.letterGroup(q.get('group')) : urls.letters() });
  if (a === 'letters' && b && ID.test(b)) return r({ name: 'letter', id: b, canonical: urls.letter(b) });
  if (a === 'lawyers' && !b) return r({ name: 'lawyers', canonical: urls.lawyers() });
  if (a === 'inbox' && !b) return r({ name: 'inbox', canonical: urls.inbox() });
  if (a === 'site' && !b) return r({ name: 'site', canonical: urls.site() });
  if (a === 'content') {
    const tab = CONTENT_TABS.includes(b) ? b : 'articles';
    const slug = CONTENT_WITH_SLUG.has(tab) && b === tab && c && SLUG.test(c) ? c : '';
    return r({ name: 'content', tab, slug, canonical: urls.content(tab, slug) });
  }
  return r({ name: 'home', canonical: urls.home() });
}

/** ชื่อหน้าสำหรับ “กำลังโหลด…ชื่อหน้า” และชื่อแท็บ */
export function routeLabel(r) {
  switch (r.name) {
    case 'home': return 'รายการคดี';
    case 'login': return 'เข้าสู่ระบบ';
    case 'setup': return 'ตั้งผู้ดูแลระบบ';
    case 'new': return 'คดีใหม่';
    case 'case': return TAB_NAMES[r.tab] || 'ข้อมูลคดี';
    case 'contacts': return 'สมุดรายชื่อ';
    case 'pickSide': return 'คดีใหม่ — เลือกฝั่ง';
    case 'letterNew': return 'เลือกแบบหนังสือ';
    case 'letter': return 'หนังสือบอกกล่าว';
    case 'inbox': return 'กล่องข้อความปรึกษา';
    case 'lawyers': return 'รายชื่อทนายความบนเว็บ';
    case 'site': return 'จัดการเว็บไซต์';
    case 'content': return r.slug ? (r.tab === 'portfolio' ? 'แก้ไขผลงาน' : 'แก้ไขบทความ') : 'จัดการเนื้อหา · ' + CONTENT_NAMES[r.tab];
    default: return 'รายการคดี';
  }
}
export const setTitle = (label) => { document.title = (label ? label + ' · ' : '') + 'LawCraft by PKT'; };

// ---------- ควบคุมการนำทาง ----------
let handler = null;
const here = () => location.pathname + location.search;

/**
 * ไปที่ URL (ในหลังบ้านเดียวกัน)
 *  replace: ใช้ replaceState แทน pushState · quiet: แก้ URL อย่างเดียว ไม่เรียกตัวแสดงหน้า (หน้าจอเปลี่ยนไปแล้ว)
 * คืน Promise ที่จบเมื่อวาดหน้าเสร็จ
 */
export function go(url, { replace = false, quiet = false } = {}) {
  if (url === here()) replace = true; // กดลิงก์หน้าเดิม: ไม่เพิ่มประวัติซ้ำ
  try { history[replace ? 'replaceState' : 'pushState'](null, '', url); } catch { location.assign(url); return Promise.resolve(); }
  return quiet || !handler ? Promise.resolve() : handler(parseRoute(), 'nav');
}

/** แก้ URL ให้ตรงหน้าปัจจุบันโดยไม่เพิ่มประวัติ (ย้ายเส้นทาง/ทำให้ถูกรูป) */
export function replaceUrl(url) { if (url !== here()) { try { history.replaceState(null, '', url); } catch { /* ข้าม */ } } }

/** ลิงก์ที่อยู่ในหลังบ้านและไม่ใช่การเปิดแท็บใหม่/ดาวน์โหลด */
function internalLink(a, e) {
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  if (a.target && a.target !== '_self') return null;
  if (a.hasAttribute('download') || a.closest('[data-act]')) return null; // ลิงก์ที่ผูก data-act ให้ระบบ action จัดการเอง
  let u; try { u = new URL(a.href, location.href); } catch { return null; }
  if (u.origin !== location.origin || !(u.pathname === BASE || u.pathname.startsWith(BASE + '/'))) return null;
  return u.pathname + u.search + u.hash;
}

/** เริ่มเราเตอร์: onRoute(route, source) ถูกเรียกเมื่อ URL เปลี่ยน (popstate | nav | init) */
export function initRouter(onRoute) {
  handler = onRoute;
  try { history.scrollRestoration = 'manual'; } catch { /* ข้าม */ }
  window.addEventListener('popstate', () => { onRoute(parseRoute(), 'pop'); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    const to = internalLink(a, e);
    if (!to) return;
    e.preventDefault();
    go(to.replace(/#.*$/, ''));
  });
}
export const start = () => handler?.(parseRoute(), 'init');

/** ลิงก์เก่า (#setup · #newcase=…&charge=… · #case=…&tab=…) → พาธใหม่ ; ไม่ใช่รูปแบบเก่า = null (ไม่แตะ hash ของ OAuth) */
export function legacyHashTarget(hash = location.hash) {
  const h = new URLSearchParams(String(hash).replace(/^#/, ''));
  if (h.has('setup') && !h.has('access_token')) return urls.setup();
  const nt = h.get('newcase');
  if (nt === 'criminal' || nt === 'civil') return urls.newCase(nt, h.get('charge') || '');
  if (h.get('case') && ID.test(h.get('case'))) return urls.caseTab(h.get('case'), CASE_TABS.includes(h.get('tab')) ? h.get('tab') : 'case');
  return null;
}
