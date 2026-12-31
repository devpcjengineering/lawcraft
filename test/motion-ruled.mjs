// ทดสอบคำร้องแบบ ๗ และคำให้การแบบ ๑๑ บนเส้นจุด: หมายเหตุ/ช่องลงชื่อเฉพาะหน้าแรก · เลขหน้า -๒- ตั้งแต่หน้าสอง · ข้อความไม่ทับหมายเหตุ ไม่หาย ไม่ซ้ำข้ามหน้า · ทุกระดับซูม
// ใช้ Edge จริง + เซิร์ฟเวอร์ในเครื่อง (ข้ามถ้าไม่มี Edge หรือตั้ง TABLECUT_NO_BROWSER=1)   ใช้: node test/motion-ruled.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const edge = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => fs.existsSync(p));
if (process.env.TABLECUT_NO_BROWSER || !edge) { console.log('ข้าม (ไม่มี Edge/Chrome หรือตั้ง TABLECUT_NO_BROWSER)'); process.exit(0); }

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = await freePort(), cdpPort = await freePort();
const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, LOCAL_BACKEND: '1', PORT: String(port) }, stdio: 'ignore' });
const browser = spawn(edge, [`--remote-debugging-port=${cdpPort}`, '--headless=new', '--disable-gpu', '--user-data-dir=' + path.join(process.env.TEMP || '.', 'motionruled-' + cdpPort), 'about:blank'], { stdio: 'ignore' });
const cleanup = () => { try { server.kill(); } catch { /* ignore */ } try { browser.kill(); } catch { /* ignore */ } };
process.on('exit', cleanup);
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/css/doc.css`)).ok) break; } catch { /* รอเซิร์ฟเวอร์ */ } await sleep(250); }
  let targets;
  for (let i = 0; i < 60; i++) { try { targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json(); if (targets.length) break; } catch { /* รอเบราว์เซอร์ */ } await sleep(250); }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/css/doc.css` });
  await sleep(1000);

  const SCRIPT = `
const { newCase, newParty, newWitness } = await import('/shared/model.js');
const { buildDocuments } = await import('/shared/docs.js');
const { docHtml } = await import('/js/render-html.js');
const { paginateHtml, documentFontsReady } = await import('/js/paginate.js');
const c = newCase('civil');
c.court = 'ศาลจังหวัดเชียงราย';
const mk = (role, f, l) => Object.assign(newParty(role), { prefix: 'นาย', first: f, last: l });
c.parties = [mk('plaintiff', 'สมมติ', 'ทดสอบ'), mk('defendant', 'จำเลย', 'ตัวอย่าง')];
const T = 'จำเลยขอเรียนว่า คดีนี้ศาลนัดสืบพยานโจทก์ในวันนี้ แต่ทนายความจำเลยติดว่าความที่ศาลอื่นซึ่งนัดไว้ก่อนแล้ว จึงไม่อาจมาว่าความในคดีนี้ได้ ';
const M = (id, text) => ({ id, kind: 'คำร้อง', title: 'ขอเลื่อนคดี', filerRole: 'ทนายจำเลย', filerPrefix: 'นางสาว', filerFirst: 'เอ', filerLast: 'ทดสอบ', text });
c.motions = [M('blank', ''), M('long', Array.from({ length: 6 }, (_, i) => 'ข้อ ' + (i + 1) + '. ' + T.repeat(3)).join('\\n')), M('one', 'ข้อ 1. ' + T.repeat(9))];
c.docs = { ...c.docs, answer: true };
c.witnesses = Array.from({ length: 60 }, (_, i) => ({ ...newWitness('person'), name: 'นายพยาน คนที่ ' + (i + 1) }));
c.answer = { defendantId: c.parties[1].id, text: Array.from({ length: 7 }, (_, i) => 'ข้อ ' + (i + 1) + '. ' + T.repeat(3)).join('\\n') };
const docs = buildDocuments(c, { laws: [], items: [], formText: {} }).filter((d) => /^motion-|^answer$|^witness$/.test(d.id));
await documentFontsReady();
const html = docs.map((d) => paginateHtml(docHtml(d, {}))).join('');
document.open();
document.write('<!doctype html><html lang="th"><head><meta charset="utf-8"><base href="' + location.origin + '/"><link rel="stylesheet" href="css/doc.css"></head><body style="margin:0">' + html + '</body></html>');
document.close();
await new Promise((r) => setTimeout(r, 1000));
await document.fonts.ready;
const out = {}, rg = document.createRange();
for (const zm of [1, 0.7, 1.25]) {
  document.body.style.zoom = String(zm);
  await new Promise((r) => setTimeout(r, 150));
  out[zm] = [...document.querySelectorAll('section.sheet')].map((sh) => {
    const clip = sh.querySelector('.flow-clip'), cr = clip.getBoundingClientRect(), foot = sh.querySelector('.pgfoot'), fr = foot?.getBoundingClientRect();
    // บรรทัดข้อความเนื้อเรื่องที่มองเห็นจริง (หลังตัดด้วย overflow ของทุกชั้น)
    const lines = new Map(), w = document.createTreeWalker(clip, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode; if (foot?.contains(n) || n.parentElement.closest('.pgno') || !n.nodeValue.trim()) continue;
      let top = cr.top, bottom = cr.bottom;
      for (let e = n.parentElement; e && e !== clip; e = e.parentElement) if (e.style.overflow === 'hidden') { const r = e.getBoundingClientRect(); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
      if (!n.parentElement.closest('.rl')) continue;
      for (let i = 0; i < n.nodeValue.length; i++) { rg.setStart(n, i); rg.setEnd(n, i + 1); const q = rg.getClientRects()[0]; if (!q) continue; const m = (q.top + q.bottom) / 2; if (m > top && m < bottom) { const k = Math.round(m); lines.set(k, (lines.get(k) || '') + n.nodeValue[i]); } }
    }
    return { doc: sh.dataset.doc, pg: +sh.dataset.pg, cells: [...sh.querySelectorAll('.tbl tbody td:first-child')].map((x) => x.textContent.trim()).filter(Boolean), odd: sh.querySelector('.oddtop')?.textContent.replace(/\\s+/g, ' ').trim() || '', gap: (() => { const o = sh.querySelector('.oddtop'), t = sh.querySelector('.tbl'); return o && t ? (t.getBoundingClientRect().top - o.getBoundingClientRect().bottom) / zm : 0; })(), no: sh.querySelector('.pgno')?.textContent.trim() || '', foot: foot ? foot.textContent : '', footTop: fr?.top, lastDot: Math.max(...[...sh.querySelectorAll('.rl-dot')].map((d) => d.getBoundingClientRect().top)), left: (sh.getBoundingClientRect().top + 297 * 96 / 25.4 * zm - (fr?.bottom || 0)) / zm * 25.4 / 96, maxLine: Math.max(0, ...lines.keys()), dots: sh.querySelectorAll('.rl-dot').length, text: [...lines.values()].join(''), z: zm };
  });
}
return JSON.stringify(out);`;
  const ev = await send('Runtime.evaluate', { expression: `(async()=>{${SCRIPT}})()`, awaitPromise: true, returnByValue: true });
  const val = ev.result?.result?.value;
  assert.ok(val, 'สคริปต์ในหน้าล้มเหลว ' + JSON.stringify(ev.result?.exceptionDetails?.exception?.description || ev.result));
  const res = JSON.parse(val);
  for (const [zm, sheets] of Object.entries(res)) {
    const count = {};
    const wit = sheets.filter((s) => s.doc === 'witness'); // บัญชีพยาน: ไม่มีเลขหน้า · หน้าคี่ตั้งแต่หน้า ๓ = แบบ ๑๕ ทวิ (หัว + พลิก) หน้าคู่มีแต่ตารางกับผู้ระบุ
    assert.ok(wit.length >= 5, `ซูม ${zm} บัญชีพยานหลายหน้า (${wit.length})`);
    for (const s of wit) {
      const at = `ซูม ${zm} บัญชีพยานหน้า ${s.pg}`, odd = s.pg > 1 && s.pg % 2 === 1;
      assert.deepEqual([s.no, s.dots, /๑๕ ทวิ.*บัญชีพยาน.*คดีหมายเลขดำที่.*คดีหมายเลขแดงที่/.test(s.odd), /พลิก/.test(s.foot), /หมายเหตุ/.test(s.foot), /ผู้ระบุ/.test(s.foot)], ['', 0, odd, s.pg % 2 === 1, s.pg === 1, true], at);
      assert.ok(Math.abs(s.gap) < 3, `${at}: ตารางชิดใต้หัว (${s.gap}px)`); assert.ok(s.left > 9, `${at}: ขอบล่าง ${s.left} มม.`);
    }
    assert.deepEqual(wit.flatMap((s) => s.cells), Array.from({ length: wit.flatMap((s) => s.cells).length }, (_, i) => String(i + 1).replace(/\d/g, (x) => '๐๑๒๓๔๕๖๗๘๙'[x])), `ซูม ${zm} อันดับพยานครบ เรียงต่อเนื่อง`);
    assert.ok(wit.flatMap((s) => s.cells).length >= 60, `ซูม ${zm} พยานครบทุกคน`);
    for (const s of sheets.filter((x) => x.doc !== 'witness')) {
      const at = `ซูม ${zm} ${s.doc} หน้า ${s.pg}`;
      count[s.doc] = Math.max(count[s.doc] || 0, s.pg);
      assert.equal(/หมายเหตุ/.test(s.foot) && (s.doc === 'answer' ? /จำเลย/.test(s.foot) && /กรณีจำเลยหลายคน/.test(s.foot) : /ผู้ร้อง/.test(s.foot)), s.pg === 1, at + ': หมายเหตุ + ช่องลงชื่อ เฉพาะหน้าแรก');
      assert.equal(s.no, s.pg === 1 ? '' : `-${'๐๑๒๓๔๕๖๗๘๙'[s.pg]}-`, at + ': เลขหน้า');
      assert.ok(s.dots >= (s.pg === 1 ? 5 : 20), `${at}: เส้นจุดเต็มหน้า (${s.dots})`);
      if (s.footTop) assert.ok(s.maxLine < s.footTop, `${at}: ข้อความทับหมายเหตุ (${s.maxLine} ≥ ${s.footTop})`);
    }
    // หน้าแรกเต็มทุกแถว: เส้นจุดสุดท้ายชิดเส้นคั่นท้ายหน้า ไม่เหลือที่ว่างหนึ่งแถว และท้ายหน้ายังห่างขอบกระดาษ
    for (const s of sheets.filter((x) => x.pg === 1 && x.doc !== 'witness')) { const gap = (s.footTop - s.lastDot) / zm; assert.ok(gap > -1 && gap < 4, `ซูม ${zm} ${s.doc}: ช่องว่างเหนือเส้นคั่นหน้าแรก ${gap}px`); assert.ok(s.left > 9, `ซูม ${zm} ${s.doc}: ขอบล่างหน้าแรก ${s.left} มม.`); }
    for (const id of ['motion-blank', 'motion-long', 'motion-one', 'answer']) assert.ok(count[id] >= 2, `ซูม ${zm} ${id}: อย่างน้อย 2 หน้า (${JSON.stringify(count)})`);
    // ข้อความครบ ไม่หาย ไม่ซ้ำตรงรอยต่อหน้า
    const cnt = (id) => sheets.filter((s) => s.doc === id).map((s) => s.text).join('').replace(/\s|\u200b|\u2060/g, '').split('จึงไม่อาจมาว่าความในคดีนี้ได้').length - 1;
    assert.equal(cnt('motion-long'), 18, `ซูม ${zm}: ข้อความครบทุกบรรทัด`);
    assert.equal(cnt('answer'), 21, `ซูม ${zm}: คำให้การครบทุกบรรทัด`);
    assert.equal(cnt('motion-one'), 9, `ซูม ${zm}: ข้อเดียวยาวข้ามหน้าครบทุกบรรทัด`);
  }
  console.log('motion-ruled ผ่าน: หน้าแรกมีหมายเหตุ หน้าถัดไปมีเลขหน้า ข้อความไม่ทับไม่หาย ที่ซูม', Object.keys(res).join(' / '));
  ws.close();
} finally { cleanup(); }
process.exit(0);
