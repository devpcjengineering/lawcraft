// แท็บต่าง ๆ ของฟอร์มกรอกข้อมูลคดี
import { S, esc, actions, hooks, setPath } from './store.js';
import { idField, idStateHtml, field, select, check, seg, dateFields, addressFields, refreshGeo, badge, pageHead, group, disclose, more } from './ui.js';
import {
  newParty, uid, plaintiffs, defendants, partyLabel, partyName, slimCase, collectVars, validateCase, chargeItem, chargeSectionsText, chargeNamesText, serviceAdvice, ensureBasePrayer, tailFacts, resolveRuns, serviceFeeInfo,
  WITNESS_KINDS, newWitness, emptyAddress, witnessKind, witnessSummonsPlan, witnessWantsSummons, witnessAddrText, witnessWho,
  witnessList, witnessRounds, witnessPeers, moveWitness, isFiled, filedBadge, sideOf, witnessNoteKeyword, appealDue,
  applyWitnessAutofill, witnessAutofillRows, witnessWhoOptions,
  PARTY_PRESETS, PARTY_TITLES, partyPreset, roleWord, singleSided, roleTakesNo,
  MANDATE_ACTS, MANDATE_ACT_LABELS, normMandate,
} from '/shared/model.js';
import { DEF_MOTIONS, APPEALS } from '/shared/def-templates.js';
import { serviceMotionText, serviceMode, DOC_TYPES, MOTION_KINDS_ALL, POST_FILING_KEYS, buildDocuments, docKey, docOrderKeys, motionDateOf, APPEAL_AGAINST, APPEAL_FORMS, appealOpponent, movedKindItemOrder, hasCustomDocOrder, mandateGrantor, WRIT_KINDS, WRIT_SERVES, motionSignerLabel, motionFilerCounsel } from '/shared/docs.js';
import { amendmentsOf, lastAmendment, amendMotionOf, amendTitle, startAmendment, addAmendMotion, cancelLastAmendment, fillAmendMotion } from '/shared/amend.js';
import { openViewer } from './viewer.js';
import { isSubmitNote } from '/shared/wit-stamp.js';
import { icon as ix } from './icons.js';
import { FORM_TEXT, defaultFormText } from '/shared/formtext.js';
import { validCitizenId, isBkk, toThaiDigits, longDate, isoToThaiLong, todayParts, formatCitizenId, THAI_MONTHS, toNum } from '/shared/thai.js';
import { caseEvents, newEvent, EVENT_SUGGEST, sortMotionsByDate } from '/shared/events.js';
import { FILER_ROLES, isLegalRep, emptyFilerAddress, FILER_PERSON_KIND, FILER_LIMITS, SIG_ROLE_CHOICES, TYPIST_ROLE_CHOICES, DEFENDANT_SELF_COMPOSER, filerNeedsPrincipal, defaultFilerNameFor, defaultPrincipalFor, defaultFilerFromCase, defaultFilerCaption, firstPartyForRole, detailsFromParty, parseFiler, filerOpeningText, filerFullName, filerHasDetails, filerToMotionFields, personFromFiler, filerFromPerson, listFilerPeople, maskFilerId, matchFilerPerson, fillFilerFrom } from '/shared/petition-filer.js';
import { caseRoster, rosterPerson, rosterData, filerFromRoster, rosterByName, rosterOfFiler } from '/shared/roster.js';
import { tabPeople } from './people-tab.js';
import { saveCounselNow, noteDropped } from './counsel-sync.js';
import { confirmBox } from './modal.js';
import { icon } from './icons.js';
import { notify } from './notify.js';
import { panelHtml as sharePanel, pickBarHtml } from './share.js';
import { LAYOUT_GROUPS, resolveLayout, layoutCssVars } from '/shared/layout.js';
import { loadPlaceRows, lookupServiceFee, setServiceFeeBackend } from '/shared/service-fee.js';
import feeAppConfig from './config.js';
setServiceFeeBackend(feeAppConfig?.supabase);   // ตั้ง Supabase ไว้ = ค้นค่านำหมายจากฐานข้อมูล ; ไม่ตั้ง (โหมด local) = ไฟล์ static /data/service-fees/
import { newCase, newFreeze, officerFeeOf, suggestDeliver, caseNoParts, partyDeliver, DELIVER_LABEL } from '/shared/model.js';
import { bangkokCourtNames } from '/shared/courts-bkk.js';
import { tabFiles, filesSummary } from './files-tab.js';
import { COPY_USE_CHOICES, copyUseNorm, copyCount, copyUses, copySets } from './copy-mark.js';
export { COPY_USE_CHOICES, copyUses };
import { backend } from './api.js';
import { whenPhrase } from '/shared/complaint-ai.js';

const kindOf = () => (S.c.type === 'civil' ? 'civil' : 'criminal');
const rerender = () => hooks.rerender();
/** สถานะว่าง: ไอคอน + ข้อความ */
const emptyBox = (msg, ico = 'file') => `<div class="empty">${icon(ico, { size: 22 })}<span>${msg}</span></div>`;

// ===================== 1) ข้อมูลคดี =====================
function courtOptions() {
  const ok = S.c.type === 'civil' ? ['civil', 'both', 'special'] : ['criminal', 'both', 'special'];
  const names = [];
  // ศาลในกรุงเทพมหานครครบ 24 แห่งขึ้นก่อน เพื่อให้ตัวเลือกไม่ตกหล่นและค้นเจอง่าย
  for (const n of bangkokCourtNames()) names.push(n);
  for (const g of S.data.courts.groups || []) {
    if (g.scope === 'appeal') continue;
    for (const ct of g.courts || []) if (!ct.scope || ok.includes(ct.scope)) names.push(ct.name);
  }
  return [...new Set(names)];
}

/** ข้อความสถานะบนการ์ด “หลังยื่นฟ้อง” (ใช้ซ้ำตอนอัปเดตสดจาก app.js) */
export const postFilingState = (c) => (isFiled(c) ? { tone: 'ok', text: filedBadge(c) } : { tone: '', text: 'ยังไม่มีเลขคดี (ไม่บังคับ)' });

/** คู่ช่อง “เลข / ปี” ของเลขคดีหนึ่งเลข (ดำหรือแดง) — แต่ละเลขมีปีของตัวเอง ; พิมพ์ “อ.123/2569” ในช่องเลขก็ได้ ระบบแยกปีให้ */
function caseNoPair(label, kind, ph) {
  const v = (p) => esc(String(S.c[p] ?? ''));
  return `<div class="f s6 cn-pair" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span><div class="cn-row">
    <input type="text" data-bind="caseNo${kind}" data-caseno="${kind}" value="${v('caseNo' + kind)}" placeholder="${esc(ph)}" aria-label="${esc(label)} (เลข)" autocomplete="off">
    <b class="cn-sl" aria-hidden="true">/</b>
    <input type="text" data-bind="caseYear${kind}" value="${v('caseYear' + kind)}" placeholder="ปี พ.ศ." inputmode="numeric" maxlength="4" aria-label="${esc(label)} (ปี พ.ศ.)" autocomplete="off"></div></div>`;
}

/** การ์ด “เลขคดี”: ศาลให้เลขเมื่อไรก็เติมได้ — ไม่บังคับและไม่มีผลต่อการออกเอกสาร (ไม่ใส่ = เว้นจุดไข่ปลาที่หัวเอกสาร) */
// ---------- ค้นหาวันนัดพิจารณาจากระบบติดตามสำนวนคดีศาลยุติธรรม (POST /api/court-track → shared/court-track.js) ----------
/** เวลาสิ้นสุดของนัด (ใช้ตัดสินว่า “เลยนัดแล้ว”): มีเวลา = วัน-เวลานั้น · ไม่มีเวลา = สิ้นวัน — เวลาท้องถิ่นของเครื่อง */
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function hearingAt(h) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(h?.iso || ''); if (!m) return null;
  const t = /^(\d{1,2})[.:](\d{2})/.exec(String(h.time || '').trim());
  return t ? new Date(+m[1], +m[2] - 1, +m[3], +t[1], +t[2]) : new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
}
/** นัดปัจจุบันจากรายการนัดของศาล: นัดแรกที่ยังไม่เลยวัน-เวลานัด (ถึงวันนัดแล้วแต่ยังไม่ถึงเวลา = นัดวันนี้) */
export function currentTrackHearing(c, now = new Date()) {
  return (c?.courtTrack?.hearings || []).filter((h) => hearingAt(h)).sort((a, b) => hearingAt(a) - hearingAt(b)).find((h) => hearingAt(h) >= now) || null;
}
/** ทุกนัดจากศาลเป็นวันนัดของคดี: ช่องวันนัดของสำนวน (c.hearing) = นัดปัจจุบันเสมอ เลยนัดแล้วเลื่อนไปนัดถัดไปให้เอง → true ถ้าเปลี่ยน */
export function syncTrackHearing(c, now = new Date()) {
  const h = currentTrackHearing(c, now);
  if (!h) return false;
  const time = h.time || '';
  if (c.hearing?.date === h.iso && (c.hearing?.time || '') === time) return false;
  c.hearing = { ...(c.hearing || {}), date: h.iso, time };
  return true;
}
/** ข้อมูลประโยคเปิดของคำร้องที่ AI ร่าง: ข้อหา (ตามหัวเอกสาร) + นัดปัจจุบัน (จากรายการนัดของศาล หรือช่องวันนัดของสำนวน) */
function aiOpening() {
  const c = S.c, th = currentTrackHearing(c);
  const charge = String(c.chargeText || '').trim() || chargeNamesText(c, S.idx) || String(c.civilCause || '').trim();
  const iso = th?.iso || c.hearing?.date || '';
  return { charge, hearing: iso ? { what: th?.what || '', date: th?.date || isoToThaiLong(iso), time: th ? th.time || '' : c.hearing?.time || '' } : null };
}
const trackSt = () => { if (!S.ui.track || S.ui.track.id !== S.c.id) S.ui.track = { id: S.c.id, busy: false, err: '', data: null }; return S.ui.track; };
function courtTrackPanel() {
  const c = S.c, t = trackSt(), ready = !!(String(c.court || '').trim() && String(c.caseNoBlack || '').trim());
  const d = t.data || (c.courtTrack?.hearings ? c.courtTrack : null); // ผลที่ค้นไว้ล่าสุดบันทึกอยู่ในคดี (c.courtTrack)
  if (syncTrackHearing(c)) setTimeout(() => hooks.changed(), 0); // เลยนัดระหว่างเปิดหน้าไว้ → เลื่อนไปนัดถัดไป
  const now = new Date();
  const savedAt = d?.at ? new Date(d.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const next = currentTrackHearing(c, now);
  const row = (h) => {
    const past = hearingAt(h) && hearingAt(h) < now, today = h === next && h.iso === isoToday();
    return `<li class="${h === next ? 'ct-next' : past ? 'ct-past' : ''}"><span class="r-main"><b>${esc(h.date)}</b>${h.time ? ` เวลา ${esc(h.time)} น.` : ''}${h === next ? ` <span class="pill ok">${today ? 'นัดวันนี้' : 'นัดถัดไป'}</span>` : past ? ' <span class="pill">ผ่านแล้ว</span>' : ''}
      <small>${esc([h.what, h.room ? `ห้องพิจารณา ${h.room}` : '', h.note].filter(Boolean).join(' · ') || '-')}</small></span>
      </li>`;
  };
  const info = d?.found ? Object.entries(d.fields || {}).filter(([, v]) => v).map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join(' · ') : '';
  return `<div class="panel court-track" id="court-track">
    <h3>${icon('search', { size: 18 })}ค้นหาวันนัดพิจารณาจากศาล<span class="grow"></span><button type="button" class="btn sm primary${t.busy ? ' is-busy' : ''}" data-act="courtTrack"${t.busy || !ready ? ' disabled' : ''}>${t.busy ? 'กำลังค้นหา…' : d ? 'ค้นหาอีกครั้ง' : 'ค้นหาวันนัด'}</button></h3>
    <p class="hint panel-note">ดึงรายการนัดจากระบบติดตามสำนวนคดีของศาลยุติธรรม (cios.coj.go.th) ด้วย <b>ศาล + เลขคดีดำ + ปี</b> ของสำนวนนี้ — ส่งออกไปเฉพาะสามค่านี้ ไม่ส่งข้อมูลอื่นของคดี${ready ? '' : ' · <b>กรอกศาลและเลขคดีดำก่อน</b>จึงค้นหาได้'}</p>
    ${t.err ? `<p class="lf-missing" role="alert">${esc(t.err)}</p>` : ''}
    ${!d ? '' : !d.found ? `<p class="hint">ไม่พบคดี ${esc(d.caseNo)} ที่${esc(d.court)} ในระบบศาล — ตรวจอักษรย่อ เลขคดี ปี และศาลอีกครั้ง</p>`
    : `${savedAt ? `<p class="hint ct-info"><span class="pill ok">บันทึกไว้ในคดีแล้ว</span> ค้นล่าสุดเมื่อ ${esc(savedAt)} · ${d.hearings.length} นัด</p>` : ''}${info ? `<p class="hint ct-info">${info}</p>` : ''}${d.hearings.length ? `<ul class="rows ct-rows">${d.hearings.map(row).join('')}</ul>` : '<p class="hint">ระบบศาลยังไม่มีรายการนัดของคดีนี้</p>'}
      <p class="hint">รายการนัดทั้งหมดบันทึกไว้กับคดีนี้ ค้นหาอีกครั้งเพื่ออัปเดต · ทุกนัดเป็นวันนัดของคดี — ช่องวันนัดของสำนวน (ใช้ในหมายเรียกพยานและคำร้อง) เป็นนัดถัดไปเสมอ ถึงวันนัดก็เป็นนัดวันนี้ เลยวัน-เวลานัดแล้วเลื่อนไปนัดถัดไปให้เอง · ข้อมูลมาจากระบบศาล ณ เวลาที่ค้นหา ควรตรวจกับรายงานกระบวนพิจารณาอีกครั้ง</p>`}</div>`;
}
actions.courtTrack = async () => {
  const t = trackSt(), c = S.c;
  if (t.busy) return;
  const token = await backend.accessToken?.();
  if (!token && backend.mode !== 'local') return hooks.toast('เข้าสู่ระบบก่อนจึงค้นหาวันนัดได้');
  const { black, yearBlack } = caseNoParts(c);
  t.busy = true; t.err = ''; rerender();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/court-track', { method: 'POST', headers, body: JSON.stringify({ court: c.court, caseNo: black, year: yearBlack }) });
    const data = await res.json().catch(() => ({}));
    if (S.c?.id !== t.id) return;
    if (!res.ok) { t.err = data.error || 'ค้นหาวันนัดไม่สำเร็จ'; return; }
    t.data = data;
    if (data.found) { S.c.courtTrack = { ...data, at: new Date().toISOString() }; t.data = S.c.courtTrack; syncTrackHearing(S.c); hooks.changed(); hooks.toast(`บันทึกรายการนัด ${data.hearings.length} นัดไว้ในคดีแล้ว`, { type: 'success' }); } // เก็บทุกนัดไว้กับคดี — เปิดครั้งหน้าเห็นได้เลยไม่ต้องค้นใหม่
  } catch { t.err = 'เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่'; }
  finally { t.busy = false; rerender(); }
};

function postFilingCard() { return postFilingCardOnly() + courtTrackPanel(); }
function postFilingCardOnly() {
  const st = postFilingState(S.c);
  return `<div class="panel post-filing${isFiled(S.c) ? ' is-filed' : ''}" id="post-filing">
    <h3>${icon('gavel', { size: 18 })}เลขคดีที่ศาลให้ (ถ้ามี)<span class="grow"></span><span class="pill ${st.tone}" id="pf-state" role="status">${esc(st.text)}</span></h3>
    <p class="hint panel-note">ใส่เลขคดีเมื่อศาลให้แล้ว ระบบจะ<b>เติมเลขลงช่องหัวเอกสารทุกฉบับ</b> (หมายเรียกพยาน บัญชีพยานเพิ่มเติม คำร้อง คำแถลง ฯลฯ) · ไม่ใส่ก็ออกเอกสารได้ทุกฉบับ ช่องเลขคดีจะเป็นจุดไข่ปลาให้เขียนเติม · เลขดำและเลขแดงมี “ปี” ของตัวเองแยกกัน เลขแดงใส่ภายหลังได้เมื่อศาลพิพากษา</p>
    ${group('เลขคดี (ศาลเป็นผู้กรอก — เว้นว่างได้)', `
      ${caseNoPair('คดีหมายเลขดำที่', 'Black', 'เช่น อ.123')}
      ${caseNoPair('คดีหมายเลขแดงที่', 'Red', 'เช่น พ.456')}`)}
    <p class="hint hint-row flush">วันที่พิมพ์บนเอกสารฉบับใหม่ปรับได้ที่ “วันที่ยื่นเอกสาร” ในหน้านี้ ส่วนคำร้องกรอกวันที่ในแต่ละฉบับ · พิมพ์ “อ.123/2569” ในช่องเลขก็ได้ ระบบแยกปีไปช่องปีของเลขนั้นให้ · พิมพ์เลขไทยหรือเลขอารบิกก็ได้ เอกสารจะออกเป็นเลขไทย</p>
    <div class="toolbar tight pf-go">
      <button type="button" class="btn outline" data-act="goTab" data-tab="witness">${icon('plus', { size: 16 })}พยาน / บัญชีพยานเพิ่มเติม</button>
      <button type="button" class="btn outline" data-act="goTab" data-tab="motions">${icon('file', { size: 16 })}คำร้อง / คำแถลง</button>
      <button type="button" class="btn outline" data-act="goTab" data-tab="export">${icon('download', { size: 16 })}${sideOf(S.c) === 'defendant' ? 'ออกเอกสารหลังรับฟ้อง' : 'ออกเอกสารหลังยื่นฟ้อง'}</button></div></div>`;
}

/** ช่องชื่อคู่ความของฝ่ายหนึ่งแบบย่อ (หน้าข้อมูลคดีฝั่งจำเลย): บุคคลธรรมดา = คำนำหน้า/ชื่อ/สกุล · นิติบุคคล = ชื่อ — รายละเอียดอื่นอยู่หน้า “คู่ความ” */
function defNameFields(role, label) {
  const i = S.c.parties.findIndex((p) => p.role === role);
  if (i < 0) return `<p class="hint hint-row flush">ยังไม่มี${label} — เพิ่มที่หน้า “คู่ความ”</p>`;
  if (S.c.parties[i].kind === 'juristic') return field(`ชื่อ${label} (นิติบุคคล)`, `parties.${i}.name`, { cls: 's12' });
  return `${field('คำนำหน้า', `parties.${i}.prefix`, { cls: 's3', list: 'dl-prefix' })}${field('ชื่อ', `parties.${i}.first`, { cls: 's4' })}${field('นามสกุล', `parties.${i}.last`, { cls: 's5' })}`;
}


/** ช่อง “ข้อหาหรือฐานความผิด” + “จำนวนทุนทรัพย์” — prefix ว่าง = ของคดี, 'appeal' = ของอุทธรณ์ (ช่องว่างแสดงค่าของคดี และเอกสารใช้ค่าของคดี) */
function chargeAmountFields(prefix, o = {}) {
  const pth = (k) => (prefix ? `${prefix}.${k}` : k);
  const fb = !!prefix;
  return group(o.title || 'ข้อหาและทุนทรัพย์', `
    ${field('ข้อหาหรือฐานความผิด', pth('chargeText'), { cls: 's12', type: 'textarea', rows: 2, ph: 'เช่น ยักยอกทรัพย์ ตามประมวลกฎหมายอาญา มาตรา 352', fallback: fb ? 'chargeText' : undefined, hint: o.chargeHint })}
    ${field('จำนวนทุนทรัพย์ (บาท)', pth('amount.baht'), { cls: 's6', inputmode: 'decimal', ph: '0', fallback: fb ? 'amount.baht' : undefined })}
    ${field('สตางค์', pth('amount.satang'), { cls: 's6', inputmode: 'numeric', max: 2, ph: '00', fallback: fb ? 'amount.satang' : undefined, hint: o.amountHint })}
  `);
}

/** หน้าข้อมูลคดีของ “ฝั่งจำเลย”: ชื่อโจทก์-จำเลย · ศาล · เลขคดีดำ/แดง · วันที่รับฟ้อง · ข้อหาและทุนทรัพย์ (ใช้ในอุทธรณ์และเอกสารที่มีบรรทัดนี้) */
// ---------- วันนัดและกำหนดส่ง (เก็บใน c.events) ----------
const TAB_LABEL = { case: 'ข้อมูลคดี', extras: 'อุทธรณ์' };
function eventsPanel() {
  const c = S.c, list = caseEvents(c), next = list.find((e) => e.days != null && e.days >= 0);
  const when = (e) => `${e.date ? esc(isoToThaiLong(e.date)) : 'ยังไม่ระบุวัน'}${e.time ? ` · ${esc(e.time)} น.` : ''}`;
  const left = (e) => (e.days == null ? '' : e.days === 0 ? '<span class="pill warn">วันนี้</span>' : e.days > 0 && e.days <= 7 ? `<span class="pill warn">อีก ${toThaiDigits(e.days)} วัน</span>` : '');
  const row = (e) => e.auto
    ? `<li class="ev-row${e.past ? ' past' : ''}"><div class="ev-main"><span class="ev-when">${when(e)}</span><span class="ev-t">${esc(e.title)}</span></div>${left(e)}<button type="button" class="btn sm ghost" data-act="goTab" data-tab="${e.auto}">แก้ที่หน้า${TAB_LABEL[e.auto]}</button></li>`
    : `<li class="ev-row ev-edit${e.past ? ' past' : ''}">${disclose(`ev:${e.id || e.index}`, `<span class="ev-main"><span class="ev-when">${when(e)}</span><span class="ev-t">${e.title ? esc(e.title) : '<em>ยังไม่ระบุเรื่อง</em>'}</span></span>${left(e)}`, `<div class="grid">
        ${field('วันที่', `events.${e.index}.date`, { cls: 's6', type: 'date', rerender: true })}
        ${field('เวลา', `events.${e.index}.time`, { cls: 's6', ph: '09.00', rerender: true })}
        ${field('เรื่อง', `events.${e.index}.title`, { cls: 's12', list: 'dl-ev', ph: 'เช่น นัดสืบพยานโจทก์', rerender: true })}</div>
        <div class="toolbar"><button type="button" class="btn sm danger" data-act="delEvent" data-i="${e.index}">${icon('trash', { size: 15 })}<span>ลบรายการนี้</span></button></div>`, { cls: 'item ev-item', open: !e.date && !e.title })}</li>`;
  return `<div class="panel ev-panel"><h3>วันนัดและกำหนดส่ง${next ? `<span class="pill ${next.days <= 7 ? 'warn' : ''}">ถัดไป ${esc(isoToThaiLong(next.date))}</span>` : ''}</h3>
    <datalist id="dl-ev">${EVENT_SUGGEST.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
    ${list.length ? `<ul class="ev-list">${list.map(row).join('')}</ul>` : '<p class="hint">ยังไม่มีวันนัด — วันนัดไต่สวนและกำหนดอุทธรณ์จะขึ้นที่นี่เองเมื่อกรอกในหน้านั้น</p>'}
    <div class="toolbar"><button type="button" class="btn outline" data-act="addEvent">${icon('plus', { size: 16 })}<span>เพิ่มวันนัด / กำหนดส่ง</span></button></div></div>`;
}
actions.resetDate = (el) => { setPath(S.c, el.dataset.path, { d: '', m: '', y: '' }); rerender(); hooks.changed(); };
actions.addEvent = () => { (S.c.events ||= []).push(newEvent(uid())); rerender(); hooks.changed(); };
actions.delEvent = (el) => { S.c.events.splice(+el.dataset.i, 1); rerender(); hooks.changed(); };

/** คดีแพ่ง: เลือก “ความ” บนหัวเอกสาร — แพ่ง หรือ พินัย (คดีปรับเป็นพินัย) */
function civilKindField() {
  if (S.c.type !== 'civil') return '';
  if (S.c.civilKind == null) S.c.civilKind = '';
  return `<div class="f s12"><span>ความ (บนหัวเอกสาร)</span>${seg('civilKind', [['', 'แพ่ง'], ['พินัย', 'พินัย']], { label: 'ความ' })}
    <small class="hint">พินัย = คดีความผิดทางพินัยตาม พ.ร.บ.ว่าด้วยการปรับเป็นพินัย พ.ศ. 2565 — หัวเอกสารพิมพ์ “ความ พินัย”</small></div>`;
}
/** วันที่แก้ไขเพิ่มเติมฟ้องทุกครั้ง — ช่องเดียวกับในกล่องแก้ไขเพิ่มเติมฟ้องและในคำร้องของครั้งนั้น */
function amendDateFields() {
  return amendmentsOf(S.c).map((a) => {
    const mi = S.c.motions.indexOf(amendMotionOf(S.c, a));
    return mi < 0 ? '' : dateFields(`motions.${mi}.date`, `วันที่แก้ไขเพิ่มเติมฟ้อง ครั้งที่ ${String(a.round || '').trim() || '…'}`, { cls: 's12', fallback: ['motionDate', 'date'], hint: 'พิมพ์บนคำร้องขอแก้ไขเพิ่มเติมฟ้องและคำฟ้องฉบับแก้ไขครั้งนี้' });
  }).join('');
}
const motionDatesNote = () => `<div class="f s12"><p class="hint">วันที่ของเอกสารอื่นกรอกในหน้าของเอกสารนั้น (บัญชีพยาน หมายเรียก หมายนัด ใบมอบอำนาจ คำให้การ อุทธรณ์) · คำร้อง คำแถลง คำขอ กรอกแยกในแต่ละฉบับ</p><div class="toolbar tight"><button type="button" class="btn sm outline" data-act="goTab" data-tab="motions">${icon('calendar', { size: 15 })}<span>กรอกวันที่ในหน้าคำร้อง</span></button></div></div>`;
/** ช่อง “วันที่ยื่น…” ของเอกสารฉบับหนึ่ง — อยู่ในหน้าของเอกสารนั้นเอง (ไม่มีช่องวันที่ยื่นเอกสารรวมในหน้าข้อมูลคดีแล้ว) ; ว่าง = วันที่ตั้งต้นของคดี */
export function docDateField(key, label, cls = 's12') {
  return dateFields(`docDates.${key}`, label, { cls, fallback: 'date', hint: 'พิมพ์บนหัวเอกสารฉบับนี้' });
}
/** วันที่แยกของเอกสารแต่ละฉบับ (c.docDates) — ไม่แก้ = ใช้วันที่ยื่นเอกสาร ; เปิดไว้เองเมื่อมีฉบับที่ตั้งวันที่แยกแล้ว */
function docDateFields() {
  const c = S.c, def = sideOf(c) === 'defendant', crim = c.type === 'criminal';
  const list = [
    ['witness', def ? 'บัญชีพยานจำเลย' : 'บัญชีพยาน'], ['witnessExtra', 'บัญชีพยานเพิ่มเติม'],
    ...(!def ? [['summons', crim ? 'หมายนัดไต่สวนมูลฟ้อง' : 'หมายเรียกจำเลย']] : []),
    ['witnessSummons', 'หมายเรียกพยาน'],
    ...(def ? [['answer', 'คำให้การ'], ['appeal', 'อุทธรณ์']] : []),
    ...[['appealReply', 'คำแก้อุทธรณ์'], ['supreme', 'ฎีกา'], ['supremeReply', 'คำแก้ฎีกา']].filter(([k]) => c.docs?.[k]),
    ...(!crim ? [['settlement', 'สัญญาประนีประนอมยอมความ']] : []),
    ['proxy', 'ใบมอบอำนาจ'],
  ];
  const own = list.filter(([k]) => ['d', 'm', 'y'].some((x) => String(c.docDates?.[k]?.[x] ?? '').trim() !== '')).length;
  return `<details class="f s12 doc-dates"${own ? ' open' : ''}><summary>วันที่แยกของแต่ละเอกสาร${own ? ` (ตั้งแยกแล้ว ${own} ฉบับ)` : ''}</summary>
    <p class="hint">แต่ละฉบับลงวันที่ต่างกันได้ · ไม่แก้ = ใช้วันที่ยื่นเอกสาร</p>
    <div class="grid">${list.map(([k, label]) => dateFields(`docDates.${k}`, `วันที่${label}`, { cls: 's6', fallback: 'date' })).join('')}</div></details>`;
}
function tabCaseDefendant() {
  const c = S.c;
  return `
  ${pageHead('ข้อมูลคดี — ฝั่งจำเลย', 'ข้อมูลหัวกระดาษของเอกสารฝั่งจำเลย (บัญชีพยานจำเลย คำร้อง คำแถลง คำให้การ อุทธรณ์ หมายเรียกพยาน) แยกจากฝั่งโจทก์')}
  ${eventsPanel()}
  <div class="panel"><h3>โจทก์ — จำเลย</h3>
    ${group('ชื่อโจทก์', defNameFields('plaintiff', 'โจทก์'))}
    ${group('ชื่อจำเลย', defNameFields('defendant', 'จำเลย'))}
    <p class="hint hint-row flush">ที่อยู่ เลขประจำตัว และรายละเอียดอื่นกรอกเพิ่มได้ที่หน้า “คู่ความ” · ถ้าคดีมีโจทก์/จำเลยหลายคนให้เพิ่มที่หน้านั้น</p></div>
  <div class="panel"><h3>ศาลและเลขคดี</h3>
    ${group('ศาลและวันที่', `
      ${field('ศาล (พิมพ์ค้นหาหรือเลือกจากรายการ)', 'court', { cls: 's12', list: 'dl-court', required: true, ph: 'เช่น ศาลจังหวัดเชียงราย' })}
      ${field('วันที่รับฟ้อง', 'receivedDate', { cls: 's6', type: 'date', hint: 'วันที่จำเลยได้รับฟ้อง/หมายเรียก — ใช้ประกอบการนับกำหนดยื่นคำให้การ' })}
      ${amendDateFields()}${motionDatesNote()}`)}
    ${group('เลขคดี (เว้นว่างได้)', `
      ${caseNoPair('คดีหมายเลขดำที่', 'Black', 'เช่น อ.123')}
      ${caseNoPair('คดีหมายเลขแดงที่', 'Red', 'เช่น พ.456')}`)}
    ${group('ประเภทคดี', `<div class="f s12">${seg('type', [['criminal', 'คดีอาญา'], ['civil', 'คดีแพ่ง']], { rerender: true, label: 'ประเภทคดี' })}</div>${civilKindField()}`)}
    <datalist id="dl-court">${courtOptions().map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
  ${courtTrackPanel()}
  <div class="panel"><h3>ข้อหาและทุนทรัพย์</h3>
    ${chargeAmountFields('', { title: 'แสดงในอุทธรณ์และเอกสารที่มีบรรทัดนี้', amountHint: 'ว่างไว้ = ขีดจุดตามแบบพิมพ์ · สตางค์แสดงสองหลัก · แก้เฉพาะฉบับได้ที่หน้าอุทธรณ์' })}
  </div>
  <div class="panel"><h3>ไปทำเอกสารฝั่งจำเลย</h3>
    <div class="toolbar tight pf-go">
      <button type="button" class="btn outline" data-act="goTab" data-tab="witness">${icon('user', { size: 16 })}บัญชีพยานจำเลย / หมายเรียกพยาน</button>
      <button type="button" class="btn outline" data-act="goTab" data-tab="motions">${icon('file', { size: 16 })}คำร้อง / คำแถลง / คำแถลงต่อสู้คดี</button>
      <button type="button" class="btn outline" data-act="goTab" data-tab="extras">${icon('pen', { size: 16 })}คำให้การ / อุทธรณ์</button>
      <button type="button" class="btn outline" data-act="goTab" data-tab="export">${icon('download', { size: 16 })}ออกเอกสาร</button></div></div>`;
}

function tabCase() {
  if (sideOf(S.c) === 'defendant') return tabCaseDefendant();
  const c = S.c, crim = c.type === 'criminal';
  const filed = isFiled(c);
  return `
  ${pageHead('ข้อมูลคดี', 'ข้อมูลหัวกระดาษที่ใช้ในเอกสารทุกฉบับ กรอกครั้งเดียว')}
  ${filed ? postFilingCard() : ''}
  ${eventsPanel()}
  <div class="panel"><h3>คดีและศาล</h3>
    ${group('ประเภทคดี', `<div class="f s12">${seg('type', [['criminal', 'คดีอาญา (ราษฎรเป็นโจทก์ฟ้องเอง)'], ['civil', 'คดีแพ่ง']], { rerender: true, label: 'ประเภทคดี' })}
      <small class="hint">${crim ? 'ฟ้องตาม ป.วิ.อ. มาตรา 28(2) — ศาลต้องไต่สวนมูลฟ้องก่อนประทับฟ้อง (ม.162)' : 'ฟ้องตาม ป.วิ.พ. — ระบุทุนทรัพย์เพื่อคำนวณค่าขึ้นศาล'}</small></div>${civilKindField()}`)}
    ${group('ศาลและวันที่', `
      ${field('ศาล (พิมพ์ค้นหาหรือเลือกจากรายการ)', 'court', { cls: 's12', list: 'dl-court', required: true, ph: 'เช่น ศาลจังหวัดเชียงราย' })}
      ${dateFields('fileDate', 'วันที่ยื่นฟ้อง', { cls: 's12', fallback: 'date', hint: 'พิมพ์บนคำฟ้อง เอกสารแนบท้ายคำฟ้อง และคำร้องส่งหมายที่ยื่นพร้อมฟ้อง' })}
      ${amendDateFields()}${motionDatesNote()}`)}
    <datalist id="dl-court">${courtOptions().map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
  ${filed ? '' : postFilingCard()}
  ${crim ? `
  <div class="panel"><h3>เหตุการณ์และการไต่สวน</h3>
    ${group('การกระทำผิด', `
      ${field('วันที่เกิดเหตุ', 'incidentDate', { cls: 's6', type: 'date' })}
      ${field('วันที่รู้เรื่องและรู้ตัวผู้กระทำผิด', 'knownDate', { cls: 's6', type: 'date', hint: 'ใช้ตรวจกำหนด 3 เดือนของความผิดต่อส่วนตัว (ป.อ. มาตรา 96)' })}`)}
    ${group('นัดไต่สวนมูลฟ้อง (ถ้าศาลนัดแล้ว)', `
      ${field('วันนัด', 'hearing.date', { cls: 's6', type: 'date' })}
      ${field('เวลา (น.)', 'hearing.time', { cls: 's6', ph: '09.00' })}`)}
  </div>` : ''}
  <div class="panel"><h3>ทุนทรัพย์และตัวเลือก</h3>
    ${group(`ทุนทรัพย์${crim ? ' (ถ้ามี)' : ''}`, `
      ${field('จำนวนทุนทรัพย์ (บาท)', 'amount.baht', { cls: 's6', type: 'number', inputmode: 'decimal' })}
      ${field('สตางค์', 'amount.satang', { cls: 's6', ph: '00' })}
      ${crim ? '' : field('เรื่อง/มูลคดี (ถ้าไม่เลือกจากรายการข้อหา)', 'civilCause', { cls: 's12', ph: 'เช่น ผิดสัญญากู้ยืมเงิน' })}
      ${crim ? '<p class="hint hint-row flush">ถ้าคดีอาญามีมูลค่าทรัพย์ (เช่น ฉ้อโกง ยักยอก) ใส่ได้ ถ้าไม่มีปล่อยว่าง ระบบขีดจุดไว้ตามแบบพิมพ์</p>' : ''}`)}
  </div>`;
}

// ===================== 2) คู่ความ =====================
export function personFields(base, p) {
  if (p.kind === 'juristic') {
    return group('นิติบุคคล', `
      ${field('ชื่อนิติบุคคล', base + '.name', { cls: 's8', required: true, ph: 'บริษัท ... จำกัด' })}
      ${field('เลขทะเบียนนิติบุคคล', base + '.regNo', { cls: 's4' })}`)
      + group('ผู้แทนนิติบุคคล', `
      ${field('ชื่อ-สกุลผู้แทน', base + '.repName', { cls: 's6' })}
      ${field('ตำแหน่ง', base + '.repPosition', { cls: 's6', ph: 'กรรมการผู้มีอำนาจกระทำการแทน' })}`);
  }
  return group('ข้อมูลส่วนตัว', `
      ${field('คำนำหน้า', base + '.prefix', { cls: 's3', list: 'dl-prefix' })}
      ${field('ชื่อ', base + '.first', { cls: 's4', required: true })}
      ${field('นามสกุล', base + '.last', { cls: 's5' })}
      ${idField('เลขประจำตัวประชาชน', base + '.idCard', { cls: 's6' })}
      ${field('อาชีพ', base + '.occupation', { cls: 's6' })}`);
}

/** ข้อมูลทนายความที่ใช้ในคำขึ้นต้น “ข้าพเจ้า … ทนายความจำเลย” ของคำร้อง/คำแถลง (ใช้ทั้งหน้าทนายความในคดีและสมุดรายชื่อ) */
export function counselBioFields() {
  return group('ข้อมูลเพิ่มเติม (ใช้เมื่อทนายความเป็นผู้ยื่นคำร้อง/คำแถลง)', `
      ${field('วันเกิด', 'counsel.birth', { cls: 's4', type: 'date', attrs: 'data-age="1"', hint: 'เลือกแล้วระบบคิดอายุให้' })}
      ${field('อายุ (ปี)', 'counsel.age', { cls: 's4', type: 'number' })}
      ${field('อาชีพ', 'counsel.occupation', { cls: 's4', ph: 'เช่น ทนายความ' })}
      ${field('เชื้อชาติ', 'counsel.ethnicity', { cls: 's6', ph: 'ไทย' })}
      ${field('สัญชาติ', 'counsel.nationality', { cls: 's6', ph: 'ไทย', hint: 'ช่องที่ไม่กรอก เอกสารเว้นเส้นไว้ให้เขียนเอง' })}`);
}

/** กรอกชื่อแล้วหรือยัง (คำนำหน้าอย่างเดียวไม่นับ) */
const hasName = (p) => !!String((p.kind === 'juristic' ? p.name : p.first) || '').trim();

/** รายการที่ยังขาดของคู่ความ (ใช้แสดงสถานะ “ครบ/ขาด” ในแถวสรุป) */
function partyMissing(p) {
  const m = [];
  const a = p.address || {};
  if (!hasName(p)) m.push('ชื่อ');
  if (sideOf(S.c) === 'defendant' && p.role === 'plaintiff') return m; // ฝั่งจำเลย: โจทก์ระบุแค่ชื่อ ไม่ต้องมีที่อยู่/เลขบัตร
  if (p.role === 'plaintiff' && p.kind !== 'juristic' && !String(p.idCard || '').trim()) m.push('เลขประจำตัวประชาชน');
  if (!a.no && !a.province) m.push('ที่อยู่'); else if (!a.province) m.push('จังหวัด');
  return m;
}

/** แถวสรุปของการ์ดคู่ความ: ชื่อ · เลขบัตร (ปิดบางส่วน) · จังหวัด · สถานะ */
function partySummary(p) {
  const name = hasName(p) ? partyName(p) : '', miss = partyMissing(p), a = p.address || {};
  const meta = [p.kind === 'juristic' ? ['นิติบุคคล', p.regNo].filter(Boolean).join(' ') : (maskId(p.idCard) || (p.idCard ? 'เลขบัตรไม่ครบ 13 หลัก' : '')),
    a.province && (isBkk(a.province) ? a.province : 'จ.' + a.province)].filter(Boolean);
  return `<span class="role-dot ${p.role === 'plaintiff' ? 'plaintiff' : 'defendant'}" aria-hidden="true"></span><span class="sum-title">${esc(partyLabel(S.c, p))}</span>
    <span class="sum-name">${name ? esc(name) : '<em>ยังไม่ระบุชื่อ</em>'}</span>${meta.length ? `<span class="sum-meta">${meta.map(esc).join(' · ')}</span>` : ''}
    ${miss.length ? `<span class="pill warn" role="img" aria-label="ยังขาด: ${esc(miss.join(', '))}" title="ยังขาด: ${esc(miss.join(', '))}">ขาด ${miss.length}</span>` : '<span class="pill ok">ข้อมูลครบ</span>'}`;
}

/** ฝั่งจำเลย: โจทก์ระบุแค่ชื่อ (บุคคล = คำนำหน้า/ชื่อ/สกุล · นิติบุคคล = ชื่อ) */
function plaintiffNameCard(p, i) {
  const base = `parties.${i}`;
  const body = `<div class="item-toolbar">
      ${select('', base + '.kind', [['person', 'บุคคลธรรมดา'], ['juristic', 'นิติบุคคล']], { rerender: true, aria: 'ประเภทบุคคล' })}
      ${partyRoleNoField(p, base)}
      <span class="grow"></span>
      ${S.c.parties.length > 2 ? `<button class="btn sm danger" data-act="delParty" data-i="${i}">${icon('trash', { size: 15 })}ลบคู่ความ</button>` : ''}
    </div>
    ${p.kind === 'juristic'
    ? group('ชื่อโจทก์ (นิติบุคคล)', field('ชื่อนิติบุคคล', base + '.name', { cls: 's12', required: true, ph: 'บริษัท ... จำกัด' }))
    : group('ชื่อโจทก์', `${field('คำนำหน้า', base + '.prefix', { cls: 's3', list: 'dl-prefix' })}${field('ชื่อ', base + '.first', { cls: 's4', required: true })}${field('นามสกุล', base + '.last', { cls: 's5' })}`)}`;
  return disclose(`p:${p.id}`, `<span class="sum-main">${partySummary(p)}</span>`, body,
    { cls: 'item', open: !hasName(p), attrs: `data-sum="party" data-i="${i}"` });
}

/** ช่อง “ที่ …” เล็ก ๆ ข้างตัวเลือกฐานะ — กรอกลำดับ เช่น โจทก์ที่ ๒ / จำเลยที่ ๓ (ไม่บังคับ ว่าง = ตามเดิม) */
function roleNoField(path, value, role, word = '') {
  if (!roleTakesNo(role)) return '';
  return `<label class="role-no" title="ลำดับที่ของ${esc(word || role)} เช่น ${esc(word || role)}ที่ ๒ — ไม่บังคับ"><span aria-hidden="true">ที่</span><input data-bind="${esc(path)}" value="${esc(value || '')}" inputmode="numeric" maxlength="3" placeholder="เช่น 2" aria-label="ลำดับที่ของ${esc(word || role)} (ไม่บังคับ)" autocomplete="off"></label>`;
}
const partyRoleNoField = (p, base) => {
  const own = String(p.title || '').trim();
  const word = own || roleWord(S.c, p.role);
  return roleNoField(`${base}.roleNo`, p.roleNo, word, word);
};
function partyCard(p, i) {
  if (sideOf(S.c) === 'defendant' && p.role === 'plaintiff') return plaintiffNameCard(p, i);
  const base = `parties.${i}`;
  const mine = S.people.filter((x) => x.kind === 'party');
  const isFirst = S.c.parties.find((x) => x.role === p.role) === p;
  const extra = `
      ${p.kind === 'juristic' ? '' : `${field('วันเกิด', base + '.birth', { cls: 's6', type: 'date', attrs: 'data-age="1"' })}
      ${field('อายุ (ปี)', base + '.age', { cls: 's6', type: 'number' })}
      ${field('เชื้อชาติ', base + '.ethnicity', { cls: 's6' })}
      ${field('สัญชาติ', base + '.nationality', { cls: 's6' })}`}
      ${field('โทรสาร', base + '.fax', { cls: 's6' })}
      ${field('ไปรษณีย์อิเล็กทรอนิกส์', base + '.email', { cls: 's6' })}
      ${field('อาคาร/หมู่บ้าน', base + '.address.building', { cls: 's12' })}`;
  const body = `
    <div class="item-toolbar">
      ${sideOf(S.c) === 'defendant' ? '' : select('', base + '.role', [['plaintiff', `ฝ่าย${roleWord(S.c, 'plaintiff')}`], ['defendant', singleSided(S.c) ? 'ฝ่ายอื่น' : `ฝ่าย${roleWord(S.c, 'defendant')}`]], { rerender: true, aria: 'ฝ่ายในคดี' })}
      ${select('', base + '.title', PARTY_TITLES, { rerender: true, aria: 'ฐานะเฉพาะตัว (เช่น โจทก์ร่วม ผู้ร้องสอด ผู้คัดค้าน)', value: p.title || '' })}
      ${partyRoleNoField(p, base)}
      ${select('', base + '.kind', [['person', 'บุคคลธรรมดา'], ['juristic', 'นิติบุคคล']], { rerender: true, aria: 'ประเภทบุคคล' })}
      <span class="grow"></span>
      <div class="tb-book">${mine.length ? `<select data-onchange="usePerson" data-i="${i}" aria-label="เลือกจากสมุดรายชื่อ"><option value="">เลือกจากสมุดรายชื่อ…</option>${mine.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select>` : ''}
      <button class="btn sm outline" data-act="savePerson" data-i="${i}" title="บันทึกไว้ใช้ซ้ำในคดีอื่น">${icon('bookmark', { size: 15 })}บันทึกลงสมุดรายชื่อ</button></div>
      ${S.c.parties.length > 2 ? `<button class="btn sm danger" data-act="delParty" data-i="${i}">${icon('trash', { size: 15 })}ลบคู่ความ</button>` : ''}
    </div>
    ${personFields(base, p)}
    <section class="grp">${addressFields(base + '.address', { title: 'ที่อยู่ / ภูมิลำเนา', building: false })}</section>
    ${group('ติดต่อ', field('โทรศัพท์', base + '.phone', { cls: 's6' }))}
    ${more(`pm:${p.id}`, 'ข้อมูลเพิ่มเติม', extra, { hint: p.kind === 'juristic' ? 'โทรสาร · อีเมล · อาคาร' : 'วันเกิด · เชื้อชาติ · สัญชาติ · โทรสาร · อีเมล · อาคาร' })}`;
  return disclose(`p:${p.id}`, `<span class="sum-main">${partySummary(p)}</span>`, body,
    { cls: 'item', open: isFirst || !hasName(p), attrs: `data-sum="party" data-i="${i}"` });
}

// แถวสรุป (ชื่อ/สถานะ) อัปเดตตามที่พิมพ์ โดยไม่ต้องวาดหน้าใหม่ — รอให้ตัวจัดการหลักอัปเดต S.c ก่อน
const SUMMARY = {
  party: (d) => { const p = S.c.parties[+d.dataset.i]; return p && partySummary(p); },
  wit: (d) => { const w = S.c.witnesses[+d.dataset.i]; return w && witSummary(w); },
  motion: (d) => { const m = S.c.motions[+d.dataset.i]; return m && motionSummary(m, +d.dataset.i); },
};
function refreshSummary(e) {
  const d = e.target.closest?.('details[data-sum]');
  if (!d || !S.c) return;
  setTimeout(() => {
    const html = SUMMARY[d.dataset.sum]?.(d);
    const box = d.querySelector(':scope > summary > .sum-main');
    if (box && html != null) box.innerHTML = html;
  }, 0);
}
document.addEventListener('input', refreshSummary);
document.addEventListener('change', refreshSummary);

// ----- สมุดรายชื่อ: บันทึกข้อมูลบุคคลไว้ครั้งเดียว แล้วกดเลือกเป็นโจทก์/จำเลยในคดีใดก็ได้ -----
const maskId = (id) => { const d = String(id || '').replace(/\D/g, ''); return d.length === 13 ? `x-xxxx-xxxxx-${d.slice(10, 12)}-${d[12]}` : ''; };

function addressBookPanel() {
  const all = S.people.filter((x) => x.kind === 'party');
  const q = (S.ui.pbQ || '').trim().toLowerCase();
  const list = all.filter((x) => !q || `${x.label} ${x.data?.idCard || ''} ${x.data?.address?.province || ''} ${x.data?.occupation || ''}`.toLowerCase().includes(q));
  const row = (x) => `<div class="book-row"><div class="book-info"><b>${esc(x.label)}</b>
      <small>${[x.data?.kind === 'juristic' ? 'นิติบุคคล' : '', maskId(x.data?.idCard), x.data?.address?.province && 'จ.' + x.data.address.province, x.data?.occupation].filter(Boolean).map(esc).join(' · ')}</small></div>
    <div class="book-act"><button class="btn sm outline" data-act="addFromBook" data-id="${esc(x.id)}" data-role="plaintiff">${icon('plus', { size: 14 })}เป็น${esc(roleWord(S.c, 'plaintiff'))}</button>
      <button class="btn sm outline" data-act="addFromBook" data-id="${esc(x.id)}" data-role="defendant">${icon('plus', { size: 14 })}เป็น${esc(roleWord(S.c, 'defendant') || 'คู่ความอื่น')}</button>
      <button class="btn sm danger" data-act="delBook" data-id="${esc(x.id)}" aria-label="ลบ ${esc(x.label)} ออกจากสมุดรายชื่อ">ลบ</button></div></div>`;
  const body = all.length
    ? `<div class="book-search"><input type="search" id="pb-q" data-oninput="setPbQ" value="${esc(S.ui.pbQ || '')}" placeholder="ค้นหาชื่อ / เลขบัตร / จังหวัด" aria-label="ค้นหาในสมุดรายชื่อ"></div>
      <div class="book-list">${list.map(row).join('') || '<div class="empty">ไม่พบรายการ</div>'}</div>`
    : '<p class="hint book-none">ยังไม่มีรายการ — กด “จัดการสมุดรายชื่อ” เพื่อเพิ่มบุคคลได้เลย หรือกรอกในการ์ดคู่ความแล้วกด “บันทึกลงสมุดรายชื่อ”</p>';
  return disclose('book', `<span class="book-ico" aria-hidden="true">${icon('bookmark', { size: 18 })}</span><b>สมุดรายชื่อ</b><span class="hint">${all.length} รายการ · เลือกเป็นโจทก์/จำเลยได้ทันที</span>`, body + `<div class="book-more"><button type="button" class="btn sm outline" data-act="openBook">${icon('users', { size: 15 })}จัดการสมุดรายชื่อ — เพิ่มบุคคล/ทนายโดยตรง</button></div>`, { cls: 'book', open: false });
}

/** รูปแบบคู่ความของคดี (โจทก์/จำเลย · ผู้ร้อง/ผู้ตาย · ผู้ร้อง/ผู้คัดค้าน · ผู้ร้องฝ่ายเดียว …) */
function partyPresetPanel(c) {
  const pr = partyPreset(c);
  const custom = pr.key === 'custom';
  if (!c.partyWords || typeof c.partyWords !== 'object') c.partyWords = { first: '', second: '' }; // คดีเก่ายังไม่มีช่องนี้
  return `<div class="panel"><h3>ฐานะคู่ความในคดี</h3>
    <div class="grid">${select('รูปแบบคู่ความ', 'partyPreset', PARTY_PRESETS.map((x) => [x.key, x.label]), { cls: 's6', rerender: true, value: pr.key, hint: pr.hint })}
      ${custom ? `${field('คำเรียกฝ่ายแรก (ฝ่ายที่ยื่น)', 'partyWords.first', { cls: 's3', ph: 'เช่น ผู้ร้อง', rerender: true })}${field('คำเรียกฝ่ายที่สอง (ว่าง = ฝ่ายเดียว)', 'partyWords.second', { cls: 's3', ph: 'เช่น ผู้คัดค้าน', rerender: true })}` : ''}</div>
    <p class="hint">คำเรียกนี้ใช้ในหัว “ระหว่าง” ป้ายลงชื่อ และถ้อยคำในเอกสารทุกฉบับ · คู่ความแต่ละคนตั้งฐานะเฉพาะตัวได้อีก (เช่น โจทก์ร่วม ผู้ร้องสอด ผู้คัดค้าน) ในการ์ดของคนนั้น</p></div>`;
}

function tabParties() {
  const c = S.c;
  const pl = plaintiffs(c), df = defendants(c);
  const defSide = sideOf(c) === 'defendant';
  const A = roleWord(c, 'plaintiff'), B = roleWord(c, 'defendant');
  const single = singleSided(c);
  const multi = !defSide && (pl.length > 1 || df.length > 1);
  const side = (title, list, role) => `<h3 class="sec-h">${esc(title)} <span class="cnt">${list.length} คน</span></h3>
    ${list.length ? list.map((p) => partyCard(p, c.parties.indexOf(p))).join('') : emptyBox(`ยังไม่มี${esc(title)} — กด “เพิ่ม${esc(title)}”`, 'user')}`;
  return `
  ${pageHead('คู่ความ', defSide ? `ฝั่ง${esc(B || 'จำเลย')}: ระบุชื่อ${esc(A)}แค่ชื่อพอ · ข้อมูล${esc(B || 'จำเลย')}กรอกละเอียด (ที่อยู่ เลขประจำตัว ฯลฯ)` : `ระบุ${esc(A)}${single ? '' : `และ${esc(B)}`} ระบบนำไปเติมทุกแบบฟอร์มให้`)}
  ${partyPresetPanel(c)}
  <div class="toolbar">
    <button class="btn outline" data-act="addParty" data-role="plaintiff">${icon('plus', { size: 16 })}เพิ่ม${esc(A)}</button>
    <button class="btn outline" data-act="addParty" data-role="defendant">${icon('plus', { size: 16 })}${single ? 'เพิ่มผู้คัดค้าน/คู่ความอื่น' : `เพิ่ม${esc(B)}`}</button>
    <span class="grow"></span>
    ${defSide || single ? '' : `<button class="btn" data-act="swapRoles" title="สลับสถานะ ${esc(A)} ↔ ${esc(B)} ทั้งหมด">${icon('swap', { size: 16 })}สลับ${esc(A)}/${esc(B)}</button>`}
  </div>
  ${multi ? `<div class="caution note-multi">${icon('info', { size: 18 })}<div>มีคู่ความหลายคน — หัวเอกสารใช้คนแรกเป็นหลัก (“นาย… ที่ ๑ และพวกรวม … คน”) และระบบสร้างเอกสารแนบท้ายคำฟ้องที่มีรายละเอียดทุกคนให้
    <div class="caution-act">${check('ออกเอกสารแนบท้ายคำฟ้องในชุด', 'docs.attachment', { sw: true })}</div></div></div>` : ''}
  ${addressBookPanel()}
  ${side(A, pl, 'plaintiff')}
  ${single && !df.length ? '' : side(single ? 'คู่ความอื่น (ผู้คัดค้าน ฯลฯ)' : B, df, 'defendant')}`;
}

actions.addParty = (el) => { S.c.parties.push(newParty(el.dataset.role)); rerender(); hooks.changed(); };
actions.delParty = (el) => { S.c.parties.splice(+el.dataset.i, 1); rerender(); hooks.changed(); };
actions.swapRoles = () => { S.c.parties.forEach((p) => { p.role = p.role === 'plaintiff' ? 'defendant' : 'plaintiff'; }); rerender(); hooks.changed(); };

/** บันทึกลงสมุดรายชื่อ: ถ้ามีคนเดิมอยู่แล้ว (เลขบัตรเดียวกัน หรือชื่อเดียวกันเมื่อไม่มีเลขบัตร) ให้อัปเดตแทนการสร้างซ้ำ */
actions.savePerson = async (el) => {
  const p = S.c.parties[+el.dataset.i];
  const label = partyName(p);
  if (!label) return hooks.toast('กรอกชื่อก่อนบันทึกลงสมุดรายชื่อ');
  const idc = String(p.idCard || '').replace(/\D/g, '');
  const exist = S.people.find((x) => x.kind === 'party' && ((idc && String(x.data?.idCard || '').replace(/\D/g, '') === idc) || (!idc && x.label === label)));
  const data = structuredClone(p); delete data.id; delete data.role;
  const rec = { id: exist?.id || uid(), kind: 'party', label, data };
  try { await hooks.api.savePerson(rec); } catch (e) { return hooks.toast('บันทึกไม่สำเร็จ: ' + e.message); }
  if (exist) Object.assign(exist, rec); else S.people.push(rec);
  hooks.toast(exist ? `อัปเดต “${label}” ในสมุดรายชื่อแล้ว` : `บันทึก “${label}” ลงสมุดรายชื่อแล้ว`);
  rerender();
};

const fromRecord = (rec, role, id) => {
  const base = newParty(role);
  const d = structuredClone(rec.data || {});
  return { ...base, ...d, role, id: id || uid(), address: { ...base.address, ...(d.address || {}) } };
};

/** เลือกจากการ์ดคู่ความเดิม (คงบทบาทเดิม) */
actions.usePerson = (el) => {
  const rec = S.people.find((x) => x.id === el.value);
  if (!rec) return;
  const i = +el.dataset.i, old = S.c.parties[i];
  S.c.parties[i] = { ...fromRecord(rec, old.role, old.id), title: old.title || '' }; // คงฐานะเฉพาะตัวเดิม (เช่น โจทก์ร่วม)
  rerender(); hooks.changed();
};

/** กดจากสมุดรายชื่อ → เพิ่มเป็นโจทก์/จำเลย (เติมแทนช่องว่างของบทบาทนั้นก่อน ถ้ายังไม่มีชื่อ) */
actions.addFromBook = (el) => {
  const rec = S.people.find((x) => x.id === el.dataset.id), role = el.dataset.role;
  if (!rec) return;
  const blank = S.c.parties.findIndex((x) => x.role === role && !partyName(x));
  if (blank >= 0) S.c.parties[blank] = fromRecord(rec, role, S.c.parties[blank].id);
  else S.c.parties.push(fromRecord(rec, role));
  hooks.toast(`เพิ่ม “${rec.label}” เป็น${roleWord(S.c, role) || 'คู่ความอื่น'}แล้ว`);
  rerender(); hooks.changed();
};
actions.delBook = async (el) => {
  const rec = S.people.find((x) => x.id === el.dataset.id);
  if (!rec) return;
  if (!(await confirmBox(`ลบ “${rec.label}” ออกจากสมุดรายชื่อ? (คดีที่ใช้ข้อมูลนี้ไปแล้วไม่ได้รับผลกระทบ)`, { title: 'ลบออกจากสมุดรายชื่อ', okText: 'ลบ', danger: true }))) return;
  try { await hooks.api.deletePerson(rec.id); } catch (e) { return hooks.toast('ลบไม่สำเร็จ: ' + e.message); }
  noteDropped(rec);
  S.people = S.people.filter((x) => x.id !== rec.id);
  rerender();
};
actions.setPbQ = (el) => {
  S.ui.pbQ = el.value; clearTimeout(actions._pb);
  actions._pb = setTimeout(() => { const k = el.selectionStart; rerender(); const n = document.getElementById('pb-q'); n?.focus(); n?.setSelectionRange(k, k); }, 200);
};

// ===================== 3) ทนายความ / ผู้รับมอบ =====================
/** ที่อยู่และช่องติดต่อของทนายความ (ปัจจุบัน + สำนักงาน) — ใช้ร่วมกับสมุดรายชื่อ ให้เห็นช่องเดียวกันทุกหน้า */
export function counselContactFields(cn) {
  return `<section class="grp">${addressFields('counsel.home', { title: 'ที่อยู่ปัจจุบัน (ด้านหลังใบแต่งทนายความ)' })}</section>
      ${group('ติดต่อที่อยู่ปัจจุบัน', `
        ${field('โทรศัพท์', 'counsel.homePhone', { cls: 's4' })}
        ${field('โทรสาร', 'counsel.homeFax', { cls: 's4' })}
        ${field('อีเมล', 'counsel.homeEmail', { cls: 's4' })}`)}
      ${group('ที่อยู่สำนักงาน', `<div class="f s12">${check('ที่อยู่สำนักงานเป็นที่อยู่เดียวกับที่อยู่ปัจจุบัน', 'counsel.officeSame', { rerender: true, sw: true })}
        ${cn.officeSame ? '<small class="hint">ใช้ที่อยู่ โทรศัพท์ โทรสาร และอีเมลของที่อยู่ปัจจุบัน</small>' : ''}</div>`)}
      ${cn.officeSame ? '' : `<section class="grp">${addressFields('counsel.address', { title: '' })}</section>
      ${group('ติดต่อสำนักงาน', `
        ${field('โทรศัพท์', 'counsel.phone', { cls: 's4' })}
        ${field('โทรสาร', 'counsel.fax', { cls: 's4' })}
        ${field('อีเมล', 'counsel.email', { cls: 's4' })}`)}`}`;
}
function tabCounsel() {
  const c = S.c, cn = c.counsel;
  const mine = S.people.filter((x) => x.kind === 'counsel');
  const h = c.proxy?.holder || {};
  const proxyFilled = !!(h.first || h.last || h.idCard || h.phone || c.proxy?.purpose);
  return `
  ${pageHead('ผู้เรียงพิมพ์ / ทนายความ', `ใช้ออกใบแต่งทนายความ (แบบ ๙) — ถ้า${sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์'}ทำเอง ปล่อยปิดไว้ ระบบใช้ชื่อ${sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์'}เป็นผู้เรียงและเขียนหรือพิมพ์`)}
  <div class="panel"><div class="toolbar tight">${check('มีทนายความ', 'counsel.enabled', { rerender: true, sw: true })}
    ${cn.enabled ? check('ออกใบแต่งทนายความ (แบบ ๙) ในชุดเอกสาร', 'docs.attorney', { rerender: true, sw: true }) : ''}
    <span class="grow"></span>
    ${cn.enabled ? `${mine.length ? `<select class="sel-inline" data-onchange="useCounsel" aria-label="เลือกจากสมุดรายชื่อ"><option value="">เลือกจากสมุดรายชื่อ…</option>${mine.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select>` : ''}
    <button class="btn sm outline" data-act="saveCounsel" title="ระบบเก็บลงสมุดให้เองเมื่อกรอกชื่อ นามสกุล และใบอนุญาตครบ">${icon('bookmark', { size: 15 })}บันทึกลงสมุดรายชื่อ</button>` : ''}</div>
    ${cn.enabled ? '' : `<div class="panel-body">${group('ผู้เรียงและเขียนหรือพิมพ์', field(`ชื่อผู้เรียงและเขียนหรือพิมพ์ท้ายเอกสาร (ว่าง = ${sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์'}คนแรก)`, 'author', { cls: 's8', ph: 'เช่น นายสมชาย ใจดี', hint: 'พิมพ์ในบรรทัด “…ฉบับนี้ ข้าพเจ้า … ผู้เรียงและเขียนหรือพิมพ์” และใต้ช่องลงชื่อของคำฟ้อง คำร้อง คำให้การ และท้ายอุทธรณ์' }))}</div>`}
    ${cn.enabled ? `<div class="panel-body">
      ${c.docs.attorney ? dateFields('counsel.date', 'วันที่ใบแต่งทนายความ', { cls: 's12', fallback: 'date', hint: 'ว่างไว้ = ใช้วันที่ยื่นเอกสารของคดี — พิมพ์บนหัวใบแต่งทนายความ (แบบ ๙)' }) : ''}
      ${group('ข้อมูลส่วนตัว', `
        ${field('คำนำหน้า', 'counsel.prefix', { cls: 's3', list: 'dl-prefix' })}
        ${field('ชื่อ', 'counsel.first', { cls: 's4', required: true })}
        ${field('นามสกุล', 'counsel.last', { cls: 's5' })}
        ${field('ใบอนุญาตทนายความเลขที่', 'counsel.license', { cls: 's6' })}
        ${idField('เลขประจำตัวประชาชน', 'counsel.idCard', { cls: 's6' })}
        ${field('ได้รับอนุญาตให้ว่าความ', 'counsel.practice', { cls: 's6', ph: 'เช่น ทั่วราชอาณาจักร', hint: 'ช่องด้านหลังใบแต่งทนายความ (คำรับเป็นทนายความ)' })}`)}
      ${counselBioFields()}
      ${counselContactFields(cn)}
      ${group('อำนาจที่มอบ', field('อำนาจที่มอบให้ทนายความเพิ่มเติม (ช่อง * ในใบแต่งทนายความ)', 'counsel.powers', { cls: 's12', type: 'textarea', rows: 2, hint: 'ตาม ป.วิ.พ. มาตรา 62 ต้องระบุชัดแจ้ง เช่น ถอนฟ้อง ประนีประนอมยอมความ อุทธรณ์/ฎีกา — ไม่ระบุหากไม่ให้อำนาจ' }))}
    </div>` : ''}
  </div>
  ${disclose('proxy', `<span class="sum-main"><span class="sum-title">ใบมอบอำนาจ (ถ้าใช้)</span><span class="sum-meta">ผู้มอบอำนาจ = ${sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์'}คนแรก</span></span>`, `
    ${roleTakesNo(roleWord(c, sideOf(c))) ? group('ผู้มอบอำนาจ', `<div class="s12 proxy-no"><div class="role-no-row"><span>ลำดับ (โจทก์ที่ / จำเลยที่)</span>${roleNoField('proxy.grantorNo', c.proxy?.grantorNo, roleWord(c, sideOf(c)), roleWord(c, sideOf(c)))}</div><small class="hint">ไม่บังคับ — เช่น ใส่ 2 เมื่อ${esc(roleWord(c, sideOf(c)))}ที่ ๒ เป็นผู้มอบอำนาจ (ว่าง = ${esc(roleWord(c, sideOf(c)))}คนแรก)</small></div>`) : ''}
    ${group('วันที่', docDateField('proxy', 'วันที่ทำใบมอบอำนาจ'))}
    ${group('ผู้รับมอบอำนาจ', `
      ${proxyPicker()}
      ${field('คำนำหน้า', 'proxy.holder.prefix', { cls: 's3', list: 'dl-prefix' })}
      ${field('ชื่อ', 'proxy.holder.first', { cls: 's4' })}
      ${field('นามสกุล', 'proxy.holder.last', { cls: 's5' })}
      ${idField('เลขประจำตัวประชาชน', 'proxy.holder.idCard', { cls: 's6' })}
      ${field('โทรศัพท์', 'proxy.holder.phone', { cls: 's6' })}`)}
    <section class="grp">${addressFields('proxy.holder.address', { title: 'ที่อยู่' })}</section>
    ${group('กิจการที่มอบอำนาจ', field('กิจการที่มอบอำนาจ', 'proxy.purpose', { cls: 's12', type: 'textarea', rows: 2, ph: 'เช่น ไปยื่นคำฟ้อง รับหมายและเอกสารต่าง ๆ ของศาลแทนข้าพเจ้า' }))}`,
  { cls: 'item', open: proxyFilled })}
  ${mandatePanel()}`;
}

// ใบมอบฉันทะ: มอบให้ผู้ถือไปยื่น/รับเอกสารแทน (ผู้มอบ = ทนายความ หรือคู่ความคนแรกฝั่งที่ยื่น)
function mandatePanel() {
  const c = S.c;
  c.mandate = normMandate(c.mandate);
  const m = c.mandate, g = mandateGrantor(c);
  const side = sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์';
  const open = !!(c.docs.mandate || m.holder.first || m.holder.last);
  const acts = MANDATE_ACTS.map(([k]) => `<label class="chk"><input type="checkbox" data-onchange="toggleMandateAct" data-k="${k}" ${m.acts.includes(k) ? 'checked' : ''}><span>${esc(MANDATE_ACT_LABELS[k])}</span></label>`).join('');
  return disclose('mandate', `<span class="sum-main"><span class="sum-title">ใบมอบฉันทะ (ไปยื่น/รับเอกสารแทน)</span><span class="sum-meta">ผู้มอบฉันทะ = ${esc(g.name || (g.kind === 'counsel' ? 'ทนายความ' : side + 'คนแรก'))}</span></span>`, `
    <div class="toolbar tight">${check('ออกใบมอบฉันทะในชุดเอกสาร', 'docs.mandate', { rerender: true, sw: true })}</div>
    ${group('ผู้มอบฉันทะ', `<div class="f s12">${seg('mandate.grantor', [['', `อัตโนมัติ (${c.counsel?.enabled ? 'ทนายความ' : side})`], ['counsel', 'ทนายความ'], ['party', side]], { rerender: true, label: 'ผู้มอบฉันทะ' })}
      <small class="hint">ข้าพเจ้า ${esc(g.name || '…')} ${esc(g.status)}${g.license ? ` ใบอนุญาตเลขที่ ${esc(g.license)}` : ''}</small>${roleTakesNo(roleWord(c, sideOf(c))) ? `<div class="role-no-row mandate-no"><span>ลำดับ (โจทก์ที่ / จำเลยที่)</span>${roleNoField('mandate.grantorNo', m.grantorNo, roleWord(c, sideOf(c)), roleWord(c, sideOf(c)))}</div>` : ''}</div>`)}
    ${group('ผู้รับมอบฉันทะ (ผู้ถือใบนี้ไปศาล)', `
      ${mandatePicker()}
      ${field('คำนำหน้า', 'mandate.holder.prefix', { cls: 's3', list: 'dl-prefix' })}
      ${field('ชื่อ', 'mandate.holder.first', { cls: 's4' })}
      ${field('นามสกุล', 'mandate.holder.last', { cls: 's5' })}
      ${idField('เลขประจำตัวประชาชน', 'mandate.holder.idCard', { cls: 's6' })}
      ${field('โทรศัพท์', 'mandate.holder.phone', { cls: 's4' })}
      ${field('โทรสาร', 'mandate.holder.fax', { cls: 's4' })}
      ${field('ไปรษณีย์อิเล็กทรอนิกส์', 'mandate.holder.email', { cls: 's4' })}`)}
    <section class="grp">${addressFields('mandate.holder.address', { title: 'ที่อยู่ผู้รับมอบฉันทะ', building: false })}</section>
    ${group('มอบให้ทำแทน', `<div class="f s12 chk-col">${acts}</div>
      ${field('เอกสารที่ไปยื่น', 'mandate.docText', { cls: 's12', ph: 'เช่น คำร้องขอเลื่อนคดี ฉบับลงวันที่ 14 ธันวาคม 2569', hint: 'ว่างไว้ = “คำร้อง คำแถลง และเอกสารต่าง ๆ”' })}
      ${field('ทำแทนอย่างอื่นเพิ่มเติม (ถ้ามี)', 'mandate.extra', { cls: 's12', ph: 'เช่น และรับคืนต้นฉบับเอกสาร' })}`)}
    ${group('วันที่', dateFields('mandate.date', 'วันที่ใบมอบฉันทะ (ไม่บังคับ)', { cls: 's12', hint: 'ว่างไว้ = เว้นวันที่เป็นจุดให้เขียนเอง' }))}`,
  { cls: 'item', open });
}
function mandatePicker() {
  const inCase = caseRoster(S.c).map((e) => `<option value="case:${esc(e.key)}">${esc(e.label)} · ${esc(e.name)}</option>`).join('');
  const book = S.people.filter((x) => x.kind === 'party' || x.kind === 'counsel' || x.kind === FILER_PERSON_KIND).map((x) => `<option value="book:${esc(x.id)}">${esc(x.label)}${x.kind === 'counsel' ? ' (ทนายความ)' : ''}</option>`).join('');
  if (!inCase && !book) return '';
  return `<label class="f s12"><span>เลือกจากบุคคลในคดี / สมุดรายชื่อ</span><select data-onchange="pickMandate" aria-label="เลือกผู้รับมอบฉันทะ"><option value="">เลือกแล้วระบบเติมข้อมูลให้…</option>
    ${inCase ? `<optgroup label="บุคคลในคดีนี้">${inCase}</optgroup>` : ''}${book ? `<optgroup label="สมุดรายชื่อ">${book}</optgroup>` : ''}</select></label>`;
}
actions.pickMandate = (el) => {
  const [kind, id] = String(el.value).split(':');
  const src = kind === 'case' ? rosterData(rosterPerson(S.c, id)) : S.people.find((x) => x.id === id)?.data;
  if (!src) return;
  const base = newParty('plaintiff');
  S.c.mandate = normMandate(S.c.mandate);
  S.c.mandate.holder = { ...S.c.mandate.holder, prefix: src.prefix || '', first: src.first || '', last: src.last || '', idCard: src.idCard || '', phone: src.phone || '', fax: src.fax || '', email: src.email || '', address: { ...base.address, ...structuredClone(src.address || {}) } };
  rerender(); hooks.changed();
};
actions.toggleMandateAct = (el) => {
  S.c.mandate = normMandate(S.c.mandate);
  const set = new Set(S.c.mandate.acts);
  if (el.checked) set.add(el.dataset.k); else set.delete(el.dataset.k);
  S.c.mandate.acts = MANDATE_ACTS.map(([k]) => k).filter((k) => set.has(k));
  rerender(); hooks.changed();
};
// ผู้รับมอบอำนาจ: เลือกจากโจทก์/จำเลยในคดี หรือสมุดรายชื่อ (บุคคล · ทนายความ) แทนการพิมพ์ใหม่
function proxyPicker() {
  const inCase = caseRoster(S.c).map((e) => `<option value="case:${esc(e.key)}">${esc(e.label)} · ${esc(e.name)}</option>`).join('');
  const book = S.people.filter((x) => x.kind === 'party' || x.kind === 'counsel').map((x) => `<option value="book:${esc(x.id)}">${esc(x.label)}${x.kind === 'counsel' ? ' (ทนายความ)' : ''}</option>`).join('');
  if (!inCase && !book) return '';
  return `<label class="f s12"><span>เลือกจากบุคคลในคดี / สมุดรายชื่อ</span><select data-onchange="pickProxy" aria-label="เลือกผู้รับมอบอำนาจ"><option value="">เลือกแล้วระบบเติมข้อมูลให้…</option>
    ${inCase ? `<optgroup label="บุคคลในคดีนี้">${inCase}</optgroup>` : ''}${book ? `<optgroup label="สมุดรายชื่อ">${book}</optgroup>` : ''}</select></label>`;
}
actions.pickProxy = (el) => {
  const [kind, id] = String(el.value).split(':');
  const src = kind === 'case' ? rosterData(rosterPerson(S.c, id)) : S.people.find((x) => x.id === id)?.data;
  if (!src) return;
  const base = newParty('plaintiff');
  S.c.proxy = S.c.proxy || {};
  S.c.proxy.holder = { prefix: src.prefix || '', first: src.first || '', last: src.last || '', idCard: src.idCard || '', phone: src.phone || '', address: { ...base.address, ...structuredClone(src.address || {}) } };
  rerender(); hooks.changed();
};
actions.saveCounsel = () => saveCounselNow();
actions.useCounsel = (el) => {
  const rec = S.people.find((x) => x.id === el.value);
  if (!rec) return;
  const base = newCase(S.c.type).counsel, d = structuredClone(rec.data || {});
  // วันที่ใบแต่งทนายเป็นของคดี ไม่เอาของคดีอื่นที่ติดมากับรายการเก่า
  S.c.counsel = { ...base, ...d, enabled: true, date: S.c.counsel?.date || base.date, address: { ...base.address, ...d.address }, home: { ...base.home, ...d.home } };
  rerender(); hooks.changed();
};

// ===================== 4) ข้อหา / มูลคดี =====================
function itemList() {
  const kind = kindOf(), q = S.ui.q.trim().toLowerCase();
  return S.data.items.filter((it) => it.kind === kind && (!S.ui.law || it.lawId === S.ui.law) &&
    (!q || `${it.section} ${it.name} ${it.category || ''} ${it.text || ''}`.toLowerCase().includes(q)));
}

function itemOptions() {
  const groups = new Map();
  for (const it of itemList()) {
    const law = S.idx.laws.get(it.lawId);
    const g = `${law?.short || ''} · ${it.category || 'อื่น ๆ'}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(it);
  }
  // เรียงเลขมาตรา: "193/30" อยู่หลัง 193 ก่อน 194 (ไม่ใช่ 19330), "1096 ทวิ" หลัง 1096
  const num = (s) => { const m = /^(\d+)(?:\/(\d+))?/.exec(String(s).trim()); return m ? Number(m[1]) + (Number(m[2] || 0) + (/ทวิ|ตรี|จัตวา/.test(s) ? 0.5 : 0)) / 1000 : 0; };
  return [...groups].map(([g, list]) => `<optgroup label="${esc(g)}">${list.sort((a, b) => num(a.section) - num(b.section))
    .map((it) => { const taken = S.c.charges.some((x) => x.itemId === it.id); return `<option value="${esc(it.id)}" ${taken ? 'disabled' : ''}>${taken ? '(เลือกแล้ว) ' : ''}${esc((S.idx.laws.get(it.lawId)?.short || '') + ' ม.' + it.section + ' — ' + it.name)}</option>`; }).join('')}</optgroup>`).join('');
}

function precBlock(id) {
  const l = (S.data.precedents || []).filter((p) => p.itemId === id);
  if (!l.length) return '';
  return disclose(`prec:${id}`, `ฎีกาที่เกี่ยวข้อง (${l.length})`, l.map((p) => `<div class="prec-i"><b>${esc(p.caseNo)}</b> ${p.verified === false ? badge('ยังไม่ยืนยัน', 'err') : badge('ตรวจแล้ว', 'ok')}<div>${esc(p.topic || '')}</div><div class="hint">${esc(p.holding || '')}</div>${/^https?:/.test(p.source || '') ? `<a href="${esc(p.source)}" target="_blank" rel="noopener">แหล่งอ้างอิง</a>` : ''}</div>`).join(''), { cls: 'prec' });
}

function chargeCard(ch, i) {
  const it = chargeItem(S.idx, ch);
  if (!it) {
    return disclose(`c:custom:${i}`, `<span class="sum-main"><span class="ctag">กรอกเอง</span><span class="sum-name">${esc(ch.customName || 'ข้อหาอื่น')}</span></span>
      <span class="sum-act"><button class="btn sm danger" data-act="delCharge" data-i="${i}">${icon('trash', { size: 15 })}ลบ</button></span>`,
    `<dl class="charge-dl"><dt>บทมาตรา</dt><dd>${esc(ch.customSection || '-')}</dd></dl><p class="hint flush">ข้อหาที่กรอกเอง ระบบไม่มีตัวบท/ระวางโทษให้ — ตรวจความถูกต้องก่อนยื่น</p>`, { cls: 'item' });
  }
  const law = S.idx.laws.get(it.lawId);
  const civil = it.kind === 'civil';
  const rows = [];
  const add = (k, v) => v && rows.push(`<dt>${k}</dt><dd>${esc(Array.isArray(v) ? v.join(' • ') : v)}</dd>`);
  add('ตัวบท', it.text);
  if (!civil) { add('ระวางโทษ', it.penalty); add('องค์ประกอบ', it.elements); } else { add('ประเภทคำขอ', it.claimType); add('ดอกเบี้ย', it.interest); add('ก่อนฟ้องต้อง', it.prerequisites); add('หลักฐานที่ต้องมี', it.evidenceChecklist); add('ค่าขึ้นศาล', it.courtFeeNote); }
  add('อายุความ', it.limitation);
  const rel = (it.relatedSections || []).map((r) => {
    const ref = typeof r === 'string' ? r : r.ref, why = typeof r === 'string' ? '' : r.why;
    return `<label class="chk"><input type="checkbox" data-onchange="toggleRelated" data-i="${i}" data-ref="${esc(ref)}" ${(ch.related || []).includes(ref) ? 'checked' : ''}><span>${esc(ref)} ${why ? `<span class="hint">— ${esc(why)}</span>` : ''}</span></label>`;
  }).join('');
  const name = `${law?.short || ''} มาตรา ${it.section} ${it.name}`.trim();
  const sum = `<span class="sum-main wrap"><span class="ctag">${esc(law?.short || '')} ม.${esc(it.section)}</span><span class="sum-name">${esc(it.name)}</span>
      <span class="sum-badges">${it.privateOffence ? badge('ความผิดต่อส่วนตัว', 'warn') : ''}${it.compoundable ? badge('ยอมความได้', 'warn') : ''}${it.verified === false ? badge('ยังไม่ตรวจแหล่งอ้างอิง', 'err') : badge('ตรวจแหล่งอ้างอิงแล้ว', 'ok')}</span></span>
    <span class="sum-act"><button class="btn sm danger" data-act="delCharge" data-i="${i}" aria-label="ลบข้อหา ${esc(name)}">${icon('trash', { size: 15 })}ลบ</button></span>`;
  const body = `
    <dl class="charge-dl">${rows.join('')}</dl>
    ${it.privateOffence && !/3 เดือน|สามเดือน/.test(it.caution || '') ? `<div class="caution legal">${icon('alert', { size: 18 })}<div>ความผิดต่อส่วนตัว — ต้องร้องทุกข์หรือฟ้องภายใน 3 เดือนนับแต่รู้เรื่องและรู้ตัวผู้กระทำผิด (ป.อ. มาตรา 96)</div></div>` : ''}
    ${it.caution ? `<div class="caution">${icon('alert', { size: 18 })}<div>${esc(it.caution)}</div></div>` : ''}
    ${rel ? `<div class="d-sub">มาตราที่มักอ้างประกอบ (ติ๊กเพื่อใส่ในบทมาตรา)</div><div class="rel">${rel}</div>` : ''}
    ${precBlock(it.id)}
    ${it.source ? `<div class="hint src-line">แหล่งอ้างอิง: ${/^https?:/.test(it.source) ? `<a href="${esc(it.source)}" target="_blank" rel="noopener">${esc(it.source)}</a>` : esc(it.source)}</div>` : ''}
    <div class="item-toolbar foot"><button class="btn sm outline" data-act="refill" data-i="${i}" title="เติมข้อเท็จจริง/คำขอของข้อหานี้อีกครั้ง">${icon('refresh', { size: 15 })}เติมข้อความจากข้อหานี้ใหม่</button></div>`;
  return disclose(`c:${ch.itemId}`, sum, body, { cls: 'item' });
}

function tabCharges() {
  const kind = kindOf();
  const lawsHere = S.data.laws.filter((l) => S.data.items.some((it) => it.lawId === l.id && it.kind === kind));
  const list = itemList();
  return `
  ${pageHead(kind === 'civil' ? 'มูลคดีแพ่ง' : 'ข้อหา / ฐานความผิด', 'เลือกกฎหมายและมาตรา ระบบดึงตัวบท โทษ และร่างข้อเท็จจริง/คำขอมาให้แก้ต่อ เพิ่มได้หลายข้อหา')}
  <div class="panel"><h3>เลือกข้อหา</h3><div class="grid">
    <label class="f s12"><span>กฎหมาย</span><select data-onchange="setLaw"><option value="">ทุกฉบับ</option>${lawsHere.map((l) => `<option value="${esc(l.id)}" ${S.ui.law === l.id ? 'selected' : ''}>${esc(l.short ? l.short + ' — ' : '')}${esc(l.name)}</option>`).join('')}</select></label>
    <label class="f s12"><span>ค้นหา (มาตรา / ชื่อข้อหา)</span><input type="search" id="charge-q" value="${esc(S.ui.q)}" data-oninput="setQ" placeholder="เช่น ฉ้อโกง, 341, หมิ่นประมาท"></label>
    <label class="f s12"><span>ข้อหา <span class="hint">(พบ ${list.length} รายการ)</span></span><select id="charge-sel" size="1">${itemOptions() || '<option value="">— ไม่พบรายการ —</option>'}</select></label>
  </div>
  <div class="toolbar foot"><button class="btn primary" data-act="addCharge">${icon('plus', { size: 16 })}เพิ่มข้อหานี้</button>
    ${check('เติมร่างข้อเท็จจริงและคำขอท้ายฟ้องให้อัตโนมัติ', 'options.autoFill', { sw: true })}</div>
  </div>
  <div class="panel"><h3>เพิ่มข้อหาเอง (ไม่มีในรายการ)</h3>
    <p class="hint panel-note">ข้อหาหรือบทมาตราที่ค้นไม่พบด้านบน พิมพ์ชื่อข้อหาและบทมาตราเองได้ — จะไปแสดงในช่อง “ข้อหาหรือฐานความผิด” และคำขอท้ายฟ้องเหมือนข้อหาที่เลือกจากรายการ</p>
    <div class="grid">
      <label class="f s6"><span>ชื่อข้อหา</span><input type="text" id="cust-name" placeholder="เช่น ฉ้อโกงประชาชน"></label>
      <label class="f s6"><span>บทมาตรา (ข้อความเต็ม)</span><input type="text" id="cust-sec" placeholder="เช่น พ.ร.บ.… พ.ศ.… มาตรา …"></label>
    </div>
    <div class="toolbar foot"><button class="btn primary" data-act="addCustomCharge">${icon('plus', { size: 16 })}เพิ่มข้อหาเอง</button></div></div>
  <h3 class="sec-h">ข้อหาที่เลือก <span class="cnt">(${S.c.charges.length})</span></h3>
  ${S.c.charges.length ? S.c.charges.map(chargeCard).join('') : emptyBox('ยังไม่ได้เลือกข้อหา — เลือกจากรายการด้านบนแล้วกด “เพิ่มข้อหานี้”', 'gavel')}
  <div class="panel spaced"><h3>ข้อความในคำฟ้อง</h3>
    ${field('ข้อหาหรือฐานความผิดที่จะแสดงในคำฟ้อง (เว้นว่าง = ใช้ชื่อข้อหาที่เลือก)', 'chargeText', { cls: 's12', type: 'textarea', rows: 3, ph: chargeNamesText(S.c, S.idx) || 'เช่น แจ้งข้อความอันเป็นเท็จแก่เจ้าพนักงาน เพื่อจะแกล้งให้ผู้อื่นต้องรับโทษ', hint: 'ตัวอย่างศาลมักเขียนข้อความเต็มของฐานความผิด ไม่ใช่ชื่อย่อ' })}
    ${S.c.charges.length ? `<p class="hint">บทมาตราที่จะปรากฏในคำขอท้ายฟ้อง: <b>${esc(chargeSectionsText(S.c, S.idx))}</b></p>` : ''}
  </div>`;
}

export function fillFromItem(it) {
  const c = S.c;
  if (!c.facts.some((f) => f.src === it.id)) for (const t of it.factTemplate || []) c.facts.push({ id: uid(), text: t, src: it.id });
  // คดีอาญา: คำขอท้ายฟ้องมีถ้อยคำ “ขอให้ลงโทษจำเลยตาม…มาตรา…” ให้อัตโนมัติอยู่แล้ว จึงไม่เติมซ้ำเป็นรายการ — คดีแพ่งยังเติมคำขอตามมูลหนี้
  if (c.type === 'civil' && !c.prayers.some((f) => f.src === it.id)) for (const t of it.prayerTemplate || []) c.prayers.push({ id: uid(), text: t, src: it.id });
  ensureBasePrayer(c);
}
actions.addCharge = () => {
  const id = document.getElementById('charge-sel')?.value;
  const it = S.idx.items.get(id);
  if (!it) return hooks.toast('กรุณาเลือกข้อหาก่อน');
  if (S.c.charges.some((x) => x.itemId === id)) {
    const law = S.idx.laws.get(it.lawId);
    return notify({ type: 'warn', id: 'dup-charge', title: 'เพิ่มข้อหานี้ซ้ำไม่ได้', message: `${law?.short || ''} มาตรา ${it.section} ${it.name} ถูกเลือกไว้ในคดีนี้แล้ว` });
  }
  S.c.charges.push({ itemId: id, related: [] });
  if (S.c.options.autoFill !== false) fillFromItem(it);
  rerender(); hooks.changed();
};
actions.addCustomCharge = () => {
  const name = document.getElementById('cust-name').value.trim(), sec = document.getElementById('cust-sec').value.trim();
  if (!name && !sec) return;
  if (S.c.charges.some((x) => !x.itemId && (x.customName || '') === name && (x.customSection || '') === sec)) return notify({ type: 'warn', id: 'dup-charge', title: 'เพิ่มข้อหานี้ซ้ำไม่ได้', message: 'ข้อหา/บทมาตราที่กรอกเองนี้มีอยู่ในคดีแล้ว' });
  S.c.charges.push({ customName: name, customSection: sec, related: [] }); rerender(); hooks.changed();
};
actions.delCharge = async (el) => {
  const ch = S.c.charges[+el.dataset.i];
  S.c.charges.splice(+el.dataset.i, 1);
  if (ch.itemId && (S.c.facts.some((f) => f.src === ch.itemId) || S.c.prayers.some((f) => f.src === ch.itemId)) &&
    await confirmBox('ลบข้อเท็จจริงและคำขอท้ายฟ้องที่สร้างจากข้อหานี้ออกด้วยหรือไม่?', { title: 'ลบข้อหา', okText: 'ลบออกด้วย', cancelText: 'เก็บไว้', danger: true })) {
    S.c.facts = S.c.facts.filter((f) => f.src !== ch.itemId);
    S.c.prayers = S.c.prayers.filter((f) => f.src !== ch.itemId);
  }
  rerender(); hooks.changed();
};
actions.refill = (el) => {
  const ch = S.c.charges[+el.dataset.i], it = chargeItem(S.idx, ch);
  if (it) { S.c.facts = S.c.facts.filter((f) => f.src !== it.id); S.c.prayers = S.c.prayers.filter((f) => f.src !== it.id); fillFromItem(it); hooks.toast('เติมข้อความจากข้อหานี้ใหม่แล้ว'); rerender(); hooks.changed(); }
};
actions.toggleRelated = (el) => {
  const ch = S.c.charges[+el.dataset.i];
  ch.related = ch.related || [];
  const ref = el.dataset.ref;
  ch.related = el.checked ? [...new Set([...ch.related, ref])] : ch.related.filter((x) => x !== ref);
  rerender(); hooks.changed();
};
actions.setLaw = (el) => { S.ui.law = el.value; rerender(); };
actions.setQ = (el) => {
  S.ui.q = el.value;
  const sel = document.getElementById('charge-sel');
  if (sel) sel.innerHTML = itemOptions() || '<option value="">— ไม่พบรายการ —</option>';
};

// ===================== ช่องตัวแปร + snippet =====================
// onlyMissing = หน้าอื่นที่ไม่ใช่คำฟ้อง: แสดงเฉพาะตอนที่ยังมีช่องค้าง (กรอกครบแล้ว = ไปดู/แก้ที่หน้าคำฟ้องหน้าเดียว)
function varsPanel(onlyMissing = false) {
  // ฝั่งจำเลยไม่มีคำฟ้อง → ไม่นับช่อง {{…}} ของย่อหน้าท้ายคำฟ้องของโจทก์ (เช่น สถานที่เกิดเหตุ) เป็น “ค้าง”
  const vars = collectVars(sideOf(S.c) === 'defendant' ? { ...S.c, closing: { ...S.c.closing, auto: false } } : S.c);
  if (!vars.length) return '';
  const missing = vars.filter((v) => !(S.c.vars[v] || '').trim()).length;
  if (onlyMissing && !missing && sideOf(S.c) !== 'defendant') return ''; // ฝั่งจำเลยไม่มีหน้าคำฟ้อง จึงยังแสดงไว้แก้ค่าได้
  // ยังมีช่องค้าง = เปิดให้กรอก · ครบแล้ว = พับเก็บเหลือแถวเดียว (กดดู/แก้ค่าได้) ไม่ให้กินที่หน้าจอ
  const summary = `<span class="sum-main"><span class="sum-title">ช่องข้อมูลที่ต้องกรอก</span>${missing ? badge(`ค้าง ${missing}`, 'warn') : badge('ครบแล้ว', 'ok')}</span>`;
  const body = `<p class="hint">ข้อความ <code>{{…}}</code> ในร่างจะถูกแทนด้วยค่าที่กรอกที่นี่ ช่องที่ยังว่างจะเป็นแถบเหลืองในตัวอย่าง</p>
    <div class="grid">${vars.map((v) => `<label class="f s6"><span>${esc(v)}</span><input type="text" data-var="${esc(v)}" value="${esc(S.c.vars[v] || '')}"></label>`).join('')}</div>`;
  return disclose('vars', summary, body, { cls: 'item vars', open: false, force: missing ? true : undefined });
}

function snippetPicker(types, act, label = 'แทรกข้อความสำเร็จรูป') {
  const list = (S.data.procedure.snippets || []).filter((s) => types.includes(s.docType));
  if (!list.length) return '';
  return `<div class="row snip-row"><select id="snip-${act}" class="sel-grow" aria-label="${esc(label)}"><option value="">${label}…</option>${list.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('')}</select>
    <button class="btn outline" data-act="${act}">แทรก</button></div>`;
}
const snippetById = (id) => (S.data.procedure.snippets || []).find((s) => s.id === id);

// ===================== 5) ข้อเท็จจริง =====================
const listOf = (key) => key.split('.').reduce((o, k) => o[k], S.c);

function itemEditor(listKey, label, emptyMsg = 'ยังไม่มีรายการ — เลือกข้อหาเพื่อเติมร่างอัตโนมัติ หรือกด “เพิ่ม”') {
  const list = listOf(listKey);
  if (!list.length) return emptyBox(emptyMsg, 'list');
  return list.map((f, i) => `<div class="fact">
    <div class="no">${label} ${i + 1}</div>
    <textarea rows="3" data-bind="${listKey}.${i}.text" aria-label="${label} ${i + 1}">${esc(f.text)}</textarea>
    <div class="ctl"><button class="btn sm icon" data-act="moveItem" data-list="${listKey}" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="เลื่อนขึ้น" title="เลื่อนขึ้น">${icon('arrowUp', { size: 16 })}</button>
      <button class="btn sm icon" data-act="moveItem" data-list="${listKey}" data-i="${i}" data-d="1" ${i === list.length - 1 ? 'disabled' : ''} aria-label="เลื่อนลง" title="เลื่อนลง">${icon('arrowDown', { size: 16 })}</button>
      <button class="btn sm icon danger" data-act="delItem" data-list="${listKey}" data-i="${i}" aria-label="ลบ ${label} ${i + 1}" title="ลบ">${icon('trash', { size: 16 })}</button></div></div>`).join('');
}
actions.moveItem = (el) => {
  const l = listOf(el.dataset.list), i = +el.dataset.i, j = i + +el.dataset.d;
  if (j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]]; rerender(); hooks.changed();
};
actions.delItem = (el) => { listOf(el.dataset.list).splice(+el.dataset.i, 1); rerender(); hooks.changed(); };
actions.addItem = (el) => { listOf(el.dataset.list).push({ id: uid(), text: '' }); rerender(); hooks.changed(); };
actions.addJurisFact = () => {
  const crim = S.c.type === 'criminal';
  const text = crim
    ? 'เหตุเกิดที่ {{สถานที่เกิดเหตุ}} อยู่ในเขตอำนาจของศาลนี้ โจทก์{{ข้อความเรื่องการร้องทุกข์}} จึงนำคดีมาฟ้องต่อศาลโดยตรง'
    : 'มูลคดีเกิดที่ {{สถานที่เกิดเหตุ}} และ{{จำเลย}}มีภูมิลำเนาอยู่ในเขตอำนาจของศาลนี้ ศาลนี้จึงมีอำนาจพิจารณาพิพากษาคดี';
  S.c.facts.push({ id: uid(), text, src: 'juris' });
  if (crim && !S.c.vars['ข้อความเรื่องการร้องทุกข์']) S.c.vars['ข้อความเรื่องการร้องทุกข์'] = 'มิได้ร้องทุกข์ต่อพนักงานสอบสวนในความผิดคดีนี้';
  rerender(); hooks.changed();
};
actions.addPrayer = () => { S.c.prayers.push({ id: uid(), text: '' }); ensureBasePrayer(S.c); rerender(); hooks.changed(); };
actions.snipFact = () => { const s = snippetById(document.getElementById('snip-snipFact').value); if (s) { S.c.facts.push({ id: uid(), text: s.text, src: 'snip' }); rerender(); hooks.changed(); } };
actions.snipPrayer = () => { const s = snippetById(document.getElementById('snip-snipPrayer').value); if (s) { S.c.prayers.push({ id: uid(), text: s.text, src: 'snip' }); ensureBasePrayer(S.c); rerender(); hooks.changed(); } };

/** ข้อท้ายคำฟ้อง — ระบบต่อท้ายข้อเท็จจริงให้อัตโนมัติ (สถานที่เกิดเหตุใช้ช่องเดียวกับข้อความด้านบน) แสดงตัวอย่างสด ปิดได้ */
function tailPanel() {
  const crim = S.c.type === 'criminal';
  S.c.closing ||= { mode: 'self', auto: true };
  if (S.c.closing.auto === undefined) S.c.closing.auto = true; // ค่าเริ่มต้น = ใส่ให้อัตโนมัติ (ให้สวิตช์ตรงกับสถานะจริง)
  const on = S.c.closing.auto !== false;
  const n = S.c.facts.filter((f) => (f.text || '').trim()).length;
  const items = tailFacts(S.c);
  return `<div class="panel tail"><h3>ข้อท้ายคำฟ้อง <span class="pill ${on ? 'ok' : ''}">${on ? 'ใส่ให้อัตโนมัติ' : 'ปิดอยู่'}</span></h3>
    <p class="hint panel-note">ต่อท้ายข้อเท็จจริงด้านบนให้เองในคำฟ้อง ไม่ต้องกดอะไร — สถานที่เกิดเหตุใช้ช่อง “สถานที่เกิดเหตุ” ที่กรอกไว้ด้านบน</p>
    ${check('ใส่ข้อท้ายคำฟ้องให้อัตโนมัติ', 'closing.auto', { rerender: true, sw: true })}
    ${on && crim ? `<div class="f tail-opt"><span class="lbl">การร้องทุกข์ต่อพนักงานสอบสวน</span>${seg('closing.mode', [['self', 'ไม่ได้ร้องทุกข์ — ประสงค์ดำเนินคดีด้วยตนเอง'], ['police', 'ร้องทุกข์ไว้แล้ว แต่ประสงค์ฟ้องเอง']], { label: 'การร้องทุกข์', rerender: true })}</div>` : ''}
    ${on ? `<ol class="tail-list" start="${n + 1}">${items.map((t) => `<li>${resolveRuns(t, S.c, S.idx).map((r) => (r.kind === 'ph' ? `<mark>${esc(r.text)}</mark>` : esc(r.text))).join('')}</li>`).join('')}</ol>` : ''}</div>`;
}

// ===================== AI ร่างคำฟ้อง (Typhoon) — คดีอาญาและคดีแพ่ง =====================
// คดีแพ่ง: เรื่องเล่า + มูลคดีที่เลือก (ไม่บังคับ) → ข้อเท็จจริงในคำฟ้อง + คำขอท้ายคำฟ้อง (ป.วิ.พ. ม.172) ; ส่วนล่างนี้ = คดีอาญา
// ส่งเรื่องเล่า + มาตราที่เลือก (องค์ประกอบความผิด + แนวบรรยาย) + วันเวลาเกิดเหตุ → ได้ข้อเท็จจริงในคำฟ้องที่ครบองค์ประกอบ
// กลางวัน/กลางคืนคำนวณจากพระอาทิตย์ขึ้น-ตกของวันเกิดเหตุ (ป.อ. ม.1(11)) · กรรมเดียว (ม.90) / หลายกรรม (ม.91)
function aiComplaintState() {
  const c = S.c;
  if (!S.ui.aiComplaint || S.ui.aiComplaint.caseId !== c.id) {
    S.ui.aiComplaint = { caseId: c.id, story: '', acts: 'auto', mode: c.incidentDate ? 'exact' : 'unknown', date: c.incidentDate || '', time: '', month: '', year: '', from: '', to: '', place: c.vars?.['สถานที่เกิดเหตุ'] || '', busy: false, result: null, err: '' };
  }
  return S.ui.aiComplaint;
}
function aiChargePayload() {
  return (S.c.charges || []).map((ch) => {
    const it = S.idx?.items?.get(ch.itemId);
    if (!it) return ch.customName || ch.customSection ? { law: '', section: ch.customSection || '', name: ch.customName || '', elements: [], template: [] } : null;
    return chargeOfItem(it);
  }).filter(Boolean);
}
/** ข้อมูลมาตราจากฐานข้อมูลกฎหมายของระบบที่ส่งให้ AI: ตัวบท องค์ประกอบ โทษ อายุความ ข้อควรระวัง แนวบรรยาย */
function chargeOfItem(it) {
  const law = S.idx.laws.get(it.lawId);
  return { itemId: it.id, law: law?.name || law?.short || '', section: it.section, name: it.name, text: it.text || '', elements: it.elements || [], template: it.factTemplate || [], penalty: it.penalty || '',
    limitation: it.limitation || '', caution: it.caution || '', privateOffence: !!it.privateOffence, verified: !!it.verified, related: (it.relatedSections || []).map((r) => [r.ref, r.why].filter(Boolean).join(' — ')) };
}
/** ยังไม่เลือกข้อหา: ค้นมาตราอาญาในฐานข้อมูลที่ใกล้กับข้อเท็จจริงที่เล่า (นับคำ/พยางค์ไทยที่ตรงกับชื่อฐาน องค์ประกอบ และตัวบท) — ส่งให้ AI เลือกเฉพาะที่เข้าองค์ประกอบ */
function aiCandidates(story, n = 10) {
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  const words = (s) => new Set((seg ? [...seg.segment(String(s || ''))].filter((x) => x.isWordLike).map((x) => x.segment) : String(s || '').split(/\s+/)).filter((w) => w.length > 1));
  const STOP = new Set(['และ', 'ที่', 'ของ', 'ให้', 'ได้', 'ไป', 'มา', 'เป็น', 'ใน', 'กับ', 'แล้ว', 'โดย', 'จาก', 'ว่า', 'ไม่', 'มี', 'การ', 'ความ', 'ผู้', 'จำเลย', 'โจทก์', 'ซึ่ง', 'หรือ', 'นั้น', 'ดังกล่าว', 'ผู้ใด']);
  const q = [...words(story)].filter((w) => !STOP.has(w));
  if (!q.length) return [];
  const df = new Map(), docs = [];
  for (const it of S.idx.items.values()) {
    if (it.kind && it.kind !== 'criminal') continue;
    const name = words(it.name), body = words([it.category, ...(it.elements || []), it.text, ...(it.factTemplate || [])].join(' '));
    docs.push({ it, name, body });
    for (const w of new Set([...name, ...body])) df.set(w, (df.get(w) || 0) + 1);
  }
  const N = docs.length || 1, idf = (w) => Math.log(1 + N / (1 + (df.get(w) || 0)));
  return docs.map((d) => ({ it: d.it, s: q.reduce((a, w) => a + (d.name.has(w) ? 3 * idf(w) : d.body.has(w) ? idf(w) : 0), 0) * (d.it.factTemplate?.length ? 1.15 : 1) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map((x) => chargeOfItem(x.it));
}
const aiList = (list) => `<ol class="ai-facts">${list.map((t) => `<li>${esc(t).replace(/\{\{([^}]+)\}\}/g, '<mark>[$1]</mark>')}</li>`).join('')}</ol>`;
function aiComplaintPanel() {
  const civil = S.c.type === 'civil';
  const st = aiComplaintState();
  const dis = st.busy ? 'disabled' : '';
  const when = { mode: st.mode, date: st.date, time: st.time, month: st.month, year: st.year, from: st.from, to: st.to };
  const w = whenPhrase(when);
  const inp = (k, label, o = {}) => `<label class="f ${o.cls || 's4'}"><span>${label}</span><input type="${o.type || 'text'}" data-aic="${k}" value="${esc(st[k] || '')}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${dis}></label>`;
  const dateFields = st.mode === 'exact' ? `${inp('date', 'วันที่เกิดเหตุ', { type: 'date' })}${inp('time', 'เวลา (ถ้าทราบ)', { type: 'time' })}`
    : st.mode === 'month' ? `${inp('month', 'เดือน (1–12)', { ph: 'เช่น 3' })}${inp('year', 'ปี พ.ศ.', { ph: 'เช่น 2569' })}`
      : st.mode === 'range' ? `${inp('from', 'ตั้งแต่วันที่', { type: 'date' })}${inp('to', 'ถึงวันที่', { type: 'date' })}` : '';
  const chs = aiChargePayload();
  const r = st.result;
  const issueList = r ? `<ul class="rows ai-check">${r.issues.map((x) => `<li><span class="st-ico ${x.ok ? 'ok' : 'todo'}" aria-hidden="true">${icon(x.ok ? 'check' : 'alertCircle', { size: 14 })}</span><span class="r-main">${esc(x.item)}<span class="r-note">${esc(x.detail)}</span></span></li>`).join('')}</ul>` : '';
  const bl = (title, list, cls = '') => (list?.length ? `<div class="dl-sub">${title}</div><ul class="ai-bul ${cls}">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  const have = new Set((S.c.charges || []).map((x) => x.itemId));
  const statutes = r?.statutes?.length ? `<div class="dl-sub">ตัวบท (จากฐานข้อมูลกฎหมายของระบบ)${r.proposed ? ' — ข้อหาที่ AI เสนอ' : ''}</div><ul class="ai-law">${r.statutes.map((x) => `<li><b>${esc(x.law)} มาตรา ${esc(x.section)}</b> ${esc(x.name)}${r.proposed ? ` ${badge(x.type === 'alt' ? 'ข้อหาทางเลือก' : 'ข้อหาหลัก', x.type === 'alt' ? 'warn' : 'ok')}` : ''}${x.verified ? '' : ` ${badge('ยังไม่ตรวจกับฉบับปัจจุบัน', 'warn')}`}
      ${x.why ? `<div class="hint">${esc(x.why)}</div>` : ''}${x.text ? `<div class="ai-law-t">${esc(x.text)}</div>` : ''}${x.penalty ? `<div class="hint">ระวางโทษ: ${esc(x.penalty)}</div>` : ''}
      ${r.proposed && x.itemId && !have.has(x.itemId) ? `<button type="button" class="btn sm outline" data-act="addAiCharge" data-id="${esc(x.itemId)}">${icon('plus', { size: 14 })}เพิ่มเป็นข้อหาของคดี</button>` : r.proposed && have.has(x.itemId) ? badge('อยู่ในข้อหาของคดีแล้ว', 'ok') : ''}</li>`).join('')}</ul>${bl('มาตราที่ AI อ้างแต่ไม่มีในฐานข้อมูล', r.unknownCharges, 'warn')}` : '';
  const elTable = r?.elements?.length ? `<div class="dl-sub">องค์ประกอบความผิด</div><div class="ai-el-wrap"><table class="ai-el"><thead><tr><th>องค์ประกอบ</th><th>ข้อเท็จจริงที่ตรง</th><th>ยังขาด/ต้องเติม</th></tr></thead><tbody>${r.elements.map((e) => `<tr class="${e.fact && !e.missing ? 'ok' : 'todo'}"><td>${e.section ? `<span class="hint">ม.${esc(e.section)}</span> ` : ''}${esc(e.element)}</td><td>${esc(e.fact || '—')}</td><td>${esc(e.missing || '')}</td></tr>`).join('')}</tbody></table></div>` : '';
  const result = r ? `<div class="ai-result">
      ${bl('ข้อควรตรวจก่อนยื่น', r.checks)}${bl('คำเตือน', r.warnings, 'warn')}
      ${statutes}${elTable}
      <h4>คำบรรยายฟ้อง${civil ? '' : ` (${r.acts === 'multiple' ? 'หลายกรรมต่างกัน — ป.อ. ม.91' : 'กรรมเดียว'})`} ${badge(`${r.issues.filter((x) => x.ok).length}/${r.issues.length} ผ่าน`, r.issues.every((x) => x.ok) ? 'ok' : 'warn')}</h4>
      ${aiList(r.facts)}
      ${bl('เอกสารท้ายฟ้องที่ควรเตรียม', r.documents)}
      ${r.prayers?.length ? `<div class="dl-sub">คำขอท้ายคำฟ้อง</div>${aiList(r.prayers)}` : ''}
      <div class="dl-sub">ผลตรวจฉบับร่าง</div>${issueList}
      ${r.missing?.length ? `<div class="dl-sub">ข้อเท็จจริงที่ควรเติม</div><ul class="hint">${r.missing.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <div class="toolbar"><button type="button" class="btn primary" data-act="useAiComplaint">${icon('check', { size: 16 })}${civil ? 'ใช้ร่างนี้ในคำฟ้องและคำขอท้ายฟ้อง' : 'ใช้ข้อความนี้แทนข้อเท็จจริงจากแม่แบบ'}</button>
        <button type="button" class="btn outline" data-act="clearAiComplaint">ล้างฉบับร่าง</button></div></div>` : '';
  if (civil) return `<div class="panel ai-complaint"><h3>ให้ AI ร่างคำฟ้อง (Typhoon)</h3>
    <p class="hint panel-note">เล่าเรื่องตามจริง ระบบจะร่างข้อเท็จจริงในคำฟ้องและคำขอท้ายคำฟ้องให้${chs.length ? ` ตามมูลคดี ${chs.map((x) => esc(x.section ? `ม.${x.section}` : x.name)).join(' · ')}` : ' — เลือกมูลคดีด้านบนก่อนจะตรวจองค์ประกอบให้ด้วย'} · ข้อมูลที่ไม่ได้เล่าจะเว้นเป็น [ช่อง] ให้เติม</p>
    <div class="grid"><label class="f s12"><span>เล่าข้อเท็จจริง (ตกลงอะไรกัน เมื่อไร ผิดนัดอย่างไร ทวงถามหรือยัง เรียกเท่าไร)</span><textarea rows="7" data-aic="story" placeholder="เช่น วันที่ 5 มกราคม 2568 จำเลยกู้เงินโจทก์ 200,000 บาท ทำสัญญากู้ไว้ กำหนดคืนวันที่ 5 มกราคม 2569 ดอกเบี้ยร้อยละ 15 ต่อปี ครบกำหนดแล้วไม่คืน โจทก์ส่งหนังสือทวงถามแล้วก็ยังไม่ชำระ" ${dis}>${esc(st.story)}</textarea></label></div>
    <div class="toolbar"><button type="button" class="btn primary" data-act="draftAiComplaint" ${dis}>${st.busy ? 'กำลังร่าง… (อาจใช้เวลา 1–2 นาที)' : `${icon('send', { size: 16 })}ให้ AI ร่างคำฟ้อง`}</button></div>
    ${st.err ? `<div class="share-err" role="alert">${esc(st.err)}</div>` : ''}
    ${result}</div>`;
  return `<div class="panel ai-complaint"><h3>ให้ AI ร่างคำฟ้อง (Typhoon)</h3>
    <p class="hint panel-note">เล่าเหตุการณ์ตามจริง ระบบส่งตัวบท องค์ประกอบ โทษ และอายุความจากฐานข้อมูลกฎหมายของระบบ ${chs.length ? `ของ ${chs.map((x) => `ม.${esc(x.section)}`).join(' · ')}` : '— ยังไม่เลือกข้อหา: ระบบค้นมาตราที่ใกล้กับเรื่องที่เล่าให้ AI เสนอข้อหาหลัก/ข้อหาทางเลือก'} ไปให้ร่างแบบสำนวนอัยการ พร้อมข้อควรตรวจก่อนยื่น ตารางองค์ประกอบ และเอกสารที่ควรเตรียม — ข้อมูลที่ไม่ได้เล่าจะเว้นเป็น [ช่อง] ให้เติม · ร่างนี้ต้องให้ทนายความตรวจก่อนยื่น</p>
    <div class="grid">
      <label class="f s12"><span>เล่าข้อเท็จจริง (ใคร ทำอะไร เมื่อไร ที่ไหน อย่างไร เสียหายเท่าไร)</span><textarea rows="6" data-aic="story" placeholder="เช่น จำเลยโพสต์ขายโทรศัพท์ iPhone ในเฟซบุ๊กกลุ่ม … โจทก์โอนเงิน 25,000 บาท เข้าบัญชี … แล้วจำเลยไม่ส่งของ บล็อกการติดต่อ" ${dis}>${esc(st.story)}</textarea></label>
      <label class="f s6"><span>วันเวลาเกิดเหตุ</span><select data-aic="mode" data-aic-rerender="1" ${dis}>${[['exact', 'ทราบวันที่'], ['month', 'ไม่ทราบวันที่ — ทราบเดือน/ปี'], ['range', 'เกิดต่อเนื่องหลายวัน (ระหว่างวันที่…ถึง…)'], ['unknown', 'ไม่ทราบวันเวลา']].map(([v, t]) => `<option value="${v}" ${st.mode === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="f s6"><span>การกระทำ</span><select data-aic="acts" ${dis}>${[['auto', 'ให้ AI พิจารณาเอง'], ['single', 'กรรมเดียว (ผิดหลายบท ป.อ. ม.90)'], ['multiple', 'หลายกรรมต่างกัน (ป.อ. ม.91)']].map(([v, t]) => `<option value="${v}" ${st.acts === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${dateFields}
      ${inp('place', 'สถานที่เกิดเหตุ', { cls: 's12', ph: 'เช่น บ้านเลขที่ 119/1 ตำบลกุดป่อง อำเภอเมืองเลย จังหวัดเลย / ผ่านเฟซบุ๊ก' })}
    </div>
    <p class="hint ai-when">ขึ้นต้นคำบรรยาย: <b>${esc(w.lead)}</b> จำเลยได้บังอาจ…${w.dn.note ? `<br>${esc(w.dn.note)}` : ''}</p>
    <div class="toolbar"><button type="button" class="btn primary" data-act="draftAiComplaint" ${dis}>${st.busy ? 'กำลังร่าง… (อาจใช้เวลา 1–2 นาที)' : `${icon('send', { size: 16 })}ให้ AI ร่างคำบรรยายฟ้อง`}</button></div>
    ${st.err ? `<div class="share-err" role="alert">${esc(st.err)}</div>` : ''}
    ${result}</div>`;
}
document.addEventListener('input', (e) => {
  const k = e.target?.dataset?.aic;
  if (!k || !S.ui?.aiComplaint) return;
  S.ui.aiComplaint[k] = e.target.value;
  // วันเวลาเปลี่ยน → อัปเดตวลีขึ้นต้นและกลางวัน/กลางคืนทันที (ไม่วาดใหม่ทั้งหน้า เพื่อไม่ให้ช่องที่พิมพ์หลุดโฟกัส)
  if (['date', 'time', 'month', 'year', 'from', 'to'].includes(k)) {
    const w = whenPhrase(S.ui.aiComplaint), box = document.querySelector('.ai-complaint .ai-when');
    if (box) box.innerHTML = `ขึ้นต้นคำบรรยาย: <b>${esc(w.lead)}</b> จำเลยได้บังอาจ…${w.dn.note ? `<br>${esc(w.dn.note)}` : ''}`;
  }
});
document.addEventListener('change', (e) => { if (e.target?.dataset?.aicRerender) rerender(); });
actions.draftAiComplaint = async () => {
  const st = aiComplaintState();
  if (st.busy) return;
  const charges = aiChargePayload();
  const civil = S.c.type === 'civil';
  if (String(st.story || '').trim().length < 20) return hooks.toast('เล่าข้อเท็จจริงให้มากกว่านี้ — ใคร ทำอะไร เมื่อไร ที่ไหน อย่างไร');
  const candidates = !charges.length && !civil ? aiCandidates(st.story) : [];
  if (!charges.length && !civil && !candidates.length) return hooks.toast('ค้นมาตราที่เกี่ยวข้องไม่พบ — เลือกข้อหาก่อน หรือเล่าให้ละเอียดขึ้น');
  const token = await backend.accessToken?.();
  if (!token && backend.mode !== 'local') return hooks.toast('เข้าสู่ระบบก่อนจึงจะให้ Typhoon ร่างได้');
  st.busy = true; st.err = ''; st.result = null; rerender();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const when = { mode: st.mode, date: st.date, time: st.time, month: st.month, year: st.year, from: st.from, to: st.to, place: st.place };
    const res = await fetch('/api/draft-petition', { method: 'POST', headers, body: JSON.stringify({ action: 'draft-complaint', case: slimCase(S.c), story: st.story, charges, candidates, acts: st.acts, when }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { st.err = data.error || 'ร่างคำฟ้องไม่สำเร็จ'; hooks.toast(st.err); return; }
    st.result = data;
    hooks.toast(civil ? 'ร่างคำฟ้องแล้ว — อ่านและดูผลตรวจก่อนใช้' : 'ร่างคำบรรยายฟ้องแล้ว — ตรวจองค์ประกอบด้านล่างก่อนใช้');
  } catch {
    st.err = 'เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่'; hooks.toast(st.err);
  } finally { st.busy = false; rerender(); }
};
actions.useAiComplaint = () => {
  const st = aiComplaintState();
  if (!st.result?.facts?.length) return;
  // แทนข้อเท็จจริงที่มาจากแม่แบบของข้อหา/ร่าง AI ครั้งก่อน — ข้อที่พิมพ์เอง/เขตอำนาจ/ข้อความสำเร็จรูปคงไว้ต่อท้าย
  const fromCharge = new Set((S.c.charges || []).map((ch) => ch.itemId).filter(Boolean));
  const keep = S.c.facts.filter((f) => !(fromCharge.has(f.src) || f.src === 'ai'));
  S.c.facts = [...st.result.facts.map((text) => ({ id: uid(), text, src: 'ai' })), ...keep];
  if (S.c.type === 'civil') {
    if (st.result.prayers?.length) {
      // คำขอ: แทนของแม่แบบมูลคดีและร่าง AI ครั้งก่อน — ข้อที่พิมพ์เองคงไว้ ค่าฤชาธรรมเนียมเป็นข้อสุดท้ายเสมอ
      S.c.prayers = [...st.result.prayers.map((text) => ({ id: uid(), text, src: 'ai' })), ...S.c.prayers.filter((x) => !(fromCharge.has(x.src) || x.src === 'ai'))];
      ensureBasePrayer(S.c);
    }
    rerender(); hooks.changed();
    return hooks.toast('ใส่ข้อเท็จจริงและคำขอท้ายคำฟ้องแล้ว — ตรวจและแก้ถ้อยคำได้');
  }
  if (st.mode === 'exact' && st.date) S.c.incidentDate = st.date;
  if (st.place && !S.c.vars['สถานที่เกิดเหตุ']) S.c.vars['สถานที่เกิดเหตุ'] = st.place;
  rerender(); hooks.changed();
  hooks.toast('ใส่คำบรรยายฟ้องแล้ว — ตรวจและแก้ถ้อยคำได้ในรายการข้อเท็จจริงด้านล่าง');
};
/** เพิ่มข้อหาที่ AI เสนอ (มาตราจากฐานข้อมูล) เข้าคดี — ไม่เติมข้อเท็จจริงจากแม่แบบ เพราะใช้คำบรรยายจาก AI แทน */
actions.addAiCharge = (el) => {
  const it = S.idx.items.get(el.dataset.id);
  if (!it || S.c.charges.some((x) => x.itemId === it.id)) return;
  S.c.charges.push({ itemId: it.id, related: [] });
  rerender(); hooks.changed();
  hooks.toast(`เพิ่มข้อหา มาตรา ${it.section} ${it.name} แล้ว`);
};
actions.clearAiComplaint = () => { const st = aiComplaintState(); st.result = null; st.err = ''; rerender(); };

function tabFacts() {
  return `${pageHead('ข้อเท็จจริงในคำฟ้อง', 'แต่ละช่องคือ “ข้อ ๑, ๒ …” ของคำฟ้อง ร่างจากข้อหาที่เลือก ปรับถ้อยคำได้')}
  ${aiComplaintPanel()}
  ${varsPanel()}
  <div class="panel"><h3>รายการข้อเท็จจริง</h3>
    <p class="hint panel-note">ใช้ <code>{{โจทก์}}</code> <code>{{จำเลย}}</code> <code>{{ศาล}}</code> <code>{{มาตรา}}</code> แทนชื่อคู่ความ/ศาล/บทมาตราโดยอัตโนมัติ</p>
    ${itemEditor('facts', 'ข้อ')}
    <div class="toolbar foot"><button class="btn outline" data-act="addItem" data-list="facts">${icon('plus', { size: 16 })}เพิ่มข้อ (พิมพ์เอง)</button></div>
    ${snippetPicker(S.c.type === 'civil' ? ['complaint-civil'] : ['complaint-criminal'], 'snipFact')}</div>
  ${tailPanel()}`;
}

// ===================== 6) คำขอท้ายฟ้อง =====================
const amountText = () => (S.c.amount?.baht ? Number(S.c.amount.baht).toLocaleString('en-US') + (S.c.amount.satang && S.c.amount.satang !== '00' ? '.' + S.c.amount.satang : '') : '');
actions.addInterestPrayer = (el) => {
  const amt = amountText() || '{{จำนวนเงิน}}';
  const text = el.dataset.from === 'filing'
    ? `ให้จำเลยชำระเงินจำนวน ${amt} บาท แก่โจทก์ พร้อมดอกเบี้ยอัตราร้อยละ {{อัตราดอกเบี้ย}} ต่อปี ของต้นเงินดังกล่าว นับแต่วันฟ้องเป็นต้นไปจนกว่าจะชำระเสร็จสิ้น`
    : `ให้จำเลยชำระเงินจำนวน ${amt} บาท แก่โจทก์ พร้อมดอกเบี้ยอัตราร้อยละ {{อัตราดอกเบี้ย}} ต่อปี ของต้นเงินดังกล่าว นับแต่วันที่ {{วันผิดสัญญา}} ซึ่งเป็นวันผิดสัญญา/ผิดนัด จนถึงวันฟ้อง และต่อไปจนกว่าจะชำระเสร็จสิ้น`;
  S.c.prayers.push({ id: uid(), text, src: 'interest-' + el.dataset.from });
  ensureBasePrayer(S.c);
  rerender(); hooks.changed();
};
function interestPanel() {
  const amt = amountText();
  return `<div class="panel"><h3>ขอให้ชำระเงิน พร้อมดอกเบี้ย</h3>
    <p class="hint panel-note">${amt ? `ทุนทรัพย์ตามหน้าฟ้อง <b>${esc(amt)}</b> บาท — เลือกเพิ่มคำขอได้แยกกัน (ดอกเบี้ยนับแต่วันผิดสัญญา หรือนับแต่วันฟ้อง) แล้วแก้ถ้อยคำในรายการคำขอ` : 'ยังไม่ได้ระบุจำนวนทุนทรัพย์ในหน้า “ข้อมูลคดี” — เมื่อระบุแล้วจำนวนเงินจะถูกใส่ในคำขอให้อัตโนมัติ'}</p>
    <div class="toolbar tight"><button class="btn outline" data-act="addInterestPrayer" data-from="breach">${icon('plus', { size: 16 })}ชำระเงิน พร้อมดอกเบี้ยนับแต่วันผิดสัญญา</button>
      <button class="btn outline" data-act="addInterestPrayer" data-from="filing">${icon('plus', { size: 16 })}ชำระเงิน พร้อมดอกเบี้ยนับแต่วันฟ้อง</button></div></div>`;
}
function tabPrayer() {
  const crim = S.c.type === 'criminal';
  return `${pageHead('คำขอท้ายคำฟ้อง', crim ? 'แบบ ๖ — ระบบใส่ “การที่จำเลยได้กระทำ… เป็นความผิดตามบทมาตรา …” ให้อัตโนมัติ' : 'แบบ ๕ คำขอท้ายคำฟ้องแพ่ง')}
  ${lastAmendment(S.c) ? `<div class="caution amend-note">${icon('alert', { size: 18 })}<div>กำลังแก้ ${esc(amendTitle(lastAmendment(S.c)))} — คำขอท้ายคำฟ้องเดิมเก็บไว้แล้ว ไม่เปลี่ยนตาม</div></div>` : ''}
  ${varsPanel(true)}
  <div class="panel"><h3>การยื่น</h3><div class="grid">
    ${crim ? select('ขอให้ศาล', 'summonKind', ['ออกหมายนัดไต่สวนมูลฟ้อง/หมายเรียก', 'ออกหมายเรียก', 'ออกหมายจับ'], { cls: 's8', rerender: true }) : ''}
    ${field('จำนวนสำเนาคำฟ้องที่ยื่นมาด้วย (ฉบับ)', 'copies', { cls: crim ? 's4' : 's6', type: 'number' })}</div></div>
  ${interestPanel()}
  <div class="panel"><h3>รายการคำขอ</h3>${itemEditor('prayers', 'ข้อ')}
    <div class="toolbar foot"><button class="btn outline" data-act="addPrayer">${icon('plus', { size: 16 })}เพิ่มคำขอ</button></div>
    ${snippetPicker(S.c.type === 'civil' ? ['prayer-civil'] : ['prayer-criminal'], 'snipPrayer')}</div>`;
}

// ===================== 7) พยาน =====================
const WIT_KIND = WITNESS_KINDS;
/** พยานที่ระบบจะออกหมายเรียกให้ (เปิดสวิตช์รวม + ระบุชื่อแล้ว + ไม่ได้ปิดรายตัว/ไม่ใช่ “นำ” เอง) */
const witOn = (x) => S.c.docs.witnessSummons !== false && !!(x.name || '').trim() && witnessWantsSummons(x);
const witLacksAddr = (x) => witOn(x) && (witnessKind(x) === 'person' ? !witnessAddrText(x) : !(x.holder || '').trim() && !witnessAddrText(x));
function witSummary(x) {
  // แถวสรุปแสดงแค่ชื่อพยาน (อันดับ/หมายเหตุ/ตำแหน่งดูได้เมื่อกางแถว)
  const k = witnessKind(x), named = (x.name || '').trim();
  return `<span class="pill ${k === 'person' ? 'info' : ''}">${WIT_KIND[k]}</span>${x.extra ? badge('เพิ่มเติม', 'warn') : ''}
    <span class="sum-name">${named ? esc(x.name) : '<em>ยังไม่ระบุ</em>'}</span>${witLacksAddr(x) ? badge('ยังไม่มีที่อยู่', 'warn') : ''}`;
}

/** กล่อง “บัญชีพยาน (เพิ่มเติม) ครั้งที่ …” (ใช้แบบ ๑๕):พยานที่ติดธง “เพิ่มเติมภายหลังยื่นฟ้อง” + สวิตช์ + ดูตัวอย่าง */
function witnessExtraPanel() {
  const c = S.c, on = c.docs.witnessExtra !== false, extra = witnessList(c, 'extra'), base = witnessList(c, 'base');
  const filed = isFiled(c);
  const hint = filed
    ? `${sideOf(c) === 'defendant' ? 'คดีนี้มีเลขคดีแล้ว' : 'คดีนี้ฟ้องแล้ว'} — พยานที่เพิ่มใหม่ในหน้านี้จะเข้า “บัญชีพยานเพิ่มเติม” โดยอัตโนมัติ (ปิดสวิตช์ “เพิ่มเติมภายหลังยื่นฟ้อง” ของรายนั้นได้ถ้าต้องการลงบัญชีเดิม)`
    : 'พยานที่ติดธง “เพิ่มเติมภายหลังยื่นฟ้อง” จะไม่อยู่ในบัญชีพยานเดิม แต่ไปลงบัญชีพยาน (เพิ่มเติม) ครั้งที่ … (ใช้แบบ ๑๕ เดียวกัน) โดยนับอันดับต่อจากบัญชีเดิม · เลขคดีที่ศาลให้ (ถ้ามี) ใส่ในหน้า “ข้อมูลคดี” เพื่อเติมลงหัวเอกสาร ไม่ใส่ก็ออกเอกสารได้ เว้นจุดไข่ปลาไว้ให้เขียนเติม';
  return `<div class="panel wit-panel">
    <h3>${icon('file', { size: 18 })}<span class="h-t">บัญชีพยาน (เพิ่มเติม): ${on ? extra.length : 0} รายการ</span><span class="grow"></span>${check('สร้างบัญชีพยานเพิ่มเติมอัตโนมัติ', 'docs.witnessExtra', { sw: true, rerender: true })}</h3>
    <p class="hint">${hint}</p>
    ${on && extra.length ? `<div class="grid">${docDateField('witnessExtra', 'วันที่ยื่นบัญชีพยาน (เพิ่มเติม)')}</div>` : ''}
    ${on ? `<div class="grid">${field('ครั้งที่ (บัญชีพยาน (เพิ่มเติม) ครั้งที่ …)', 'witnessExtraRound', { cls: 's6', rerender: true, ph: 'เว้นว่าง = จุดไข่ปลาให้เขียนเติม', hint: 'ครั้งที่ของพยานเพิ่มเติมที่ไม่ได้ระบุครั้งที่เอง (ครั้งเริ่มต้น) · ครั้งอื่นระบุในรายการพยานแต่ละราย' })}</div>` : ''}
    ${!on ? `<p class="hint wit-off">ปิดอยู่ — ไม่สร้างบัญชีพยานเพิ่มเติมในชุดเอกสาร</p>`
    : extra.length ? `<ul class="rows">${witnessRounds(c).map((g) => `<li><span class="st-ico ok" aria-hidden="true">${icon('check', { size: 15 })}</span>
        <span class="r-main">บัญชีพยานเพิ่มเติม ครั้งที่ ${esc(g.label || '……')} · อันดับที่ ${g.rows[0].no}${g.rows.length > 1 ? `–${g.rows[g.rows.length - 1].no}` : ''}<span class="r-note">บัญชีเดิมมี ${base.length} อันดับ · ${g.rows.length} รายการในครั้งนี้ ลำดับนับต่อเนื่องกัน</span></span>
        <span class="r-act"><button type="button" class="btn sm outline" data-act="pvDoc" data-id="${esc(g.id)}">${icon('eye', { size: 15 })}<span>ดูตัวอย่าง</span></button></span></li>`).join('')}</ul>`
    : `<p class="hint wit-off">ยังไม่มีพยานเพิ่มเติม — กด “เพิ่มพยานเพิ่มเติม” ด้านบน หรือเปิดสวิตช์ในรายการพยาน</p>`}
  </div>`;
}

/** กล่อง “ระบบสร้างหมายเรียกให้อัตโนมัติ”: รายการหมายที่จะออก + สวิตช์เปิด/ปิด */
function witnessSummonsPanel() {
  const c = S.c, on = c.docs.witnessSummons !== false, plan = witnessSummonsPlan(c);
  const civil = c.type === 'civil';
  const formName = (g) => (g.kind === 'person' ? 'แบบ ๑๖ หมายเรียกพยานบุคคล' : civil ? 'แบบ ๑๘ คำสั่งเรียกพยานเอกสาร/วัตถุ (คดีแพ่ง)' : 'แบบ ๑๗ หมายเรียกพยานเอกสาร/วัตถุ (คดีอาญา)');
  const E = () => ({ d: '', m: '', y: '' });
  const dates = (g) => {
    const o = ((c.wsDates ||= {})[g.id] ||= {}); o.date ||= E(); if (g.kind !== 'person') o.due ||= E();
    const p = `wsDates.${g.id}`;
    return `<div class="ws-dates">${dateFields(p + '.date', 'วันที่ในหมายฉบับนี้', { cls: 'ws-f', fallback: ['docDates.witnessSummons', 'date'] })}${g.kind !== 'person' ? dateFields(p + '.due', 'วันที่ให้ส่งหลักฐาน (“ก่อนวันที่ …”)', { cls: 'ws-f', fallback: ['docDates.witnessSummonsDue'], hint: 'ไม่กรอก = ใช้วันนัดพิจารณาของคดี (ไม่มีวันนัด = เว้นว่างให้เขียนเติม)' }) : ''}</div>`;
  };
  const row = (g) => {
    const lack = g.rows.some((r) => witLacksAddr(r.w));
    return `<li class="ws-li"><span class="st-ico ${lack ? 'todo' : 'ok'}" aria-hidden="true">${lack ? icon('alert', { size: 15 }) : icon('check', { size: 15 })}</span>
      <span class="r-main">${esc(toThaiDigits(g.title))}<span class="r-note">${esc(formName(g))}${g.rows.length > 1 ? ` · รวม ${g.rows.length} รายการของผู้ครอบครองรายเดียวกัน` : ''}${lack ? ' · ยังไม่ระบุที่อยู่ (จะเว้นว่างให้เขียนเติม)' : ''}</span></span>
      <span class="r-act"><label class="chk sw ws-filed" title="ยื่นแล้ว = ในหน้าออกเอกสารยังเห็นและเปิดดูได้ แต่ไม่ติ๊กรวมไฟล์ให้เอง"><input type="checkbox" role="switch" data-onchange="toggleDocFiled" data-id="${esc(g.id)}"${c.filedDocs?.[g.id] ? ' checked' : ''}><span>ยื่นศาลแล้ว</span></label><button type="button" class="btn sm outline" data-act="pvDoc" data-id="${esc(g.id)}">${icon('eye', { size: 15 })}<span>ดูตัวอย่าง</span></button></span>${on ? dates(g) : ''}</li>`;
  };
  return `<div class="panel wit-panel">
    <h3>${icon('send', { size: 18 })}<span class="h-t">ระบบสร้างหมายเรียกให้อัตโนมัติ: ${on ? plan.length : 0} ฉบับ</span><span class="grow"></span>${check('สร้างหมายเรียกพยานอัตโนมัติ', 'docs.witnessSummons', { sw: true, rerender: true })}</h3>
    <p class="hint">ระบบสร้างให้ฉบับละพยาน (พยานบุคคล = แบบ ๑๖ · เอกสาร/วัตถุ = ${civil ? 'แบบ ๑๘' : 'แบบ ๑๗'} ผู้ครอบครองรายเดียวกันรวมเป็นฉบับเดียว) ดึงศาล คู่ความ ทนายความ และวัน-เวลานัดมาเติมเอง · ถ้า${sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์'}นำพยานมาเอง พิมพ์ “นำ” ในหมายเหตุของรายนั้น (หรือปิดสวิตช์ “ขอให้ศาลออกหมายเรียก”) — ระบบอ้างอิงหมายเหตุเป็นหลัก สวิตช์กับหมายเหตุจะตรงกันให้เอง</p>
    ${on && plan.length ? `<p class="hint">วันที่ในหมายและวันที่ให้ส่งหลักฐานกรอกแยกในแต่ละฉบับด้านล่าง — ไม่กรอก = ใช้วันที่ตั้งต้นของคดี</p>` : ''}
    ${on && plan.length && c.counsel?.enabled ? `<div class="wit-opt">${check('ไม่ใส่ชื่อทนายความในหมายเรียกพยาน (เว้นช่อง “โดย … ทนายความ …” ว่างไว้)', 'options.wsumNoCounsel', { sw: true })}</div>` : ''}
    ${!on ? `<p class="hint wit-off">ปิดอยู่ — ไม่สร้างหมายเรียกพยานในชุดเอกสาร</p>`
    : plan.length ? `<ul class="rows">${plan.map(row).join('')}</ul>` : `<p class="hint wit-off">ยังไม่มีพยานที่ต้องออกหมายเรียก — เพิ่มพยานบุคคล เอกสาร หรือวัตถุด้านล่าง (ต้องระบุชื่อ/รายการก่อน)</p>`}
  </div>`;
}

// ---------- ชุดต้นฉบับ + สำเนา: ป้ายการใช้ของแต่ละชุด (พิมพ์มุมซ้ายบนของเอกสาร) ----------
function copyUseRows(c) {
  const n = copyCount(c); if (!n) return '';
  const use = copyUses(c, n), saved = Array.isArray(c.options?.copyUse) ? c.options.copyUse : [];
  const row = (i) => {
    const raw0 = typeof saved[i] === 'string' ? copyUseNorm(saved[i]) : '', raw = raw0 === COPY_USE_CHOICES[0] ? '' : raw0, v = raw === '…' ? '…' : use[i], none = raw === '-', custom = !!raw && !none && !COPY_USE_CHOICES.includes(raw);
    const sel = none ? '-' : custom ? '*' : v;
    return `<div class="dl-use-row"><span class="dl-use-l">${i === 0 ? 'ต้นฉบับ' : `สำเนาชุดที่ ${toThaiDigits(String(i))}`}</span>
      <select data-onchange="copyUseSet" data-i="${i}" aria-label="การใช้ของ${i === 0 ? 'ต้นฉบับ' : `สำเนาชุดที่ ${i}`}">${COPY_USE_CHOICES.slice(1).map((x) => `<option value="${esc(x)}" ${sel === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}<option value="*" ${sel === '*' ? 'selected' : ''}>กรอกเอง…</option><option value="-" ${sel === '-' ? 'selected' : ''}>ไม่พิมพ์</option></select>
      ${custom ? `<input type="text" value="${esc(v === '…' ? '' : v)}" placeholder="พิมพ์ข้อความที่จะขึ้นในเอกสาร" data-onchange="copyUseText" data-i="${i}" autocomplete="off" aria-label="ข้อความกรอกเอง">` : ''}</div>`;
  };
  return `<div class="dl-use" role="group" aria-label="การใช้ของแต่ละชุด"><p class="hint">แต่ละชุดใช้ทำอะไร — ข้อความนี้พิมพ์ใต้ชื่อเอกสารของชุดนั้น เหนือคำว่า “สำเนาถูกต้อง” · ต้นฉบับคือฉบับยื่นศาล (ไม่พิมพ์ข้อความเพิ่ม) · ได้ทั้งหมด ${toThaiDigits(String(n + 1))} ชุด = ต้นฉบับ ๑ + สำเนา ${toThaiDigits(String(n))}</p><div class="dl-use-row"><span class="dl-use-l">ต้นฉบับ</span><span class="dl-use-fixed">ยื่นศาล</span></div>${Array.from({ length: n }, (_, i) => row(i + 1)).join('')}</div>`;
}
const setCopyUse = (i, v) => {
  const o = (S.c.options ||= {}), n = copyCount(S.c), arr = Array.from({ length: n + 1 }, (_, k) => (Array.isArray(o.copyUse) ? o.copyUse[k] : '') || '');
  arr[i] = v; o.copyUse = arr; hooks.changed();
};
actions.copyUseSet = (el) => { setCopyUse(+el.dataset.i, el.value === '*' ? '…' : el.value); rerender(); };
actions.copyUseText = (el) => { setCopyUse(+el.dataset.i, el.value.trim() || '…'); };

/** กล่อง “คำร้องขอให้ศาลออกหมายเรียกพยาน”: สร้างอัตโนมัติจากพยานที่ขอให้ศาลออกหมาย (บุคคล/เอกสาร/วัตถุ) พร้อมวิธีส่ง */
function witnessRequestPanel() {
  const c = S.c, on = c.docs.witnessRequest !== false;
  const n = witnessSummonsPlan(c).reduce((a, g) => a + g.rows.length, 0);
  return `<div class="panel wit-panel">
    <h3>${icon('file', { size: 18 })}<span class="h-t">คำร้องขอให้ศาลออกหมายเรียกพยาน: ${on ? (n ? 'พร้อมสร้าง' : 'ยังไม่มีพยาน') : 'ปิดอยู่'}</span><span class="grow"></span>${check('สร้างคำร้องอัตโนมัติ', 'docs.witnessRequest', { sw: true, rerender: true })}</h3>
    ${c.type === 'criminal' && sideOf(c) !== 'defendant' ? `<div class="f s12 wit-stage" role="group" aria-label="ชั้นที่ใช้คำร้อง"><span>ใช้ในชั้น (ข้อความในคำร้องเปลี่ยนตามชั้นที่เลือก)</span>${seg('witnessStage', [['preliminary', 'ชั้นไต่สวนมูลฟ้อง'], ['trial', 'ชั้นพิจารณา']], { rerender: true, label: 'ชั้นที่ใช้คำร้อง' })}</div>` : ''}
    <p class="hint">ระบบรวมพยานที่ขอให้ศาลออกหมายเรียก (${n} รายการ) เป็นคำร้องฉบับเดียว แยกข้อละพยาน — พยานเอกสาร/วัตถุ: “มีความจำเป็นต้องใช้…ซึ่งไม่อาจนำมาเองได้ จึงขอให้ศาลออกหมายเรียกให้ผู้ครอบครองส่งต่อศาลก่อน${c.type === 'criminal' && sideOf(c) !== 'defendant' && c.witnessStage === 'preliminary' ? 'วันนัดไต่สวนมูลฟ้อง' : 'วันสืบพยาน'}” · วิธีส่งเลือกรายพยาน (ไปรษณีย์ตอบรับด่วนพิเศษ / เจ้าพนักงานศาล — ถ้าไม่มีผู้รับโดยชอบขอให้ศาลสั่งปิดหมาย)</p>
    ${on && witnessSummonsPlan(c).some((g) => g.kind === 'person') ? `<div class="grid">${field(c.type === 'criminal' && sideOf(c) !== 'defendant' && c.witnessStage === 'preliminary' ? 'วันนัดไต่สวนมูลฟ้อง (พยานบุคคล — ระบุในคำร้องและหมายเรียก)' : 'วันนัดพิจารณา (พยานบุคคล — ระบุในคำร้องและหมายเรียก)', 'hearing.date', { type: 'date', cls: 's6', rerender: true })}${field('เวลา (น.)', 'hearing.time', { cls: 's6', ph: '09.00' })}</div>${c.hearing?.date ? '' : '<p class="hint">ยังไม่ระบุวันนัด — คำร้องจะเว้นช่องวันที่ไว้ให้เขียนเติม</p>'}` : ''}
    ${on && n ? `<div class="grid">${dateFields('witnessRequestDate', 'วันที่คำร้องขอหมายเรียกพยาน', { cls: 's12', fallback: ['motionDate', 'date'], hint: 'ไม่แก้ = ใช้วันที่ยื่นเอกสาร' })}</div><div class="toolbar tight"><button type="button" class="btn sm outline" data-act="pvDoc" data-id="witnessRequest">${icon('eye', { size: 15 })}<span>ดูตัวอย่าง</span></button></div>` : ''}
  </div>`;
}

/** ช่องชื่อผู้รับหมาย: รายการแนะนำชื่อที่เคยกรอกในคดีนี้ + ผูกให้เติมที่อยู่อัตโนมัติเมื่อชื่อตรงกัน */
const whoOpt = (i) => ({ attrs: `data-wwho="${i}"`, ...(witnessWhoOptions(S.c).length ? { list: 'dl-wwho' } : {}) });

/** ป้ายกำกับบนหมาย (ไม่บังคับ): หมายศาล/หมายนำ · ไม่มีผู้รับโดยชอบให้ปิดหมาย/ไปรษณีย์ — พิมพ์ตัวหนามุมซ้ายบนของหมายและข้างช่องลงชื่อท้ายใบรับ */
function writMarkFields(base) {
  return `<div class="f s6" role="group" aria-label="ป้ายบนหมาย: ประเภทหมาย"><span>ป้ายบนหมาย (ไม่บังคับ)</span>${seg(`${base}.writKind`, [['', 'ไม่พิมพ์'], ...WRIT_KINDS.map((k) => [k, k])], { label: 'ป้ายบนหมาย: ประเภทหมาย' })}</div>
      <div class="f s6" role="group" aria-label="ป้ายบนหมาย: วิธีส่ง"><span>ป้ายวิธีส่ง (ไม่บังคับ)</span>${seg(`${base}.writServe`, [['', 'ไม่พิมพ์'], ...WRIT_SERVES.map((k) => [k, k])], { label: 'ป้ายบนหมาย: วิธีส่ง' })}</div>`;
}

function witnessFields(x, i) {
  const k = witnessKind(x), person = k === 'person', base = `witnesses.${i}`;
  const posHint = 'พิมพ์ในหมายเรียกเป็นบรรทัดใต้ชื่อ · ไม่บังคับ (เว้นว่าง = ไม่พิมพ์บรรทัดนี้)';
  // ชื่อ | ตำแหน่ง/ยศ แยกช่องกัน (จอกว้างอยู่แถวเดียวกัน 2 คอลัมน์) · ที่อยู่เป็นกลุ่มช่องของตัวเองด้านล่าง · โทรศัพท์ต่อท้ายกลุ่มที่อยู่
  return `<div class="grid">
      <div class="f s12 wit-kind" role="group" aria-label="ประเภทพยาน"><span>ประเภทพยาน</span>${seg(`${base}.kind`, [['person', 'พยานบุคคล'], ['document', 'พยานเอกสาร'], ['object', 'พยานวัตถุ']], { rerender: true, label: 'ประเภทพยาน' })}</div>
      ${person
    ? `${field('ชื่อและสกุลพยาน (ยศ/คำนำหน้า ถ้ามี)', `${base}.name`, { cls: 's6', required: true, ph: 'เช่น ร.ต.อ. ศุภชัย แช่มช้อย', ...whoOpt(i) })}
      ${field('ตำแหน่ง', `${base}.position`, { cls: 's6', ph: 'เช่น พนักงานสอบสวน สถานีตำรวจภูธร…', hint: posHint })}`
    : `${field(k === 'document' ? 'รายการเอกสาร (ชื่อ/ลักษณะเอกสาร)' : 'รายการวัตถุ (ชื่อ/ลักษณะวัตถุ)', `${base}.name`, { cls: 's12', required: true, ph: k === 'document' ? 'เช่น สัญญาเช่าฉบับลงวันที่ …' : 'เช่น โทรศัพท์มือถือ 1 เครื่อง' })}
      ${field('ผู้ครอบครอง (ผู้รับหมาย)', `${base}.holder`, { cls: 's6', ph: 'ชื่อบุคคล/หน่วยงานที่เก็บรักษา', hint: 'รายการที่ผู้ครอบครอง ตำแหน่ง และที่อยู่ตรงกัน ระบบรวมเป็นหมายฉบับเดียว · ชื่อซ้ำกับรายการอื่น ระบบเติมที่อยู่ให้เมื่อช่องที่อยู่ยังว่าง', ...whoOpt(i) })}
      ${field('ตำแหน่งของผู้ครอบครอง', `${base}.holderPos`, { cls: 's6', ph: 'เช่น ผู้จัดการ บริษัท …', hint: posHint })}`}
    </div>
    <section class="grp wit-addr">${addressFields(`${base}.addr`, { title: person ? 'ที่อยู่พยาน (ใช้ในหมายเรียก)' : 'ที่อยู่ผู้ครอบครอง / ที่เก็บรักษา (ใช้ในหมายเรียก)', building: false })}
      <div class="grid wit-phone">${field('โทรศัพท์', `${base}.phone`, { cls: 's6' })}</div></section>
    ${(x.address || '').trim() ? `<section class="grp"><div class="grid">${field('ที่อยู่แบบข้อความรวม (ข้อมูลเดิม — ใช้เมื่อไม่ได้กรอกช่องที่อยู่ด้านบน)', `${base}.address`, { cls: 's12' })}</div></section>` : ''}
    <section class="grp"><div class="grid">
      ${person ? field('ประเด็นที่จะให้พยานเบิกความ (ไม่บังคับ — พิมพ์ลงช่องว่างด้านหลังหมายเรียก)', `${base}.purpose`, { cls: 's12', type: 'textarea', rows: 2 }) : ''}
      ${field('หมายเหตุ (ลงในบัญชีพยาน)', `${base}.note`, { cls: 's6', list: 'dl-wnote', ph: 'นำ / หมายเรียก', hint: `ข้อความที่พิมพ์ลงช่องหมายเหตุของบัญชีพยาน: พิมพ์ “หมายเรียก” จะเปิดสวิตช์ด้านขวาให้ · “นำ” = ${sideOf(S.c) === 'defendant' ? 'จำเลย' : 'โจทก์'}นำมาเอง (ปิดสวิตช์) · เว้นว่าง = ระบบเติม “หมายเรียก”/“นำ” ให้ตามสวิตช์${person ? ' · พยานเป็นเด็กอายุไม่เกิน ๑๘ ปี ให้ระบุในช่องนี้' : ''}` })}
      <div class="f s6"><span>หมายเรียก</span>${check('ขอให้ศาลออกหมายเรียกพยานรายนี้', `${base}.summons`, { sw: true, rerender: true })}
        ${witnessNoteKeyword(x) === 'หมายเรียก' && !witnessWantsSummons(x) ? '<small class="hint">ปิดอยู่ — หมายเหตุในบัญชียังเป็น “หมายเรียก” แต่ระบบจะไม่ออกหมายเรียกและไม่ใส่พยานรายนี้ในคำร้องขอหมายเรียก</small>' : '<small class="hint">ปิดได้โดยหมายเหตุในบัญชีคงเดิม — ใช้เมื่อยังไม่ขอให้ศาลออกหมายรายนี้ตอนนี้</small>'}</div>
      ${witnessWantsSummons(x) ? `<div class="f s12 wit-deliver" role="group" aria-label="วิธีส่งหมายเรียก"><span>วิธีส่งหมายเรียก (ใช้ในคำร้องขอให้ศาลออกหมายเรียก)</span>${seg(`${base}.deliver`, [['ems', 'ไปรษณีย์ตอบรับด่วนพิเศษ'], ['officer', 'เจ้าพนักงานศาล'], ['self', 'ส่งเอง']], { rerender: true, label: 'วิธีส่งหมายเรียก' })}
        <small class="hint">${x.deliver === 'officer' ? 'ถ้าเจ้าพนักงานส่งไม่ได้เพราะไม่มีผู้รับหมายโดยชอบ คำร้องจะขอให้ศาลสั่งส่งโดยวิธีปิดหมาย' : x.deliver === 'self' ? 'ส่งเอง: ต้องมีผู้ลงลายมือชื่อรับหมาย และนำหางหมายส่งคืนศาล (ปิดหมายไม่ได้)' : 'ไปรษณีย์ตอบรับด่วนพิเศษ: ต้องมีผู้ลงลายมือชื่อรับหมาย (ปิดหมายไม่ได้)'}</small>${x.deliver === 'officer' ? officerFeeHtml(x, x.addr, base, 'calcWitnessFee', `data-i="${i}"`) : ''}</div>
      ${writMarkFields(base)}
      <div class="f s12">${check('พยาน/ผู้ครอบครองอยู่นอกเขตอำนาจของศาล — ขอส่งหมายผ่านศาลปลายทาง', `${base}.outside`, { sw: true, rerender: true })}</div>
      ${x.outside ? field('ศาลปลายทางที่จะส่งหมาย', `${base}.destCourt`, { cls: 's12', list: 'dl-court-w', ph: 'เช่น ศาลจังหวัดเชียงใหม่' }) : ''}` : ''}
      <div class="f s12"><span>บัญชีพยาน</span>${check('เพิ่มเติมภายหลังยื่นฟ้อง — ลงบัญชีพยาน (เพิ่มเติม) ครั้งที่ … ไม่ลงบัญชีพยานเดิม', `${base}.extra`, { sw: true, rerender: true })}</div>
      ${x.extra ? field('ครั้งที่ (บัญชีพยาน (เพิ่มเติม) ครั้งที่ …)', `${base}.round`, { cls: 's6', rerender: true, ph: S.c.witnessExtraRound ? `เว้นว่าง = ครั้งที่ ${S.c.witnessExtraRound}` : 'เว้นว่าง = ครั้งเริ่มต้น เช่น 1, 2, 3', hint: 'พยานที่ครั้งที่เดียวกันรวมอยู่ในบัญชีเดียวกัน · ยื่นเพิ่มได้หลายครั้ง อันดับนับต่อเนื่องตามลำดับครั้ง' }) : ''}
    </div></section>`;
}

/** บัญชีพยาน: ไฟล์พยานเอกสารอยู่ที่หน้าแฟ้มเอกสาร — ที่นี่แสดงแค่สรุปและลิงก์ */
/** เอกสารที่ระบบสร้างจากบัญชีพยาน (บัญชีเพิ่มเติม · หมายเรียก · คำร้องขอออกหมาย) — พับไว้ใต้รายการพยาน ไม่แย่งที่งานหลัก */
function witGenFold() {
  const c = S.c, nSum = c.docs.witnessSummons === false ? 0 : witnessSummonsPlan(c).length, nExtra = witnessList(c, 'extra').length;
  const sum = `<span class="more-t">เอกสารที่ระบบสร้างจากบัญชีพยาน</span><span class="more-n">หมายเรียก ${nSum} ฉบับ${nExtra ? ` · พยานเพิ่มเติม ${nExtra}` : ''}</span>`;
  return disclose('wit:gen', sum, `${witnessExtraPanel()}${witnessSummonsPanel()}${witnessRequestPanel()}`, { cls: 'more wit-gen' });
}
function witFilesLink() {
  const f = filesSummary();
  if (!f || !f.rows) return '';
  const n = f.rows - f.missing.length;
  return `<div class="panel compact wit-files"><p><b>ไฟล์พยานเอกสาร</b> มีแล้ว ${n}/${f.rows}${f.missing.length ? ` · ยังไม่มี ${f.missing.length}` : ''}</p><a class="btn sm outline" href="#" data-act="goTab" data-tab="files">${icon('folder', { size: 15 })}<span>เปิดแฟ้มเอกสาร</span></a></div>`;
}
/** ผู้ยื่น/ผู้ระบุบัญชีพยาน: สถานะ (ตามรายการสถานะผู้ยื่นคำร้อง) + ลำดับ “ที่ …” + ชื่อ (ว่าง = หาจากสำนวนให้อัตโนมัติ) */
function witnessSubmitterPanel() {
  const c = S.c;
  if (!c.witnessSubmitter || typeof c.witnessSubmitter !== 'object') c.witnessSubmitter = { role: '', roleNo: '', roleOther: '', name: '' };
  const s = c.witnessSubmitter;
  const role = String(s.role || '');
  const A = roleWord(c, 'plaintiff'), B = roleWord(c, 'defendant');
  const showRole = (x) => x.replace(/โจทก์|จำเลย/g, (m) => (m === 'โจทก์' ? A : (B || m)));
  const pd = partyPreset(c).key === 'pd';
  const roles = [...FILER_ROLES];
  if (!roles.includes('ผู้รับมอบฉันทะ')) roles.splice(roles.indexOf('อื่น ๆ'), 0, 'ผู้รับมอบฉันทะ');
  const seen = new Set();
  const opts = [['', `ตามฝั่งสำนวน (${sideOf(c) === 'defendant' ? B || 'จำเลย' : A}ทั้งหมด)`], ...roles.filter((x) => {
    if (x === role) return true;
    if (!pd && (x === 'โจทก์ร่วม' || x === 'จำเลยร่วม')) return false;
    if ((!B || B === 'ผู้ตาย') && /จำเลย/.test(x)) return false;
    const sh = showRole(x);
    if (seen.has(sh)) return false;
    seen.add(sh); return true;
  })].map((x) => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${v === role ? 'selected' : ''}>${esc(showRole(t))}</option>`; }).join('');
  const d = buildDocuments(c, { laws: [], items: [] }).find((x) => x.id === 'witness');
  const txt = (runs) => (runs || []).map((r) => (typeof r === 'string' ? r : (r.text ?? ''))).join('');
  const intro = d ? d.blocks.filter((b) => b.runs && txt(b.runs).startsWith('ข้าพเจ้า')).map((b) => txt(b.runs))[0] || '' : '';
  const inCase = caseRoster(c), cur = inCase.find((e) => e.name === String(s.name || '').trim() && e.filer.role === role);
  return `<div class="panel compact wit-submitter">
    <div class="grid">
      ${inCase.length ? `<label class="f s12"><span>เลือกจากบุคคลในคดี (ตำแหน่งตามมาด้วย)</span><select data-onchange="pickWitnessPerson"><option value="">${role && !cur ? 'กำหนดเองด้านล่าง' : 'ตามฝั่งสำนวน'}</option>${inCase.map((e) => `<option value="${esc(e.key)}" ${cur === e ? 'selected' : ''}>${esc(e.name)} — ${esc(e.label)}</option>`).join('')}</select></label>` : ''}
      <label class="f s6"><span>ผู้ยื่น / ผู้ระบุบัญชีพยาน</span><select data-bind="witnessSubmitter.role" data-rerender="1">${opts}</select>${role ? roleNoField('witnessSubmitter.roleNo', s.roleNo, role) : ''}</label>
      ${role ? `<label class="f s6"><span>ชื่อผู้ยื่น (ไม่บังคับ)</span><input data-bind="witnessSubmitter.name" value="${esc(s.name || '')}" placeholder="ว่าง = ใช้ชื่อจากสำนวน" autocomplete="off"></label>` : ''}
      ${role === 'อื่น ๆ' ? `<label class="f s6"><span>ระบุสถานะ</span><input data-bind="witnessSubmitter.roleOther" value="${esc(s.roleOther || '')}" placeholder="เช่น ผู้จัดการมรดก" autocomplete="off"></label>` : ''}
    </div>
    ${intro ? `<small class="hint">${esc(d.title)} · ${esc(intro)}</small>` : ''}
  </div>`;
}
function tabWitness() {
  const w = S.c.witnesses;
  for (const x of w) { if (x.summons === undefined) x.summons = witnessNoteKeyword(x) !== 'นำ'; if (x.deliver !== 'officer' && x.deliver !== 'self') x.deliver = 'ems'; if (x.outside === undefined) x.outside = false; if (x.writKind == null) x.writKind = ''; if (x.writServe == null) x.writServe = ''; x.addr = { ...emptyAddress(), ...x.addr }; } // ข้อมูลเดิมไม่มีช่องใหม่ → เติมค่าเริ่มต้น
  const nPerson = w.filter((x) => witnessKind(x) === 'person').length;
  const unnamed = w.filter((x) => !(x.name || '').trim()).length;
  const filed = isFiled(S.c), nExtra = w.filter((x) => x.extra).length, nFill = witnessAutofillRows(S.c).length;
  return `${pageHead(sideOf(S.c) === 'defendant' ? 'บัญชีพยานจำเลย' : 'บัญชีพยาน', 'แบบ ๑๕ — พยานบุคคลลงตาราง พยานเอกสาร/วัตถุแยกตาราง · พยานเพิ่มเติมหลังยื่นฟ้องใช้แบบเดียวกันเป็น “บัญชีพยาน (เพิ่มเติม) ครั้งที่ …” ·ระบบสร้างหมายเรียกพยาน (แบบ ๑๖ · ๑๗ · ๑๘) ให้อัตโนมัติ')}
  <datalist id="dl-wwho">${witnessWhoOptions(S.c).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
  <datalist id="dl-wnote"><option value="นำ"><option value="หมายเรียก"><option value="เด็กอายุไม่เกิน 18 ปี"></datalist>
  <datalist id="dl-court-w">${courtOptions().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
  <div class="panel compact doc-date-box"><div class="grid">${docDateField('witness', sideOf(S.c) === 'defendant' ? 'วันที่ยื่นบัญชีพยานจำเลย' : 'วันที่ยื่นบัญชีพยาน')}</div></div>
  <div class="panel compact">${check(sideOf(S.c) === 'defendant' ? 'จำเลยอ้างตนเองเป็นพยาน (ค่าเริ่มต้น — ใส่ชื่อจำเลยเป็นลำดับแรกในบัญชีพยานให้อัตโนมัติ)' : 'โจทก์อ้างตนเองเป็นพยาน (ค่าเริ่มต้น — ใส่ชื่อโจทก์เป็นลำดับแรกในบัญชีพยานให้อัตโนมัติ)', 'options.selfWitness', { rerender: true, sw: true })}</div>
  ${witnessSubmitterPanel()}
  ${witFilesLink()}
  ${w.length ? `<p class="hint list-count">${w.length} รายการที่เพิ่มเอง · พยานบุคคล ${nPerson} · เอกสาร/วัตถุ ${w.length - nPerson}${nExtra ? ` · เพิ่มเติมภายหลังยื่นฟ้อง ${nExtra}` : ''}${unnamed ? ` · ยังไม่ระบุชื่อ ${unnamed} (ยังไม่นับในบัญชีและไม่ออกหมาย)` : ''}</p>` : ''}
  ${witKindSorted(w) ? '' : `<div class="wit-autofill"><button type="button" class="btn sm outline" data-act="witSortKind">${icon('arrowDown', { size: 15 })}<span>จัดลำดับ: พยานบุคคล → พยานที่นำ/อ้างส่ง → พยานที่ขอหมายเรียก</span></button></div>`}
  ${witOrderPanel()}
  ${nFill ? `<div class="wit-autofill"><button type="button" class="btn sm outline" data-act="witAutofillAll">${icon('check', { size: 15 })}<span>เติมที่อยู่/โทรศัพท์จากรายการชื่อเดียวกัน (${nFill} รายการที่ยังว่าง)</span></button></div>` : ''}
  ${w.length ? w.map((x, i) => disclose(`w:${x.id || i}`, `<span class="sum-main">${witSummary(x)}</span>
      <span class="sum-act"><button class="btn sm danger" data-act="delWit" data-i="${i}" aria-label="ลบพยานลำดับที่ ${i + 1}">${icon('trash', { size: 15 })}ลบ</button></span>`,
    witnessFields(x, i), { cls: 'item', open: !(x.name || '').trim(), attrs: `data-sum="wit" data-i="${i}"` })).join('') : emptyBox('ยังไม่มีพยานที่เพิ่มเอง — กดปุ่มด้านล่างเพื่อเพิ่มพยานบุคคล เอกสาร หรือวัตถุ แล้วระบบจะสร้างหมายเรียกให้', 'users')}
  <div class="toolbar wit-add n${filed ? 3 : 4}" role="group" aria-label="เพิ่มพยาน">
    <button class="btn outline" data-act="addWit" data-kind="person">${icon('plus', { size: 16 })}<span>พยานบุคคล</span></button>
    <button class="btn outline" data-act="addWit" data-kind="document">${icon('plus', { size: 16 })}<span>พยานเอกสาร</span></button>
    <button class="btn outline" data-act="addWit" data-kind="object">${icon('plus', { size: 16 })}<span>พยานวัตถุ</span></button>
    ${filed ? '' : `<button class="btn outline" data-act="addWit" data-kind="person" data-extra="1" title="พยานที่เพิ่มภายหลังยื่นฟ้อง — ลงบัญชีพยาน (เพิ่มเติม) ครั้งที่ …">${icon('plus', { size: 16 })}<span>พยานเพิ่มเติม</span></button>`}
    <select class="sel-inline wit-from" data-onchange="witFromParty" aria-label="เพิ่มพยานจากรายชื่อคู่ความ"><option value="">เพิ่มจากรายชื่อคู่ความ…</option>${S.c.parties.map((p) => `<option value="${esc(p.id)}">${esc(partyLabel(S.c, p))}: ${esc(partyName(p))}</option>`).join('')}</select>
  </div>
  ${witGenFold()}`;
}
/** กล่อง “เลื่อนลำดับพยาน”: พิมพ์อันดับที่ต้องการ (เช่น 10) หรือกดลูกศร — เลขเดียวกับอันดับในบัญชีพยาน */
function witOrderPanel() {
  const c = S.c, rows = witnessList(c);
  if (rows.filter((r) => !r.self).length < 2) return '';
  const li = (r) => {
    const name = esc(r.w.name.trim()), sub = r.self ? 'อ้างตนเอง' : r.w.extra ? `เพิ่มเติม${r.round ? ` ครั้งที่ ${esc(r.round)}` : ''}` : '';
    const t = `<span class="do-t">${name}${sub ? ` <small>(${sub})</small>` : ''}</span>`;
    if (r.self) return `<li><span class="wo-no">${r.no}</span>${t}</li>`;
    const i = c.witnesses.indexOf(r.w), peers = witnessPeers(c, r.w), first = peers[0].no, last = peers[peers.length - 1].no;
    const arrow = (d, label, off) => `<button type="button" class="btn sm icon outline" data-act="witMove" data-i="${i}" data-d="${d}" aria-label="เลื่อน ${name} ${label}"${off ? ' disabled' : ''}>${icon(d < 0 ? 'arrowUp' : 'arrowDown', { size: 15 })}</button>`;
    return `<li><input class="wo-no" type="text" inputmode="numeric" maxlength="3" autocomplete="off" value="${r.no}" data-onchange="witMoveTo" data-i="${i}" aria-label="อันดับของ ${name} (${first} ถึง ${last})"${first === last ? ' disabled' : ''}>${t}
      <span class="do-act">${arrow(-1, 'ขึ้น', r.no === first)}${arrow(1, 'ลง', r.no === last)}</span></li>`;
  };
  return disclose('wit:order', `<span class="more-t">เลื่อนลำดับพยาน</span><span class="more-n">${rows.length} อันดับ</span>`,
    `<p class="hint">พิมพ์อันดับที่ต้องการในช่องตัวเลข เช่น 10 หรือกดลูกศร รายการอื่นขยับตามให้ · เลขพยานเอกสาร/วัตถุและลำดับในหมายเรียกเปลี่ยนตาม${rows.some((r) => r.self) ? ' · คู่ความที่อ้างตนเองอยู่ต้นบัญชีเสมอ' : ''}</p><ol class="do-list wit-order">${rows.map(li).join('')}</ol>`, { cls: 'more' });
}
/** ย้ายแล้ววาดใหม่ และคงโฟกัสไว้ที่รายการที่ย้าย เพื่อกดเลื่อนต่อได้ */
function witMoveNow(w, no, focus) {
  if (!moveWitness(S.c, w, no)) return false;
  rerender(); hooks.changed();
  const box = document.querySelector('.wit-order'), i = S.c.witnesses.indexOf(w);
  box?.querySelectorAll('input.wo-no').forEach((e) => { e.value = e.defaultValue; });
  const el = box?.querySelector(`${focus}[data-i="${i}"]:not(:disabled)`) || box?.querySelector(`input.wo-no[data-i="${i}"]`);
  el?.focus({ preventScroll: true }); el?.closest('li')?.scrollIntoView({ block: 'nearest' });
  return true;
}
actions.witMove = (el) => {
  const w = S.c.witnesses[+el.dataset.i], d = +el.dataset.d, at = witnessPeers(S.c, w).find((r) => r.w === w);
  if (at) witMoveNow(w, at.no + d, `[data-act="witMove"][data-d="${d}"]`);
};
actions.witMoveTo = (el) => {
  const no = /[0-9๐-๙]/.test(el.value) ? toNum(el.value.trim()) : NaN;
  if (!witMoveNow(S.c.witnesses[+el.dataset.i], no, 'input.wo-no')) el.value = el.defaultValue; // เลขเดิม/ไม่ใช่ตัวเลข
};
// จัดลำดับบัญชีพยาน: พยานบุคคล → พยานเอกสาร/วัตถุที่ นำ/อ้างส่ง → พยานเอกสาร/วัตถุที่ขอหมายเรียก (ในแต่ละกลุ่ม เอกสารก่อนวัตถุ ลำดับเดิมคงไว้)
// เลข จ./ล. · วจ./วล. นับตามลำดับใหม่ — รายการ นำ/อ้างส่ง จึงได้เลขต้น ๆ ต่อเนื่องกัน
const witRank = (x) => { const k = witnessKind(x); return k === 'person' ? 0 : (isSubmitNote(x.note) ? 1 : 3) + (k === 'object' ? 1 : 0); };
const witKindSorted = (w) => w.every((x, i) => !i || witRank(w[i - 1]) <= witRank(x));
actions.witSortKind = () => {
  const w = S.c.witnesses;
  const sorted = w.map((x, i) => [x, i]).sort((a, b) => (witRank(a[0]) - witRank(b[0])) || (a[1] - b[1])).map((p) => p[0]);
  w.splice(0, w.length, ...sorted);
  rerender(); hooks.changed();
};
actions.viewPdf = (el) => window.open(el.getAttribute('href'), '_blank');
// คดีที่ฟ้องแล้ว: พยานที่เพิ่มใหม่ถือเป็น “เพิ่มเติม” (บัญชีพยานเดิมยื่นไปแล้ว) · ยังไม่ฟ้อง: ปุ่ม “เพิ่มพยานเพิ่มเติม” ติดธงให้
actions.addWit = (el) => { S.c.witnesses.push(newWitness(el.dataset.kind, isFiled(S.c) || el.dataset.extra === '1')); rerender(); hooks.changed(); };
/** เติมช่องในหน้าจอโดยตรง (ไม่วาดหน้าใหม่ — โฟกัสที่ช่องกรอกไม่หลุด) */
function paintWitness(i) {
  const w = S.c.witnesses[i], q = (p) => document.querySelector(`[data-bind="witnesses.${i}.${p}"]`);
  if (!w) return;
  const set = (p, v) => { const e = q(p); if (e && e.value !== String(v ?? '')) e.value = v ?? ''; };
  for (const [k, v] of Object.entries(w.addr || {})) set('addr.' + k, v);
  set('phone', w.phone); set('position', w.position); set('holderPos', w.holderPos);
  const bkk = isBkk(w.addr?.province);
  const lab = (k, t) => { const sp = q('addr.' + k)?.closest('.f')?.querySelector(':scope > span'); if (sp) sp.textContent = t; };
  lab('district', bkk ? 'เขต' : 'อำเภอ'); lab('sub', bkk ? 'แขวง' : 'ตำบล');
  refreshGeo(`witnesses.${i}.addr`);
}
const fromTxt = (f) => `เติมที่อยู่/ข้อมูลจาก${f.from}แล้ว` + (f.differs ? ' (ชื่อนี้มีที่อยู่ต่างกันหลายแห่ง — โปรดตรวจสอบ)' : '');
/** พิมพ์/เลือกชื่อผู้รับหมายเสร็จ (change) → ถ้าชื่อตรงกับรายการอื่นและที่อยู่ยังว่าง เติมให้ ; ไม่ทับช่องที่กรอกไว้แล้ว */
actions.witAutofill = (el) => {
  const i = +el.dataset.wwho, f = applyWitnessAutofill(S.c, i);
  if (!f) return false;
  if (f.address) { rerender(); } else paintWitness(i);
  hooks.changed();
  hooks.toast(fromTxt(f), { type: f.differs ? 'warn' : 'success', duration: 5000 });
  return true;
};
actions.witAutofillAll = () => {
  const rows = witnessAutofillRows(S.c); let n = 0, diff = 0;
  for (const i of rows) { const f = applyWitnessAutofill(S.c, i); if (f) { n++; if (f.differs) diff++; } }
  rerender(); hooks.changed();
  hooks.toast(`เติมข้อมูลจากรายการชื่อเดียวกัน ${n} รายการ` + (diff ? ` · ${diff} รายการมีชื่อที่ที่อยู่ต่างกันหลายแห่ง โปรดตรวจสอบ` : ''), { type: diff ? 'warn' : 'success', duration: 6000 });
};
actions.delWit = (el) => { S.c.witnesses.splice(+el.dataset.i, 1); rerender(); hooks.changed(); };
actions.witFromParty = (el) => {
  const p = S.c.parties.find((x) => x.id === el.value);
  if (!p) return;
  S.c.witnesses.push({ ...newWitness('person', isFiled(S.c)), name: partyName(p), addr: { ...emptyAddress(), ...p.address }, phone: p.phone || '' });
  rerender(); hooks.changed();
};

// ===================== 8) คำร้อง =====================
function motionSummary(x, i) {
  x = fillAmendMotion(S.c, x, S.idx);
  const dd = motionDateOf(S.c, x);
  const when = dd.d ? longDate(dd) : (dd.m && dd.y ? `${THAI_MONTHS[toNum(dd.m) - 1] || ''} ${dd.y}` : '');
  return `<span class="sum-title">ฉบับที่ ${i + 1}</span><span class="sum-name">${(x.title || '').trim() ? esc(x.title) : '<em>ยังไม่ระบุเรื่อง</em>'}${when ? `<span class="sum-date"> · ${esc(when)}</span>` : ''}</span>${x.filed ? `<span class="pill ok sum-filed">${icon('check', { size: 13 })} ยื่นแล้ว${String(x.courtOrder || '').trim() ? ' · มีคำสั่งศาล' : ''}</span>` : ''}`;
}


const aiSt = {
  type: '', note: '', busy: false, extractBusy: false, err: '', result: null,
  filerName: null, filerPrefix: '', filerFirst: '', filerLast: '',
  filerRole: 'จำเลย', filerRoleOther: '', filerPrincipal: '',
  filerIdCard: '', filerAge: '', filerOccupation: '', filerPhone: '', filerEmail: '',
  filerProfileId: '', autoFrom: '',
};
function peopleList() { return Array.isArray(S.people) ? S.people : []; }
function emptyAiFiler() {
  return {
    filerName: '', filerPrefix: '', filerFirst: '', filerLast: '',
    filerRoleOther: '', filerPrincipal: '',
    filerIdCard: '', filerAge: '', filerOccupation: '', filerPhone: '', filerEmail: '',
    filerProfileId: '', autoFrom: '',
  };
}
function applyFilerObj(target, filer, { profileId = '', autoFrom = '' } = {}) {
  const f = filer || {};
  Object.assign(target, {
    filerName: f.name || filerFullName(f) || '',
    filerPrefix: f.prefix || '',
    filerFirst: f.first || '',
    filerLast: f.last || '',
    filerRole: f.role || target.filerRole || 'จำเลย',
    filerRoleOther: f.roleOther || '',
    filerPrincipal: f.principal || '',
    filerIdCard: f.idCard || '',
    filerAge: f.age || '',
    filerOccupation: f.occupation || '',
    filerPhone: f.phone || '',
    filerEmail: f.email || '',
    filerEthnicity: f.ethnicity || '',
    filerNationality: f.nationality || '',
    filerFax: f.fax || '',
    filerBirth: f.birth || '',
    filerAddress: { ...emptyFilerAddress(), ...(f.address || {}) },
    filerProfileId: profileId,
    autoFrom,
  });
}
function applyFilerToMotion(m, filer, extra = {}) {
  Object.assign(m, filerToMotionFields(filer), extra);
}
function autoFilerForRole(role, c) {
  const r = role || 'จำเลย';
  const party = firstPartyForRole(r, c);
  const d = detailsFromParty(party);
  const name = d.name || defaultFilerNameFor(r, c) || '';
  return parseFiler({ ...d, name, role: r, principal: defaultPrincipalFor(r, c) }, c, { required: false }).filer
    || { ...d, name, role: r, roleOther: '', principal: defaultPrincipalFor(r, c) };
}
function defendantFiler(c) {
  // คดีที่ฝ่ายที่สองเป็นผู้ตาย (จัดการมรดก) หรือไม่มีฝ่ายที่สอง: ผู้ยื่นเริ่มต้นคือฝ่ายแรก (ผู้ร้อง) ไม่ใช่ “จำเลย”
  const B = roleWord(c, 'defendant');
  if (!B || B === 'ผู้ตาย') return autoFilerForRole('โจทก์', c);
  return autoFilerForRole('จำเลย', c) || defaultFilerFromCase(c);
}
function applyDefendantDefault(target) {
  const f = defendantFiler(S.c); applyFilerObj(target, f, { autoFrom: f?.role || 'จำเลย', profileId: '' });
}
function applyDefendantDefaultToMotion(m) {
  const f = defendantFiler(S.c); applyFilerToMotion(m, f, { filerProfileId: '', filerAutoFrom: f?.role || 'จำเลย' });
}
function ensureAiFilerDefaults() {
  if (aiSt.filerName == null) applyDefendantDefault(aiSt);
}
function readFilerDom(prefix) {
  const val = (id) => document.getElementById(`${prefix}-${id}`)?.value;
  const idEl = document.getElementById(`${prefix}-id`);
  return {
    prefix: val('prefix'), first: val('first'), last: val('last'),
    name: [val('prefix'), val('first')].filter(Boolean).join('') + (val('last') ? ' ' + val('last') : ''),
    role: val('role'), roleOther: val('other'), principal: val('principal'),
    idCard: idEl?.dataset.digits || val('id'),
    age: val('age'), occupation: val('occ'), phone: val('phone'), email: val('email'),
  };
}
function syncAiDraftFields() {
  const typ = document.getElementById('ai-draft-type');
  const note = document.getElementById('ai-draft-note');
  if (typ) aiSt.type = typ.value;
  if (note) aiSt.note = note.value;
  if (document.getElementById('ai-draft-role')) {
    const raw = readFilerDom('ai-draft');
    Object.assign(aiSt, {
      filerPrefix: raw.prefix || '', filerFirst: raw.first || '', filerLast: raw.last || '',
      filerName: raw.name || '', filerRole: raw.role || aiSt.filerRole,
      filerRoleOther: raw.roleOther || '', filerPrincipal: raw.principal || '',
      filerIdCard: raw.idCard || '', filerAge: raw.age || '', filerOccupation: raw.occupation || '',
      filerPhone: raw.phone || '', filerEmail: raw.email || '',
    });
  }
}
function aiFilerPayload() {
  ensureAiFilerDefaults();
  return parseFiler({
    prefix: aiSt.filerPrefix, first: aiSt.filerFirst, last: aiSt.filerLast,
    name: aiSt.filerName, role: aiSt.filerRole || 'จำเลย', roleOther: aiSt.filerRoleOther,
    principal: aiSt.filerPrincipal, idCard: aiSt.filerIdCard, age: aiSt.filerAge,
    occupation: aiSt.filerOccupation, phone: aiSt.filerPhone, email: aiSt.filerEmail,
    ethnicity: aiSt.filerEthnicity, nationality: aiSt.filerNationality, fax: aiSt.filerFax, birth: aiSt.filerBirth, address: aiSt.filerAddress,
  }, S.c, { required: true });
}
function filerProfileSelectHtml(selectedId, { id, onchange, disabled, i, autoFrom = '' }) {
  const people = peopleList();
  const { filers, book } = listFilerPeople(people);
  const opt = (x) => `<option value="${esc(x.id)}" ${x.id === selectedId ? 'selected' : ''}>${esc(x.label || 'ไม่มีชื่อ')}</option>`;
  const dis = disabled ? 'disabled' : '';
  const iAttr = i != null ? `data-i="${i}"` : '';
  const selected = selectedId ? people.find((x) => x.id === selectedId) : null;
  const inCase = caseRoster(S.c), hit = selected ? null : rosterOfFiler(S.c, i != null ? S.c.motions[i] : aiSt);
  const selectedLabel = hit ? `${hit.name} — ${hit.label}` : selected
    ? (selected.label || filerFullName(selected.data || {}) || 'ไม่มีชื่อ')
    : '';
  const defCaption = defaultFilerCaption(S.c);
  const showDefault = !selected && !hit && autoFrom === 'จำเลย';
  const currentId = `${esc(id)}-current`;
  const status = selected || hit
    ? `<p class="filer-selected" id="${currentId}" role="status" aria-live="polite">${icon('checkCircle', { size: 18, cls: 'filer-selected-ico' })}<span>กำลังเลือก: ${esc(selectedLabel)}</span></p>`
    : (showDefault
      ? `<p class="filer-selected is-default" id="${currentId}" role="status" aria-live="polite"><span>${esc(defCaption)}</span></p>`
      : '');
  return `<div class="filer-pick-wrap s12">
    <div class="filer-bar${selected || hit ? ' is-picked' : (showDefault ? ' is-default' : '')}">
    <label class="f filer-pick"><span>เลือกผู้ยื่น (ตำแหน่งตามมาด้วย)</span>
      <select id="${esc(id)}" data-onchange="${esc(onchange)}" ${iAttr} ${dis} aria-label="เลือกผู้ยื่น"${status ? ` aria-describedby="${currentId}"` : ''}>
        <option value="">ค่าเริ่มต้น: จำเลย</option>
        ${inCase.length ? `<optgroup label="บุคคลในคดีนี้">${inCase.map((e) => `<option value="case:${esc(e.key)}" ${hit?.key === e.key ? 'selected' : ''}>${esc(e.name)} — ${esc(e.label)}</option>`).join('')}</optgroup>` : ''}
        ${filers.length ? `<optgroup label="ผู้ยื่นที่บันทึก">${filers.map(opt).join('')}</optgroup>` : ''}
        ${book.length ? `<optgroup label="จากสมุดรายชื่อ">${book.map(opt).join('')}</optgroup>` : ''}
      </select></label>
    <button type="button" class="btn sm outline" data-act="saveFilerProfile" ${iAttr} ${dis} aria-label="บันทึกผู้ยื่นไว้ใช้ซ้ำ">${icon('bookmark', { size: 15 })}<span class="filer-btn-t">บันทึก</span></button>
    <button type="button" class="btn sm outline" data-act="deleteFilerProfile" ${iAttr} ${dis} ${selected && selected.kind === FILER_PERSON_KIND ? '' : 'disabled'} aria-label="ลบผู้ยื่นที่บันทึก">${icon('trash', { size: 15 })}<span class="filer-btn-t">ลบ</span></button>
    </div>
    ${status}
  </div>`;
}
function filerIdInputHtml({ id, bind, value, disabled, i }) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 13);
  const shown = digits.length === 13 ? maskFilerId(digits) : (digits ? formatCitizenId(digits) : '');
  const dis = disabled ? 'disabled' : '';
  const bindAttr = bind ? `data-bind="${esc(bind)}"` : '';
  const iAttr = i != null ? `data-i="${i}"` : '';
  return `<label class="f s6"><span>เลขประจำตัวประชาชน</span>
    <input id="${esc(id)}" ${bindAttr} ${iAttr} data-filer-id="1" data-oninput="filerIdInput" data-digits="${esc(digits)}" value="${esc(shown)}" maxlength="17" inputmode="numeric" placeholder="x-xxxx-xxxxx-xx-x" autocomplete="off" ${dis}>
    <small class="hint"><span class="idchk">${idStateHtml(digits)}</span></small></label>`;
}
function filerDetailHint(f) {
  const age = f.age || f.filerAge;
  const occupation = f.occupation || f.filerOccupation;
  const idCard = f.idCard || f.filerIdCard;
  const phone = f.phone || f.filerPhone;
  const email = f.email || f.filerEmail;
  const bits = [], miss = f.askMore ? [['เลขบัตร', idCard], ['เชื้อชาติ', f.filerEthnicity], ['สัญชาติ', f.filerNationality], ['อาชีพ', occupation], ['วันเกิด', f.filerBirth], ['อายุ', age], ['โทรศัพท์', phone]].filter(([, v]) => !String(v || '').trim()).map(([l]) => l) : [];
  if (age && age !== '-') bits.push(`อายุ ${toThaiDigits(String(age))} ปี`);
  if (occupation) bits.push(occupation);
  if (String(idCard || '').replace(/\D/g, '').length === 13) bits.push(maskFilerId(idCard));
  if (miss.length) bits.push(`ยังไม่ได้กรอก: ${miss.join(' ')}`);
  return bits.join(' · ') || 'เลขบัตร อายุ อาชีพ โทรศัพท์ อีเมล';
}
/** ช่องเพิ่มของผู้ยื่นคำร้อง (เชื้อชาติ สัญชาติ โทรสาร ที่อยู่) — ใช้พิมพ์คำขึ้นต้นเต็มตามแบบพิมพ์ศาล */
function filerMoreFields(i) {
  const m = S.c.motions[i];
  if (!m) return '';
  if (!m.filerAddress || typeof m.filerAddress !== 'object') m.filerAddress = emptyFilerAddress();
  const base = `motions.${i}`;
  return `${field('วันเกิด', base + '.filerBirth', { cls: 's4', type: 'date', attrs: 'data-age="1"', hint: 'เลือกแล้วระบบคิดอายุให้' })}
    ${field('เชื้อชาติ', base + '.filerEthnicity', { cls: 's4', ph: 'ไทย' })}
    ${field('สัญชาติ', base + '.filerNationality', { cls: 's4', ph: 'ไทย' })}
    ${field('โทรสาร', base + '.filerFax', { cls: 's12' })}
    <p class="hint s12">ช่องที่ไม่กรอก เอกสารจะเว้นเส้นไว้ให้เขียนเอง ถ้าไม่มีข้อมูลให้กรอก “-”</p>
    ${addressFields(base + '.filerAddress', { title: 'ที่อยู่ผู้ยื่น', building: false })}`;
}
function filerFieldsHtml(prefix, st, { disabled = false, i, profileId, discloseKey, includeBlankRole = false }) {
  const dis = disabled ? 'disabled' : '';
  const role = st.filerRole || (includeBlankRole ? '' : 'จำเลย');
  const iAttr = i != null ? `data-i="${i}"` : '';
  const other = role === 'อื่น ๆ'
    ? `<label class="f s12"><span>ระบุสถานะ</span><input id="${prefix}-other" ${i != null ? `data-bind="motions.${i}.filerRoleOther"` : ''} value="${esc(st.filerRoleOther || '')}" maxlength="${FILER_LIMITS.roleOther}" placeholder="เช่น ผู้จัดการมรดก" autocomplete="off" ${dis}></label>`
    : '';
  const principal = filerNeedsPrincipal(role)
    ? `<label class="f s12"><span>${isLegalRep(role) ? 'เป็นผู้แทนโดยชอบธรรมของ (ผู้เยาว์/ผู้ไร้ความสามารถ)' : 'ผู้มอบอำนาจ'}</span><input id="${prefix}-principal" ${i != null ? `data-bind="motions.${i}.filerPrincipal"` : ''} value="${esc(st.filerPrincipal || '')}" maxlength="${FILER_LIMITS.principal}" placeholder="${esc(defaultPrincipalFor(role, S.c) || (isLegalRep(role) ? 'เช่น เด็กชายสมชาย ใจดี' : 'ชื่อผู้มอบอำนาจ'))}" autocomplete="off" ${dis}></label>`
    : '';
  // ตัวเลือกสถานะแสดงตามคำเรียกคู่ความของคดี (เช่น “ผู้รับมอบอำนาจโจทก์” → “ผู้รับมอบอำนาจผู้ร้อง”) ค่าที่เก็บคงเดิม
  const A = roleWord(S.c, 'plaintiff'), B = roleWord(S.c, 'defendant');
  const pd = partyPreset(S.c).key === 'pd';
  const showRole = (s) => s.replace(/โจทก์|จำเลย/g, (m) => (m === 'โจทก์' ? A : (B || m)));
  // ตัดตัวเลือกที่ไม่เข้ากับรูปแบบคดี: ฝ่ายที่สองเป็นผู้ตายหรือไม่มี → ไม่มีสถานะของฝ่ายนั้น ; โจทก์ร่วม/จำเลยร่วมเฉพาะคดีโจทก์-จำเลย ; คำที่ซ้ำกันเหลืออันเดียว
  const seenRole = new Set();
  const roleList = FILER_ROLES.filter((x) => {
    if (x === role) return true;
    if (!pd && (x === 'โจทก์ร่วม' || x === 'จำเลยร่วม')) return false;
    if ((!B || B === 'ผู้ตาย') && /จำเลย/.test(x)) return false;
    const shown = showRole(x);
    if (seenRole.has(shown)) return false;
    seenRole.add(shown); return true;
  });
  const roleOpts = (includeBlankRole ? [['', 'ตามฝั่งสำนวน'], ...roleList] : roleList)
    .map((x) => {
      const [val, text0] = Array.isArray(x) ? x : [x, x];
      const text = showRole(text0);
      return `<option value="${esc(val)}" ${String(val) === String(role) ? 'selected' : ''}>${esc(text)}</option>`;
    }).join('');
  const onRole = i != null ? 'motionFilerRole' : 'changeAiFilerRole';
  const details = `
    ${filerIdInputHtml({ id: `${prefix}-id`, bind: i != null ? `motions.${i}.filerIdCard` : '', value: st.filerIdCard, disabled, i })}
    <label class="f s3"><span>อายุ</span><input id="${prefix}-age" ${i != null ? `data-bind="motions.${i}.filerAge"` : ''} value="${esc(st.filerAge || '')}" maxlength="${FILER_LIMITS.age}" inputmode="numeric" placeholder="ปี" autocomplete="off" ${dis}></label>
    <label class="f s3"><span>อาชีพ</span><input id="${prefix}-occ" ${i != null ? `data-bind="motions.${i}.filerOccupation"` : ''} value="${esc(st.filerOccupation || '')}" maxlength="${FILER_LIMITS.occupation}" placeholder="เช่น ค้าขาย" autocomplete="off" ${dis}></label>
    <label class="f s6"><span>เบอร์โทร</span><input id="${prefix}-phone" ${i != null ? `data-bind="motions.${i}.filerPhone"` : ''} value="${esc(st.filerPhone || '')}" maxlength="${FILER_LIMITS.phone}" inputmode="tel" placeholder="เช่น 0812345678" autocomplete="off" ${dis}></label>
    <label class="f s6"><span>อีเมล</span><input id="${prefix}-email" type="email" ${i != null ? `data-bind="motions.${i}.filerEmail"` : ''} value="${esc(st.filerEmail || '')}" maxlength="${FILER_LIMITS.email}" inputmode="email" placeholder="name@example.com" autocomplete="off" ${dis}></label>
    ${other}${principal}${i != null ? filerMoreFields(i) : ''}
    <div class="filer-extract s12"><button type="button" class="btn sm outline" data-act="extractFilerFromCase" ${iAttr} ${disabled || st.extractBusy ? 'disabled' : ''}>${st.extractBusy ? 'กำลังอ่านสำนวน…' : 'เติมจากสำนวน'}</button>
      <small class="hint">อ่านชื่อและรายละเอียดของสถานะที่เลือกจากสำนวนนี้ แล้วใส่ให้ตรวจก่อนใช้</small></div>`;
  const hint = filerDetailHint(st);
  return `${filerProfileSelectHtml(profileId || st.filerProfileId, { id: `${prefix}-profile`, onchange: i != null ? 'pickMotionFilerProfile' : 'pickAiFilerProfile', disabled, i, autoFrom: st.autoFrom || st.filerAutoFrom || '' })}
    <div class="filer-names s12">
      <label class="f"><span>คำนำหน้า</span><input id="${prefix}-prefix" ${i != null ? `data-bind="motions.${i}.filerPrefix"` : ''} list="dl-prefix" value="${esc(st.filerPrefix || '')}" maxlength="${FILER_LIMITS.prefix}" placeholder="นาย" autocomplete="off" ${dis}></label>
      <label class="f"><span>ชื่อ</span><input id="${prefix}-first" ${i != null ? `data-bind="motions.${i}.filerFirst"` : ''} value="${esc(st.filerFirst || '')}" maxlength="${FILER_LIMITS.first}" placeholder="สมชาย" autocomplete="off" ${dis}></label>
      <label class="f"><span>สกุล</span><input id="${prefix}-last" class="filer-last" ${i != null ? `data-bind="motions.${i}.filerLast"` : ''} value="${esc(st.filerLast || '')}" maxlength="${FILER_LIMITS.last}" placeholder="ใจดี" autocomplete="off" ${dis}></label>
    </div>
    <label class="f s6"><span>สถานะ</span>
      <select id="${prefix}-role" data-onchange="${onRole}" ${iAttr} ${dis}>${roleOpts}</select>${i != null ? roleNoField(`motions.${i}.filerRoleNo`, st.filerRoleNo, role) : ''}</label>
    ${disclose(discloseKey, `<span class="more-t">รายละเอียดผู้ยื่น</span><span class="hint">${esc(hint)}</span>`, `<div class="grid">${details}</div>`, { cls: 'more filer-more s6', open: false })}`;
}
function aiFilerFields() {
  ensureAiFilerDefaults();
  return filerFieldsHtml('ai-draft', { ...aiSt, extractBusy: aiSt.extractBusy }, {
    disabled: aiSt.busy || aiSt.extractBusy,
    profileId: aiSt.filerProfileId,
    discloseKey: 'ai-filer-more',
  });
}
function aiDraftPanel() {
  const types = [...new Set([
    'คำร้องวางเงินค่านำหมาย',
    'คำร้องขอถอนฟ้อง',
    'คำร้องขอเลื่อนนัด',
    'คำร้องขอตั้งทนายความ',
    'คำร้องขอถอนทนายความ',
    ...tplMotions().map((x) => x.title),
  ])].slice(0, 40);
  const r = aiSt.result;
  return `<div class="panel ai-draft">
    <h3>ร่างคำร้องด้วย Typhoon</h3>
    <p class="hint">อ่านสำนวนนี้แล้วให้ Typhoon ร่างคำร้อง ตรวจชื่อ ที่อยู่ และมาตราก่อนยื่น</p>
    <div class="grid">
      <label class="f s12"><span>ประเภทหรือเรื่องคำร้อง</span>
        <input id="ai-draft-type" list="ai-draft-types" value="${esc(aiSt.type)}" placeholder="เช่น คำร้องวางเงินค่านำหมาย EMS" autocomplete="off" ${aiSt.busy ? 'disabled' : ''}>
        <datalist id="ai-draft-types">${types.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist></label>
      ${aiFilerFields()}
      <label class="f s12"><span>ข้อเท็จจริงหรือขอบเขตเพิ่มเติม</span>
        <textarea id="ai-draft-note" rows="2" placeholder="เช่น วางเงินค่านำหมาย EMS แห่งละ ๘๐ บาท รวม ๙ แห่ง เป็นเงิน ๗๒๐ บาท และรายชื่อผู้รับ…" ${aiSt.busy ? 'disabled' : ''}>${esc(aiSt.note)}</textarea>
        <small class="hint">ระบบไม่ใส่หัวเอกสารให้ เพราะแบบพิมพ์มีอยู่แล้ว</small></label>
    </div>
    <div class="ai-actions"><button type="button" class="btn" data-act="draftPetitionAi" ${aiSt.busy ? 'disabled' : ''}>${aiSt.busy ? 'กำลังร่าง…' : 'ร่างคำร้อง'}</button></div>
    ${aiSt.busy ? '<p class="hint">กำลังอ่านเอกสารในสำนวนและร่างคำร้อง อาจใช้เวลาสักครู่</p>' : ''}
    ${aiSt.err ? `<div class="caution">${icon('alert', { size: 18 })}<div>${esc(aiSt.err)}</div></div>` : ''}
    ${r ? `<div class="ai-result">
      <p class="hint">เรื่อง: ${esc(r.title || '—')} · ประเภท: ${esc(r.kind || 'คำร้อง')}${r.sources?.length ? ` · อ้างจากเอกสาร ${r.sources.length} ฉบับในสำนวน` : ''}${r.filer ? ` · ${esc(filerOpeningText(r.filer))}` : ''}</p>
      <pre class="ai-preview" tabindex="0">${esc(r.text || '')}</pre>
      ${r.checklist ? `<pre class="ai-check">${esc(r.checklist)}</pre>` : ''}
      <div class="ai-actions">
        <button type="button" class="btn" data-act="applyPetitionAi">ใส่เป็นคำร้องในสำนวน</button>
        <button type="button" class="btn outline" data-act="clearPetitionAi">ล้างฉบับร่าง</button>
      </div>
    </div>` : ''}</div>`;
}
actions.draftPetitionAi = async () => {
  if (aiSt.busy) return;
  syncAiDraftFields();
  const type = String(aiSt.type || '').trim();
  if (!type) return hooks.toast('กรอกประเภทหรือเรื่องคำร้องก่อน');
  const filerCheck = aiFilerPayload();
  if (!filerCheck.ok) return hooks.toast(filerCheck.error);
  const token = await backend.accessToken?.();
  if (!token && backend.mode !== 'local') return hooks.toast('เข้าสู่ระบบก่อนจึงจะให้ Typhoon ร่างคำร้องได้');
  aiSt.busy = true; aiSt.err = ''; aiSt.result = null; rerender();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/draft-petition', {
      method: 'POST',
      headers,
      body: JSON.stringify({ case: slimCase(S.c), type, note: String(aiSt.note || '').trim(), filer: filerCheck.filer, opening: aiOpening() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { aiSt.err = data.error || 'ร่างคำร้องไม่สำเร็จ'; hooks.toast(aiSt.err); return; }
    aiSt.result = data;
    hooks.toast('ร่างคำร้องแล้ว — ตรวจแล้วค่อยใส่ในสำนวน');
  } catch {
    aiSt.err = 'เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่';
    hooks.toast(aiSt.err);
  } finally {
    aiSt.busy = false; rerender();
  }
};
actions.changeAiFilerRole = (el) => {
  const prev = aiSt.filerRole;
  syncAiDraftFields();
  aiSt.filerRole = el.value;
  const oldDef = defaultFilerNameFor(prev, S.c);
  const name = String(aiSt.filerName || filerFullName({ prefix: aiSt.filerPrefix, first: aiSt.filerFirst, last: aiSt.filerLast }) || '').trim();
  const wasAuto = !aiSt.autoFrom || aiSt.autoFrom === prev;
  if (wasAuto && (!name || name === oldDef)) {
    if (aiSt.filerRole === 'จำเลย' || aiSt.filerRole === 'โจทก์') {
      const f = autoFilerForRole(aiSt.filerRole, S.c);
      if (f) applyFilerObj(aiSt, f, { autoFrom: aiSt.filerRole, profileId: '' });
    } else {
      applyFilerObj(aiSt, {
        name: defaultFilerNameFor(aiSt.filerRole, S.c) || '',
        role: aiSt.filerRole, roleOther: aiSt.filerRole === 'อื่น ๆ' ? aiSt.filerRoleOther : '',
        principal: filerNeedsPrincipal(aiSt.filerRole) ? (aiSt.filerPrincipal || defaultPrincipalFor(aiSt.filerRole, S.c) || (name === oldDef ? name : '')) : '',
      }, { autoFrom: aiSt.filerRole, profileId: '' });
    }
  } else if (filerNeedsPrincipal(aiSt.filerRole) && !String(aiSt.filerPrincipal || '').trim()) {
    aiSt.filerPrincipal = defaultPrincipalFor(aiSt.filerRole, S.c);
  }
  rerender();
};
actions.applyPetitionAi = () => {
  const r = aiSt.result;
  if (!r?.text) return hooks.toast('ยังไม่มีฉบับร่าง');
  syncAiDraftFields();
  const filerCheck = aiFilerPayload();
  if (!filerCheck.ok) return hooks.toast(filerCheck.error);
  const f = filerCheck.filer;
  S.c.motions.push({
    id: uid(), kind: r.kind || 'คำร้อง', title: r.title || aiSt.type, text: r.text, date: todayParts(),
    ...filerToMotionFields(f), filerProfileId: aiSt.filerProfileId || '',
  });
  if (S.c.docs) S.c.docs.motions = true;
  aiSt.result = null;
  rerender(); hooks.changed();
  hooks.toast('ใส่คำร้องในสำนวนแล้ว — ตรวจชื่อกับที่อยู่ก่อนยื่น');
};
actions.clearPetitionAi = () => { aiSt.result = null; aiSt.err = ''; rerender(); };

function currentFilerCheck(i) {
  if (i == null || Number.isNaN(i)) {
    syncAiDraftFields();
    return aiFilerPayload();
  }
  const m = S.c.motions[i];
  if (!m) return { ok: false, error: 'ไม่พบคำร้อง' };
  return parseFiler(m, S.c, { required: true });
}
actions.pickAiFilerProfile = (el) => {
  syncAiDraftFields();
  const id = el.value;
  if (!id) { applyDefendantDefault(aiSt); rerender(); return; }
  if (id.startsWith('case:')) {
    const r = filerFromRoster(S.c, rosterPerson(S.c, id.slice(5)));
    if (!r.ok) return hooks.toast(`ใช้ข้อมูลคนนี้ไม่ได้ — ${r.error}`);
    applyFilerObj(aiSt, r.filer, { profileId: '', autoFrom: '' }); rerender(); return;
  }
  const rec = peopleList().find((x) => x.id === id);
  const f = filerFromPerson(rec, aiSt.filerRole || 'จำเลย');
  if (!f) return hooks.toast(`ใช้รายการนี้ไม่ได้${filerFromPerson.lastError ? ' — ' + filerFromPerson.lastError : ''}`);
  applyFilerObj(aiSt, { ...f, role: f.role || aiSt.filerRole || 'จำเลย' }, { profileId: rec.kind === FILER_PERSON_KIND ? rec.id : '', autoFrom: '' });
  rerender();
};
actions.pickMotionFilerProfile = (el) => {
  const i = +el.dataset.i, m = S.c.motions[i];
  if (!m) return;
  const id = el.value;
  if (!id) { applyDefendantDefaultToMotion(m); rerender(); hooks.changed(); return; }
  if (id.startsWith('case:')) {
    const r = filerFromRoster(S.c, rosterPerson(S.c, id.slice(5)));
    if (!r.ok) return hooks.toast(`ใช้ข้อมูลคนนี้ไม่ได้ — ${r.error}`);
    applyRosterFiler(m, r.filer); return;
  }
  const rec = peopleList().find((x) => x.id === id);
  const f = filerFromPerson(rec, m.filerRole || 'จำเลย');
  if (!f) return hooks.toast(`ใช้รายการนี้ไม่ได้${filerFromPerson.lastError ? ' — ' + filerFromPerson.lastError : ''}`);
  applyFilerToMotion(m, { ...f, role: f.role || m.filerRole || 'จำเลย' }, { filerProfileId: rec.kind === FILER_PERSON_KIND ? rec.id : '', filerAutoFrom: '' });
  rerender(); hooks.changed();
};
function applyRosterFiler(m, f) {
  applyFilerToMotion(m, f, { filerRoleNo: f.roleNo || '', filerProfileId: '', filerAutoFrom: '' });
  rerender(); hooks.changed();
}
/** พิมพ์ชื่อ-สกุลผู้ยื่นตรงกับบุคคลในคดี → ใส่ตำแหน่งและรายละเอียดให้เอง */
document.addEventListener('change', (e) => {
  const hit = /^motions\.(\d+)\.filer(First|Last)$/.exec(e.target.dataset?.bind || '');
  if (!hit) return;
  setTimeout(() => {
    const m = S.c?.motions?.[+hit[1]], p = m && !m.filed ? rosterByName(S.c, m.filerFirst, m.filerLast) : null;
    if (!p || rosterOfFiler(S.c, m)?.key === p.key) return;
    const r = filerFromRoster(S.c, p);
    if (!r.ok) return;
    hooks.toast(`${p.name} เป็น${p.label} — ใส่ตำแหน่งให้แล้ว`);
    applyRosterFiler(m, r.filer);
  }, 0);
});
actions.pickWitnessPerson = (el) => {
  const p = rosterPerson(S.c, el.value);
  S.c.witnessSubmitter = p ? { role: p.filer.role, roleNo: p.filer.roleNo, roleOther: p.filer.roleOther, name: p.name } : { role: '', roleNo: '', roleOther: '', name: '' };
  rerender(); hooks.changed();
};
actions.saveFilerProfile = async (el) => {
  const i = el.dataset.i != null && el.dataset.i !== '' ? +el.dataset.i : null;
  if (i == null) syncAiDraftFields();
  const check = currentFilerCheck(i);
  if (!check.ok) return hooks.toast(check.error);
  const existingId = i == null ? aiSt.filerProfileId : S.c.motions[i].filerProfileId;
  const exist = peopleList().find((x) => x.id === existingId && x.kind === FILER_PERSON_KIND);
  const rec = personFromFiler(check.filer, exist?.id || uid());
  try { await hooks.api.savePerson(rec); }
  catch (e) { return hooks.toast('บันทึกไม่สำเร็จ: ' + (e.message || 'ลองใหม่')); }
  const idx = peopleList().findIndex((x) => x.id === rec.id);
  if (idx >= 0) S.people[idx] = rec; else S.people.push(rec);
  if (i == null) aiSt.filerProfileId = rec.id;
  else S.c.motions[i].filerProfileId = rec.id;
  hooks.toast('บันทึกผู้ยื่นไว้แล้ว — เลือกใช้ในคำร้องอื่นได้');
  rerender();
};
actions.deleteFilerProfile = async (el) => {
  const i = el.dataset.i != null && el.dataset.i !== '' ? +el.dataset.i : null;
  const id = i == null ? aiSt.filerProfileId : S.c.motions[i]?.filerProfileId;
  const rec = peopleList().find((x) => x.id === id);
  if (!rec || rec.kind !== FILER_PERSON_KIND) return hooks.toast('ลบได้เฉพาะผู้ยื่นที่บันทึกไว้');
  const ok = await confirmBox('ลบผู้ยื่นที่บันทึกไว้นี้? คำร้องที่กรอกไว้แล้วไม่ถูกลบ', { title: 'ลบผู้ยื่นที่บันทึก', okText: 'ลบ', danger: true });
  if (!ok) return;
  try { await hooks.api.deletePerson(rec.id); }
  catch (e) { return hooks.toast('ลบไม่สำเร็จ: ' + (e.message || 'ลองใหม่')); }
  S.people = peopleList().filter((x) => x.id !== rec.id);
  if (i == null) aiSt.filerProfileId = '';
  else if (S.c.motions[i]) S.c.motions[i].filerProfileId = '';
  hooks.toast('ลบผู้ยื่นที่บันทึกแล้ว');
  rerender();
};
async function extractFilerInto(i) {
  if (i == null) syncAiDraftFields();
  const role = i == null ? (aiSt.filerRole || 'จำเลย') : (S.c.motions[i]?.filerRole || 'จำเลย');
  if (!role) return hooks.toast('เลือกสถานะก่อนแล้วค่อยเติมจากสำนวน');
  const token = await backend.accessToken?.();
  if (!token && backend.mode !== 'local') return hooks.toast('เข้าสู่ระบบก่อนจึงจะเติมจากสำนวนได้');
  if (i == null) { aiSt.extractBusy = true; aiSt.err = ''; }
  rerender();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/draft-petition', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'extract-filer', case: slimCase(S.c), role }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = data.error || 'เติมจากสำนวนไม่สำเร็จ';
      if (i == null) aiSt.err = err;
      hooks.toast(err);
      return;
    }
    const f = data.filer;
    if (!f) return hooks.toast('สำนวนไม่มีข้อมูลบุคคลนี้');
    if (i == null) {
      applyFilerObj(aiSt, { ...f, role, roleOther: aiSt.filerRoleOther, principal: aiSt.filerPrincipal }, { profileId: aiSt.filerProfileId, autoFrom: '' });
      (S.ui.open ||= {})['ai-filer-more'] = true;
    } else {
      const m = S.c.motions[i];
      applyFilerToMotion(m, { ...f, role: m.filerRole || role, roleOther: m.filerRoleOther, principal: m.filerPrincipal });
      (S.ui.open ||= {})[`m-filer:${m.id || i}`] = true;
    }
    hooks.toast('เติมจากสำนวนแล้ว — ตรวจชื่อและรายละเอียดก่อนใช้');
  } catch {
    hooks.toast('เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่');
  } finally {
    if (i == null) aiSt.extractBusy = false;
    rerender();
    if (i != null) hooks.changed();
  }
}
actions.extractFilerFromCase = (el) => {
  const i = el.dataset.i != null && el.dataset.i !== '' ? +el.dataset.i : null;
  return extractFilerInto(Number.isNaN(i) ? null : i);
};
actions.filerIdInput = (el) => {
  let digits = String(el.dataset.digits || '');
  if (!String(el.value || '').includes('x')) digits = String(el.value || '').replace(/\D/g, '').slice(0, 13);
  el.dataset.digits = digits;
  const formatted = digits ? formatCitizenId(digits) : '';
  if (el.value !== formatted && !String(el.value || '').includes('x')) {
    el.value = formatted;
    try { el.setSelectionRange?.(formatted.length, formatted.length); } catch { /* ข้ามตำแหน่งเคอร์เซอร์ */ }
  }
  if (el.dataset.bind && S.c) setPath(S.c, el.dataset.bind, digits);
  const chk = el.closest('.f')?.querySelector('.idchk');
  if (chk) chk.innerHTML = idStateHtml(digits);
  if (el.dataset.bind) hooks.changed();
};
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.dataset.filerId !== '1') return;
  const digits = String(el.dataset.digits || el.value || '').replace(/\D/g, '').slice(0, 13);
  el.dataset.digits = digits;
  el.value = digits ? formatCitizenId(digits) : '';
});
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.dataset.filerId !== '1') return;
  const digits = String(el.value || '').includes('x')
    ? String(el.dataset.digits || '').replace(/\D/g, '').slice(0, 13)
    : String(el.value || '').replace(/\D/g, '').slice(0, 13);
  el.dataset.digits = digits;
  if (el.dataset.bind && S.c) setPath(S.c, el.dataset.bind, digits);
  el.value = digits.length === 13 ? maskFilerId(digits) : (digits ? formatCitizenId(digits) : '');
  const chk = el.closest('.f')?.querySelector('.idchk');
  if (chk) chk.innerHTML = idStateHtml(digits);
});

/** คำร้องที่คัดลอกผู้ยื่นไว้ก่อนกรอกที่อยู่ ฯลฯ ในการ์ดคู่ความ/สมุดรายชื่อ: เติมช่องที่ยังว่างจากบุคคลเดียวกัน (ไม่ทับช่องที่กรอกแล้ว) */
function fillMotionFilersFromPeople() {
  const pool = [...(S.c.parties || []), ...(S.c.counsel?.enabled ? [S.c.counsel] : []), ...(S.c.team || []), ...peopleList().filter((r) => ['party', 'counsel', FILER_PERSON_KIND].includes(r.kind)).map((r) => r.data || {})];
  let changed = false;
  for (const m of S.c.motions || []) {
    if (!String(m.filerName || m.filerFirst || m.filerLast || '').trim()) continue; // ไม่ได้ตั้งผู้ยื่น = ใช้คู่ความฝั่งสำนวน ไม่แตะ
    const r = parseFiler(m, S.c);
    if (!r.ok || !r.filer) continue;
    const before = filerToMotionFields(r.filer);
    let filled = r.filer; // คนเดียวกันอาจอยู่หลายที่ (คดี/สมุดรายชื่อ) และข้อมูลครบไม่เท่ากัน — เติมจากทุกแหล่งตามลำดับ
    for (const p of pool) if (matchFilerPerson(filled, [p])) filled = fillFilerFrom(filled, p);
    const after = filerToMotionFields(filled);
    for (const k of ['filerIdCard', 'filerAge', 'filerOccupation', 'filerPhone', 'filerEmail', 'filerEthnicity', 'filerNationality', 'filerFax', 'filerBirth']) {
      if (after[k] !== before[k]) { m[k] = after[k]; changed = true; }
    }
    if (JSON.stringify(after.filerAddress) !== JSON.stringify(before.filerAddress)) { m.filerAddress = after.filerAddress; changed = true; }
  }
  if (changed) queueMicrotask(() => hooks.changed());
}
function tabMotions() {
  fillMotionFilersFromPeople();
  const m = S.c.motions;
  return `${pageHead('คำร้อง / คำแถลง / คำขอ', 'นอกเหนือจากคำร้องส่งหมาย — แต่ละฉบับออกเป็นเอกสารแยก')}
  ${varsPanel(true)}
  <div class="panel"><h3>เพิ่มคำร้อง</h3>
    <div class="row motion-add"><select id="motion-tpl" class="sel-grow" aria-label="แม่แบบคำร้อง"><option value="">เลือกแม่แบบคำร้อง / คำแถลง (${tplMotions().length} แบบ)…</option>${MOTION_KINDS_ALL.map((k) => { const l = tplMotions().filter((x) => x.kind === k); return l.length ? `<optgroup label="${esc(k)} (${l.length})">${l.map((x) => `<option value="${esc(x.id)}">${esc(x.title)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select>
      <button class="btn outline" data-act="addMotionTpl">เพิ่มจากแม่แบบ</button>
      <button class="btn outline" data-act="addMotion">${icon('plus', { size: 16 })}คำร้องเปล่า</button></div>
    <div class="caution">${icon('alert', { size: 18 })}<div>แม่แบบเขียนขึ้นเองตามโครงเอกสารทั่วไป เลขมาตราที่อ้างยังไม่ผ่านการตรวจกับแหล่งทางการ ตรวจก่อนยื่นทุกครั้ง</div></div>
    ${S.c.counsel?.enabled ? `<p class="hint panel-foot">ค่าเริ่มต้นผู้เรียงและเขียนหรือพิมพ์ท้ายคำร้อง = ทนายความ (${esc([S.c.counsel.prefix, S.c.counsel.first].filter(Boolean).join('') + (S.c.counsel.last ? ' ' + S.c.counsel.last : ''))}) — แก้ชื่อที่หน้า “ผู้เรียงพิมพ์ / ทนายความ” หรือเลือกเป็นจำเลย/โจทก์ในบัตรคำร้องแต่ละฉบับ</p>`
    : group('ผู้เรียงและเขียนหรือพิมพ์', field(`ชื่อผู้เรียงและเขียนหรือพิมพ์ท้ายคำร้องทุกฉบับ (ว่าง = ${sideOf(S.c) === 'defendant' ? 'จำเลย' : 'โจทก์'}คนแรก)`, 'author', { cls: 's8', ph: 'เช่น นายสมชาย ใจดี', hint: 'ใช้ร่วมกับคำฟ้อง คำให้การ และท้ายอุทธรณ์ (ช่องเดียวกับหน้า “ผู้เรียงพิมพ์ / ทนายความ”) — ในบัตรคำร้องแต่ละฉบับเลือกเป็นทนายความหรือจำเลย/โจทก์ได้' }))}</div>
  ${aiDraftPanel()}
  ${m.length > 1 ? `<div class="motion-sort"><p class="hint">${m.length} ฉบับ · ออกเอกสารตามลำดับนี้</p><button type="button" class="btn sm outline" data-act="sortMotions">${icon('calendar', { size: 15 })}<span>เรียงตามวันที่</span></button></div>` : ''}
  ${m.length ? m.map((x, i) => disclose(`m:${x.id || i}`, `<span class="sum-main">${motionSummary(x, i)}</span>
      <span class="sum-act"><button class="btn sm outline" data-act="dupMotion" data-i="${i}" aria-label="ทำสำเนาคำร้องฉบับที่ ${i + 1}">${icon('copy', { size: 15 })}ทำสำเนา</button><button class="btn sm danger" data-act="delMotion" data-i="${i}" aria-label="ลบคำร้องฉบับที่ ${i + 1}">${icon('trash', { size: 15 })}ลบ</button></span>`, `
    <div class="grid">${motionFiledBox(i, x)}
    ${select('ประเภทเอกสาร (คำที่ไม่ใช้จะถูกขีดฆ่าที่หัวเอกสาร)', `motions.${i}.kind`, MOTION_KINDS_ALL, { cls: 's6', rerender: true, value: x.kind || 'คำร้อง' })}
    ${dateFields(`motions.${i}.date`, x.amendId ? 'วันที่แก้ไขเพิ่มเติมฟ้อง' : `วันที่${x.kind || 'คำร้อง'}ฉบับนี้`, { cls: 's12', fallback: ['motionDate', 'date'], hint: 'แต่ละฉบับลงวันที่ต่างกันได้' })}
    ${field('เรื่อง (แสดงใต้หัวเอกสาร)', `motions.${i}.title`, { cls: 's12', ph: x.amendId ? fillAmendMotion(S.c, { ...x, title: '' }, S.idx).title : 'เช่น ส่งหมายข้ามเขตและปิดหมาย' })}
    ${filerFieldsHtml(`mo-${i}`, {
      filerPrefix: x.filerPrefix, filerFirst: x.filerFirst, filerLast: x.filerLast, filerName: x.filerName,
      filerRole: x.filerRole, filerRoleNo: x.filerRoleNo, filerRoleOther: x.filerRoleOther, filerPrincipal: x.filerPrincipal,
      filerIdCard: x.filerIdCard, filerAge: x.filerAge, filerOccupation: x.filerOccupation,
      filerPhone: x.filerPhone, filerEmail: x.filerEmail, filerProfileId: x.filerProfileId, filerAutoFrom: x.filerAutoFrom,
      filerEthnicity: x.filerEthnicity, filerNationality: x.filerNationality, filerBirth: x.filerBirth,
      askMore: !!String(x.filerName || x.filerFirst || '').trim(), // ตั้งผู้ยื่นแล้ว → บอกว่ายังขาดช่องไหน
    }, { i, profileId: x.filerProfileId, discloseKey: `m-filer:${x.id || i}`, includeBlankRole: true })}
    ${field('เนื้อหา', `motions.${i}.text`, { cls: 's12', type: 'textarea', rows: 9, hint: 'แบ่งข้อโดยเว้นบรรทัดว่าง — ระบบใส่ “ข้อ ๑ ๒ …” ให้' })}
    ${amendMotionNote(i, x)}
    ${motionClosingFields(i, x)}</div>
    <div class="snip-wrap">${snippetPicker(['motion'], 'snipMotion', 'แทรกข้อความสำเร็จรูปลงฉบับนี้').replace('data-act="snipMotion"', `data-act="snipMotion" data-i="${i}"`)}</div>`,
  { cls: 'item', open: !(x.title || x.text || x.amendId), attrs: `data-sum="motion" data-i="${i}"` })).join('') : emptyBox('ยังไม่มีคำร้อง — เลือกแม่แบบหรือเพิ่มคำร้องเปล่าด้านบน', 'file')}`;
}

/** กล่อง “ยื่นแล้ว” ในบัตรคำร้อง: สวิตช์ → คำสั่งศาล (วันที่สั่ง + ข้อความ) · วันที่ยื่น = วันที่ลงในคำร้องฉบับนั้น (ช่องวันที่ด้านล่าง) ไม่มีช่องแยก */
function motionFiledBox(i, x) {
  const word = esc(x.kind || 'คำร้อง'), dd = motionDateOf(S.c, x);
  const when = dd.d ? longDate(dd) : '';
  return `<div class="motion-filed">
    <div class="mf-top"><label class="chk sw"><input type="checkbox" role="switch" data-onchange="toggleMotionFiled" data-i="${i}"${x.filed ? ' checked' : ''}><span>ยื่น${word}ฉบับนี้แล้ว${x.filed && when ? ` — วันที่ ${esc(when)}` : ''}</span></label>
      <small class="hint">${x.filed ? `วันที่ยื่น = วันที่ลงใน${word}ฉบับนี้ (แก้ที่ช่อง “วันที่${word}ฉบับนี้” ด้านล่าง) · ` : ''}ยื่นแล้ว = ในหน้าออกเอกสารยังเห็นและเปิดดูได้ แต่ไม่ติ๊กรวมไฟล์ให้เอง (ติ๊กเองได้ ระบบจะเตือนว่ายื่นแล้ว)</small></div>
    ${x.filed ? `<div class="grid mf-grid">
      ${dateFields(`motions.${i}.orderOn`, 'วันที่ศาลมีคำสั่ง', { cls: 's6' })}
      ${field('คำสั่งศาล', `motions.${i}.courtOrder`, { cls: 's12', type: 'textarea', rows: 3, ph: 'เช่น อนุญาต / รวม / สำเนาให้อีกฝ่าย / ให้นัดไต่สวน …' })}</div>` : ''}
  </div>`;
}
/** หมายเรียกพยาน (และเอกสารอื่นที่ไม่มีบัตรของตัวเอง): ติ๊กว่ายื่นศาลแล้ว — c.filedDocs[docId] */
actions.toggleDocFiled = (el) => {
  const id = el.dataset.id; if (!id) return;
  const f = (S.c.filedDocs ||= {});
  if (el.checked) f[id] = true; else delete f[id];
  rerender(); hooks.changed();
};
actions.toggleMotionFiled = (el) => {
  const m = (S.c.motions || [])[Number(el.dataset.i)];
  if (!m) return;
  m.filed = el.checked;
  rerender(); hooks.changed();
};

function typistRoleHint(x) {
  const r = String(x?.typistRole || '').trim();
  const by = !r || r === 'ทนายความ' ? motionFilerCounsel(S.c, x) : null;
  if (by) return `ใช้ชื่อทนายความที่เป็นผู้ยื่นฉบับนี้ (${filerFullName(by)}) โดยอัตโนมัติ`;
  if (r === 'จำเลย' || r === 'โจทก์') {
    const n = String(x?.typistRoleNo || '').trim();
    if (n) return `ใช้ชื่อ${r}ลำดับที่ ${n} ในสำนวน เป็นผู้เรียงและเขียนหรือพิมพ์ — พิมพ์ “${r}ที่ ${n}”`;
    return `ใช้ชื่อ${r}คนแรกในสำนวน เป็นผู้เรียงและเขียนหรือพิมพ์ — ใส่ลำดับในช่อง “ที่” ถ้าเป็น${r}คนอื่น เช่น ${r}ที่ ๒`;
  }
  if (r === DEFENDANT_SELF_COMPOSER) return 'จำเลยเรียงและเขียนหรือพิมพ์เอง — ใช้ชื่อจำเลยคนแรก และป้ายท้ายเอกสารเป็น «จำเลยผู้เรียงและเขียนหรือพิมพ์»';
  if (r === 'โจทก์') return 'ใช้ชื่อโจทก์คนแรกในสำนวน เป็นผู้เรียงและเขียนหรือพิมพ์';
  if (r === 'ผู้รับมอบอำนาจ') return 'ใช้ชื่อผู้รับมอบอำนาจจากผู้ยื่นคำร้องหรือใบมอบอำนาจ เป็นผู้เรียงและเขียนหรือพิมพ์';
  if (r === 'ผู้ร้อง') return 'ใช้ชื่อผู้ยื่นคำร้องฉบับนี้ (หรือผู้ร้องคนแรกในสำนวน) เป็นผู้เรียงและเขียนหรือพิมพ์ — ป้าย «ผู้ร้อง ผู้เรียงและเขียนหรือพิมพ์»';
  if (['โจทก์ร่วม', 'จำเลยร่วม', 'ผู้ร้องสอด', 'ผู้คัดค้าน', 'ผู้แทนโดยชอบธรรม'].includes(r)) return `ใช้ชื่อผู้ยื่นฉบับนี้ถ้าเป็น${r} ไม่งั้นใช้คู่ความที่ตั้งฐานะ “${r}” ไว้ในหน้าคู่ความ — ป้าย «${r}ผู้เรียงและเขียนหรือพิมพ์»`;
  if (r === 'ทนายความ') {
    return S.c.counsel?.enabled
      ? 'ใช้ชื่อทนายความจากหน้า “ผู้เรียงพิมพ์ / ทนายความ”'
      : 'ยังไม่มีชื่อทนายความในสำนวน — จะเว้นช่องไว้ให้เขียนเอง';
  }
  return S.c.counsel?.enabled
    ? 'ตอนนี้อัตโนมัติใช้ชื่อทนายความ — เปลี่ยนเป็นจำเลยได้ถ้าฉบับนี้ให้จำเลยเป็นผู้เรียงพิมพ์'
    : 'ตอนนี้อัตโนมัติใช้ชื่อฝั่งยื่นหรือชื่อที่ระบุในหน้า “ผู้เรียงพิมพ์ / ทนายความ”';
}

/** ป้ายลงชื่อที่ใช้ตัดสินว่าใส่ลำดับได้: ที่เลือกเอง หรือ (อัตโนมัติ) สถานะผู้ยื่น */
/** ช่องลำดับใต้ตัวเลือกของตัวเอง: “ลำดับ (โจทก์ที่ / จำเลยที่) ที่ [เช่น 2]” */
const roleNoUnder = (path, value, role) => (roleNoField(path, value, role) ? `<div class="role-no-row"><span>ลำดับ (โจทก์ที่ / จำเลยที่)</span>${roleNoField(path, value, role)}</div>` : '');
const sigRoleForNo = (x) => String(x?.sigRole || '').trim() || String(x?.filerRole || '').trim() || 'ผู้ร้อง';
function motionClosingFields(i, x) {
  const on = x.closingOff !== true;
  const text = x.closingText || '';
  return `<div class="motion-closing s12">
    <label class="chk sw"><input type="checkbox" role="switch" data-onchange="toggleMotionClosing" data-i="${i}"${on ? ' checked' : ''}><span>บรรทัดปิดท้าย</span></label>
    ${on
      ? `<label class="f"><span>ข้อความบรรทัดปิดท้าย</span><input data-bind="motions.${i}.closingText" value="${esc(text)}" placeholder="ขอศาลได้โปรดอนุญาต" maxlength="200"><small class="hint">ว่างไว้ใช้ข้อความมาตรฐาน «ขอศาลได้โปรดอนุญาต» — ปิดสวิตช์ถ้าไม่ต้องการบรรทัดนี้</small></label>`
      : `<p class="hint closing-off-note">ปิดไว้แล้ว จะไม่มีบรรทัดนี้ในเอกสาร</p>`}
    <div class="motion-attach"><button type="button" class="btn outline" data-act="motionAttach" data-id="${esc(x.id)}">${icon('plus', { size: 16 })}<span>เอกสารแนบท้าย${esc((x.kind || 'คำร้อง').trim())}</span></button>
      <small class="hint">อัปโหลดไฟล์ในแฟ้มเอกสาร ระบบประทับ “เอกสารแนบท้าย${esc((x.kind || 'คำร้อง').trim())}หมายเลข …” ที่ด้านบนของแต่ละฉบับ เรียงเลขตามลำดับไฟล์</small></div>
    <div class="motion-sigs">
      <div class="motion-sig-col"><div class="f"><span>ลงชื่อผู้ยื่น</span><input type="text" readonly value="${esc(motionSignerLabel(S.c, x))}" aria-label="ป้ายลงชื่อผู้ยื่น"><small class="hint">ป้ายใต้ช่องลงชื่อ = ผู้ร้อง / ผู้แถลง / ผู้ขอ ตามประเภทเอกสาร ต่อด้วยสถานะที่เลือกไว้ด้านบน (เช่น ผู้ร้อง / ทนายความจำเลย) — เปลี่ยนได้ที่ช่อง “สถานะ”</small></div></div>
      <div class="motion-sig-col">${select('ผู้เรียงและเขียนหรือพิมพ์', `motions.${i}.typistRole`, TYPIST_ROLE_CHOICES, { value: x.typistRole || '', rerender: true, hint: typistRoleHint(x) })}${roleNoUnder(`motions.${i}.typistRoleNo`, x.typistRoleNo, x.typistRole)}</div>
    </div>
  </div>`;
}
actions.motionAttach = (el) => { S.ui.lfParent = `motion:${el.dataset.id}`; actions.goTab({ dataset: { tab: 'files' } }); setTimeout(() => (document.getElementById(`lf-a-motion:${el.dataset.id}`) || document.getElementById('lf-attach'))?.scrollIntoView({ block: 'center' }), 400); };
actions.toggleMotionClosing = (el) => {
  const i = Number(el.dataset.i);
  const m = (S.c.motions || [])[i];
  if (!m) return;
  m.closingOff = !el.checked;
  rerender(); hooks.changed();
};

const tplData = () => S.data.templates || { motions: [], answers: [], settlements: [] };
// ฝั่งจำเลย: แม่แบบของจำเลยขึ้นก่อน และซ่อนแม่แบบที่โจทก์เป็นผู้ขอ (ข้อความขึ้นต้น “โจทก์ได้/ขอ/จึง…” หรือ “ผู้ร้องเป็นโจทก์”)
// (แม่แบบเดิมทั้งหมดเขียนในน้ำเสียงโจทก์/ผู้ร้อง หรือเป็นเรื่องส่งหมายถึงจำเลย — ถ้าข้อความพูดถึง “โจทก์/ผู้ร้อง/ผู้ขอ” หรือ “ส่งหมาย/คำบังคับ” ถือเป็นของฝั่งโจทก์ ไม่ให้ฝั่งจำเลยเลือกโดยไม่ตั้งใจ)
const PLAINTIFF_ONLY = /โจทก์|ผู้ร้อง|ผู้ขอ|ส่งหมาย|หมายเรียกและสำเนา|คำบังคับ/;
const tplMotions = () => [...(sideOf(S.c) === 'defendant' ? DEF_MOTIONS : []), ...(tplData().motions || []).filter((x) => sideOf(S.c) !== 'defendant' || !PLAINTIFF_ONLY.test(`${x.title} ${x.text}`))].filter((x) => x.caseType === 'any' || x.caseType === S.c.type);
actions.addMotionTpl = () => {
  const tpl = tplMotions().find((x) => x.id === document.getElementById('motion-tpl')?.value);
  if (!tpl) return hooks.toast('เลือกแม่แบบก่อน');
  S.c.motions.push({ id: uid(), kind: tpl.kind, title: tpl.title, text: tpl.text });
  rerender(); hooks.changed(); hooks.toast('เพิ่มคำร้องแล้ว — กรอกช่องสีเหลือง');
};

// ===================== 8.5) คำให้การจำเลย & สัญญาประนีประนอมยอมความ =====================
function tabExtras() {
  const c = S.c, T = tplData();
  const ans = (T.answers || []).filter((x) => x.caseType === c.type);
  const sets = (T.settlements || []).filter((x) => x.caseType === c.type);
  const dfs = defendants(c);
  const hasAns = !!(c.answer?.text || '').trim(), nCl = (c.settlement?.clauses || []).filter((x) => (x.text || '').trim()).length;
  return `${pageHead('คำให้การ · สัญญาประนีประนอม · อุทธรณ์ · ฎีกา', 'เปิดสวิตช์เฉพาะเอกสารที่จะใช้ในคดีนี้ กล่องที่ปิดอยู่จะยุบเหลือหัวข้อ — คำให้การจำเลย (แบบ ๑๑) สัญญาประนีประนอมยอมความ (แบบ ๒๙) อุทธรณ์ (๓๒ + ๓๓) คำแก้อุทธรณ์ (๓๔ + ๓๕) ฎีกา (๓๖ + ๓๗) คำแก้ฎีกา (๓๘ + ๓๙)')}
  ${varsPanel(true)}
  ${docPanel(c, 'answer', 'คำให้การจำเลย (แบบ ๑๑)', hasAns ? 'มีข้อความคำให้การอยู่แล้ว แต่ยังไม่ออกในชุด' : 'ยังไม่ได้ใช้', `
    ${group('จำเลยและแม่แบบ', `
      <label class="f s6"><span>จำเลยผู้ให้การ</span><select data-bind="answer.defendantId" data-rerender="1">${dfs.map((d) => `<option value="${esc(d.id)}" ${c.answer.defendantId === d.id ? 'selected' : ''}>${esc(partyLabel(c, d))}: ${esc(partyName(d))}</option>`).join('')}</select></label>
      <label class="f s6"><span>แม่แบบ</span><select id="ans-tpl"><option value="">เลือกแม่แบบคำให้การ…</option>${ans.map((x) => `<option value="${esc(x.id)}">${esc(x.title)}</option>`).join('')}</select></label>
      <div class="f s12"><div><button class="btn outline" data-act="useAnswerTpl">ใช้แม่แบบนี้ (แทนที่ข้อความ)</button></div></div>`)}
    ${group('วันที่', docDateField('answer', 'วันที่ยื่นคำให้การ'))}
    ${group('ข้อความ', field('ข้อความคำให้การ (แยกข้อด้วยบรรทัดว่าง)', 'answer.text', { cls: 's12', type: 'textarea', rows: 9 }))}
    ${group('ผู้เรียงและเขียนหรือพิมพ์', select('', 'answer.typistRole', TYPIST_ROLE_CHOICES, { value: c.answer.typistRole || '', rerender: true, hint: typistRoleHint(c.answer), aria: 'ผู้เรียงและเขียนหรือพิมพ์', cls: 's12' }))}${roleNoUnder('answer.typistRoleNo', c.answer.typistRoleNo, c.answer.typistRole)}`)}
  ${docPanel(c, 'settlement', 'สัญญาประนีประนอมยอมความ (แบบ ๒๙)', nCl ? `มีข้อตกลง ${nCl} ข้ออยู่แล้ว แต่ยังไม่ออกในชุด` : 'ยังไม่ได้ใช้', `
    ${group('แม่แบบ', `
      <label class="f s8"><span>แม่แบบ</span><select id="set-tpl"><option value="">เลือกแม่แบบสัญญา…</option>${sets.map((x) => `<option value="${esc(x.id)}">${esc(x.title)}</option>`).join('')}</select></label>
      <div class="f s4 f-end"><button class="btn outline" data-act="useSettlementTpl">ใช้แม่แบบนี้</button></div>
      ${field('เรื่อง', 'settlement.subject', { cls: 's12', ph: 'เช่น ผิดสัญญากู้ยืมเงิน' })}
      ${docDateField('settlement', 'วันที่ทำสัญญา')}`)}
    <section class="grp"><div class="grp-t">ข้อตกลง</div>${itemEditor('settlement.clauses', 'ข้อ', 'ยังไม่มีข้อตกลง — เลือกแม่แบบด้านบน หรือกด “เพิ่มข้อตกลง”')}
      <div class="toolbar foot"><button class="btn outline" data-act="addItem" data-list="settlement.clauses">${icon('plus', { size: 16 })}เพิ่มข้อตกลง</button></div></section>`)}
  ${appealPanel(c)}
  ${['appealReply', 'supreme', 'supremeReply'].map((k) => appealOtherPanel(c, k)).join('')}`;
}
/** กล่องเอกสารที่มีสวิตช์ “ออกในชุดเอกสาร”: ปิดอยู่ = ยุบเหลือหัวข้อ + สถานะสั้น ๆ (เปิดสวิตช์แล้วค่อยกางฟอร์ม) — จอมือถือไม่ต้องเลื่อนผ่านฟอร์มที่ไม่ใช้ */
function docPanel(c, key, title, offNote, body) {
  const on = !!c.docs?.[key];
  const sw = check(on ? 'ออกในชุดเอกสาร' : 'เปิดใช้', `docs.${key}`, { rerender: true, sw: true });
  if (!on) return `<div class="panel off"><h3>${title}<span class="grow"></span>${sw}</h3><p class="hint panel-note">${esc(offNote)} — เปิดสวิตช์เพื่อกรอกและออกในชุดเอกสาร</p></div>`;
  return `<div class="panel"><h3>${title}<span class="grow"></span>${sw}</h3>${body}</div>`;
}

// ---- อุทธรณ์ (แบบ ๓๒) + ท้ายอุทธรณ์ (แบบ ๓๓): ผู้อุทธรณ์ = คู่ความฝั่งที่เปิดอยู่ (เลือกบางคนได้) ----
const appealTemplates = (c) => APPEALS.filter((x) => (x.caseType === 'any' || x.caseType === c.type) && (x.side === 'any' || x.side === sideOf(c)));
const thDateLong = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
function appealPanel(c) {
  const ap = c.appeal || {};
  const side = sideOf(c), filers = side === 'defendant' ? defendants(c) : plaintiffs(c);
  const tpls = appealTemplates(c);
  const cur = tpls.find((x) => x.id === ap.templateId);
  const due = appealDue(ap.readDate);
  const dueDays = due ? Math.ceil((new Date(due + 'T00:00:00') - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00')) / 86400000) : null;
  const ids = Array.isArray(ap.partyIds) ? ap.partyIds : [];
  const offNote = (ap.text || '').trim() ? 'มีข้อความอุทธรณ์อยู่แล้ว แต่ยังไม่ออกในชุด' : due ? `ยังไม่ได้ใช้ · ครบกำหนดยื่น ${thDateLong(due)}` : 'ยังไม่ได้ใช้';
  return docPanel(c, 'appeal', 'อุทธรณ์ (แบบ ๓๒) + ท้ายอุทธรณ์ (แบบ ๓๓)', offNote, `
    <p class="hint panel-note">ผู้อุทธรณ์คือ${side === 'defendant' ? 'จำเลย' : 'โจทก์'}ในคดีนี้ · ยื่นต่อศาลชั้นต้นภายในหนึ่งเดือนนับแต่วันอ่านคำพิพากษา/คำสั่ง (ป.วิ.พ. มาตรา 229)${due ? ` — <b>ครบกำหนด ${esc(thDateLong(due))}</b>${dueDays < 0 ? ` ${badge(`พ้นกำหนดแล้ว ${-dueDays} วัน`, 'err')}` : dueDays <= 7 ? ` ${badge(`เหลือ ${dueDays} วัน`, 'warn')}` : ` (เหลือ ${dueDays} วัน)`}` : ''}</p>
    ${chargeAmountFields('appeal', { title: 'ข้อหาและทุนทรัพย์ในอุทธรณ์', amountHint: 'ว่างไว้ = ใช้ค่าจากหน้าข้อมูลคดี · สตางค์แสดงสองหลัก' })}
    ${group('คัดค้านอะไร', `
      ${field('คัดค้าน', 'appeal.against', { cls: 's6', list: 'dl-appeal-against', ph: 'คำพิพากษา / คำสั่ง' })}<datalist id="dl-appeal-against">${APPEAL_AGAINST.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      ${field('ลงวันที่ (วันที่คำพิพากษา/คำสั่ง)', 'appeal.decisionDate', { cls: 's3', type: 'date' })}
      ${field('ที่ได้อ่านเมื่อวันที่', 'appeal.readDate', { cls: 's3', type: 'date', rerender: true, hint: 'ใช้นับกำหนดยื่นหนึ่งเดือน' })}
      ${field('ยื่นต่อศาล (ถ้าต้องการระบุในประโยคนำ)', 'appeal.toCourt', { cls: 's6', ph: 'เช่น ศาลอุทธรณ์ภาค 3' })}
      ${field('จำนวนสำเนาอุทธรณ์ (ท้ายอุทธรณ์)', 'appeal.copies', { cls: 's3', inputmode: 'numeric' })}
      ${docDateField('appeal', 'วันที่ยื่นอุทธรณ์')}
      ${c.counsel?.enabled ? '' : field('ผู้เรียงและเขียนหรือพิมพ์ (ว่าง = ผู้อุทธรณ์คนแรก)', 'author', { cls: 's6', ph: 'เช่น นายสมชาย ใจดี', hint: 'ช่องเดียว คนเดียวกัน — ใช้ร่วมกับคำร้อง/คำฟ้อง/คำให้การ' })}`)}
    ${c.counsel?.enabled ? `<p class="hint panel-note">ผู้เรียงและเขียนหรือพิมพ์ท้ายอุทธรณ์ = ทนายความ (${esc([c.counsel.prefix, c.counsel.first].filter(Boolean).join('') + (c.counsel.last ? ' ' + c.counsel.last : ''))}) — แก้ที่หน้า “ผู้เรียงพิมพ์ / ทนายความ”</p>` : ''}
    ${filers.length > 1 ? group('ผู้อุทธรณ์ (ไม่เลือก = ทุกคน)', filers.map((d) => `<div class="f s4"><label class="chk"><input type="checkbox" data-act="toggleAppellant" data-id="${esc(d.id)}" ${ids.includes(d.id) ? 'checked' : ''}><span>${esc(partyLabel(c, d))}: ${esc(partyName(d))}</span></label></div>`).join('')) : ''}
    ${group('แม่แบบ', `
      <label class="f s8"><span>แม่แบบอุทธรณ์</span><select id="apl-tpl">${tpls.map((x) => `<option value="${esc(x.id)}" ${x.id === ap.templateId ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label>
      <div class="f s4 f-end"><button class="btn outline" data-act="useAppealTpl">ใช้แม่แบบนี้ (แทนที่ข้อความ)</button></div>
      ${cur?.note ? `<div class="f s12"><div class="caution">${icon('alert', { size: 18 })}<div>${esc(cur.note)}</div></div></div>` : ''}
      ${cur?.refs?.length ? `<div class="f s12"><small class="hint">อ้างอิง: ${esc(cur.refs.join(' · '))} — เลขมาตรา/ฎีกาในแม่แบบยังไม่ผ่านการตรวจกับแหล่งทางการ ตรวจก่อนยื่น</small></div>` : ''}`)}
    ${group('ข้อความ', field('ข้อความอุทธรณ์ (แยกข้อด้วยบรรทัดว่าง — บรรทัดแรกของแต่ละข้อใช้เป็นหัวข้อได้ · ข้อย่อย 3.1 / (1) ขึ้นบรรทัดใหม่)', 'appeal.text', { cls: 's12', type: 'textarea', rows: 16 }))}
    <p class="hint">ท้ายอุทธรณ์ (แบบ ๓๓) ใช้ชื่อทนายความจากหน้า “ผู้เรียงพิมพ์ / ทนายความ” เป็นผู้เรียง (ไม่มีทนาย = ชื่อผู้เรียงที่ระบุไว้ในหน้านั้น หรือผู้อุทธรณ์คนแรก) และระบบออกให้พร้อมกันเป็นอีกหนึ่งหน้า</p>`);
}
/** ตัวเลือกผู้ยื่น (เมื่อฝั่งนี้มีหลายคน) — ใช้ร่วมกันทุกแบบชั้นอุทธรณ์/ฎีกา */
const appealWho = (c, key, title) => {
  const list = sideOf(c) === 'defendant' ? defendants(c) : plaintiffs(c), ids = Array.isArray(c[key]?.partyIds) ? c[key].partyIds : [];
  return list.length > 1 ? group(`${title} (ไม่เลือก = ทุกคน)`, list.map((d) => `<div class="f s4"><label class="chk"><input type="checkbox" data-act="toggleAppellant" data-key="${key}" data-id="${esc(d.id)}" ${ids.includes(d.id) ? 'checked' : ''}><span>${esc(partyLabel(c, d))}: ${esc(partyName(d))}</span></label></div>`).join('')) : '';
};
/** คำแก้อุทธรณ์ (๓๔+๓๕) · ฎีกา (๓๖+๓๗) · คำแก้ฎีกา (๓๘+๓๙) */
function appealOtherPanel(c, key) {
  const F = APPEAL_FORMS[key], n = F.noun, a = c[key] || {}, due = key === 'supreme' ? appealDue(a.readDate) : null;
  const text = (a.text || '').trim();
  return docPanel(c, key, `${n} (แบบ ${F.no[0]}) + ท้าย${n} (แบบ ${F.no[1]})`, text ? `มีข้อความ${n}อยู่แล้ว แต่ยังไม่ออกในชุด` : 'ยังไม่ได้ใช้', `
    <p class="hint panel-note">${F.signer}คือ${sideOf(c) === 'defendant' ? 'จำเลย' : 'โจทก์'}ในคดีนี้${key === 'supreme' ? ` · กำหนดยื่นหนึ่งเดือนนับแต่วันอ่านคำพิพากษาศาลอุทธรณ์${due ? ` — <b>ครบกำหนด ${esc(thDateLong(due))}</b>` : ''}` : ' · ตรวจกำหนดยื่นจากวันที่ได้รับสำเนา'}</p>
    ${F.reply ? group(`${F.reply}ที่แก้`, field(`ได้รับสำเนา${F.reply}ของ`, `${key}.of`, { cls: 's12', ph: appealOpponent({ ...c, [key]: {} }, key), hint: 'ว่างไว้ = ชื่ออีกฝ่ายในสำนวน' }))
    : `${chargeAmountFields(key, { title: `ข้อหาและทุนทรัพย์ใน${n}`, amountHint: 'ว่างไว้ = ใช้ค่าจากหน้าข้อมูลคดี · สตางค์แสดงสองหลัก' })}
    ${group('คัดค้านอะไร', `
      ${field('คัดค้าน', `${key}.against`, { cls: 's6', ph: 'คำพิพากษา / คำสั่ง' })}
      ${field('ของศาล', `${key}.toCourt`, { cls: 's6', ph: 'ศาลอุทธรณ์ / ศาลอุทธรณ์ภาค 5', hint: 'ว่างไว้ = พิมพ์ “ศาลอุทธรณ์” ตามแบบ' })}
      ${field('ลงวันที่ (วันที่คำพิพากษา/คำสั่ง)', `${key}.decisionDate`, { cls: 's4', type: 'date' })}
      ${field('ที่ได้อ่าน (เว้นว่างได้)', `${key}.readNote`, { cls: 's4', ph: 'เช่น ให้คู่ความฟัง' })}
      ${field('เมื่อวันที่', `${key}.readDate`, { cls: 's4', type: 'date', rerender: true, hint: 'ใช้นับกำหนดยื่นหนึ่งเดือน' })}`)}`}
    ${group('วันที่และสำเนา', `${docDateField(key, `วันที่ยื่น${n}`)}
      ${field(`จำนวนสำเนา${n}`, `${key}.copies`, { cls: 's4', inputmode: 'numeric', hint: 'ระบบออกชุดสำเนาให้ตามจำนวนนี้' })}
      ${c.counsel?.enabled ? '' : field('ผู้เรียงและเขียนหรือพิมพ์', 'author', { cls: 's8', ph: 'เช่น นายสมชาย ใจดี', hint: `ว่าง = ${F.signer}คนแรก · ใช้ร่วมกับเอกสารอื่นในคดี` })}`)}
    ${appealWho(c, key, F.signer)}
    ${group('ข้อความ', field(`ข้อความ${n} (แยกข้อด้วยบรรทัดว่าง · ข้อย่อย 3.1 / (1) ขึ้นบรรทัดใหม่)`, `${key}.text`, { cls: 's12', type: 'textarea', rows: 14 }))}
    <p class="hint">ท้าย${n} (แบบ ${F.no[1]}) ออกให้พร้อมกันเป็นอีกหนึ่งหน้า</p>`);
}
actions.useAppealTpl = () => {
  const tpl = appealTemplates(S.c).find((x) => x.id === document.getElementById('apl-tpl')?.value);
  if (!tpl) return hooks.toast('เลือกแม่แบบก่อน');
  S.c.appeal.text = tpl.text;
  S.c.appeal.templateId = tpl.id;
  if (tpl.against) S.c.appeal.against = tpl.against;
  S.c.docs.appeal = true; rerender(); hooks.changed(); hooks.toast('ใส่ข้อความอุทธรณ์แล้ว — กรอกช่องสีเหลืองในกล่อง “ช่องข้อมูลที่ต้องกรอก”');
};
actions.toggleAppellant = (el) => {
  const id = el.dataset.id, a = S.c[el.dataset.key || 'appeal'];
  a.partyIds = Array.isArray(a.partyIds) ? a.partyIds : [];
  a.partyIds = a.partyIds.includes(id) ? a.partyIds.filter((x) => x !== id) : [...a.partyIds, id];
  rerender(); hooks.changed();
};
actions.useAnswerTpl = () => {
  const tpl = (tplData().answers || []).find((x) => x.id === document.getElementById('ans-tpl')?.value);
  if (!tpl) return hooks.toast('เลือกแม่แบบก่อน');
  S.c.answer.text = tpl.text;
  if (!S.c.answer.defendantId) S.c.answer.defendantId = defendants(S.c)[0]?.id || '';
  S.c.docs.answer = true; rerender(); hooks.changed();
};
actions.useSettlementTpl = () => {
  const tpl = (tplData().settlements || []).find((x) => x.id === document.getElementById('set-tpl')?.value);
  if (!tpl) return hooks.toast('เลือกแม่แบบก่อน');
  S.c.settlement.templateId = tpl.id;
  S.c.settlement.subject = tpl.subject || S.c.settlement.subject;
  S.c.settlement.clauses = tpl.clauses.map((text) => ({ id: uid(), text }));
  S.c.docs.settlement = true; rerender(); hooks.changed();
};
actions.motionFilerRole = (el) => {
  const i = +el.dataset.i, m = S.c.motions[i];
  if (!m) return;
  m.filerRole = el.value;
  const name = filerFullName({ prefix: m.filerPrefix, first: m.filerFirst, last: m.filerLast, name: m.filerName });
  const autoNames = [defaultFilerNameFor('จำเลย', S.c), defaultFilerNameFor('โจทก์', S.c)].filter(Boolean);
  const wasAuto = !name || autoNames.includes(name);
  if (wasAuto && (m.filerRole === 'จำเลย' || m.filerRole === 'โจทก์')) {
    const f = autoFilerForRole(m.filerRole, S.c);
    if (f) applyFilerToMotion(m, f, { filerProfileId: m.filerProfileId || '' });
  } else if (wasAuto && filerNeedsPrincipal(m.filerRole)) {
    // ผู้รับมอบอำนาจ / ผู้แทนโดยชอบธรรม / ทนาย: ชื่อและรายละเอียดต้องเป็นของผู้ยื่นเอง ไม่ใช่ของคู่ความ
    // ล้างข้อมูลคู่ความที่เติมไว้ แล้วย้ายชื่อคู่ความไปเป็น “ผู้มอบอำนาจ / ผู้แทนของ”
    const partyWas = name;
    Object.assign(m, { filerName: '', filerPrefix: 'นาย', filerFirst: '', filerLast: '', filerIdCard: '', filerAge: '', filerOccupation: '', filerPhone: '', filerEmail: '', filerProfileId: '', filerEthnicity: '', filerNationality: '', filerFax: '', filerBirth: '', filerAddress: emptyFilerAddress() });
    if (!String(m.filerPrincipal || '').trim()) m.filerPrincipal = defaultPrincipalFor(m.filerRole, S.c) || partyWas || '';
    // ทนายความฝั่งเดียวกับสำนวน: เติมชื่อและรายละเอียดจากหน้า “ผู้เรียงพิมพ์ / ทนายความ” ให้เลย
    const cn = S.c.counsel;
    if (m.filerRole === (sideOf(S.c) === 'defendant' ? 'ทนายจำเลย' : 'ทนายโจทก์') && cn?.enabled && (cn.first || cn.last)) {
      const f = filerFromPerson({ kind: 'counsel', data: cn }, m.filerRole);
      if (f) applyFilerToMotion(m, { ...f, role: m.filerRole, principal: m.filerPrincipal }, { filerProfileId: '', filerAutoFrom: '' });
    }
  } else if (wasAuto) {
    m.filerName = defaultFilerNameFor(m.filerRole, S.c) || '';
  }
  if (filerNeedsPrincipal(m.filerRole) && !String(m.filerPrincipal || '').trim()) {
    m.filerPrincipal = defaultPrincipalFor(m.filerRole, S.c);
  }
  rerender(); hooks.changed();
};
actions.addMotion = () => { S.c.motions.push({ id: uid(), title: '', text: '' }); rerender(); hooks.changed(); };
actions.dupMotion = (el) => {
  const i = +el.dataset.i, src = S.c.motions[i]; if (!src) return;
  const copy = { ...structuredClone(fillAmendMotion(S.c, src, S.idx)), id: uid(), date: {} }; delete copy.amendId; // ฉบับใหม่: ข้อความเดิม วันที่ว่าง (ใส่วันของฉบับใหม่เอง)
  S.c.motions.splice(i + 1, 0, copy); rerender(); hooks.changed();
  notify?.({ message: `ทำสำเนาฉบับที่ ${i + 1} แล้ว — ใส่วันที่ของฉบับใหม่`, type: 'success' });
};
actions.sortMotions = () => { S.c.motions = sortMotionsByDate(S.c); rerender(); hooks.changed(); };
actions.delMotion = (el) => { S.c.motions.splice(+el.dataset.i, 1); rerender(); hooks.changed(); };
actions.snipMotion = (el) => {
  const s = snippetById(el.parentElement?.querySelector('select')?.value || '');
  if (!s) return;
  const m = S.c.motions[+el.dataset.i];
  m.text = fillAmendMotion(S.c, m, S.idx).text;
  m.text = (m.text ? m.text + '\n\n' : '') + s.text;
  rerender(); hooks.changed();
};
// ===================== 9) ออกเอกสาร =====================
const REQUIRED = () => {
  const c = S.c, sm = serviceMode(c);
  if (sideOf(c) === 'defendant') {
    // ฝั่งจำเลย: ไม่มีคำฟ้อง/คำขอท้ายฟ้อง/เอกสารแนบ/หมายนัดไต่สวน — ขั้นต่ำคือคำให้การ (หรือคำแถลงสู้คดี) และบัญชีพยานของจำเลย
    return [
      { label: 'คำให้การจำเลย', tab: 'extras', ok: hasText([{ text: c.answer?.text }]) || c.motions.some((m) => (m.text || '').trim()), note: 'ใส่ข้อความคำให้การ หรือเพิ่มคำแถลงต่อสู้คดี' },
      { label: 'บัญชีพยานจำเลย', tab: 'witness', ok: c.witnesses.some((w) => w.kind === 'person' && (w.name || '').trim()), note: 'ต้องมีพยานบุคคลอย่างน้อย 1 คน (หรือเปิด “จำเลยอ้างตนเองเป็นพยาน”)' },
    ];
  }
  const rows = [
    { label: 'คำฟ้อง', tab: 'complaint', ok: hasText(c.facts) && (c.type === 'civil' || c.charges.length > 0), note: hasText(c.facts) ? (c.type === 'civil' || c.charges.length ? '' : 'ยังไม่ได้เลือกข้อหา') : 'ยังไม่มีข้อเท็จจริง' },
    { label: 'คำขอท้ายคำฟ้อง', tab: 'prayer', ok: hasText(c.prayers), note: hasText(c.prayers) ? '' : 'ยังไม่มีคำขอ' },
    { label: 'คำร้องส่งหมายนอกเขต / ปิดหมาย', tab: 'service', ok: sm !== 'none', note: sm === 'none' ? 'เลือก “ไม่ต้องขอ” ไว้' : '' },
    { label: 'บัญชีพยาน', tab: 'witness', ok: c.witnesses.some((w) => w.kind === 'person' && (w.name || '').trim()), note: 'ต้องมีพยานบุคคลอย่างน้อย 1 คน' },
  ];
  if (plaintiffs(c).length > 1 || defendants(c).length > 1) rows.splice(1, 0, { label: 'เอกสารแนบท้ายคำฟ้อง (รายละเอียดคู่ความหลายคน)', tab: 'parties', ok: c.docs.attachment !== false, note: 'สร้างอัตโนมัติเมื่อมีโจทก์/จำเลยมากกว่าหนึ่งคน' });
  if (c.type === 'criminal') rows.push({ label: 'หมายนัดไต่สวนมูลฟ้อง (ร่าง)', tab: 'summons', ok: c.docs.summons !== false, note: c.hearing.date ? '' : 'ยังไม่ระบุวันนัด' });
  else rows.push({ label: 'หมายเรียกและสำเนาคำฟ้อง (ร่าง)', tab: 'summons', ok: c.docs.summons !== false, note: '' });
  return rows;
};

const ISSUE_ICON = { error: ['err', ix('alertCircle')], warn: ['warn', ix('alert')], info: ['info', ix('info')] };
/** ชนิดเอกสารที่มีอยู่ในชุดตอนนี้ เรียงตามลำดับที่ใช้จริง (จัดเองระดับชนิด/ฉบับ หรือมาตรฐานตามชั้น) พร้อมจำนวนฉบับ */
function presentDocKinds(c) {
  const docs = buildDocuments(c, S.data);
  const counts = new Map();
  const present = [];
  for (const d of docs) {
    const k = docKey(d);
    counts.set(k, (counts.get(k) || 0) + 1);
    if (!present.includes(k)) present.push(k);
  }
  return { order: docOrderKeys(c), present, counts };
}
/** กล่อง “ลำดับเอกสารในชุด”: เลื่อนขึ้น/ลงเป็นชุดเอกสาร (คำร้องทุกฉบับ/หมายเรียกทุกฉบับเลื่อนไปด้วยกัน) — บันทึกใน c.docOrder ใช้กับตัวอย่าง PDF ชุด และ Word */
function docOrderPanel(c) {
  const { present, counts } = presentDocKinds(c);
  if (present.length < 2) return '';
  const custom = hasCustomDocOrder(c);
  const short = (k) => (k === 'witnessExtra' ? 'บัญชีพยาน (เพิ่มเติม)' : (DOC_TYPES.find((d) => d.key === k)?.label || k).replace(/\s*\(.*$/, ''));
  const name = (k) => (k === 'witness' && sideOf(c) === 'defendant' ? 'บัญชีพยานจำเลย' : short(k));
  return `<div class="panel doc-order"><h3>ลำดับเอกสารในชุด<span class="grow"></span>${custom ? '<button type="button" class="btn sm outline" data-act="docOrderReset">คืนลำดับมาตรฐาน</button>' : '<span class="pill">ลำดับมาตรฐาน</span>'}</h3>
    <p class="hint panel-note">เลื่อนทั้งชนิดที่นี่ (คำร้องทุกฉบับไปด้วยกัน) หรือเลื่อนทีละฉบับในรายการด้านล่าง — มีผลกับตัวอย่าง PDF ทั้งชุด ไฟล์ที่อัปโหลด และ Word</p>
    <ol class="do-list">${present.map((k, i) => `<li><span class="do-n">${i + 1}</span><span class="do-t">${esc(name(k))}${counts.get(k) > 1 ? ` <small>(${counts.get(k)} ฉบับ)</small>` : ''}</span>
      <span class="do-act"><button type="button" class="btn sm icon outline" data-act="docOrderMove" data-key="${k}" data-dir="-1" aria-label="เลื่อน ${esc(name(k))} ขึ้น"${i === 0 ? ' disabled' : ''}>${ix('arrowUp', { size: 15 })}</button><button type="button" class="btn sm icon outline" data-act="docOrderMove" data-key="${k}" data-dir="1" aria-label="เลื่อน ${esc(name(k))} ลง"${i === present.length - 1 ? ' disabled' : ''}>${ix('arrowDown', { size: 15 })}</button></span></li>`).join('')}</ol></div>`;
}
actions.docOrderMove = (el) => {
  const key = el.dataset.key, dir = Number(el.dataset.dir);
  const docs = buildDocuments(S.c, S.data);
  const { order, present } = presentDocKinds(S.c);
  const i = present.indexOf(key), j = i + dir;
  if (i < 0 || j < 0 || j >= present.length) return;
  // สลับในรายการชนิดที่มีอยู่ แล้วประกอบกลับเป็นลำดับเต็ม (ชนิดที่ไม่มีในชุดคงตำแหน่งเดิม)
  const swapped = [...present]; [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
  const set = new Set(present); let p = 0;
  S.c.docOrder = order.map((k) => (set.has(k) ? swapped[p++] : k));
  if (Array.isArray(S.c.docItemOrder) && S.c.docItemOrder.length) {
    const ids = movedKindItemOrder(docs, key, dir);
    if (ids) S.c.docItemOrder = ids;
  }
  rerender(); hooks.changed();
};
actions.docOrderReset = () => { S.c.docOrder = []; S.c.docItemOrder = []; rerender(); hooks.changed(); };

function tabExport() {
  const c = S.c;
  const issues = validateCase(c, S.idx);
  const errs = issues.filter((x) => x.level === 'error'), warns = issues.filter((x) => x.level === 'warn'), infos = issues.filter((x) => x.level === 'info');
  const tabNames = { case: 'ข้อมูลคดี', parties: 'คู่ความ', counsel: 'ทนายความ', charges: 'คำฟ้อง', facts: 'คำฟ้อง', complaint: 'คำฟ้อง', prayer: 'คำขอท้ายฟ้อง', witness: 'บัญชีพยาน', extras: 'คำให้การ · อุทธรณ์' };
  const req = REQUIRED(), fsum = filesSummary();
  if (fsum?.rows) req.push({ label: 'ไฟล์พยานเอกสาร', tab: 'files', ok: !fsum.missing.length && !fsum.unstamped, note: fsum.missing.length ? `ยังไม่มีไฟล์ ${fsum.missing.length} จาก ${fsum.rows} หมายเลข` : fsum.unstamped ? `ยังไม่ประทับ ${fsum.unstamped} ไฟล์` : `ครบ ${fsum.rows} หมายเลข · ประทับแล้ว` });
  const reqOk = req.filter((r) => r.ok).length;
  const tone = errs.length ? 'err' : warns.length ? 'warn' : 'ok';
  const issueRow = (x) => `<li><span class="st-ico ${ISSUE_ICON[x.level][0]}" aria-hidden="true">${ISSUE_ICON[x.level][1]}</span><span class="r-main">${esc(x.msg)}</span>
      <span class="r-act"><button class="btn sm outline" data-act="goTab" data-tab="${esc(x.tab)}"><span>ไปที่${tabNames[x.tab] ? ' ' + tabNames[x.tab] : ''}</span>${ix('arrowRight')}</button></span></li>`;
  const issueGroup = (title, list) => list.length ? `<div class="iss-h">${title} <span class="pill ${title === 'ต้องแก้' ? 'err' : 'warn'}">${list.length}</span></div><ul class="rows">${list.map(issueRow).join('')}</ul>` : '';
  const filed = isFiled(c);
  const nSum = witnessSummonsPlan(c).length, nExtra = witnessList(c, 'extra').length, nMot = c.motions.length;
  const postRow = (label, note, n, tab, btn) => `<li><span class="st-ico ${n ? 'ok' : 'todo'}" aria-hidden="true">${n ? ix('check') : ix('circle')}</span>
      <span class="r-main">${esc(label)}<span class="r-note">${esc(note)}</span></span>
      <span class="r-act"><button class="btn sm outline" data-act="goTab" data-tab="${tab}"><span>${btn}</span>${ix('arrowRight')}</button></span></li>`;
  const postPanel = filed ? `<div class="panel post-docs"><h3>${sideOf(c) === 'defendant' ? 'เอกสารหลังรับฟ้อง' : 'เอกสารหลังยื่นฟ้อง'}<span class="grow"></span><span class="pill ok">${esc(filedBadge(c))}</span></h3>
    <p class="hint panel-note">พิมพ์เลขคดีที่ศาลให้บนหัวเอกสารทุกฉบับ — เตรียมหมายเรียกพยาน บัญชีพยานเพิ่มเติม และคำร้อง/คำแถลงได้จากกลุ่มนี้</p>
    <ul class="rows">
      ${postRow('หมายเรียกพยาน (แบบ ๑๖ · ๑๗ · ๑๘)', nSum ? `${nSum} ฉบับ — สร้างอัตโนมัติจากรายการพยาน` : 'ยังไม่มีพยานที่ต้องออกหมายเรียก', nSum, 'witness', nSum ? 'ดู/แก้พยาน' : 'เพิ่มพยาน')}
      ${postRow('บัญชีพยาน (เพิ่มเติม) ครั้งที่ …',nExtra ? `${nExtra} รายการ · อันดับต่อจากบัญชีเดิม` : 'ยังไม่มีพยานเพิ่มเติม', nExtra, 'witness', nExtra ? 'ดู/แก้พยาน' : 'เพิ่มพยาน')}
      ${postRow('คำร้อง / คำแถลง / คำขอ', nMot ? `${nMot} ฉบับ${c.motions.some((m) => m.filed) ? ` · ยื่นแล้ว ${c.motions.filter((m) => m.filed).length} ฉบับ (ยังเปิดดูได้ ไม่ติ๊กรวมไฟล์ให้เอง)` : ''}` : 'ยังไม่มีคำร้องหรือคำแถลง', nMot, 'motions', nMot ? 'ดู/แก้' : 'เพิ่มคำร้อง')}
    </ul>
    <div class="doc-pick">${POST_FILING_KEYS.map((k) => DOC_TYPES.find((d) => d.key === k)).map((d) => check(esc(d.label), `docs.${d.key}`, { rerender: true })).join('')}</div></div>` : '';
  const DEF_NO = ['complaint', 'prayer', 'attachment', 'service', 'summons', 'freeze', 'settlement']; // ฝั่งจำเลยไม่ใช้เอกสารเหล่านี้
  const packTypes = DOC_TYPES.filter((d) => !(filed && POST_FILING_KEYS.includes(d.key)) && !(sideOf(c) === 'defendant' && DEF_NO.includes(d.key)) && !(d.key === 'freeze' && c.type !== 'civil'));
  return `${pageHead('ออกเอกสาร', 'ตรวจความครบถ้วน เลือกชุดเอกสาร แล้วกด “ดู PDF” เพื่อตรวจหน้าตาเอกสารก่อน จากนั้นบันทึกเป็น PDF')}
  <div class="status-bar ${tone}" role="status"><span class="sb-ico" aria-hidden="true">${tone === 'ok' ? ix('checkCircle') : ix('alertCircle')}</span>
    <div class="sb-txt"><div class="big">${errs.length ? `${errs.length} จุดต้องแก้ก่อนยื่น` : warns.length ? `พร้อมออกเอกสาร — มี ${warns.length} ข้อควรตรวจ` : 'พร้อมออกเอกสาร'}</div>
    <div class="hint">เอกสารขั้นต่ำครบ ${reqOk} จาก ${req.length} รายการ</div></div></div>
  ${postPanel}
  <div class="panel"><h3>${sideOf(c) === 'defendant' ? 'เอกสารขั้นต่ำของฝั่งจำเลย' : `${filed ? 'ชุดคำฟ้อง · ' : ''}เอกสารขั้นต่ำสำหรับฟ้อง 1 คดี`}<span class="grow"></span><span class="pill ${reqOk === req.length ? 'ok' : 'warn'}">${reqOk}/${req.length}</span></h3>
    <ul class="rows rows-req">${req.map((r) => `<li><span class="st-ico ${r.ok ? 'ok' : 'todo'}" aria-hidden="true">${r.ok ? ix('check') : ix('circle')}</span>
      <span class="r-main">${esc(r.label)}${r.note ? `<span class="r-note">${esc(r.note)}</span>` : ''}<span class="vh">${r.ok ? ' — พร้อม' : ' — ยังไม่ครบ'}</span></span>
      <span class="r-act"><button class="btn sm ${r.ok ? 'outline' : 'primary'}" data-act="goTab" data-tab="${r.tab}"><span>${r.ok ? 'ดู' : 'ไปกรอก'}</span>${ix('arrowRight')}</button></span></li>`).join('')}</ul></div>
  <div class="panel"><h3>ประเด็นที่ต้องตรวจ</h3>
    ${issues.length ? `${issueGroup('ต้องแก้', errs)}${issueGroup('ควรตรวจ', warns)}
      ${infos.length ? disclose('iss:info', `ข้อมูลเพิ่มเติม (${infos.length})`, `<ul class="rows">${infos.map(issueRow).join('')}</ul>`, { cls: 'iss-fold', open: false }) : ''}`
    : `<ul class="rows"><li><span class="st-ico ok" aria-hidden="true">${ix('check')}</span><span class="r-main">ข้อมูลครบถ้วน ไม่พบประเด็นที่ต้องแก้</span></li></ul>`}</div>
  <div class="panel"><h3>${sideOf(c) === 'defendant' ? 'เลือกเอกสารฝั่งจำเลย' : filed ? 'เลือกเอกสารในชุดคำฟ้อง' : 'เลือกเอกสารในชุด'}</h3>
    <div class="doc-pick">${packTypes.map((d) => check(esc(sideOf(c) === 'defendant' && d.key === 'witness' ? 'บัญชีพยานจำเลย (แบบ ๑๕)' : d.label), `docs.${d.key}`, { rerender: true })).join('')}</div>
    <div class="panel-foot">${check('เอกสารที่มีจำนวนหน้าคี่ เติมกระดาษเปล่าปิดท้าย 1 แผ่น — สั่งพิมพ์หน้า-หลังทั้งชุดแล้วทุกฉบับเริ่มหน้าใหม่ (PDF ทั้งชุด / พิมพ์ทั้งชุด) · คำฟ้อง บัญชีพยาน และคำร้อง เติมให้เสมอแม้ปิดสวิตช์นี้ · เอกสารแนบท้ายคำร้องพิมพ์หน้าเดียว ระบบเว้นด้านหลังว่างให้ทุกหน้า', 'options.duplex', { sw: true })}</div></div>
  ${docOrderPanel(c)}
  <div class="panel"><h3>ดาวน์โหลด</h3>
    <div class="dl-main"><div class="btn-group"><button class="btn primary" data-act="printAll">${ix('print')}<span>ดู PDF ทั้งชุด</span></button>
      <button class="btn outline" data-act="dlWordAll">${ix('fileText')}<span>Word ทั้งชุด</span></button>
      <button class="btn outline" data-act="goTab" data-tab="files">${ix('folder')}<span>zip ทั้งคดี</span></button></div>
      <div class="dl-copybox"><div class="dl-cap">ต้นฉบับ + สำเนา</div>
      <div class="dl-copies"><label class="dl-copies-n"><span>ทั้งหมด</span><input type="number" min="0" max="21" inputmode="numeric" data-bind="options.copySets" data-rerender="1" value="${esc(String(copySets(S.c) || ''))}" aria-label="จำนวนชุดทั้งหมด รวมต้นฉบับ"><span>ชุด</span></label><span class="hint">รวมต้นฉบับ (ฉบับยื่นศาล)</span></div>
      ${copyUseRows(c)}
      <button class="btn outline dl-copies-go" data-act="printCopies">${ix('print')}<span>สร้าง PDF ต้นฉบับ + สำเนา</span></button>
      <p class="hint">PDF ต้นฉบับ + สำเนา: ออกเฉพาะเอกสารที่ติ๊กไว้หน้าชื่อในรายการจัดลำดับด้านล่าง · แต่ละฉบับออกตามจำนวนชุดที่ระบุ (ต้นฉบับ ๑ + สำเนา) ต้นฉบับไม่มีข้อความเพิ่ม · สำเนามี “สำเนาถูกต้อง” ใต้ชื่อเอกสาร เฉพาะหน้าแรกของแต่ละฉบับ เว้นที่ไว้ให้เซ็น · หมายนัด/หมายเรียกไม่มีสำเนา · คำขอท้ายฟ้องต่อท้ายคำฟ้องเสมอ (ทั้งต้นฉบับและสำเนา)</p></div>
      <p class="hint">เปิดดูเอกสารในหน้านี้ได้เลย ไม่ดาวน์โหลดลงเครื่อง — พอตรวจแล้วกด “พิมพ์ / บันทึกเป็น PDF” (ตั้งกระดาษ A4 และปิด “ส่วนหัวและท้ายกระดาษ”)</p></div>
    ${pickBarHtml()}
    <p class="hint dl-order-hint">กดลูกศรเพื่อเลื่อนลำดับก่อนหลัง — ลำดับนี้ใช้กับเลขหน้าชุด ไฟล์รวม และหมายเลขในรายการ</p>
    <div id="doclist"></div>
    <p class="dl-json"><button type="button" class="btn sm ghost" data-act="dlJson">${ix('download')}<span>สำรองข้อมูลคดี (.json)</span></button></p></div>
  ${sharePanel()}`;
}

// ===================== 10) ตำรากฎหมาย =====================
function tabRef() {
  const q = S.ui.refQ.trim().toLowerCase();
  const kinds = [['items', 'ข้อหา / มูลคดี'], ['sections', 'มาตราวิธีพิจารณา'], ['precedents', 'ฎีกา'], ['snippets', 'ข้อความสำเร็จรูป']];
  const LIMIT = 80;
  let html = '', total = 0, empty = 'ไม่พบรายการ';
  // การ์ดผลลัพธ์: ป้ายมาตรา + ชื่อ + (ป้ายสถานะ) / เนื้อหา (ย่อไว้ กด “ดูทั้งหมด”) / ข้อมูลประกอบ
  const card = ({ tag, title, flag = '', text = '', meta = '', extra = '' }) => `<article class="ref-item"><div class="ref-h">${tag ? `<span class="ref-tag">${esc(tag)}</span>` : ''}<b class="ref-t">${esc(title)}</b>${flag}</div>${text ? `<p class="ref-text">${esc(text)}</p>` : ''}${meta ? `<div class="ref-meta">${esc(meta)}</div>` : ''}${extra}${text.length > 220 ? `<button type="button" class="link-btn ref-more" data-act="toggleRef" aria-expanded="false">ดูทั้งหมด</button>` : ''}</article>`;
  if (S.ui.refKind === 'items') {
    const all = S.data.items.filter((it) => !q || `${it.section} ${it.name} ${it.category || ''} ${it.text || ''}`.toLowerCase().includes(q)); total = all.length;
    html = all.slice(0, LIMIT).map((it) => card({ tag: `${S.idx.laws.get(it.lawId)?.short || ''} มาตรา ${it.section}`.trim(), title: it.name, flag: it.verified === false ? badge('ยังไม่ตรวจ', 'err') : '', text: it.text || '', meta: it.penalty || it.limitation || '' })).join('');
  } else if (S.ui.refKind === 'sections') {
    const all = (S.data.procedure.sections || []).filter((s) => !q || `${s.section} ${s.title} ${s.summary}`.toLowerCase().includes(q)); total = all.length;
    html = all.slice(0, LIMIT).map((s) => card({ tag: `${(S.data.procedure.laws || []).find((x) => x.id === s.law)?.short || s.law} มาตรา ${s.section}`, title: s.title, flag: s.verified === false ? badge('ยังไม่ตรวจ', 'err') : '', text: s.summary || '' })).join('');
  } else if (S.ui.refKind === 'precedents') {
    const all = (S.data.precedents || []).filter((p) => !q || `${p.caseNo} ${p.topic} ${p.holding} ${p.itemId}`.toLowerCase().includes(q)); total = all.length;
    empty = 'ยังไม่มีข้อมูลฎีกา';
    html = all.slice(0, LIMIT).map((p) => card({ tag: 'ฎีกา', title: p.caseNo, flag: p.verified === false ? badge('ยังไม่ยืนยัน', 'err') : badge('ตรวจแล้ว', 'ok'), text: p.topic || '', meta: p.holding || '', extra: /^https?:/.test(p.source || '') ? `<a class="lnk ref-src" href="${esc(p.source)}" target="_blank" rel="noopener">แหล่งอ้างอิง${ix('external')}</a>` : '' })).join('');
  } else {
    const all = (S.data.procedure.snippets || []).filter((s) => !q || `${s.title} ${s.text}`.toLowerCase().includes(q)); total = all.length;
    html = all.map((s) => card({ tag: s.docType || '', title: s.title, text: s.text || '', meta: (s.refs || []).join(', ') })).join('');
  }
  const shown = Math.min(total, S.ui.refKind === 'snippets' ? total : LIMIT);
  return `${pageHead('ตำรากฎหมาย', 'ค้นมาตราและข้อความสำเร็จรูปที่ระบบใช้ — รายการป้ายแดง “ยังไม่ตรวจ” ต้องตรวจกับกฎหมายฉบับปัจจุบันก่อนใช้')}
  <div class="toolbar ref-bar"><label class="ref-search">${ix('search')}<input type="search" id="ref-q" data-oninput="setRefQ" value="${esc(S.ui.refQ)}" placeholder="ค้นหา เช่น ชื่อข้อหา เลขมาตรา" aria-label="ค้นหาในตำรากฎหมาย"></label>${seg('@ui.refKind', kinds, { rerender: true, label: 'หมวดข้อมูล' })}</div>
  <div class="ref-count" role="status" aria-live="polite">${total ? `แสดง ${shown} จาก ${total} รายการ${q ? ` ที่ตรงกับ “${esc(S.ui.refQ.trim())}”` : ''}` : ''}</div>
  <div class="ref-list" id="ref-list">${html || `<div class="empty">${ix('search', { size: 22 })}<span>${empty}</span></div>`}</div>`;
}
actions.toggleRef = (el) => { const it = el.closest('.ref-item'); const o = it.classList.toggle('open'); el.setAttribute('aria-expanded', String(o)); el.textContent = o ? 'ย่อ' : 'ดูทั้งหมด'; };
actions.setRefQ = (el) => { S.ui.refQ = el.value; clearTimeout(actions._rt); actions._rt = setTimeout(() => { const keep = el.selectionStart; rerender(); const n = document.getElementById('ref-q'); n?.focus(); n?.setSelectionRange(keep, keep); }, 250); };

// ===================== หน้า: คำฟ้อง (รวมข้อหา + ข้อเท็จจริง) =====================
// ===================== แก้ไขเพิ่มเติมฟ้อง =====================
function amendPanel() {
  const list = amendmentsOf(S.c), a = list.at(-1), civil = S.c.type === 'civil';
  const rule = civil ? 'ป.วิ.พ. ม.180: ยื่นก่อนวันชี้สองสถาน หรือก่อนวันสืบพยานไม่น้อยกว่า 7 วันถ้าไม่มีการชี้สองสถาน เว้นแต่มีเหตุตามมาตรานี้' : 'ป.วิ.อ. ม.163: เมื่อมีเหตุอันควร ยื่นก่อนศาลชั้นต้นมีคำพิพากษา';
  if (!a) return `<div class="panel amend"><h3>แก้ไขเพิ่มเติมฟ้อง</h3>
    <p class="hint panel-note">ยื่นฟ้องไปแล้วต้องแก้ กดปุ่มนี้ก่อนแก้ ระบบเก็บคำฟ้องเดิมไว้ทั้งฉบับ แล้วให้แก้ต่อในหน้านี้ พร้อมร่างคำร้องขอแก้ไขเพิ่มเติมฟ้องให้ · ${rule}</p>
    <div class="toolbar tight"><button type="button" class="btn outline" data-act="startAmend">${icon('plus', { size: 16 })}แก้ไขเพิ่มเติมฟ้อง ครั้งที่ 1</button></div></div>`;
  const view = (id, label, what) => `<button type="button" class="btn sm outline" data-act="pvDoc" data-id="${esc(id)}" aria-label="ดูตัวอย่าง ${esc(what)}">${icon('eye', { size: 15 })}<span>${label}</span></button>`;
  const i = S.c.amendments.indexOf(a), m = amendMotionOf(S.c, a), mi = S.c.motions.indexOf(m);
  const row = (x) => { const mo = amendMotionOf(S.c, x); return `<li><span class="r-main">${esc(amendTitle(x))}${x === a ? ' <span class="pill warn">กำลังแก้</span>' : ''}</span>
      <span class="r-act">${view(`complaintAmend-${x.id}`, 'คำฟ้อง', amendTitle(x))} ${mo ? view(`motion-${mo.id}`, 'คำร้อง', `คำร้องขอแก้ไขเพิ่มเติมฟ้อง ครั้งที่ ${x.round}`) : ''}</span></li>`; };
  return `<div class="panel amend"><h3>แก้ไขเพิ่มเติมฟ้อง</h3>
    <ul class="rows"><li><span class="r-main">คำฟ้องเดิม<span class="r-note">เก็บไว้ตามที่ยื่น ไม่เปลี่ยนตามที่แก้ในหน้านี้</span></span><span class="r-act">${view('complaint', 'คำฟ้อง', 'คำฟ้องเดิม')}</span></li>${list.map(row).join('')}</ul>
    <div class="grid">
      ${field('ครั้งที่', `amendments.${i}.round`, { cls: 's4', rerender: true, ph: 'เว้นว่าง = จุดไข่ปลา' })}
      ${mi >= 0 ? dateFields(`motions.${mi}.date`, 'วันที่แก้ไขเพิ่มเติมฟ้อง', { cls: 's12', fallback: ['motionDate', 'date'], hint: 'พิมพ์บนคำร้องและคำฟ้องฉบับแก้ไขครั้งนี้ · ไม่แก้ = ใช้วันที่ยื่นเอกสาร' }) : ''}
      ${field('เหตุที่ขอแก้ไข', `amendments.${i}.reason`, { cls: 's12', type: 'textarea', rows: 2, ph: 'เช่น โจทก์ตรวจพบภายหลังว่าจำนวนเงินตามสัญญากู้คลาดเคลื่อน', hint: 'ใส่ในคำร้องต่อจากคำว่า “เนื่องจาก”' })}
    </div>
    <p class="hint panel-foot">แก้ข้อหา ข้อเท็จจริง และคำขอท้ายคำฟ้องได้ตามปกติ คำร้องจะระบุข้อความเดิมและข้อความใหม่ให้ · ${rule}${civil ? ' · เพิ่มทุนทรัพย์ต้องตรวจค่าขึ้นศาลที่ต้องเสียเพิ่ม' : ''}</p>
    <div class="toolbar foot"><button type="button" class="btn outline" data-act="startAmend">${icon('plus', { size: 16 })}แก้ไขครั้งถัดไป</button>
      ${m ? '' : '<button type="button" class="btn outline" data-act="addAmendMotion">สร้างคำร้องขอแก้ไขอีกครั้ง</button>'}
      <button type="button" class="btn danger" data-act="cancelAmend">${icon('trash', { size: 15 })}ยกเลิกการแก้ไขครั้งนี้</button></div></div>`;
}
const showAmended = () => { const a = lastAmendment(S.c); S.ui.pvDoc = a ? `complaintAmend-${a.id}` : 'complaint'; rerender(); hooks.changed(); };
actions.startAmend = async () => {
  const prev = lastAmendment(S.c);
  const msg = prev ? `เก็บ ${amendTitle(prev)} ไว้ตามที่เป็นอยู่ตอนนี้ แล้วเริ่มแก้ครั้งถัดไป ฉบับที่เก็บแล้วจะแก้ไม่ได้อีก`
    : `${isFiled(S.c) ? '' : 'คดีนี้ยังไม่ได้กรอกเลขคดี ถ้ายังไม่ได้ยื่นฟ้อง แก้คำฟ้องได้เลยโดยไม่ต้องกดปุ่มนี้ '}ระบบจะเก็บคำฟ้องเดิมไว้ตามที่เป็นอยู่ตอนนี้ การแก้หลังจากนี้จะอยู่ในฉบับแก้ไขเพิ่มเติม`;
  if (!(await confirmBox(msg, { title: 'แก้ไขเพิ่มเติมฟ้อง', okText: 'เริ่มแก้ไข' }))) return;
  startAmendment(S.c, (m) => motionDateOf(S.c, m));
  showAmended();
};
actions.addAmendMotion = () => { addAmendMotion(S.c, lastAmendment(S.c)); rerender(); hooks.changed(); };
actions.cancelAmend = async () => {
  const a = lastAmendment(S.c);
  if (!a || !(await confirmBox('เนื้อหาคำฟ้องจะกลับเป็นฉบับก่อนแก้ครั้งนี้ ส่วนที่แก้ไว้และคำร้องของครั้งนี้จะถูกลบ (ข้อมูลคู่ความและทนายคงตามปัจจุบัน)', { title: 'ยกเลิกการแก้ไขครั้งนี้', okText: 'ยกเลิกการแก้ไข', cancelText: 'ไม่ยกเลิก', danger: true }))) return;
  cancelLastAmendment(S.c); showAmended();
};
/** การ์ดคำร้องขอแก้ไขฟ้อง: เนื้อหาว่าง = ระบบร่างให้จากส่วนที่แก้ */
function amendMotionNote(i, x) {
  if (!x.amendId || !amendmentsOf(S.c).some((a) => a.id === x.amendId)) return '';
  const own = !!(x.text || '').trim();
  return `<div class="f s12"><p class="hint">${own ? 'ใช้ข้อความที่แก้เอง — แก้คำฟ้องเพิ่มแล้วข้อความนี้ไม่เปลี่ยนตาม' : 'เนื้อหาว่าง = ระบบร่างจากส่วนที่แก้ในคำฟ้องให้ ดูได้ในตัวอย่าง'}</p>
    <div><button type="button" class="btn sm outline" data-act="amendMotionText" data-i="${i}">${own ? 'กลับไปใช้ข้อความอัตโนมัติ' : 'นำข้อความมาแก้เอง'}</button></div></div>`;
}
actions.amendMotionText = async (el) => {
  const m = S.c.motions[+el.dataset.i];
  if ((m.text || '').trim()) {
    if (!(await confirmBox('ข้อความที่แก้ไขเองจะถูกแทนด้วยข้อความอัตโนมัติ', { title: 'ใช้ข้อความอัตโนมัติ', okText: 'ใช้ข้อความอัตโนมัติ' }))) return;
    m.text = '';
  } else m.text = fillAmendMotion(S.c, m, S.idx).text;
  rerender(); hooks.changed();
};

const asPart = (html) => html.replace('<h2>', '<h3 class="part">').replace('</h2>', '</h3>');

function tabComplaint() {
  const onTop = isFiled(S.c) || amendmentsOf(S.c).length > 0; // ยังร่างฟ้องอยู่ = เก็บไว้ท้ายหน้า
  return `${pageHead('คำฟ้อง (แบบ ๔)', 'เลือกข้อหาหรือมูลคดี แล้วปรับข้อเท็จจริงเป็น “ข้อ ๑ ๒ …” ตัวอย่างด้านขวาเปลี่ยนตามทันที')}
  ${onTop ? amendPanel() : ''}${asPart(tabCharges())}<hr class="part-sep">${asPart(tabFacts())}${onTop ? '' : amendPanel()}`;
}

// ค่านำหมายเจ้าพนักงาน (อัตราศาลปลายทาง): ค้นจากตารางทางการตามที่อยู่ผู้รับหมาย (จังหวัด/อำเภอ/ตำบล/หมู่) แล้วเก็บ officerFee/officerCourt/officerRemark ไว้ที่คู่ความหรือพยาน — ไม่พบ = ไม่เดา ให้กรอกเอง
const officerAutoTried = new WeakSet();
// ศาลปลายทางของจำเลย: ผลวิเคราะห์เขตอำนาจ (serviceAdvice) → ศาลที่ระบุในคำร้องส่งหมาย → ศาลที่ฟ้อง ; ของพยาน: ศาลปลายทางที่กรอก (ถ้าอยู่นอกเขต) ไม่งั้นศาลที่ฟ้อง
const destCourtOf = (obj) => {
  if (obj?.role) { const r = serviceAdvice(S.c, S.data).rows.find((x) => x.party === obj); return (r?.known && r.dest) || S.c.service?.court || S.c.court || ''; }
  return (obj?.outside && String(obj.destCourt || '').trim()) || S.c.court || '';
};
async function runOfficerLookup(obj, a, quiet) {
  if (!obj) return;
  if (!a?.province || !a?.district || !a?.sub) { if (!quiet) hooks.toast('กรอกจังหวัด อำเภอ/เขต และตำบล/แขวงของที่อยู่ก่อน แล้วกดคำนวณใหม่'); return; }
  try {
    const d = await loadPlaceRows({ province: a.province, amphur: a.district, tambon: a.sub });
    if (!d) return hooks.toast(`ไม่พบอัตราของจังหวัด${a.province} กรอกเอง`);
    const r = lookupServiceFee(d.rows, { amphur: a.district, tambon: a.sub, moo: a.moo, remarks: d.remarks, court: destCourtOf(obj), type: S.c.type === 'civil' ? 'civil' : 'criminal' });
    if (r.fee === null && r.courtMismatch) return hooks.toast(`ตำบลนี้ไม่มีอัตราของ ${destCourtOf(obj)} — ตำบลนี้ส่งหมายโดย ${r.courts.slice(0, 3).join(' · ')}${r.courts.length > 3 ? ' ฯลฯ' : ''} · ตรวจศาลปลายทางให้ตรงหรือกรอกเอง`);
    if (r.fee === null) return hooks.toast(r.ambiguous ? 'ตำบลนี้มีหลายศาลปลายทาง — เลือกศาลที่ฟ้อง/ศาลปลายทางให้ครบ หรือกรอกเอง' : r.candidates.length ? 'ตำบลนี้อัตราต่างกันตามหมู่ที่ — ระบุหมู่ที่ในที่อยู่หรือกรอกเอง' : `ไม่พบอัตราของตำบล${a.sub} อำเภอ${a.district} ในตารางค่านำหมาย — ตรวจชื่อตำบลหรือกรอกเอง`);
    obj.officerFee = r.fee; obj.officerCourt = r.court; obj.officerRemark = r.remark;
    hooks.toast(`พบอัตราค่านำหมาย ${r.fee.toLocaleString('th-TH')} บาท (${r.court || 'ศาลปลายทาง'})`);
    rerender(); hooks.changed();
  } catch (e) { hooks.toast('โหลดตารางอัตราค่านำหมายไม่สำเร็จ (เชื่อมต่อไม่ได้) — กด “คำนวณจากที่อยู่” ใหม่อีกครั้ง หรือกรอกอัตราเอง', { type: 'error', id: 'fee-net' }); }
}
/** ช่องค่านำหมายเจ้าพนักงาน: ปุ่มคำนวณจากที่อยู่ + ช่องกรอกแก้ได้ + ศาล/หมายเหตุที่พบ ; เมื่อวิธีส่งเป็นเจ้าพนักงานครั้งแรกและที่อยู่ครบ จะค้นให้อัตโนมัติหนึ่งครั้ง */
function officerFeeHtml(obj, a, bind, act, attrs) {
  const f = officerFeeOf(obj), court = String(obj?.officerCourt || '').trim(), rem = String(obj?.officerRemark || '').trim();
  if (obj && f === null && !officerAutoTried.has(obj) && a?.province && a?.district && a?.sub) { officerAutoTried.add(obj); setTimeout(() => runOfficerLookup(obj, a, true), 0); }
  return `<div class="fee-off"><button type="button" class="btn sm outline" data-act="${act}" ${attrs}>คำนวณจากที่อยู่</button>
    <label class="fee-amt"><span>ค่านำหมาย (บาท)</span><input type="number" min="0" step="1" inputmode="numeric" data-bind="${bind}.officerFee" data-rerender="1" value="${f === null ? '' : f}" placeholder="กรอกเอง" aria-label="ค่านำหมายเจ้าพนักงาน (บาท)"></label>
    <small class="hint">${f === null ? 'ยังไม่ทราบอัตราของศาลปลายทาง — กด “คำนวณจากที่อยู่” หรือกรอกเอง (ไม่นับรวมในยอดจนกว่าจะทราบ)' : `${court ? esc(court) + ' · ' : ''}อัตรา ${f.toLocaleString('th-TH')} บาท${rem ? ` · <span title="${esc(rem)}">${esc(rem.length > 110 ? rem.slice(0, 110) + '…' : rem)}</span>` : ''}`}</small></div>`;
}
actions.calcOfficerFee = (el) => { const p = S.c.parties[+el.dataset.i]; return runOfficerLookup(p, p?.address, false); };
actions.calcWitnessFee = (el) => { const w = S.c.witnesses[+el.dataset.i]; return runOfficerLookup(w, w?.addr, false); };

// ค่านำหมาย: จำเลยคนเดียว = กรอกอัตราเอง · จำเลยหลายคน = บวกค่านำหมายของจำเลยแต่ละคน แสดงยอดรวมแก้เองไม่ได้
function feeBlock() {
  const fi = serviceFeeInfo(S.c), baht = (n) => n.toLocaleString('th-TH'), adv = serviceAdvice(S.c, S.data);
  // วิธีส่งหมายเลือกรายจำเลยได้ (party.deliver): ไปรษณีย์ตอบรับด่วนพิเศษ 80 บาท · เจ้าพนักงานศาล (อัตราศาลปลายทาง ขอปิดหมายได้ถ้าไม่มีผู้รับโดยชอบ) · ส่งเอง (นำหางหมายคืนศาล)
  // ไปรษณีย์/ส่งเอง ปิดหมายไม่ได้ — ต้องมีผู้ลงลายมือชื่อรับหมาย
  const note = { email: 'ส่งหมายเรียกและสำเนาคำฟ้องไปที่อีเมลของจำเลย (ป.วิ.พ. มาตรา 73 ทวิ) · ไม่มีค่านำหมาย · ส่งไม่ได้ค่อยขอวิธีอื่น', ems: `อัตราค่านำหมาย ${baht(fi.unit)} บาท · ต้องมีผู้ลงลายมือชื่อรับหมาย (ปิดหมายไม่ได้)`, officer: 'อัตราของศาลปลายทาง (ค้นจากที่อยู่จำเลย) · ถ้าไม่มีผู้รับหมายโดยชอบ ขอให้ศาลสั่งปิดหมายได้', self: 'โจทก์รับหมายไปส่งเอง · ต้องมีผู้ลงลายมือชื่อรับ และนำหางหมายส่งคืนศาล (ปิดหมายไม่ได้ ไม่มีค่านำหมาย)' };
  const rows = fi.per.filter((r) => r.party).map((r) => {
    const i = S.c.parties.indexOf(r.party);
    return `<li class="fee-row"><span class="fee-who">${esc(partyLabel(S.c, r.party))}${partyName(r.party) ? ` · ${esc(partyName(r.party))}` : ''}</span>
      <select data-bind="parties.${i}.deliver" data-rerender="1" aria-label="วิธีส่งหมาย ${esc(partyLabel(S.c, r.party))}">${[['ems', 'ไปรษณีย์ตอบรับด่วนพิเศษ'], ['officer', 'เจ้าพนักงานศาล'], ['self', 'ส่งเอง'], ['email', 'ไปรษณีย์อิเล็กทรอนิกส์ (อีเมล)']].map(([v, t]) => `<option value="${v}"${r.method === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <small class="hint">${esc(note[r.method])}${r.method !== 'officer' && suggestDeliver(S.c, r.party, adv) === 'officer' ? ' · แนะนำ: ส่งข้ามเขต → เจ้าพนักงานศาลตามอัตราของศาลปลายทาง' : ''}</small>${r.method === 'officer' ? officerFeeHtml(r.party, r.party.address, `parties.${i}`, 'calcOfficerFee', `data-i="${i}"`) : ''}${r.method === 'email' ? `<label class="fee-amt fee-mail"><span>อีเมลของ${esc(partyLabel(S.c, r.party))}</span><input type="email" data-bind="parties.${i}.email" data-rerender="1" value="${esc(r.party.email || '')}" placeholder="name@example.com" autocomplete="off" aria-label="อีเมลที่ใช้ส่งหมาย"></label>` : ''}</li>`;
  }).join('');
  return `<div class="f s12 fee-sum"><span>วิธีส่งหมายและค่านำหมาย — เลือกแยกรายจำเลย</span>
    <ul class="fee-list">${rows}</ul>
    <div class="fee-total"><span>ค่านำหมายรวม</span><output aria-live="polite"><b>${baht(fi.total)}</b> บาท</output></div>
    <p class="hint flush">ไปรษณีย์ ${fi.nEms} คน × ${baht(fi.unit)} = ${baht(fi.emsTotal)} บาท · เจ้าพนักงาน ${fi.nOfficer} คน = ${baht(fi.officerTotal)} บาท${fi.unknownOfficer ? ' (บางรายยังไม่ทราบอัตรา)' : ''} · ส่งเอง${fi.nEmail ? ` / อีเมล ${fi.nEmail} คน` : ''} 0 บาท — ยอดรวมคำนวณและใส่ในคำร้องให้เอง</p></div>`;
}

// ===================== หน้า: คำร้องส่งหมายนอกเขต / ปิดหมาย =====================
function tabService() {
  const c = S.c, sv = c.service, mode = serviceMode(c);
  const adv = serviceAdvice(c, S.data);
  const auto = sv.auto !== false;
  const addr = (d) => [d.address.sub && 'ต.' + d.address.sub, d.address.district && 'อ.' + d.address.district, d.address.province && 'จ.' + d.address.province].filter(Boolean).join(' ');
  let advice;
  if (adv.status === 'same') advice = `<div class="advice ok"><b>ฟ้องและส่งหมายที่ศาลเดียวกัน → ปิดหมายอย่างเดียว</b><p>จำเลยทุกคนมีภูมิลำเนาอยู่ในเขตอำนาจของ ${esc(c.court)} ไม่ต้องส่งหมายผ่านศาลอื่น หากเจ้าพนักงานส่งไม่ได้ จึงขอปิดหมาย ณ ภูมิลำเนา</p></div>`;
  else if (adv.status === 'outside') advice = `<div class="advice warn"><b>ฟ้องอีกศาล ส่งหมายอีกศาล → ส่งหมายข้ามเขต</b>
      <p>ฟ้องที่ ${esc(c.court)} แต่${adv.rows.filter((r) => r.known && !r.inside).map((r) => `${esc(partyLabel(c, r.party))} (${esc(addr(r.party))}) อยู่ในเขตของ ${esc(r.dest || 'ศาลอื่น')}`).join(' · ')}</p>
      <p>จึงขอให้ศาลส่งสำเนาคำฟ้องและหมายไปยัง <b>${esc(adv.court)}</b> เพื่อส่งให้จำเลย และขอปิดหมายหากส่งไม่ได้</p></div>`;
  else advice = `<div class="advice"><b>ยังตัดสินอัตโนมัติไม่ได้</b><p>ต้องเลือกศาลที่ฟ้อง และกรอกจังหวัด/อำเภอ(เขต)ภูมิลำเนาจำเลยในหน้า “คู่ความ” ระบบจะเทียบกับเขตอำนาจศาลให้ ระหว่างนี้เลือกรูปแบบเอง${adv.rows.some((r) => !r.known) ? ' (ไม่พบอำเภอ/เขตของจำเลยบางคนในข้อมูลเขตอำนาจ)' : ''}</p></div>`;
  const modeName = { 'cross-post': 'ส่งนอกเขต + ปิดหมาย', post: 'ปิดหมายอย่างเดียว', cross: 'ส่งนอกเขตอย่างเดียว', none: 'ไม่ต้องขอ' }[mode];
  const preview = serviceMotionText(c, S.data).split('\n\n').map((x) => `<p>${esc(x).replace(/\{\{([^}]+)\}\}/g, '<mark>[$1]</mark>')}</p>`).join('');
  return `${pageHead('คำร้องส่งหมายนอกเขต / ปิดหมาย', 'แบบ ๗ — เทียบภูมิลำเนาจำเลยกับเขตศาล แล้วเลือกรูปแบบการส่งหมายและเขียนข้อความให้')}
  <div class="panel"><h3>รูปแบบการส่งหมาย</h3>
    ${advice}
    <div class="svc-auto">${check('เลือกให้อัตโนมัติตามภูมิลำเนาจำเลย (ปิดเพื่อเลือกเอง)', 'service.auto', { rerender: true, sw: true })}</div>
    ${auto ? `<p class="hint flush">รูปแบบที่ใช้: <b>${esc(modeName)}</b>${sv.court ? ` · ส่งผ่าน <b>${esc(sv.court)}</b>` : ''}</p>`
      : seg('service.mode', [['cross-post', 'ส่งนอกเขต + ปิดหมาย'], ['post', 'ปิดหมายอย่างเดียว'], ['cross', 'ส่งนอกเขตอย่างเดียว'], ['none', 'ไม่ต้องขอ']], { rerender: true })}
    ${mode !== 'none' ? group('รายละเอียด', `
      ${field('วันนัดไต่สวนมูลฟ้อง / วันนัด (ถ้าศาลกำหนดแล้ว)', 'hearing.date', { type: 'date', cls: 's6' })}
      ${mode.includes('cross') && !auto ? field('ศาลปลายทางที่จะส่งหมาย', 'service.court', { cls: 's6', list: 'dl-court2', ph: 'เช่น ศาลจังหวัดเชียงราย' }) : ''}
      ${mode.includes('post') ? feeBlock() : ''}`, { cls: 'gap-top' }) : ''}
    <datalist id="dl-court2">${courtOptions().map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
  ${mode !== 'none' ? `<div class="panel"><h3>ข้อความในคำร้อง
      <span class="grow"></span>${sv.custom ? '<button class="btn sm outline" data-act="resetServiceText">ใช้ข้อความอัตโนมัติ</button>' : '<button class="btn sm outline" data-act="editServiceText">แก้ไขข้อความเอง</button>'}</h3>
    ${sv.custom ? field('ข้อความ (แยกข้อด้วยบรรทัดว่าง)', 'service.text', { cls: 's12', type: 'textarea', rows: 12 }) : `<div class="prose">${preview}</div><p class="hint">ข้อความสร้างจากข้อมูลคู่ความ ข้อหา และวันนัด — เปลี่ยนข้อมูลแล้วข้อความอัปเดตเอง</p>`}
  </div>` : emptyBox('ไม่ออกคำร้องส่งหมายในชุดนี้', 'send')}`;
}
actions.editServiceText = () => { S.c.service.custom = true; S.c.service.text = serviceMotionText(S.c, S.data); rerender(); hooks.changed(); };
actions.resetServiceText = async () => {
  if (!(await confirmBox('ข้อความที่แก้ไขเองจะถูกแทนด้วยข้อความอัตโนมัติ', { title: 'ใช้ข้อความอัตโนมัติ', okText: 'ใช้ข้อความอัตโนมัติ' }))) return;
  S.c.service.custom = false; rerender(); hooks.changed();
};

// ===================== หน้า: หมายนัดไต่สวนมูลฟ้อง =====================
function tabSummons() {
  const hg = S.c.hearing || (S.c.hearing = {});
  if (hg.writKind == null) hg.writKind = ''; if (hg.writServe == null) hg.writServe = '';
  if (S.c.type === 'civil') return tabCivilSummons(hg);
  return `${pageHead('หมายนัดไต่สวนมูลฟ้อง (แบบ ๑๙ ตรี)', 'ศาลเป็นผู้ออกหมายนี้ — ระบบเตรียมร่างให้ ระบุวันนัดเมื่อศาลกำหนดแล้ว')}
  <div class="panel"><h3>วันนัด</h3>
    ${group('', `
    ${field('วันนัดไต่สวนมูลฟ้อง', 'hearing.date', { type: 'date', cls: 's6' })}
    ${field('เวลา (น.)', 'hearing.time', { cls: 's6', ph: '09.00' })}
    ${docDateField('summons', 'วันที่ในหมายนัด')}
    ${writMarkFields('hearing')}`)}
    <p class="hint">การขอให้ศาลออกหมายนัดไต่สวนมูลฟ้อง/หมายเรียก เลือกได้ที่หน้า “คำขอท้ายฟ้อง”</p>
    <div class="panel-foot">${check('ออกร่างหมายนัดนี้ในชุดเอกสาร', 'docs.summons', { sw: true })}</div></div>`;
}

/** คดีแพ่ง: หมายเรียกและสำเนาคำฟ้อง (แบบ ๑๙) — วิธีส่งหมายเลือกรายจำเลยในหน้า “คำร้องส่งหมาย” */
function tabCivilSummons() {
  const c = S.c, df = defendants(c);
  const rows = df.map((d) => { const m = partyDeliver(c, d), mail = String(d.email || '').trim(); return `<li>${esc(partyLabel(c, d))}${partyName(d) ? ` · ${esc(partyName(d))}` : ''} — ${esc(DELIVER_LABEL[m] || m)}${m === 'email' ? (mail ? ` (${esc(mail)})` : ' <b>ยังไม่มีอีเมล</b>') : ''}</li>`; }).join('');
  return `${pageHead('หมายเรียกจำเลย — หมายเรียกและสำเนาคำฟ้อง (แบบ ๑๙)', 'ศาลเป็นผู้ออกหมายนี้ — ระบบเตรียมร่างให้ ฉบับละจำเลย ให้จำเลยยื่นคำให้การภายใน ๑๕ วัน')}
  <div class="panel"><h3>หมายเรียก</h3>
    ${group('', `
    ${field('วันนัดพิจารณา (ถ้าศาลนัดแล้ว)', 'hearing.date', { type: 'date', cls: 's6' })}
    ${field('เวลา (น.)', 'hearing.time', { cls: 's6', ph: '09.00' })}
    ${docDateField('summons', 'วันที่ในหมายเรียก')}
    ${writMarkFields('hearing')}`)}
    <div class="f s12"><span>วิธีส่งหมาย</span><ul class="plain-list">${rows || '<li>ยังไม่มีจำเลย</li>'}</ul>
      <div class="toolbar tight"><button type="button" class="btn sm outline" data-act="goTab" data-tab="service">${icon('send', { size: 15 })}<span>เลือกวิธีส่งหมาย (เช่น ไปรษณีย์อิเล็กทรอนิกส์)</span></button></div></div>
    <div class="panel-foot">${check('ออกร่างหมายเรียกนี้ในชุดเอกสาร', 'docs.summons', { sw: true })}</div></div>`;
}

// ===================== หน้า: หมายอายัดชั่วคราว (ถึงธนาคาร) — คดีแพ่ง =====================
const BANKS = ['ธนาคาร กรุงเทพ จำกัด (มหาชน)', 'ธนาคาร กสิกรไทย จำกัด (มหาชน)', 'ธนาคาร กรุงไทย จำกัด (มหาชน)', 'ธนาคาร ไทยพาณิชย์ จำกัด (มหาชน)', 'ธนาคาร กรุงศรีอยุธยา จำกัด (มหาชน)', 'ธนาคาร ทหารไทยธนชาต จำกัด (มหาชน)', 'ธนาคาร ยูโอบี จำกัด (มหาชน)', 'ธนาคาร ซีไอเอ็มบี ไทย จำกัด (มหาชน)', 'ธนาคาร เกียรตินาคินภัทร จำกัด (มหาชน)', 'ธนาคาร ทิสโก้ จำกัด (มหาชน)', 'ธนาคาร แลนด์ แอนด์ เฮ้าส์ จำกัด (มหาชน)', 'ธนาคาร ไทยเครดิต จำกัด (มหาชน)', 'ธนาคาร ไอซีบีซี (ไทย) จำกัด (มหาชน)', 'ธนาคารออมสิน', 'ธนาคารอาคารสงเคราะห์', 'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร', 'ธนาคารอิสลามแห่งประเทศไทย'];
const FREEZE_WHAT = ['ซึ่งเป็นเงินค่าซื้อสินค้าหรือบริการจากจำเลย', 'ซึ่งเป็นเงินที่จำเลยได้รับไปจากโจทก์', 'ซึ่งเป็นเงินที่จำเลยต้องชำระหนี้แก่โจทก์'];
function tabFreeze() {
  const c = S.c, list = (c.freezes ||= []);
  const card = (f, i) => {
    const pth = `freezes.${i}`, id = `freeze-${f.id}`; f.date ||= { d: '', m: '', y: '' };
    return `<div class="panel"><h3>ฉบับที่ ${i + 1}<span class="grow"></span>
      <label class="chk sw ws-filed" title="ยื่นแล้ว = ในหน้าออกเอกสารยังเห็นและเปิดดูได้ แต่ไม่ติ๊กรวมไฟล์ให้เอง"><input type="checkbox" role="switch" data-onchange="toggleDocFiled" data-id="${esc(id)}"${c.filedDocs?.[id] ? ' checked' : ''}><span>ยื่นศาลแล้ว</span></label></h3>
    ${group('', `
      ${field('ธนาคาร (ผู้รับหมาย)', pth + '.bank', { cls: 's12', list: 'dl-bank', required: true, ph: 'พิมพ์หรือเลือกชื่อธนาคาร' })}
      ${field('เลขที่บัญชี', pth + '.accNo', { cls: 's6', inputmode: 'numeric', required: true })}
      ${field('ยอดเงินที่อายัด (บาท)', pth + '.amount', { cls: 's6', inputmode: 'decimal', required: true, ph: 'เช่น 8,200.00' })}
      ${field('ชื่อบัญชี', pth + '.accName', { cls: 's12', required: true })}
      ${field('เป็นเงินอะไร (ไม่บังคับ)', pth + '.what', { cls: 's12', list: 'dl-freeze-what', ph: FREEZE_WHAT[0] })}
      ${field('ให้คัดค้านภายใน (วัน)', pth + '.days', { cls: 's6', inputmode: 'numeric' })}
      ${dateFields(pth + '.date', 'วันที่ในหมาย', { cls: 's12', fallback: 'date' })}`)}
    <div class="toolbar tight" style="margin-top:14px"><button type="button" class="btn sm outline" data-act="pvDoc" data-id="${esc(id)}">${icon('eye', { size: 15 })}<span>ดูตัวอย่าง</span></button>
      <button type="button" class="btn sm outline" data-act="delFreeze" data-i="${i}">${icon('trash', { size: 15 })}<span>ลบฉบับนี้</span></button></div></div>`;
  };
  return `${pageHead('หมายอายัดชั่วคราว (ถึงธนาคาร)', 'ศาลเป็นผู้ออกหมายนี้ — ระบบเตรียมร่างให้ ฉบับละบัญชี ไม่พิมพ์ชื่อผู้พิพากษาและตราศาล')}
  ${list.length ? list.map(card).join('') : emptyBox('ยังไม่มีหมายอายัด — กด “เพิ่มหมายอายัด” แล้วกรอกธนาคาร เลขที่บัญชี และยอดเงิน', 'landmark')}
  <div class="toolbar"><button type="button" class="btn primary" data-act="addFreeze">${icon('plus', { size: 16 })}<span>เพิ่มหมายอายัด</span></button></div>
  ${list.length ? `<div class="panel"><div class="panel-foot">${check('ออกร่างหมายอายัดในชุดเอกสาร', 'docs.freeze', { sw: true, rerender: true })}</div></div>` : ''}
  <datalist id="dl-bank">${BANKS.map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
  <datalist id="dl-freeze-what">${FREEZE_WHAT.map((b) => `<option value="${esc(b)}">`).join('')}</datalist>`;
}
actions.addFreeze = () => {
  const f = newFreeze(S.c); (S.c.freezes ||= []).push(f); S.c.docs.freeze = true; S.ui.pvDoc = `freeze-${f.id}`; rerender(); hooks.changed();
};
actions.delFreeze = async (el) => {
  const i = +el.dataset.i, f = S.c.freezes?.[i]; if (!f) return;
  if ((f.bank || f.accNo) && !(await confirmBox(`ลบหมายอายัดฉบับที่ ${i + 1}${f.bank ? ` (${f.bank})` : ''}`, { title: 'ลบหมายอายัด', okText: 'ลบ', danger: true }))) return;
  const at = S.c.freezes.indexOf(f); if (at < 0) return;
  S.c.freezes.splice(at, 1); if (S.c.filedDocs) delete S.c.filedDocs[`freeze-${f.id}`]; rerender(); hooks.changed();
};

// ===================== หน้า: ข้อความในแบบฟอร์ม (แก้แม่แบบ) =====================
// แถบสลับ 3 หน้าในกลุ่ม “ตั้งค่า & แม่แบบ” (เมนูซ้ายเหลือรายการเดียว — ดู NAV)
const SETTINGS_TABS = [['formtext', 'ข้อความในแบบฟอร์ม'], ['layout', 'ตัวหนังสือ & ตราครุฑ'], ['forms', 'แบบพิมพ์ศาล']];
/** แถบสลับ 3 หน้าในรายการเมนู “ตั้งค่า & แม่แบบ” (เมนูซ้ายมีรายการเดียว — ดู NAV) */
function settingsBar(active) {
  return `<nav class="subtabs" aria-label="ตั้งค่า & แม่แบบ">${SETTINGS_TABS.map(([k, l]) =>
    `<button type="button" class="${k === active ? 'on' : ''}" data-act="goTab" data-tab="${k}" ${k === active ? 'aria-current="page"' : ''}>${ix({ formtext: 'type', layout: 'layout', forms: 'file' }[k])}<span>${l}</span></button>`).join('')}</nav>`;
}

/** โครงหน้าแบบพอดีจอ: หัว/แถบเครื่องมืออยู่กับที่ เนื้อหาเลื่อนเฉพาะในกรอบของตัวเอง (ถ้ายาวเกิน) ปุ่มบันทึกอยู่ล่างสุด */
function fit(head, body, foot = '', label = 'เนื้อหา') {
  return `<div class="fit"><div class="fit-head">${head}</div><div class="fit-body" tabindex="0" role="region" aria-label="${esc(label)}">${body}</div>${foot ? `<div class="fit-foot">${foot}</div>` : ''}</div>`;
}

const ftIsMod = (x) => { const ov = S.data.formText || {}; return Object.prototype.hasOwnProperty.call(ov, x.key) && ov[x.key] !== x.value; };
const ftModCount = () => FORM_TEXT.filter(ftIsMod).length;

function tabFormText() {
  const ov = S.data.formText || {};
  const q = (S.ui.ftQ || '').trim().toLowerCase();
  const groups = [...new Set(FORM_TEXT.map((x) => x.group))];
  const gi = Math.min(Math.max(+S.ui.ftGroup || 0, 0), groups.length - 1);
  const curOf = (x) => (Object.prototype.hasOwnProperty.call(ov, x.key) ? ov[x.key] : x.value);
  const list = q ? FORM_TEXT.filter((x) => `${x.label} ${x.group} ${curOf(x)}`.toLowerCase().includes(q)) : FORM_TEXT.filter((x) => x.group === groups[gi]);
  const item = (x) => {
    const id = 'ft-' + x.key.replace(/\W/g, '_');
    return `<div class="ft-item" ${ftIsMod(x) ? 'data-mod="1"' : ''}><div class="ft-h"><label for="${esc(id)}">${esc(x.label)}</label>${q ? `<span class="hint">${esc(x.group)}</span>` : ''}${badge('แก้แล้ว', 'warn')}<span class="grow"></span>
      <button type="button" class="link-btn" data-act="resetFormText" data-key="${esc(x.key)}">${ix('undo')}<span>คืนค่าเริ่มต้น</span></button></div>
      <textarea id="${esc(id)}" rows="2" data-ftkey="${esc(x.key)}" data-oninput="setFormText">${esc(curOf(x))}</textarea></div>`;
  };
  const head = `${settingsBar('formtext')}
    ${pageHead('ข้อความในแบบฟอร์ม', 'ถ้อยคำมาตรฐานในเอกสารทุกคดี — แก้แล้วมีผลทุกคดี ตัวอย่างขวาเปลี่ยนตามทันที')}
    <div class="toolbar">
      <label class="f ft-grp"><span class="vh">กลุ่มข้อความ</span><select data-onchange="setFtGroup" ${q ? 'disabled' : ''} aria-label="กลุ่มข้อความ">${groups.map((g, i) => {
        const n = FORM_TEXT.filter((x) => x.group === g && ftIsMod(x)).length;
        return `<option value="${i}" ${i === gi ? 'selected' : ''}>${esc(g)}${n ? ` · แก้แล้ว ${n}` : ''}</option>`;
      }).join('')}</select></label>
      <label class="ref-search">${ix('search')}<input type="search" id="ft-q" data-oninput="setFtQ" value="${esc(S.ui.ftQ || '')}" placeholder="ค้นหาข้อความทุกกลุ่ม" aria-label="ค้นหาข้อความในแบบฟอร์ม"></label>
      <span class="hint ft-cnt" id="ft-count">แก้แล้ว ${ftModCount()} รายการ</span></div>
    <p class="hint ft-vars">ตัวแปรที่ใช้ได้: <code>{def}</code> จำเลย · <code>{names}</code> ชื่อจำเลย · <code>{n}</code> จำนวน · หมายเรียกพยาน: <code>{when}</code> วัน-เวลานัด · <code>{date}</code> วันที่ · <code>{items}</code> รายการเอกสาร/วัตถุ · <code>{court}</code> ศาล · บัญชีพยาน (เพิ่มเติม): <code>{round}</code> ครั้งที่ (ใน “ชื่อเอกสาร”) · <code>{range}</code> อันดับที่ (เช่น ๕ ถึง ๗) · <code>{from}</code> <code>{to}</code> (ขึ้นบรรทัดใหม่ = ย่อหน้าใหม่)</p>`;
  const body = `<div class="panel flat">${list.length ? list.map(item).join('') : `<div class="empty">${ix('search', { size: 22 })}<span>ไม่พบข้อความที่ค้นหา</span></div>`}</div>`;
  const foot = `<button class="btn primary" data-act="saveFormText">${ix('save')}<span>บันทึกข้อความแบบฟอร์ม</span></button><span class="hint" id="ft-state">${S.ui.ftDirty ? 'ยังไม่ได้บันทึก' : ''}</span>`;
  return fit(head, body, foot, 'รายการข้อความ');
}
actions.setFtGroup = (el) => { S.ui.ftGroup = +el.value; rerender(); };
actions.setFtQ = (el) => {
  S.ui.ftQ = el.value; clearTimeout(actions._fq);
  actions._fq = setTimeout(() => { const k = el.selectionStart; rerender(); const n = document.getElementById('ft-q'); n?.focus(); n?.setSelectionRange(k, k); }, 250);
};
actions.setFormText = (el) => {
  S.data.formText = { ...(S.data.formText || {}), [el.dataset.ftkey]: el.value };
  S.ui.ftDirty = true;
  const item = el.closest('.ft-item'), def = FORM_TEXT.find((x) => x.key === el.dataset.ftkey);
  if (item && def) item.toggleAttribute('data-mod', el.value !== def.value);
  const cnt = document.getElementById('ft-count'); if (cnt) cnt.textContent = `แก้แล้ว ${ftModCount()} รายการ`;
  const st = document.getElementById('ft-state'); if (st) st.textContent = 'ยังไม่ได้บันทึก';
  hooks.preview();
};
actions.resetFormText = (el) => {
  const o = { ...(S.data.formText || {}) };
  delete o[el.dataset.key];
  S.data.formText = o; S.ui.ftDirty = true; rerender();
};
actions.saveFormText = async () => {
  try { await hooks.api.saveFormText(S.data.formText || {}); S.ui.ftDirty = false; hooks.toast('บันทึกข้อความแบบฟอร์มแล้ว'); rerender(); }
  catch (e) { hooks.toast('บันทึกไม่สำเร็จ: ' + e.message); }
};

// ===================== หน้า: แบบพิมพ์ศาล (ต้นฉบับ) =====================
let formsIndex = null;
function tabForms() {
  if (!formsIndex) {
    fetch('/templates/index.json').then((r) => r.json()).then((j) => { formsIndex = j.forms || []; if (S.tab === 'forms') rerender(); }).catch(() => { formsIndex = []; if (S.tab === 'forms') rerender(); });
    return `${settingsBar('forms')}${pageHead('แบบพิมพ์ศาล', 'กำลังโหลดรายการ…')}<div class="empty">กำลังโหลดรายการ…</div>`;
  }
  const q = (S.ui.formQ || '').trim().toLowerCase();
  const list = formsIndex.filter((f) => !q || `${f.no} ${f.title}`.toLowerCase().includes(q));
  const link = (dir, file, label) => (file ? `<a class="lnk" href="/templates/${dir}/${encodeURIComponent(file)}" download>${ix('download')}<span>${label}</span></a>` : '<span class="hint">—</span>');
  const head = `${settingsBar('forms')}
    ${pageHead('แบบพิมพ์ศาล (ต้นฉบับ)', 'ต้นฉบับของแบบพิมพ์ที่ระบบสร้างให้ (app/templates)')}
    <div class="toolbar"><label class="ref-search">${ix('search')}<input type="search" id="form-q" data-oninput="setFormQ" value="${esc(S.ui.formQ || '')}" placeholder="ค้นหา เช่น คำฟ้อง, บัญชีพยาน, 15" aria-label="ค้นหาแบบพิมพ์"></label></div>`;
  const body = `<div class="panel tbl-wrap flat"><table class="simple forms-tbl"><thead><tr><th>แบบ</th><th>ชื่อ</th><th>ไฟล์</th></tr></thead><tbody>
    ${list.map((f) => `<tr><td class="nowrap"><span class="form-no">${esc(f.no)}</span></td><td class="form-title">${esc(f.title)}</td><td class="nowrap form-files">${link('word', f.word, 'Word')} ${f.pdf ? `<a class="lnk" href="/templates/pdf/${encodeURIComponent(f.pdf)}" data-act="viewPdf" data-title="${esc(f.no + ' ' + f.title)}">${ix('eye')}<span>ดู PDF</span></a>` : '<span class="hint">—</span>'}</td></tr>`).join('') || `<tr><td colspan="3"><div class="empty">${ix('search', { size: 22 })}<span>ไม่พบรายการ</span></div></td></tr>`}
  </tbody></table></div>`;
  return fit(head, body, '', 'รายการแบบพิมพ์');
}
actions.setFormQ = (el) => {
  S.ui.formQ = el.value; clearTimeout(actions._ft);
  actions._ft = setTimeout(() => { const k = el.selectionStart; rerender(); const n = document.getElementById('form-q'); n?.focus(); n?.setSelectionRange(k, k); }, 250);
};

// ===================== หน้า: ขนาดตัวหนังสือ & การจัดหน้า =====================
const LAYOUT_FORMS = [
  ['all', 'ทุกแบบ (ค่ากลาง)', ''], ['complaint', 'คำฟ้อง (แบบ ๔)', 'complaint'], ['prayer', 'คำขอท้ายคำฟ้อง', 'prayer'],
  ['attachment', 'เอกสารแนบท้ายคำฟ้อง', 'attachment'], ['service', 'คำร้องส่งหมาย / ปิดหมาย', 'service'], ['motion', 'คำร้อง / คำแถลงอื่น', 'motion'],
  ['witness', 'บัญชีพยาน', 'witness'], ['witnessExtra', 'บัญชีพยาน (เพิ่มเติม) ครั้งที่ …', 'witnessExtra'], ['witnessRequest', 'คำร้องขอให้ศาลออกหมายเรียกพยาน', 'witnessRequest'], ['witnessSummons', 'หมายเรียกพยาน (แบบ ๑๖ · ๑๗ · ๑๘)', 'witnessSummons'], ['summons', 'หมายนัดไต่สวนมูลฟ้อง', 'summons'], ['freeze', 'หมายอายัดชั่วคราว (ถึงธนาคาร)', 'freeze'], ['attorney', 'ใบแต่งทนายความ', 'attorney'],
  ['proxy', 'ใบมอบอำนาจ', 'proxy'], ['mandate', 'ใบมอบฉันทะ', 'mandate'], ['answer', 'คำให้การจำเลย', 'answer'], ['settlement', 'สัญญาประนีประนอมยอมความ', 'settlement'], ['appeal', 'อุทธรณ์ · คำแก้อุทธรณ์ · ฎีกา · คำแก้ฎีกา (แบบ ๓๒–๓๙)', 'appeal'],
];
const LAYOUT_PRESETS = {
  'emblem.width': [['เล็ก', 22], ['มาตรฐาน', 27], ['ใหญ่', 34]],
  'font.size': [['๑๖', 16], ['๑๗', 17], ['๑๘', 18]],
  'font.title': [['๒๐', 20], ['๒๒', 22], ['๒๔', 24]],
  'font.small': [['๑๔', 14], ['๑๖', 16], ['๑๘', 18]],
};
const layoutObj = () => { const L = (S.data.layout ||= {}); L.all ||= {}; L.forms ||= {}; return L; };

const GROUP_SHORT = [[/หน้ากระดาษ/, 'หน้ากระดาษ'], [/ตัวหนังสือ/, 'ตัวอักษร'], [/^ตราครุฑ/, 'ตราครุฑ'], [/โลโก้/, 'โลโก้'], [/หัวเรื่อง/, 'หัวเรื่อง · เลขคดี'], [/^ศาล/, 'ศาล · ระหว่าง'], [/ลายมือชื่อ/, 'ลายมือชื่อ']];
const groupShort = (g) => GROUP_SHORT.find(([re]) => re.test(g.title))?.[1] || g.title;

function tabLayout() {
  const f = S.ui.layoutForm || 'all';
  const L = layoutObj();
  const eff = resolveLayout(L, f === 'all' ? '' : f);
  const own = f === 'all' ? L.all : (L.forms[f] || {});
  const line = (fd) => {
    const v = eff[fd.k], isOwn = fd.k in own;
    const tip = fd.hint ? `<span class="info" tabindex="0" role="img" aria-label="${esc(fd.hint)}" data-tip="${esc(fd.hint)}">${ix('info')}</span>` : '';
    const lab = `${esc(fd.label)}${isOwn && f !== 'all' ? ' <em class="own">เฉพาะแบบนี้</em>' : ''}${tip}`;
    if (fd.type === 'check') return `<label class="lay-line chk-line chk sw"><input type="checkbox" role="switch" data-k="${fd.k}" data-oninput="setLayoutVal" ${v ? 'checked' : ''}><span>${lab}</span></label>`;
    return `<div class="lay-line"><span class="lay-name">${lab}</span>
      <input type="range" data-k="${fd.k}" data-oninput="setLayoutVal" min="${fd.min}" max="${fd.max}" step="${fd.step}" value="${v}" aria-label="${esc(fd.label)}">
      <span class="lay-in"><input type="number" data-k="${fd.k}" data-oninput="setLayoutVal" min="${fd.min}" max="${fd.max}" step="${fd.step}" value="${v}" aria-label="${esc(fd.label)} (ตัวเลข)"><i>${esc(fd.unit || '')}</i></span>
      <button class="btn sm icon" type="button" data-act="resetLayoutKey" data-k="${fd.k}" title="คืนค่าเริ่มต้นของช่องนี้" aria-label="คืนค่าเริ่มต้น: ${esc(fd.label)}" ${isOwn ? '' : 'disabled'}>${ix('undo')}</button>
      ${LAYOUT_PRESETS[fd.k] ? `<div class="presets">${LAYOUT_PRESETS[fd.k].map(([lb, pv]) => `<button type="button" class="btn sm outline" data-act="setLayoutPreset" data-k="${fd.k}" data-v="${pv}" aria-pressed="${+v === pv}" aria-label="${esc(fd.label)} ${pv} ${esc(fd.unit || '')}">${esc(lb)}${/^[๐-๙]+$/.test(lb) ? '' : ' ' + pv}</button>`).join('')}</div>` : ''}</div>`;
  };
  const vis = LAYOUT_GROUPS.map((g, gi) => [g, gi]).filter(([g]) => g.scope !== 'all' || f === 'all');
  let ag = S.ui.layoutGroup;
  if (!vis.some(([, gi]) => gi === ag)) ag = (vis.find(([g]) => /ตัวหนังสือ/.test(g.title)) || vis[0])[1];
  const g = LAYOUT_GROUPS[ag];
  const nOwn = g.fields.filter((fd) => fd.k in own).length;
  const tabs = `<div class="gtabs" role="tablist" aria-label="กลุ่มการตั้งค่า">${vis.map(([vg, gi]) => {
    const n = vg.fields.filter((fd) => fd.k in own).length;
    return `<button type="button" role="tab" class="${gi === ag ? 'on' : ''} ${n ? 'has-own' : ''}" aria-selected="${gi === ag}" data-act="setLayoutGroup" data-g="${gi}">${esc(groupShort(vg))}${n ? `<span class="vh"> (ปรับแล้ว ${n})</span>` : ''}</button>`;
  }).join('')}</div>`;
  const head = `${settingsBar('layout')}
    ${pageHead('ขนาดตัวหนังสือ & การจัดหน้า', 'ปรับขนาดอักษร ขอบกระดาษ ตราครุฑ ลายมือชื่อ — ตัวอย่างเปลี่ยนตามทันที')}
    <div class="lay-bar" role="toolbar" aria-label="เครื่องมือจัดหน้า">
      <label class="lay-form"><span>สำหรับ</span><select data-onchange="setLayoutForm">${LAYOUT_FORMS.map(([k, l]) => `<option value="${k}" ${k === f ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="chk sw lay-sw"><input type="checkbox" role="switch" data-oninput="toggleGuides" ${S.ui.guides ? 'checked' : ''}><span>เส้นไกด์</span></label>
      <span class="grow"></span><span class="hint" id="lay-state">${S.ui.layoutDirty ? 'ยังไม่ได้บันทึก' : ''}</span>
      <button class="btn sm outline" data-act="resetLayoutForm">${ix('undo')}<span>${f === 'all' ? 'คืนค่า' : 'ล้างค่าแบบนี้'}</span></button>
      <button class="btn sm primary" data-act="saveLayout">${ix('save')}<span>บันทึก</span></button>
    </div>${tabs}`;
  const typo = /ตัวหนังสือ/.test(g.title);
  const spec = typo ? `<div class="lay-spec" id="lay-spec" style="${layoutCssVars(eff)}" aria-label="ตัวอย่างขนาดตัวหนังสือในเอกสาร">
      <p class="spec-title">คำร้อง</p>
      <p class="spec-body">ข้าพเจ้าขอยื่นคำร้อง มีข้อความตามที่จะกล่าวต่อไปนี้</p>
      <p class="spec-small">ตัวเล็กในตาราง</p>
    </div>` : '';
  const body = `<div class="panel flat" role="tabpanel"><h3>${esc(g.title)}<span class="grow"></span>
      <button class="btn sm danger" type="button" data-act="resetLayoutGroup" data-g="${ag}" ${nOwn ? '' : 'disabled'}>${ix('undo')}<span>รีเซ็ตกลุ่มนี้</span></button></h3>
    ${spec}
    ${f !== 'all' ? '<p class="hint lay-note">ค่าที่ไม่ได้ปรับเฉพาะแบบนี้ ใช้ตามค่ากลาง “ทุกแบบ”</p>' : ''}
    <div class="lay-lines">${g.fields.map(line).join('')}</div></div>`;
  return fit(head, body, '', 'ค่าการจัดหน้า');
}
actions.setLayoutGroup = (el) => { S.ui.layoutGroup = +el.dataset.g; rerender(); };

function layoutTarget() { const L = layoutObj(); const f = S.ui.layoutForm || 'all'; return f === 'all' ? L.all : (L.forms[f] ||= {}); }
actions.setLayoutForm = (el) => {
  S.ui.layoutForm = el.value;
  const docKey = LAYOUT_FORMS.find((x) => x[0] === el.value)?.[2];
  if (docKey) S.ui.pvDoc = docKey === 'motion' ? (S.c.motions[0] ? 'motion-' + S.c.motions[0].id : 'service') : docKey;
  rerender();
};
actions.toggleGuides = (el) => { S.ui.guides = el.checked; hooks.layoutLive(); };
actions.setLayoutVal = (el) => {
  const k = el.dataset.k;
  const v = el.type === 'checkbox' ? (el.checked ? 1 : 0) : parseFloat(el.value);
  if (Number.isNaN(v)) return;
  layoutTarget()[k] = v;
  document.querySelectorAll(`[data-k="${k}"]`).forEach((n) => { if (n !== el && n.type !== 'checkbox') n.value = v; });
  S.ui.layoutDirty = true;
  const st = document.getElementById('lay-state'); if (st) st.textContent = 'ยังไม่ได้บันทึก';
  hooks.layoutLive(); // เลื่อนตามทันทีโดยไม่ต้องเรนเดอร์เอกสารใหม่
};
actions.resetLayoutKey = (el) => { delete layoutTarget()[el.dataset.k]; S.ui.layoutDirty = true; rerender(); hooks.layoutLive(); };
/** รีเซ็ตทีละกลุ่ม: ลบเฉพาะคีย์ของกลุ่มนั้นจากค่าที่ปรับไว้ (ยังไม่บันทึกจนกว่าจะกด “บันทึกการจัดหน้า”) */
actions.resetLayoutGroup = (el) => {
  const g = LAYOUT_GROUPS[+el.dataset.g];
  if (!g) return;
  const t = layoutTarget();
  for (const fd of g.fields) delete t[fd.k];
  S.ui.layoutDirty = true; rerender(); hooks.layoutLive();
  hooks.toast(`รีเซ็ตกลุ่ม “${g.title}” แล้ว`);
};
/** ปุ่มลัดขนาดสำเร็จรูป (เช่น ตราครุฑ เล็ก/มาตรฐาน/ใหญ่) */
actions.setLayoutPreset = (el) => {
  const v = parseFloat(el.dataset.v);
  if (Number.isNaN(v)) return;
  layoutTarget()[el.dataset.k] = v;
  S.ui.layoutDirty = true; rerender(); hooks.layoutLive();
};
actions.resetLayoutForm = async () => {
  const f = S.ui.layoutForm || 'all';
  if (!(await confirmBox(f === 'all' ? 'คืนค่าการจัดหน้าทั้งหมดเป็นค่าเริ่มต้นของแบบพิมพ์ศาล (รวมค่าที่ปรับเฉพาะแต่ละแบบ)' : 'ล้างค่าที่ปรับเฉพาะแบบนี้ ให้กลับไปใช้ค่ากลาง', { title: 'คืนค่าเริ่มต้น', okText: 'คืนค่า', danger: true }))) return;
  const L = layoutObj();
  if (f === 'all') { L.all = {}; L.forms = {}; } else delete L.forms[f];
  S.ui.layoutDirty = true; rerender();
};
actions.saveLayout = async () => {
  const payload = layoutObj();
  payload.fontRev = 2;
  try { await hooks.api.saveLayout(payload); S.ui.layoutDirty = false; hooks.toast('บันทึกการจัดหน้าแล้ว'); const st = document.getElementById('lay-state'); if (st) st.textContent = ''; }
  catch (e) { hooks.toast('บันทึกไม่สำเร็จ: ' + e.message); }
};

// ===================== เมนูซ้าย: จัดกลุ่ม + สถานะ =====================
const hasText = (list) => list.some((f) => (f.text || '').trim());
const personWit = () => S.c.witnesses.some((w) => w.kind === 'person' && (w.name || '').trim());
const partiesOk = () => plaintiffs(S.c).some(hasName) && defendants(S.c).some(hasName);

// เมนูซ้ายต้องพอดีจอเตี้ย ๆ (768px) โดยไม่มีแถบเลื่อน — ป้ายสั้น กลุ่มกระชับ
// “ตั้งค่า & แม่แบบ” เหลือรายการเดียว: key/render เป็น getter ตามหน้าที่เปิดอยู่ (formtext | layout | forms) จึงไฮไลต์ถูกทั้ง 3 หน้าโดยไม่ต้องแก้ app.js
const SETTINGS_PAGES = { formtext: tabFormText, layout: tabLayout, forms: tabForms };
export const NAV = [
  { group: 'ข้อมูลพื้นฐาน', items: [
    { key: 'case', label: 'ข้อมูลคดี', ico: 'clipboard', render: tabCase, status: () => (S.c.court ? 'ok' : 'todo') },
    { key: 'people', label: 'บุคคลในคดี', ico: 'users', render: tabPeople, count: () => caseRoster(S.c).length },
    { key: 'parties', label: 'คู่ความ', ico: 'users', render: tabParties, doc: 'attachment', status: () => (partiesOk() ? 'ok' : 'todo') },
    { key: 'counsel', label: 'ทนายความ', ico: 'briefcase', render: tabCounsel, doc: 'attorney', status: () => (!S.c.counsel.enabled || S.c.counsel.first ? 'ok' : 'todo') },
  ] },
  { group: 'เอกสารในชุดฟ้อง', items: [
    { key: 'complaint', label: 'คำฟ้อง', ico: 'gavel', render: tabComplaint, doc: 'complaint', status: () => (hasText(S.c.facts) && (S.c.type === 'civil' || S.c.charges.length) ? 'ok' : 'todo') },
    { key: 'prayer', label: 'คำขอท้ายคำฟ้อง', ico: 'scale', render: tabPrayer, doc: 'prayer', status: () => (hasText(S.c.prayers) ? 'ok' : 'todo') },
    { key: 'service', label: 'คำร้องส่งหมาย', ico: 'send', render: tabService, doc: 'service', status: () => (serviceMode(S.c) === 'none' ? 'off' : 'ok') },
    { key: 'witness', label: 'บัญชีพยาน', ico: 'user', render: tabWitness, doc: 'witness', status: () => (personWit() ? 'ok' : 'todo') },
    { key: 'summons', get label() { return S.c?.type === 'civil' ? 'หมายเรียกจำเลย' : 'หมายนัดไต่สวน'; }, ico: 'calendar', render: tabSummons, doc: 'summons', status: () => (S.c.docs.summons === false ? 'off' : S.c.type === 'civil' || S.c.hearing.date ? 'ok' : 'todo') },
    { key: 'freeze', only: 'civil', label: 'หมายอายัด', ico: 'landmark', render: tabFreeze, doc: 'freeze', count: () => (S.c.freezes || []).length },
  ] },
  { group: 'เพิ่มเติม', items: [
    { key: 'motions', label: 'คำร้อง/คำแถลง', ico: 'file', render: tabMotions, doc: 'motions', count: () => S.c.motions.length },
    { key: 'extras', label: 'คำให้การ/อุทธรณ์/ฎีกา', ico: 'pen', render: tabExtras, doc: 'answer', status: () => (Object.keys(APPEAL_FORMS).some((k) => S.c.docs[k] && !(S.c[k]?.text || '').trim()) ? 'todo' : undefined) },
  ] },
  { group: 'ออกเอกสาร', items: [
    { key: 'files', label: 'แฟ้มเอกสาร', ico: 'folder', render: tabFiles, status: () => { const f = filesSummary(); return !f || !f.rows ? undefined : f.missing.length ? 'todo' : 'ok'; } },
    { key: 'export', label: 'ออกเอกสาร', ico: 'download', render: tabExport },
    { key: 'ref', label: 'ตำรากฎหมาย', ico: 'book', render: tabRef },
  ] },
  { group: 'ตั้งค่า', items: [
    { get key() { return SETTINGS_PAGES[S.tab] ? S.tab : 'layout'; }, label: 'แม่แบบ & จัดหน้า', ico: 'sliders', get render() { return SETTINGS_PAGES[S.tab] || tabLayout; } },
  ] },
];
// รายการที่ไม่แสดงในเมนู แต่ลิงก์ภายในยังอ้าง key เหล่านี้ได้
export const TABS = [...NAV.flatMap((g) => g.items), { key: 'layout', render: tabLayout }, { key: 'formtext', render: tabFormText }, { key: 'forms', render: tabForms }];
export { courtOptions };
