// ร่างคำร้องจากข้อมูลในสำนวน ด้วย OpenTyphoon (ใช้ฝั่งเซิร์ฟเวอร์เท่านั้น — ห้ามนำคีย์ไปไว้ในเบราว์เซอร์)
import { partyName, plaintiffs, defendants, witnessList, witnessKind, witnessAddrText, caseKindLabel } from './model.js';
import { addressText, isBkk, toThaiDigits } from './thai.js';
import { formatFilerForPrompt, resolveDraftFiler, parseExtractedFiler } from './petition-filer.js';

export const TYPHOON_BASE = (process.env.TYPHOON_BASE_URL || 'https://api.opentyphoon.ai/v1').replace(/\/$/, '');
export const TYPHOON_MODEL = process.env.TYPHOON_MODEL || 'typhoon-v2.5-30b-a3b-instruct';
export const MAX_COMPLETION = 8192;
const CHARS_PER_TOKEN = 1.6;
const DOC_BUDGET = 90_000;

export const SYSTEM_PROMPT = `คุณเป็นนิติกรที่ร่างเนื้อหาคำร้องต่อศาลไทยให้ระบบ LawCraft
ระบบจะใส่หัวเอกสาร (แบบ ๗) ศาล เลขคดี คู่ความ คำขึ้นต้น ลงชื่อ และคำลงท้ายให้อยู่แล้ว
คุณต้องตอบเฉพาะเนื้อหาคำร้อง ตามรูปแบบนี้เท่านั้น:

เรื่อง: <เรื่องสั้นใต้หัวเอกสาร>
---
ข้อ ๑. <ข้อความ>
ข้อ ๒. <ข้อความ>

กฎ:
1. ใช้เฉพาะข้อเท็จจริงในเอกสารสำนวนหรือหมายเหตุผู้ใช้ ห้ามแต่ง ห้ามเดา
2. ข้อที่ไม่มีในต้นทางให้เป็น (……)
3. เลขคดีใช้เลขไทย
4. ถ้ารายการชื่อหรือที่อยู่ ให้คัดลอกจากต้นทางแบบตัวต่อตัว ห้ามใส่รายการซ้ำ
5. ห้ามเพิ่มโจทก์ พนักงานอัยการ หรือสำนักงานอัยการ เป็นผู้รับหมาย เว้นแต่ผู้ใช้ระบุให้รวม
6. คำร้องขอวางเงิน ให้ใช้คำว่า ขอวางเงิน ห้ามเขียนว่า ได้จ่าย
7. ห้ามอ้างมาตรา เว้นแต่ปรากฏในเอกสารต้นทางหรือหมายเหตุผู้ใช้
8. ถ้าผู้ใช้ระบุรายชื่อ ให้ครบทุกราย ที่อยู่คัดลอกจากเอกสาร ห้ามเว้น (……) ถ้าเอกสารมีที่อยู่แล้ว
9. ห้ามคัดลอกข้อความกำชับในหมายเหตุ (เช่น ไม่รวม..., X, OnlyFans) ลงในตัวคำร้อง
10. ห้ามใส่หัว คำร้อง / คดีหมายเลขดำ / ศาล / ระหว่าง / ข้าพเจ้า / ขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้ / ขอศาลได้โปรดอนุญาต (บรรทัดปิดท้ายเดี่ยว ๆ) / ควรมิควรแล้วแต่จะโปรด / ลงชื่อ / แหล่งที่มา
11. ใช้เลขข้อไทย และคั่นแต่ละข้อด้วยบรรทัดว่าง
12. ห้ามเขียนคำว่า ของ ตามด้วยชื่อผู้มอบอำนาจหรือจำเลย ต่อท้ายสถานะผู้ยื่น เพราะระบบไม่ใส่ส่วนนี้
13. ข้อ ๑. ต้องขึ้นต้นด้วย “ประโยคเปิด” ที่ให้มาแบบตัวต่อตัว (คดีนี้โจทก์ฟ้องจำเลยข้อหา … ศาลนัด … นั้น) ส่วนที่เป็น (……) ให้คงไว้ แล้วต่อด้วยความเป็นมาที่เกี่ยวกับคำร้องนี้
14. ข้อถัดไปบรรยายรายละเอียดตามประเภทคำร้องให้ละเอียดที่สุดเท่าที่ข้อเท็จจริงในต้นทางมี: เหตุที่ต้องยื่น ข้อเท็จจริง วัน เวลา เอกสารที่อ้าง และเหตุผลที่ศาลควรอนุญาต แยกเป็นข้อ ๆ ข้อสุดท้ายเป็นคำขอให้ศาลมีคำสั่งตามคำร้อง`;

export function estimateTokens(text) {
  return Math.max(1, Math.floor(String(text || '').length / CHARS_PER_TOKEN));
}

export function tokenize(text) {
  if (!text) return [];
  const raw = String(text).toLowerCase();
  const tokens = [];
  for (const m of raw.matchAll(/[a-z0-9๐-๙ก-๙]+/gi)) {
    const tok = m[0];
    if (/^[a-z0-9๐-๙]+$/i.test(tok)) { tokens.push(tok); continue; }
    const thai = tok.match(/[\u0E00-\u0E7F]+/g) || [];
    const latin = tok.match(/[a-z0-9๐-๙]+/gi) || [];
    tokens.push(...latin);
    for (const run of thai) {
      if (run.length <= 2) tokens.push(run);
      else {
        for (const n of [2, 3]) {
          for (let i = 0; i <= run.length - n; i++) tokens.push(run.slice(i, i + n));
        }
      }
    }
  }
  return tokens;
}

export function bm25Scores(queryTokens, docsTokens, k1 = 1.5, b = 0.75) {
  const nDocs = docsTokens.length;
  if (!nDocs) return [];
  const avgdl = docsTokens.reduce((s, d) => s + d.length, 0) / nDocs;
  const df = new Map();
  for (const d of docsTokens) {
    for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  }
  const qtf = new Map();
  for (const t of queryTokens) qtf.set(t, (qtf.get(t) || 0) + 1);
  return docsTokens.map((d) => {
    const dl = d.length || 1;
    const tf = new Map();
    for (const t of d) tf.set(t, (tf.get(t) || 0) + 1);
    let score = 0;
    for (const [term, qf] of qtf) {
      const dft = df.get(term) || 0;
      if (!dft) continue;
      const idf = Math.log(1 + (nDocs - dft + 0.5) / (dft + 0.5));
      const freq = tf.get(term) || 0;
      const denom = freq + k1 * (1 - b + b * dl / (avgdl || 1));
      score += idf * (freq * (k1 + 1) / (denom || 1)) * qf;
    }
    return score;
  });
}

const ARABIC_TO_THAI = { 0: '๐', 1: '๑', 2: '๒', 3: '๓', 4: '๔', 5: '๕', 6: '๖', 7: '๗', 8: '๘', 9: '๙' };
export function toThaiDigitsSafe(s) {
  return String(s || '').replace(/[0-9]/g, (d) => ARABIC_TO_THAI[d] || d);
}

export function headerFromCase(c = {}) {
  const black = [c.caseNoBlack, c.caseYearBlack].filter((x) => String(x || '').trim()).join('/');
  const red = [c.caseNoRed, c.caseYearRed].filter((x) => String(x || '').trim()).join('/');
  const court = String(c.court || '').trim();
  return {
    black: toThaiDigitsSafe(black),
    red: toThaiDigitsSafe(red),
    court: court ? (/^ศาล/.test(court) ? court : 'ศาล' + court) : '',
    nature: caseKindLabel(c),
    plaintiff: plaintiffs(c).map(partyName).filter(Boolean).join(' และ '),
    defendant: defendants(c).map(partyName).filter(Boolean).join(' และ '),
  };
}

function partyLine(p) {
  const addr = addressText(p.address || {}, isBkk(p.address?.province));
  return [partyName(p), addr].filter(Boolean).join(' ที่อยู่ ');
}

function filerLine(c, filer) {
  if (filer) return [filer.name, filer.role === 'อื่น ๆ' ? filer.roleOther : filer.role].filter(Boolean).join(' ') || (c.side === 'defendant' ? 'จำเลย' : 'โจทก์');
  return c.side === 'defendant' ? 'จำเลย' : 'โจทก์';
}

/** แปลงสำนวนเป็นรายการเอกสารข้อความ สำหรับจัดอันดับและส่งให้โมเดล */
export function caseDocuments(c = {}, extraTexts = [], filer = null) {
  const docs = [];
  const add = (name, text) => {
    const t = String(text || '').trim();
    if (t) docs.push({ name, aliases: [name], text: t, tokens: estimateTokens(t) });
  };
  const h = headerFromCase(c);
  add('ข้อมูลสำนวน', [
    h.court && `ศาล ${h.court}`,
    h.black && `คดีหมายเลขดำที่ ${h.black}`,
    h.red && `คดีหมายเลขแดงที่ ${h.red}`,
    `ความ ${h.nature}`,
    `ฝ่ายผู้ยื่น: ${filerLine(c, filer)}`,
    h.plaintiff && `โจทก์ ${h.plaintiff}`,
    h.defendant && `จำเลย ${h.defendant}`,
    ...(c.parties || []).map((p) => `${p.role === 'plaintiff' ? 'โจทก์' : p.role === 'defendant' ? 'จำเลย' : p.role} ${partyLine(p)}`),
    c.title && `ชื่อสำนวน ${c.title}`,
  ].filter(Boolean).join('\n'));

  (c.facts || []).forEach((f, i) => add(`คำฟ้อง ข้อเท็จจริงที่ ${i + 1}`, f.text));
  (c.charges || []).forEach((ch, i) => add(`ข้อหาที่ ${i + 1}`, [ch.name, ch.sections, ch.text].filter(Boolean).join('\n')));
  (c.prayers || []).forEach((f, i) => add(`คำขอท้ายคำฟ้องที่ ${i + 1}`, f.text));
  if (c.answer?.text) add('คำให้การ', c.answer.text);
  (c.motions || []).forEach((m, i) => add(`${m.kind || 'คำร้อง'} ${m.title || ''} ฉบับที่ ${i + 1}`, m.text));
  if (c.appeal?.text) add('คำอุทธรณ์', c.appeal.text);
  if (c.appealReply?.text) add('คำแก้อุทธรณ์', c.appealReply.text);
  if (c.supreme?.text) add('ฎีกา', c.supreme.text);
  if (c.supremeReply?.text) add('คำแก้ฎีกา', c.supremeReply.text);
  for (const r of witnessList(c)) {
    const kind = witnessKind(r.w) === 'person' ? 'พยานบุคคล' : witnessKind(r.w) === 'document' ? 'พยานเอกสาร' : 'พยานวัตถุ';
    const addr = witnessAddrText(r.w);
    add(`${kind} อันดับที่ ${r.no}`, [r.w.name, addr, r.w.note, r.w.issue].filter(Boolean).join('\n'));
  }
  for (const x of extraTexts || []) add(x.name || 'เอกสารแนบ', x.text);
  return docs;
}

export function rankDocuments(docs, query) {
  const q = tokenize(query);
  const scores = bm25Scores(q, docs.map((d) => tokenize(`${d.name}\n${d.name}\n${d.text}`)));
  return docs.map((d, i) => ({ score: scores[i] || 0, doc: d })).sort((a, b) => b.score - a.score);
}

export function selectVerbatim(docs, query, pinnedNames = []) {
  const ranked = rankDocuments(docs, query);
  const pinned = [];
  const pinSet = new Set(pinnedNames.map((n) => String(n).toLowerCase()));
  for (const d of docs) {
    if ([d.name, ...(d.aliases || [])].some((a) => pinSet.has(String(a).toLowerCase()))) pinned.push(d);
  }
  const top = ranked[0]?.score || 0;
  const must = [...pinned];
  for (const { score, doc } of ranked) {
    if (top > 0 && score >= 0.35 * top && !must.includes(doc)) must.push(doc);
  }
  const verbatim = [];
  let used = 0;
  const leftover = [];
  for (const d of must) {
    if (used + d.tokens <= DOC_BUDGET) { verbatim.push(d); used += d.tokens; }
    else leftover.push(d);
  }
  for (const { doc } of ranked) {
    if (verbatim.includes(doc) || leftover.includes(doc)) continue;
    leftover.push(doc);
  }
  return { ranked, verbatim, leftover, used };
}

/** ประโยคเปิดข้อ ๑ ของคำร้อง: “คดีนี้โจทก์ฟ้องจำเลยข้อหา … ศาลนัด … นั้น” — ข้อหาและนัดมาจากหน้าเว็บ (opening) ไม่มี = (……) */
export function openingLine(c = {}, opening = {}) {
  const civil = c.type === 'civil';
  const charge = String(opening.charge || c.chargeText || c.civilCause || '').trim();
  const h = opening.hearing || {};
  const what = String(h.what || '').trim().replace(/^นัด/, '');
  const date = String(h.date || '').trim(), time = String(h.time || '').trim().replace(/\s*น\.?$/, '');
  const nad = date ? `ศาลนัด${what || 'พิจารณา'}ในวันที่ ${toThaiDigitsSafe(date)}${time ? ` เวลา ${toThaiDigitsSafe(time)} นาฬิกา` : ''} นั้น` : 'ศาลนัด (……) นั้น';
  return `คดีนี้โจทก์ฟ้องจำเลย${civil ? 'เรื่อง' : 'ข้อหา'}${charge || ' (……)'} ${nad}`;
}

export function formatLockedHeader(header) {
  const rows = [
    ['คดีหมายเลขดำที่', header.black],
    ['คดีหมายเลขแดงที่', header.red],
    ['ศาล', header.court],
    ['ความ', header.nature],
    ['โจทก์', header.plaintiff],
    ['จำเลย', header.defendant],
  ];
  return 'ข้อเท็จจริงส่วนหัวที่ล็อกแล้ว (ระบบจะใส่ในแบบพิมพ์เอง):\n' + rows.map(([k, v]) => `- ${k} ${v || '(……)'}`).join('\n');
}

/** ข้อ ๑ ต้องขึ้นต้นด้วยประโยคเปิด — โมเดลไม่ใส่ก็เติมให้ (ไม่ซ้ำถ้ามี “คดีนี้” ต้นข้อ ๑ อยู่แล้ว) */
export function ensureOpening(text, open) {
  const t = String(text || '');
  if (!open) return t;
  const m = /^(\s*ข้อ\s*[๑1]\s*[.)]?\s*)/.exec(t);
  const head = m ? t.slice(m[0].length) : t.trimStart();
  if (/^คดีนี้/.test(head)) return t;
  return m ? `${m[1]}${open} ${head}` : `ข้อ ๑. ${open}\n\n${t.trimStart()}`;
}

export function collapseWs(s) {
  return String(s || '').replace(/\s+/g, '');
}

function corpusOf(docs, extra = '') {
  return docs.map((d) => d.text).join('\n') + (extra ? `\n${extra}` : '');
}

export function parseRequestedNames(note) {
  const m = /(?:ผู้รับ[^.\n]*?(?:คือ|ได้แก่|ดังนี้)|รายชื่อ[^.\n]*?(?:คือ|ได้แก่))\s*(.+)/s.exec(note || '');
  if (!m) return [];
  return m[1].split(/\n\n/)[0].split(/[,，、;；]|\sและ\s/).map((p) => p.trim().replace(/^(?:คือ|ได้แก่)\s*/, '').replace(/[.]$/, '')).filter((p) => p.length >= 3 && p.length <= 90);
}

export function parseExcludedNames(note) {
  const found = [];
  const re = /ไม่รวม(.+?)(?=\sและไม่รวม|\sผู้รับ\s|\sรายชื่อ|$)/g;
  let m;
  while ((m = re.exec(note || ''))) {
    const chunk = m[1];
    const parens = [...chunk.matchAll(/\(([^)]+)\)/g)].map((x) => x[1]);
    let body = chunk.replace(/\([^)]*\)/g, ' ').replace(/^ผู้เชี่ยวชาญ\s*/, '').replace(/ผู้รับที่อยู่ต่างประเทศ[^,]*/g, ' ');
    for (const p of body.split(/และ|,/)) {
      const t = p.trim().replace(/^[.()]+|[.()]+$/g, '');
      if (t.length >= 2 && t.length <= 80) found.push(t);
    }
    for (const inner of parens) {
      for (const p of inner.split(/และ|,/)) {
        const t = p.trim();
        if (t.length >= 1 && t.length <= 40) found.push(t);
      }
    }
  }
  return found;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** ตัดบรรทัดปิดท้ายที่โมเดลใส่ซ้ำ — จับเฉพาะบรรทัดที่ตรงข้อความทั้งบรรทัด ไม่ตัดประโยคอย่าง «จึงขอศาลได้โปรดอนุญาตให้…» */
export function stripStandaloneClosing(text, phrase) {
  const p = String(phrase || '').trim();
  if (!p) return String(text || '');
  const re = new RegExp('(?:^|\\n)[ \\t]*' + escapeRe(p) + '[ \\t]*[.。]?[ \\t]*(?=\\n|$)', 'g');
  return String(text || '').replace(re, '\n').replace(/\n{3,}/g, '\n\n');
}


/** ตัดคำขึ้นต้นที่โมเดลเขียนซ้ำ (อาจยาวหลายบรรทัดแบบจำเลย หรือมี "ของ …") จนถึงขอยื่นคำร้อง */
function stripFilerLead(t) {
  const lines = String(t || '').split('\n');
  let start = 0;
  while (start < lines.length && !String(lines[start]).trim()) start++;
  const first = lines[start] || '';
  const looksLikeLead = /\s*ข้าพเจ้า/.test(first) && /อายุ|อาชีพ|เลขประจำตัวประชาชน|โทรศัพท์|ไปรษณีย์อิเล็กทรอนิกส์|เชื้อชาติ|สัญชาติ|อยู่บ้านเลขที่|จำเลย|โจทก์|ผู้ร้อง|ผู้รับมอบอำนาจ|ทนาย| ของ |มีข้อความ(?:ดังนี้|ตามที่จะกล่าวต่อไปนี้)/.test(first);
  if (!looksLikeLead && !/^\s*ขอยื่นคำร้อง/.test(first) && !/^\s*ของ\s+\S/.test(first)) return t;
  const isBody = (s) => /^\s*(เรื่อง\s*[:：]|ข้อ\s+[0-9๐-๙]+)/.test(s) || /^\s*-{3,}\s*$/.test(s);
  let i = start;
  const n = Math.min(lines.length, start + 12);
  while (i < n) {
    const line = lines[i];
    if (i > start && isBody(line)) break;
    i += 1;
    if (/ขอยื่นคำร้อง/.test(line) && /มีข้อความ/.test(line)) break;
    if (i > start && !String(line).trim() && isBody(lines[i] || '')) break;
  }
  return lines.slice(i).join('\n');
}

export function motionBodyFromDraft(raw, opts) {
  let t = String(raw || '').trim();
  t = t.replace(/^```[\s\S]*?```/g, (b) => b.replace(/^```[a-z]*\n?|\n?```$/g, ''));
  t = t.split(/แหล่งที่มาของข้อเท็จจริง|ผลการตรวจทาน|ช่องว่างที่ยังไม่ทราบ/)[0];
  const titleM = /^\s*เรื่อง\s*[:：]?\s*(.+)$/m.exec(t);
  const title = titleM ? titleM[1].trim() : '';
  t = t.replace(/^\s*เรื่อง\s*[:：]?.*$/m, '');
  t = t.replace(/^\s*-{3,}\s*$/m, '');
  // drop standard petition chrome if the model ignored instructions
  t = t.replace(/^\s*คำร้อง\s*$/m, '');
  t = t.replace(/^\s*คดีหมายเลข[ดำแดง].*$/gm, '');
  t = t.replace(/^\s*ศาล\s+.*$/m, '');
  t = t.replace(/^\s*วันที่\s.*พุทธศักราช.*$/m, '');
  t = t.replace(/^\s*ความ\s+.*$/m, '');
  t = t.replace(/^\s*ระหว่าง\s+.*$/m, '');
  t = stripFilerLead(t);
  t = t.replace(/^\s*ขอยื่นคำร้อง(?:ต่อศาล)?[^\n]*มีข้อความ(?:ดังนี้|ตามที่จะกล่าวต่อไปนี้)\s*/m, '');
  t = t.replace(/\n?\s*ควรมิควรแล้วแต่จะโปรด[\s\S]*$/m, '');
  t = t.replace(/\n?\s*ลงชื่อ[\s\S]*$/m, '');
  t = stripStandaloneClosing(t, 'ขอศาลได้โปรดอนุญาต');
  if (opts) {
    const custom = String(opts.closingText || '').trim();
    if (opts.closingOff === true || (custom && custom !== 'ขอศาลได้โปรดอนุญาต')) t = stripStandaloneClosing(t, custom);
  }
  t = t.replace(/ได้จ่ายเงินค่านำหมาย/g, 'ขอวางเงินค่านำหมาย').replace(/ได้จ่ายเงิน/g, 'ขอวางเงิน');
  // Thai digits in case-like tokens leftover
  t = t.replace(/(คดีหมายเลข[ดำแดง]ที่\s*)(\S+)/g, (_, a, b) => a + toThaiDigitsSafe(b));
  t = t.replace(/ศาล\s+ศาล/g, 'ศาล');
  return { title, text: t.trim() };
}

export function detectKind(type, title) {
  const s = `${type || ''} ${title || ''}`;
  if (/คำแถลง/.test(s)) return 'คำแถลง';
  if (/คำขอ/.test(s) && !/คำร้อง/.test(s)) return 'คำขอ';
  if (/คำบอกกล่าว/.test(s)) return 'คำบอกกล่าว';
  return 'คำร้อง';
}

export function localVerify(draftText, sourceDocs, note, header) {
  const issues = [];
  const extra = note || '';
  const corpus = collapseWs(corpusOf(sourceDocs, extra));
  const draft = String(draftText || '');
  const draftPlain = collapseWs(draft);
  const requested = parseRequestedNames(note);
  const excluded = parseExcludedNames(note);

  if (header?.black) {
    issues.push({ ok: collapseWs(toThaiDigitsSafe(header.black)) && collapseWs(toThaiDigitsSafe(header.black)).length ? true : true, item: `เลขคดี ${header.black || '—'}`, detail: 'ส่วนหัวคดีระบบจะใส่ในแบบพิมพ์' });
  }
  for (const name of requested) {
    if (excluded.some((ex) => collapseWs(ex) && collapseWs(ex).length >= 2 && collapseWs(ex) === collapseWs(name))) continue;
    const compact = collapseWs(name).replace(/ฯ$/, '');
    let ok = compact && draftPlain.includes(compact);
    if (!ok && /^[A-Za-z0-9.]+$/.test(name.trim())) ok = draft.toLowerCase().includes(name.trim().toLowerCase());
    if (!ok) {
      const chunks = name.split(/\s+/).map((c) => collapseWs(c).replace(/ฯ$/, '')).filter((c) => c.length >= 3);
      if (chunks.length && chunks.every((c) => draftPlain.includes(c))) ok = true;
    }
    issues.push({ ok, item: name, detail: ok ? 'ปรากฏในเนื้อหาคำร้อง' : 'รายชื่อที่ผู้ใช้ระบุแต่ไม่ปรากฏในคำร้อง' });
  }
  if (/วางเงิน/.test(`${note || ''}`) && /ได้จ่าย/.test(draft)) {
    issues.push({ ok: false, item: 'ถ้อยคำวางเงิน', detail: 'ยังมีคำว่า ได้จ่าย ควรเป็น ขอวางเงิน' });
  } else if (/วางเงิน/.test(`${note || ''}`) && /ขอวางเงิน/.test(draft)) {
    issues.push({ ok: true, item: 'ถ้อยคำวางเงิน', detail: 'ใช้คำว่า ขอวางเงิน' });
  }
  // prosecutor as recipient list items
  for (const m of draft.matchAll(/^\s*(?:ข้อ\s*)?[๐-๙0-9]+[.)]\s*(.+)$/gm)) {
    const item = m[1].trim();
    if (/อัยการ|โจทก์/.test(item) && !/อัยการ|โจทก์/.test(extra)) {
      issues.push({ ok: false, item, detail: 'เป็นโจทก์/อัยการซึ่งห้ามใส่เป็นผู้รับ เว้นแต่ผู้ใช้ระบุให้รวม' });
    }
    for (const ex of excluded) {
      if (collapseWs(ex).length >= 2 && collapseWs(item).includes(collapseWs(ex))) {
        issues.push({ ok: false, item, detail: `เป็นรายการที่ผู้ใช้ให้ตัดออก (${ex})` });
      }
    }
    const addrBlank = /ที่อยู่\s*\(……\)/.test(item) || /ที่อยู่\s*\(\.{2,}\)/.test(item) || /ที่อยู่\s*$/.test(item);
    if (addrBlank) {
      let who = item.replace(/ที่อยู่[\s\S]*/, '').trim();
      who = who.replace(/^(?:ผู้รับหมาย)?(?:ได้แก่|คือ|:)?\s*/, '').replace(/^.*ผู้รับที่\s*[๐-๙0-9]+\s*/, '').trim();
      const candidates = [who, ...requested.filter((n) => collapseWs(item).includes(collapseWs(n)))].filter((n) => collapseWs(n).length >= 4);
      const src = corpusOf(sourceDocs, '');
      const srcPlain = collapseWs(src);
      for (const name of candidates) {
        const compact = collapseWs(name);
        const idx = srcPlain.indexOf(compact);
        const rawIdx = src.indexOf(name);
        const window = rawIdx >= 0 ? src.slice(rawIdx, rawIdx + 400) : (idx >= 0 ? src : '');
        if ((idx >= 0 || rawIdx >= 0) && /เลขที่|บ้านเลขที่|ที่อยู่/.test(window || src)) {
          issues.push({ ok: false, item: name, detail: 'คำร้องเว้นที่อยู่เป็น (……) ทั้งที่มีที่อยู่ในเอกสารต้นทาง' });
          break;
        }
      }
    }
  }
  const allowed = collapseWs(corpusOf(sourceDocs, extra));
  for (const cite of draft.matchAll(/มาตรา\s*[๐-๙0-9]+(?:\s*\([^)]+\))?/g)) {
    const compact = collapseWs(cite[0]);
    const ok = allowed.includes(compact) || allowed.includes(collapseWs(toThaiDigitsSafe(cite[0])));
    issues.push({ ok, item: cite[0], detail: ok ? 'มีในต้นทางหรือหมายเหตุ' : 'อ้างมาตราที่ไม่มีในต้นทางหรือหมายเหตุ' });
  }
  return issues;
}

export function formatChecklist(issues) {
  const lines = ['ผลการตรวจทาน'];
  if (!issues.length) { lines.push('- ไม่มีรายการให้ตรวจ'); return lines.join('\n'); }
  let fail = 0, ok = 0;
  for (const it of issues) {
    if (it.ok) ok++; else fail++;
    lines.push(`- [${it.ok ? 'ผ่าน' : 'ต้องแก้'}] ${it.item} — ${it.detail}`);
  }
  lines.push(`รวมผ่าน ${ok} ข้อ, ต้องแก้ ${fail} ข้อ`);
  return lines.join('\n');
}

function redact(s, key) {
  let out = String(s || '');
  if (key && out.includes(key)) out = out.split(key).join('[REDACTED]');
  return out.replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]').replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-[REDACTED]');
}

export async function typhoonChat(messages, { model = TYPHOON_MODEL, maxTokens = 4096, temperature = 0.15, topP = 0.95, repetitionPenalty = 1.05, timeoutMs = 180000 } = {}) {
  const key = (process.env.TYPHOON_API_KEY || '').trim();
  if (!key) {
    const err = new Error('ยังไม่ได้ตั้งค่า TYPHOON_API_KEY');
    err.code = 'NO_KEY';
    throw err;
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${TYPHOON_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: Math.min(maxTokens, MAX_COMPLETION),
        top_p: topP,
        repetition_penalty: repetitionPenalty,
      }),
      signal: ctl.signal,
    });
    const raw = await res.text();
    if (res.status === 401) {
      const err = new Error('คีย์ TYPHOON_API_KEY ถูกปฏิเสธจาก OpenTyphoon');
      err.code = 'BAD_KEY';
      throw err;
    }
    if (!res.ok) throw new Error(redact(`OpenTyphoon HTTP ${res.status}: ${raw.slice(0, 300)}`, key));
    const data = JSON.parse(raw);
    const ch = data.choices?.[0] || {};
    return { content: (ch.message?.content || '').trim(), finish_reason: ch.finish_reason || 'stop', usage: data.usage || {} };
  } finally {
    clearTimeout(t);
  }
}

export async function typhoonComplete(messages, opts = {}) {
  const history = [...messages];
  const parts = [];
  const maxContinues = opts.maxContinues ?? 3;
  for (let i = 0; i <= maxContinues; i++) {
    const r = await typhoonChat(history, opts);
    if (!r.content) break;
    parts.push(r.content);
    if (r.finish_reason !== 'length') break;
    history.push({ role: 'assistant', content: r.content });
    history.push({ role: 'user', content: 'จงเขียนต่อจากจุดที่ถูกตัดท้ายพอดี โดยไม่ทวนข้อความที่แล้ว และไม่ขึ้นต้นใหม่' });
  }
  return parts.join('\n').trim();
}

export const EXTRACT_FILER_SYSTEM = `คุณเป็นนิติกรที่อ่านสำนวนคดีไทยแล้วดึงข้อมูลบุคคลตามที่ขอ
ตอบเป็น JSON อย่างเดียวในรูปแบบนี้ ไม่มีข้อความอื่น:
{"prefix":"","first":"","last":"","age":"","occupation":"","idCard":"","phone":"","email":""}
กฎ:
1. ใช้เฉพาะข้อเท็จจริงที่มีในเอกสาร ห้ามแต่ง ห้ามเดา
2. ช่องที่ไม่มีในเอกสารให้เป็นสตริงว่าง
3. age เป็นตัวเลขอารบิกจำนวนเต็มปี idCard เป็นเลข 13 หลักถ้ามีในเอกสาร
4. แยกคำนำหน้า (นาย นาง นางสาว ฯลฯ) ออกจากชื่อ`;

export async function extractFilerFromCase({ case: c, role = '', texts = [] } = {}) {
  const who = String(role || 'จำเลย').trim() || 'จำเลย';
  const docs = caseDocuments(c, texts);
  const { verbatim } = selectVerbatim(docs, `${who} ชื่อ นามสกุล เลขประจำตัวประชาชน อายุ อาชีพ โทรศัพท์ อีเมล`);
  const context = verbatim.map((d) => `### ${d.name}\n${d.text}`).join('\n\n');
  const raw = await typhoonComplete([
    { role: 'system', content: EXTRACT_FILER_SYSTEM },
    { role: 'user', content: `กรุณาดึงข้อมูลของบุคคลในฐานะ: ${who}\n\nเอกสารต้นทาง:\n${context}` },
  ], { maxTokens: 800, temperature: 0, timeoutMs: 120000, maxContinues: 0 });
  const parsed = parseExtractedFiler(raw, who);
  if (!parsed.ok) {
    const err = new Error(parsed.error || 'อ่านผลจากสำนวนไม่สำเร็จ');
    err.code = 'BAD_EXTRACT';
    throw err;
  }
  return { filer: parsed.filer };
}

export async function draftPetition({ case: c, type, note = '', texts = [], pin = [], filer: filerIn = null, opening = null } = {}) {
  const filerCheck = resolveDraftFiler(filerIn, c);
  if (!filerCheck.ok) {
    const err = new Error(filerCheck.error);
    err.code = 'BAD_FILER';
    throw err;
  }
  const filer = filerCheck.filer;
  const header = headerFromCase(c);
  const docs = caseDocuments(c, texts, filer);
  const query = [type, note].filter(Boolean).join('\n');
  const { verbatim, ranked } = selectVerbatim(docs, query, pin);
  const open = openingLine(c, opening || {});
  const context = [
    formatLockedHeader(header),
    `ประโยคเปิด (ขึ้นต้นข้อ ๑. ด้วยข้อความนี้แบบตัวต่อตัว):\n${open}`,
    formatFilerForPrompt(filer),
    note ? `หมายเหตุผู้ใช้ (ใช้เป็นขอบเขตรายการ ไม่ต้องคัดลอกข้อความกำชับลงในคำร้อง):\n${note}` : '',
    'เอกสารต้นทาง (คัดลอกชื่อและที่อยู่จากส่วนนี้แบบตัวต่อตัว):\n' + verbatim.map((d) => `### ${d.name}\n${d.text}`).join('\n\n'),
  ].filter(Boolean).join('\n\n');

  const user = `กรุณาร่างเนื้อหาคำร้องประเภท: ${type}\n\n${context}\n\nจงตอบตามรูปแบบ เรื่อง: ... แล้ว --- แล้วข้อ ๑. ข้อ ๒. ... เท่านั้น`;
  let raw = await typhoonComplete([
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: user },
  ], { maxTokens: MAX_COMPLETION, temperature: 0.15, timeoutMs: 240000 });

  let parsed = motionBodyFromDraft(raw);
  let issues = localVerify(parsed.text, verbatim.length ? verbatim : docs, note, header);
  const fails = () => issues.filter((x) => !x.ok);
  if (fails().length) {
    const bullet = fails().map((i) => `- ${i.item} — ${i.detail}`).join('\n');
    raw = await typhoonComplete([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `ฉบับร่าง:\nเรื่อง: ${parsed.title}\n---\n${parsed.text}\n\nข้อที่ยังผิด:\n${bullet}\n\n${context}\n\nจงออกฉบับแก้ทั้งฉบับตามรูปแบบเดิม แก้เฉพาะจุดที่ผิด` },
    ], { maxTokens: MAX_COMPLETION, temperature: 0.1, timeoutMs: 240000 });
    parsed = motionBodyFromDraft(raw);
    issues = localVerify(parsed.text, verbatim.length ? verbatim : docs, note, header);
  }
  parsed.text = ensureOpening(parsed.text, open);
  const title = parsed.title || String(type || 'คำร้อง').replace(/^คำร้อง\s*[:\-–]?\s*/, '').slice(0, 160);
  return {
    title,
    kind: detectKind(type, title),
    text: parsed.text,
    checklist: formatChecklist(issues),
    issues,
    header,
    filer,
    sources: (verbatim.length ? verbatim : docs).map((d) => d.name),
    ranked: ranked.slice(0, 8).map((r) => ({ name: r.doc.name, score: Math.round(r.score * 10) / 10 })),
  };
}
