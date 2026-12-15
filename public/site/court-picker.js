// ตัวช่วยเลือกศาลบนหน้า /jurisdiction/ — เทียบ “ที่จำเลยอยู่” กับ “ที่เกิดเหตุ” แล้วบอกทุกศาลที่ฟ้องได้ พร้อมเหตุผลตามกฎหมาย
// ข้อมูล: /jurisdiction-data/finder.json (scripts/build-seo-pages.js) = { courts: [[ชื่อ, พาธ, โทร, cat, scope]], places: [[ป้าย, จังหวัด, พาธ, [[ส่วน, [ดัชนีศาล…]]]]] }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TXT = {
  civil: { a: 'อำเภอ/เขตที่จำเลยมีภูมิลำเนา', b: 'อำเภอ/เขตที่มูลคดีเกิด', ra: 'จำเลยมีภูมิลำเนาในเขตศาล', rb: 'มูลคดีเกิดในเขตศาล', law: 'ป.วิ.พ. มาตรา 4', size: 'ทุนทรัพย์ที่ฟ้อง', small: 'ไม่เกิน 300,000 บาท', big: 'เกิน 300,000 บาท' },
  criminal: { a: 'อำเภอ/เขตที่จำเลยมีที่อยู่หรือถูกจับ', b: 'อำเภอ/เขตที่เกิดเหตุ', ra: 'จำเลยมีที่อยู่หรือถูกจับในเขตศาล', rb: 'ความผิดเกิดในเขตศาล', law: 'ป.วิ.อ. มาตรา 22', size: 'อัตราโทษของข้อหา', small: 'จำคุกไม่เกิน 3 ปี หรือปรับไม่เกิน 60,000 บาท', big: 'โทษสูงกว่านั้น' },
};

/** ศาลที่ฟ้องได้จากสถานที่ที่เลือก: [{ court, reasons: Set, parts: Set }] — size: small = ศาลแขวงถ้ามี · big = ศาลชั้นต้น · any = ทั้งสอง */
export function pickCourts(data, { jt, size, a, b }) {
  const fits = (c) => c[4] === 'both' || c[4] === jt || !c[4];
  const out = new Map();
  for (const [place, reason] of [[a, 'ra'], [b, 'rb']]) {
    if (!place) continue;
    for (const [partLabel, idxs] of place[3]) {
      const cs = idxs.map((i) => data.courts[i]).filter((c) => c[3] !== 'juv' && fits(c));
      const mag = cs.filter((c) => c[3] === 'mag'), main = cs.filter((c) => c[3] === 'main');
      const pick = size === 'small' ? (mag.length ? mag : main) : size === 'big' ? main : [...main, ...mag];
      for (const c of pick) {
        const e = out.get(c[0]) || { court: c, reasons: new Set(), parts: new Set() };
        e.reasons.add(reason);
        if (place[3].length > 1) e.parts.add(`${place[0]} ${partLabel}`);
        out.set(c[0], e);
      }
    }
  }
  return [...out.values()];
}

function mount(root) {
  const uid = Math.random().toString(36).slice(2, 7);
  root.innerHTML = `<div class="cp">
    <div class="cp-row"><div class="seg" role="radiogroup" aria-label="ประเภทคดี"><label><input type="radio" name="cpjt-${uid}" value="civil" checked><span>คดีแพ่ง</span></label><label><input type="radio" name="cpjt-${uid}" value="criminal"><span>คดีอาญา</span></label></div></div>
    <div class="cp-grid">
      <label class="cp-f"><span data-r="la"></span><input type="text" data-r="a" list="cpl-${uid}" autocomplete="off" placeholder="พิมพ์ชื่ออำเภอหรือเขต" disabled></label>
      <label class="cp-f"><span data-r="lb"></span><input type="text" data-r="b" list="cpl-${uid}" autocomplete="off" placeholder="ถ้าเป็นที่เดียวกัน เว้นว่างได้" disabled></label>
      <label class="cp-f"><span data-r="ls"></span><select data-r="size"></select></label>
    </div>
    <datalist id="cpl-${uid}"></datalist>
    <div class="cp-out" data-r="out" aria-live="polite"><p class="jhint">กำลังโหลดข้อมูลศาล…</p></div>
  </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const jtOf = () => root.querySelector('input[type=radio]:checked').value;
  let data = null, byLabel = new Map();

  const labels = () => {
    const t = TXT[jtOf()];
    $('la').textContent = t.a; $('lb').textContent = t.b; $('ls').textContent = t.size;
    const cur = $('size').value || 'any';
    $('size').innerHTML = `<option value="any">ยังไม่แน่ใจ</option><option value="small">${esc(t.small)}</option><option value="big">${esc(t.big)}</option>`;
    $('size').value = cur;
  };
  const find = (v) => { const s = v.trim(); if (!s) return null; return byLabel.get(s) || [...byLabel.entries()].find(([k]) => k.includes(s))?.[1] || null; };

  function render() {
    if (!data) return;
    const jt = jtOf(), t = TXT[jt], size = $('size').value;
    const a = find($('a').value), b = find($('b').value);
    const out = $('out');
    for (const [k, v] of [['a', a], ['b', b]]) $(k).toggleAttribute('aria-invalid', !!$(k).value.trim() && !v);
    if (!a && !b) { out.innerHTML = '<p class="jhint">พิมพ์ชื่ออำเภอหรือเขตอย่างน้อยหนึ่งช่อง ระบบจะบอกทุกศาลที่ฟ้องได้</p>'; return; }
    const list = pickCourts(data, { jt, size, a, b });
    if (!list.length) { out.innerHTML = '<p class="jhint">ไม่พบศาลที่ตรงเงื่อนไขในข้อมูล ลองเปลี่ยนตัวเลือก หรือดูตารางรายจังหวัดด้านล่าง</p>'; return; }
    const places = [a, b].filter(Boolean);
    out.innerHTML = `<div class="jcard">
      <p class="cp-n"><b>ฟ้องได้ ${list.length} ศาล</b>${list.length > 1 ? ' เลือกยื่นที่ศาลใดศาลหนึ่ง' : ''}</p>
      <ul class="cp-list">${list.map(({ court: c, reasons, parts }) => `<li>
        <div><${c[1] ? `a href="${esc(c[1])}"` : 'b'} class="cp-c">${esc(c[0])}</${c[1] ? 'a' : 'b'}><small>${c[3] === 'mag' ? 'ศาลแขวง' : 'ศาลชั้นต้น'}${c[4] === 'civil' ? ' · รับคดีแพ่ง' : c[4] === 'criminal' ? ' · รับคดีอาญา' : ''}</small></div>
        <p>${[...reasons].map((r) => esc(t[r])).join(' และ')} <span class="s">(${esc(t.law)})</span>${parts.size ? `<br><span class="s">${esc([...parts].join(' · '))}</span>` : ''}</p>
        ${c[2] ? `<a class="cp-tel" href="tel:${esc(c[2].replace(/\s+/g, ''))}">โทร ${esc(c[2])}</a>` : ''}
      </li>`).join('')}</ul>
      <p class="fine">${places.map((p) => `<a href="${esc(p[2])}">ศาลทั้งหมดใน${esc(p[0])} จังหวัด${esc(p[1])}</a>`).join(' · ')}</p>
      <p class="fine">${jt === 'civil'
    ? 'คดีเกี่ยวกับอสังหาริมทรัพย์ ฟ้องที่ศาลซึ่งทรัพย์ตั้งอยู่ในเขตได้ด้วย (ป.วิ.พ. มาตรา 4 ทวิ)'
    : 'ถ้าจำเลยเป็นเด็กหรือเยาวชน คดีขึ้นศาลเยาวชนและครอบครัวของพื้นที่นั้น'} เกณฑ์ศาลแขวงเป็นข้อมูลของเว็บไซต์ ตรวจเกณฑ์ปัจจุบันกับศาลก่อนยื่นฟ้อง</p>
    </div>`;
  }

  labels();
  root.addEventListener('input', render);
  root.addEventListener('change', (e) => { if (e.target.type === 'radio') labels(); render(); });
  fetch(root.dataset.src).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
    data = d;
    byLabel = new Map(d.places.map((p) => [`${p[0]} จังหวัด${p[1]}`, p]));
    root.querySelector('datalist').innerHTML = [...byLabel.keys()].map((k) => `<option value="${esc(k)}">`).join('');
    $('a').disabled = $('b').disabled = false;
    render();
  }).catch(() => { $('out').innerHTML = '<p class="jhint">โหลดข้อมูลศาลไม่สำเร็จ ใช้เครื่องมือค้นหาตามจังหวัดด้านล่างแทนได้</p>'; });
}

if (typeof document !== 'undefined') document.querySelectorAll('[data-court-picker]').forEach((el) => { el.classList.add('jt-mounted'); mount(el); });
