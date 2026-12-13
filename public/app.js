(() => {
'use strict';
const B = JSON.parse(document.getElementById('boot').textContent);
const { hours, floors, zones, features } = B;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ic = (n, c = '') => `<svg class="i${c ? ' ' + c : ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const FEAT_IC = { quiet: 'moon', power: 'plug', private: 'lock', screen: 'screen', view: 'window', open: 'sun' };
const ADDON_IC = { screen: 'screen', coffee: 'coffee', flowers: 'flower' };
const root = document.documentElement;
// الحركة هنا جزء من فكرة الصفحة، فلا نطفئها حتى لو كان «تقليل الحركة» مفعّلاً في النظام؛
// نكتفي في هذه الحالة بإيقاف الحركات المتكررة من CSS
const calm = { matches: false };
const wide = matchMedia('(min-width: 960px)');
const EASE = 'cubic-bezier(.22,.8,.24,1)';
root.classList.add('js');
const play = (el, frames, opts) => (el && el.animate && !calm.matches ? el.animate(frames, { duration: 380, easing: EASE, ...opts }) : null);

// على النت البطيء نكتفي بخط الجهاز ولا نحمّل صور المساحات إلا بطلب
const net = navigator.connection;
const slowNet = Boolean(net && (net.saveData || /2g/.test(net.effectiveType || '')));
if (net && net.effectiveType === '4g' && !net.saveData) root.classList.add('rich');

const tables = new Map();
floors.forEach((f) => f.tables.forEach((t) => tables.set(t.id, { ...t, floor: f })));
const ALL = [...tables.values()];
const MAX_SEATS = Math.max(...ALL.map((t) => t.seats));
const SLOTS = [];
for (let t = hours.firstSlot; t <= hours.lastSlot; t += hours.step) SLOTS.push(t);

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('eiffelya.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('eiffelya.' + k, JSON.stringify(v)); } catch { /* تصفح خاص */ } },
};

/* ---------- مصدر البيانات: السيرفر، أو الجهاز نفسه في النسخة الثابتة (GitHub Pages) ---------- */
const local = {
  list() { return store.get('bookings') || []; },
  busy(date) {
    const busy = {};
    for (const [id, t] of B.demoBusy) (busy[id] ||= []).push(t);
    for (const b of local.list()) if (b.date === date) (busy[b.tableId] ||= []).push(b.time);
    return busy;
  },
};
if (B.static) {
  B.today = Shared.nowIn(hours.timeZone);
  const start = B.today.minutes >= hours.lastSlot ? 1 : 0;
  B.dates = Array.from({ length: hours.daysAhead }, (_, i) => new Date(Date.parse(B.today.date + 'T00:00:00Z') + (i + start) * 864e5).toISOString().slice(0, 10));
  B.busy = local.busy(B.dates[0]);
}
const staffUrl = (code) => `${location.origin}${new URL('c.html', location.href).pathname}#${code}`;

function ticketOf(b, code) {
  const t = tables.get(b.tableId);
  const url = staffUrl(code);
  let qr = null;
  try { qr = QR.svgPath(url); } catch { /* الرابط أطول من الرمز */ }
  return {
    code, date: b.date, time: b.time, guests: b.guests, name: b.name,
    dateLabel: Shared.dateLabel(b.date), timeLabel: timeLabel(b.time),
    tableId: t.id, zone: zones[t.zone].name, floorId: t.floor.id, floorName: t.floor.name,
    addons: B.addons.filter((a) => b.addons.includes(a.id)).map((a) => a.label), url, qr,
  };
}

function localBook(p) {
  const t = tables.get(p.tableId);
  const now = Shared.nowIn(hours.timeZone);
  const no = (status, error) => ({ status, data: { error } });
  if (!t) return no(400, 'اختر طاولة من الخريطة.');
  if (!B.dates.includes(p.date)) return no(400, 'اختر يوماً من الأيام المتاحة.');
  if (p.date === now.date && p.time <= now.minutes) return no(400, 'هذا الوقت مضى، اختر وقتاً لاحقاً.');
  if (p.guests > t.seats) return no(400, `هذه الطاولة تتسع حتى ${t.seats} أشخاص.`);
  if ((local.busy(p.date)[t.id] || []).some((s) => Math.abs(s - p.time) < hours.duration)) return no(409, 'سبقك أحد إلى هذه الطاولة. اختر طاولة أو وقتاً آخر.');
  const phone = p.phone.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s()-]/g, '');
  if (!/^\+?\d{8,15}$/.test(phone)) return no(400, 'رقم الهاتف غير صحيح، مثال: 09XXXXXXXX');
  const b = {
    tableId: t.id, date: p.date, time: p.time, guests: p.guests, name: p.name.trim().slice(0, 60), phone,
    note: p.note.trim().slice(0, 120), addons: p.addons, nonce: Math.random().toString(36).slice(2, 5),
  };
  // بيانات الحجز كلها داخل رابط الـQR، فإن طال نقصّر الملاحظة ثم الاسم حتى يتسع الرمز
  let code = Shared.encodeTicket(b, B.addons);
  while (staffUrl(code).length > 210 && (b.note || b.name.length > 2)) {
    if (b.note) b.note = b.note.slice(0, -1); else b.name = b.name.slice(0, -1);
    code = Shared.encodeTicket(b, B.addons);
  }
  store.set('bookings', [...local.list(), { code, tableId: b.tableId, date: b.date, time: b.time }]);
  return { status: 201, data: ticketOf(b, code) };
}

const api = B.static ? {
  availability: async (date) => ({ busy: local.busy(date) }),
  book: async (p) => localBook(p),
} : {
  async availability(date) {
    const res = await fetch(`api/availability?date=${encodeURIComponent(date)}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  },
  async book(p) {
    const res = await fetch('api/bookings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p), signal: AbortSignal.timeout(25000),
    });
    return { status: res.status, data: await res.json() };
  },
};

/* ---------- نصوص ---------- */
function timeLabel(t) {
  const h = Math.floor(t / 60) % 24;
  const part = h < 12 ? 'صباحاً' : h < 16 ? 'ظهراً' : 'مساءً';
  return `${h % 12 || 12}:${String(t % 60).padStart(2, '0')} ${part}`;
}
const fmt = (opts) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'UTC', ...opts });
const day = (d) => new Date(d + 'T00:00:00Z');
const longDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const weekday = fmt({ weekday: 'long' });
const month = fmt({ month: 'long' });
const dayName = (d) => (d === B.today.date ? 'اليوم' : weekday.format(day(d)));
const guestsLabel = (n) => (n === 1 ? 'شخص واحد' : n === 2 ? 'شخصان' : n <= 10 ? `${n} أشخاص` : `${n} شخصاً`);
const seatsLabel = (n) => (n === 2 ? 'مقعدان' : n <= 10 ? `${n} مقاعد` : `${n} مقعداً`);
const tablesLabel = (n) => (n === 1 ? 'طاولة واحدة' : n === 2 ? 'طاولتان' : n <= 10 ? `${n} طاولات` : `${n} طاولة`);
const hoursLabel = (m) => (m === 60 ? 'ساعة' : m === 120 ? 'ساعتين' : `${m / 60} ساعات`);

/* ---------- الحالة ---------- */
const busyByDate = { [B.dates[0]]: B.busy };
const state = { step: 1, view: 'floor', date: B.dates[0], time: 0, guests: 2, floor: floors[0].id, table: null, meeting: false, sending: false };

function minTime(date) {
  if (date !== B.today.date) return hours.firstSlot;
  const next = (Math.floor(B.today.minutes / hours.step) + 1) * hours.step;
  return Math.min(Math.max(hours.firstSlot, next), hours.lastSlot);
}
state.time = Math.max(20 * 60, minTime(state.date));

const known = (date = state.date) => Boolean(busyByDate[date]);
const busyAt = (id, time = state.time, date = state.date) =>
  (busyByDate[date]?.[id] || []).some((s) => Math.abs(s - time) < hours.duration);
const forMeeting = (t) => t.features.includes('private') || (t.features.includes('quiet') && t.features.includes('power'));
const fits = (t) => t.seats >= state.guests && (!state.meeting || forMeeting(t));
const status = (t, time = state.time) => (busyAt(t.id, time) ? 'busy' : fits(t) ? 'free' : 'off');
const freeIn = (list, time = state.time) => list.filter((t) => status(t, time) === 'free').length;
const pickable = () => {
  const t = tables.get(state.table);
  return Boolean(t && known() && status(t) === 'free');
};
const skyOf = (t) => (t < 16 * 60 ? 'day' : t < 18 * 60 ? 'dusk' : 'night');

/* ---------- رسم المخطط ---------- */
const chair = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><path class="chair" d="M-8 4V0A8 7 0 0 1 8 0V4Q0 1 -8 4Z"/></g>`;

function shapeOf(t) {
  if (t.shape === 'round') {
    const r = t.seats > 2 ? 19 : 15;
    return { w: r * 2, h: r * 2, el: (c, dy = 0) => `<circle class="${c}" cy="${dy}" r="${r}"/>` };
  }
  const w = t.w || 34;
  const h = t.h || 34;
  return { w, h, el: (c, dy = 0) => `<rect class="${c}" x="${-w / 2}" y="${-h / 2 + dy}" width="${w}" height="${h}" rx="5"/>` };
}

function chairs(t, s) {
  const X = s.w / 2 + 7;
  const Y = s.h / 2 + 7;
  if (t.shape !== 'rect') {
    const all = [chair(-X, 0, -90), chair(X, 0, 90), chair(0, -Y, 0), chair(0, Y, 180)];
    return all.slice(0, t.seats > 2 ? 4 : 2).join('');
  }
  const flat = s.w >= s.h;
  const ends = t.seats >= 8 ? 2 : 0;
  const side = (t.seats - ends) / 2;
  const long = flat ? s.w : s.h;
  let out = '';
  for (let i = 0; i < side; i++) {
    const p = -long / 2 + (long / side) * (i + 0.5);
    out += flat ? chair(p, -Y, 0) + chair(p, Y, 180) : chair(-X, p, -90) + chair(X, p, 90);
  }
  if (ends) out += flat ? chair(-X, 0, -90) + chair(X, 0, 90) : chair(0, -Y, 0) + chair(0, Y, 180);
  return out;
}

function runner(t, s) {
  if (t.shape === 'round') return '';
  const flat = s.w >= s.h;
  const w = flat ? s.w : s.w * 0.5;
  const h = flat ? s.h * 0.5 : s.h;
  return `<rect class="runner" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}"/>`;
}

function tableSvg(t, mini) {
  const s = shapeOf(t);
  const reach = Math.max(s.w, s.h) / 2 + 16;
  const attrs = mini ? `class="tb${mini === t.id ? ' sel mine' : ''}"` : `class="tb" data-id="${t.id}" role="button" tabindex="-1"`;
  return `<g ${attrs} transform="translate(${t.x} ${t.y})"><circle class="lamp" r="${reach + 14}"/>`
    + `<rect class="hit" x="${-s.w / 2 - 15}" y="${-s.h / 2 - 15}" width="${s.w + 30}" height="${s.h + 30}"/>`
    + `<circle class="ring" r="${reach}"/><g class="body">${chairs(t, s)}${s.el('shade', 3)}${s.el('top-face')}${runner(t, s)}<text class="num">${t.id}</text></g></g>`;
}

const PROPS = {
  counter: (p) => `<rect class="prop" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.h / 2}"/><text class="pl" x="${p.x + p.w / 2}" y="${p.y + p.h / 2}">${esc(p.label)}</text>`,
  stairs: (p) => {
    let steps = '';
    for (let x = p.x + 10; x < p.x + p.w; x += 10) steps += `<path class="tread" d="M${x} ${p.y + 4}v${p.h - 22}"/>`;
    return `<rect class="prop" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="4"/>${steps}<text class="pl" x="${p.x + p.w / 2}" y="${p.y + p.h - 9}">الدرج ${esc(p.label)}</text>`;
  },
  column: (p) => `<circle class="pillar" cx="${p.x}" cy="${p.y}" r="7"/>`,
  plant: (p) => [[-5, 0], [4, -4], [3, 5]].map(([a, b]) => `<circle class="leaf" cx="${p.x + a}" cy="${p.y + b}" r="6"/>`).join(''),
  screen: (p) => `<rect class="prop" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`,
  tree: (p) => `<g transform="translate(${p.x} ${p.y})"><circle class="canopy" r="17"/><circle class="canopy hi" cx="-5" cy="-5" r="9"/><circle class="trunk" r="2.4"/></g>`,
  fountain: (p) => `<g transform="translate(${p.x} ${p.y})"><circle class="basin" r="25"/><circle class="water" r="19"/><circle class="ripple" r="12"/><circle class="basin" r="5"/></g>`,
};

// أضواء معلّقة: خيط منحنٍ عليه مصابيح صغيرة
function lightsSvg(list = []) {
  return list.map(([x1, y1, x2, y2]) => {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2 + 16;
    let bulbs = '';
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2;
      const y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2;
      bulbs += `<circle class="bulb-glow" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/><circle class="bulb" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.9"/>`;
    }
    return `<path class="string" d="M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}"/>${bulbs}`;
  }).join('');
}

function planSvg(floor, mini) {
  const xs = floor.rooms.flatMap((r) => [r.x, r.x + r.w]);
  const ys = floor.rooms.flatMap((r) => [r.y, r.y + r.h]);
  const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const rooms = floor.rooms.map((r) => `<rect class="room${r.outdoor ? ' out' : ''}${r.lawn ? ' lawn' : ''}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`
    + `<rect fill="url(#${r.lawn ? 'grass' : r.outdoor ? 'deck' : 'tile'})" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`
    + `<rect class="wall${r.outdoor ? ' out' : ''}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`).join('');
  const shell = floor.outdoor
    ? `<rect class="hedge" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="14"/>`
    : `<rect class="shell" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6"/><rect class="shell-line" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6"/>`;
  const windows = floor.windows.map(([a, b, c, d]) => `<path class="glass" d="M${a} ${b}L${c} ${d}"/>`).join('');
  const doors = floor.doors.map((d) => `<path class="gap" d="M${d.x} ${d.y}h${d.w}"/><path class="swing" d="M${d.x} ${d.y}a${d.w / 2} ${d.w / 2} 0 0 1 ${d.w / 2} -${d.w / 2}M${d.x + d.w} ${d.y}a${d.w / 2} ${d.w / 2} 0 0 0 -${d.w / 2} -${d.w / 2}"/>${d.label ? `<text class="pl" x="${d.x + d.w / 2}" y="${d.y - 9}">${esc(d.label)}</text>` : ''}`).join('');
  const labels = floor.rooms.map((r) => `<text class="rl" x="${r.x + r.w / 2}" y="${r.labelY || r.y + 18}">${esc(r.label)}</text>`).join('');
  const props = floor.props.map((p) => PROPS[p.type](p)).join('');
  return rooms + shell + windows + doors + props + labels + floor.tables.map((t) => tableSvg(t, mini)).join('') + lightsSvg(floor.lights);
}

/* ---------- المسرح: مخطط المساحة المختارة ---------- */
const studio = $('studio');
const stage = $('stage');
const building = $('building');
building.innerHTML = floors.map((f) => `<div class="plate${f.outdoor ? ' open-air' : ''}" data-floor="${f.id}"><i class="slab"></i>`
  + `<svg class="plan" viewBox="0 0 360 520">${planSvg(f)}</svg></div>`).join('');
const plates = [...building.querySelectorAll('.plate')];
const tableEls = new Map([...building.querySelectorAll('.tb')].map((g) => [g.dataset.id, g]));
const floorOf = (id) => floors.find((f) => f.id === id);
// كل مساحة في مكانها الحقيقي: الأدوار فوق بعض والجلسات الخارجية بجانب المبنى،
// فالتنقل بينها انزلاق بالاتجاه الصحيح (للأعلى إلى الأول، وللجانب إلى الحديقة)
const spot = (f) => (f.outdoor ? { x: -440, y: 0 } : { x: 0, y: -f.level * 620 });
const world = building.parentElement;
let camFloor = null;

// الكاميرا: cam.k تكبير فوق ملاءمة المساحة للمسرح، وcx/cy نقطة النظر بإحداثيات المخطط
const cam = { k: 1, cx: 180, cy: 260 };
const K_MAX = 4;
let fit = { s: 1, W: 0, h: 0, off: 0 };

function measureFit() {
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  if (!W || !H) return false;
  const big = wide.matches;
  const top = big ? 132 : 48;
  const bottom = big ? 64 : 28;
  const h = Math.max(120, H - top - bottom);
  fit = { s: Math.min((W - 28) / 360, h / 520), W, h, off: (top - bottom) / 2 };
  return true;
}

function applyCam() {
  cam.k = Math.min(K_MAX, Math.max(1, cam.k));
  const S = fit.s * cam.k;
  const lim = (v, half, size) => (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, v)));
  cam.cx = lim(cam.cx, (fit.W - 28) / (2 * S), 360);
  cam.cy = lim(cam.cy, fit.h / (2 * S), 520);
  building.style.transform = `translate(0px, ${fit.off}px) scale(${S.toFixed(4)}) translate(${(180 - cam.cx).toFixed(1)}px, ${(260 - cam.cy).toFixed(1)}px)`;
  building.style.setProperty('--s', S.toFixed(3));
  $('zoomIn').disabled = cam.k >= K_MAX - 0.01;
  $('zoomOut').disabled = cam.k <= 1.01;
}

// العرض الأول لكل مساحة: مكبّر حول الطاولات المتاحة حتى تكون كبيرة وواضحة
function resetCam() {
  cam.k = 1; cam.cx = 180; cam.cy = 260;
  if (!measureFit()) return;
  cam.k = Math.min(wide.matches ? 1.3 : 2.6, Math.max(1, (fit.W - 24) / 360 / fit.s));
  const f = floorOf(state.floor);
  const free = known() ? f.tables.filter((t) => status(t) === 'free') : [];
  const pts = free.length ? free : f.tables;
  cam.cx = pts.reduce((n, t) => n + t.x, 0) / pts.length;
  cam.cy = pts.reduce((n, t) => n + t.y, 0) / pts.length;
}

function focusTable(t) {
  if (!t || !measureFit()) return;
  cam.k = Math.max(cam.k, wide.matches ? 1.7 : 2.6);
  cam.cx = t.x;
  cam.cy = t.y;
}

function camera() {
  hideTip();
  if (!measureFit()) return;
  // تبتعد الكاميرا قليلاً أثناء الانتقال ثم تعود، كأنك تنتقل بالمصعد
  if (camFloor && camFloor !== state.floor) {
    play(world, [{ transform: 'scale(1)' }, { transform: 'scale(.88)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 1100, easing: 'cubic-bezier(.45,0,.2,1)' });
  }
  camFloor = state.floor;
  applyCam();
  const a = spot(floorOf(state.floor));
  plates.forEach((p) => {
    const f = floorOf(p.dataset.floor);
    const b = spot(f);
    p.style.setProperty('--px', `${b.x - a.x}px`);
    p.style.setProperty('--py', `${b.y - a.y}px`);
    p.classList.toggle('away', f.id !== state.floor);
  });
}

// تكبير حول نقطة على الشاشة: النقطة التي تحت المؤشر تبقى مكانها
function zoomAt(x, y, k) {
  if (!measureFit()) return;
  const r = stage.getBoundingClientRect();
  const dx = x - (r.left + fit.W / 2);
  const dy = y - (r.top + stage.clientHeight / 2 + fit.off);
  const S = fit.s * cam.k;
  const px = cam.cx + dx / S;
  const py = cam.cy + dy / S;
  cam.k = Math.min(K_MAX, Math.max(1, k));
  const S2 = fit.s * cam.k;
  cam.cx = px - dx / S2;
  cam.cy = py - dy / S2;
  applyCam();
}
let liveTimer;
function live(cls, ms) {
  stage.classList.add(cls);
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => stage.classList.remove(cls), ms);
}
const mapOn = () => state.step > 1;
const stageCenter = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2 + fit.off]; };

$('zoom').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  live('quick', 500);
  if (b.id === 'zoomFit') { resetCam(); applyCam(); return; }
  zoomAt(...stageCenter(), cam.k * (b.id === 'zoomIn' ? 1.5 : 1 / 1.5));
});

// العجلة تكبّر وتصغّر داخل الخريطة
stage.addEventListener('wheel', (e) => {
  if (!mapOn()) return;
  e.preventDefault();
  hideTip();
  live('live', 160);
  const dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1);
  zoomAt(e.clientX, e.clientY, cam.k * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022)));
}, { passive: false });
stage.addEventListener('dblclick', (e) => {
  if (!mapOn() || e.target.closest('.stage-top, .zoom')) return;
  live('quick', 500);
  zoomAt(e.clientX, e.clientY, cam.k * 1.8);
});

// السحب يحرّك الخريطة، وإصبعان يكبّران (على الموبايل)
const touchPts = new Map();
let pan = null;
stage.addEventListener('pointerdown', (e) => {
  if (!mapOn() || e.button > 0 || e.target.closest('.stage-top, .zoom')) return;
  if (e.pointerType === 'mouse') touchPts.clear();
  touchPts.set(e.pointerId, [e.clientX, e.clientY]);
  pan = { moved: touchPts.size > 1, x0: e.clientX, y0: e.clientY };
});
stage.addEventListener('pointermove', (e) => {
  const prev = touchPts.get(e.pointerId);
  if (!prev || !pan) return;
  if (!pan.moved && Math.hypot(e.clientX - pan.x0, e.clientY - pan.y0) < 6) return;
  if (!pan.moved || !stage.hasPointerCapture(e.pointerId)) {
    // نلتقط المؤشر فقط بعد أن يبدأ السحب، حتى يبقى الضغط العادي على الطاولة اختياراً لها
    pan.moved = true;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('panning');
    hideTip();
  }
  if (touchPts.size === 2) {
    const [a, b] = [...touchPts.values()];
    const other = a === prev ? b : a;
    const d0 = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
    const d1 = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
    if (d0 > 10) zoomAt((e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2, cam.k * (d1 / d0));
  } else {
    const S = fit.s * cam.k;
    cam.cx -= (e.clientX - prev[0]) / S;
    cam.cy -= (e.clientY - prev[1]) / S;
    applyCam();
  }
  touchPts.set(e.pointerId, [e.clientX, e.clientY]);
});
const endPan = (e) => {
  touchPts.delete(e.pointerId);
  if (!touchPts.size) { stage.classList.remove('panning'); pan = null; }
};
addEventListener('pointerup', endPan);
addEventListener('pointercancel', endPan);

/* ---------- عناصر التحكم ---------- */
const rail = $('days');
rail.insertAdjacentHTML('beforeend', B.dates.map((d) => `<button type="button" role="radio" data-date="${d}" aria-label="${longDate.format(day(d))}">`
  + `<small>${dayName(d)}</small><b>${day(d).getUTCDate()}</b><small>${month.format(day(d))}</small></button>`).join(''));

$('floors').innerHTML = floors.map((f) => `<button type="button" role="tab" data-floor="${f.id}" aria-label="${esc(f.name)}">${ic(f.icon || 'ground')}<span>${esc(f.short || f.name)}</span><small></small></button>`).join('') + '<i class="ind" id="segInd"></i>';

// أوقات مقترحة بضغطة واحدة
const shortTime = (t) => `${Math.floor(t / 60) % 12 || 12}:${String(t % 60).padStart(2, '0')}`;
const QUICK = [[13 * 60, 'غداء'], [17 * 60, 'عصرية'], [20 * 60, 'عشاء'], [22 * 60, 'سهرة']].filter(([t]) => t >= hours.firstSlot && t <= hours.lastSlot);
$('quick').innerHTML = QUICK.map(([t, n]) => `<button type="button" data-time="${t}" aria-label="${n}، ${timeLabel(t)}"><b>${n}</b><small>${shortTime(t)}</small></button>`).join('');
$('quick').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && !b.disabled) setTime(Number(b.dataset.time));
});

$('bars').innerHTML = SLOTS.map(() => '<i><b></b></i>').join('');
$('people').innerHTML = Array.from({ length: MAX_SEATS }, () => ic('person')).join('');
const peopleEls = [...$('people').children];
const timeInput = $('time');
timeInput.min = hours.firstSlot;
timeInput.max = hours.lastSlot;
timeInput.step = hours.step;
$('tickA').textContent = timeLabel(hours.firstSlot);
$('tickB').textContent = timeLabel(SLOTS[Math.floor(SLOTS.length / 2)]);
$('tickC').textContent = timeLabel(hours.lastSlot);

// لوحة التوفر في الخطوة الأولى (على الكمبيوتر)
$('ambAreas').innerHTML = floors.map((f) => `<li data-floor="${f.id}"><span class="ar-ic">${ic(f.icon || 'ground')}</span>`
  + `<span class="am-t"><b>${esc(f.name)}</b><i class="meter"><i></i></i></span><b class="am-n"></b></li>`).join('');

function slideInd(ind, btn) {
  if (!btn || !btn.offsetWidth) { ind.style.opacity = '0'; return; }
  const first = !ind.dataset.placed;
  if (first) ind.classList.add('instant');
  ind.style.opacity = '1';
  ind.style.width = `${btn.offsetWidth}px`;
  ind.style.transform = `translateX(${btn.offsetLeft}px)`;
  if (first) { void ind.offsetWidth; ind.classList.remove('instant'); ind.dataset.placed = '1'; }
}

// عدّاد يتحرك من الرقم القديم إلى الجديد
function countTo(el, n) {
  const from = Number(el.dataset.n || 0);
  el.dataset.n = n;
  if (from === n || calm.matches) { el.textContent = n; return; }
  const t0 = performance.now();
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / 650);
    el.textContent = Math.round(from + (n - from) * (1 - (1 - k) ** 3));
    if (k < 1 && el.dataset.n === String(n)) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- التحديث ---------- */
function paint() {
  const ok = known();
  stage.dataset.sky = skyOf(state.time);
  stage.dataset.mode = state.view;
  studio.dataset.step = state.step;

  tableEls.forEach((g, id) => {
    const t = tables.get(id);
    const st = ok ? status(t) : 'off';
    const reachable = state.step > 1 && t.floor.id === state.floor;
    g.classList.toggle('busy', st === 'busy');
    g.classList.toggle('off', st === 'off');
    g.classList.toggle('sel', id === state.table);
    g.tabIndex = reachable ? 0 : -1;
    g.setAttribute('aria-hidden', String(!reachable));
    g.setAttribute('aria-pressed', String(id === state.table));
    g.setAttribute('aria-label', `طاولة ${t.id}، ${zones[t.zone].name}، ${seatsLabel(t.seats)}، ${st === 'busy' ? 'محجوزة' : st === 'off' ? 'لا تناسب طلبك' : 'متاحة'}`);
  });

  let selBtn = null;
  $('floors').querySelectorAll('button').forEach((b) => {
    const f = floorOf(b.dataset.floor);
    const on = f.id === state.floor;
    if (on) selBtn = b;
    b.setAttribute('aria-selected', String(on));
    b.querySelector('small').textContent = ok ? freeIn(f.tables) : '';
  });
  if (state.step > 1) slideInd($('segInd'), selBtn);

  rail.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.date === state.date;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  if (state.step === 1) slideInd($('dayInd'), rail.querySelector('[aria-checked=true]'));

  paintTime();
  $('dateLong').textContent = longDate.format(day(state.date));
  $('guests').firstChild.textContent = state.guests;
  $('guestsOut').textContent = guestsLabel(state.guests);
  peopleEls.forEach((el, i) => el.classList.toggle('on', i < state.guests));
  $('minus').disabled = state.guests <= 1;
  $('plus').disabled = state.guests >= MAX_SEATS;

  $('steps').querySelectorAll('button').forEach((b) => {
    const n = Number(b.dataset.go);
    b.parentElement.className = n === state.step ? 'current' : n < state.step ? 'done' : '';
    b.disabled = (n === 3 && state.step < 3 && !pickable()) || (n === 2 && !freeIn(ALL));
    if (n === state.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  $('progress').style.setProperty('--p', (state.step - 1) / 2);

  paintAmb();
  paintFree();
  paintDetail();
  paintRecap();
  paintFoot();
  paintHint();
  liveLine();
}

function paintTime() {
  const ok = known();
  const min = minTime(state.date);
  $('timeOut').textContent = timeLabel(state.time);
  timeInput.value = state.time;
  timeInput.setAttribute('aria-valuetext', timeLabel(state.time));
  $('quick').querySelectorAll('button').forEach((b) => {
    const t = Number(b.dataset.time);
    b.classList.toggle('on', t === state.time);
    b.disabled = t < min;
  });
  [...$('bars').children].forEach((bar, i) => {
    const t = SLOTS[i];
    const used = ok ? ALL.filter((x) => busyAt(x.id, t)).length / ALL.length : 0;
    bar.style.setProperty('--h', Math.max(0.07, used).toFixed(3));
    bar.classList.toggle('past', t < min);
    bar.classList.toggle('on', t === state.time);
  });
  $('scrubInd').style.right = `${((SLOTS.indexOf(state.time) + 0.5) / SLOTS.length) * 100}%`;
}

function paintAmb() {
  if (state.step !== 1) return;
  const ok = known();
  const n = ok ? freeIn(ALL) : 0;
  $('ambWhen').textContent = `${dayName(state.date)} الساعة ${timeLabel(state.time)}، ${guestsLabel(state.guests)}${state.meeting ? '، اجتماع عمل' : ''}`;
  countTo($('ambNum'), n);
  $('ambUnit').textContent = !ok ? 'جارٍ تحميل الحجوزات…' : !n ? 'لا طاولات متاحة، جرّب وقتاً آخر' : n === 1 ? 'طاولة متاحة لك' : n === 2 ? 'طاولتان متاحتان لك' : n <= 10 ? 'طاولات متاحة لك' : 'طاولة متاحة لك';
  $('ambAreas').querySelectorAll('li').forEach((li) => {
    const f = floorOf(li.dataset.floor);
    const free = ok ? freeIn(f.tables) : 0;
    li.querySelector('.meter i').style.setProperty('--k', (free / f.tables.length).toFixed(3));
    countTo(li.querySelector('.am-n'), free);
    li.classList.toggle('none', ok && !free);
  });
}

function paintFoot() {
  const t = tables.get(state.table);
  const parts = [['cal', dayName(state.date)], ['clock', timeLabel(state.time)], ['users', guestsLabel(state.guests)]];
  if (state.step > 1 && t) parts.push(['pin', `طاولة ${t.id}`, 'mine']);
  const key = parts.map((p) => p[1]).join('|');
  const sum = $('summary');
  if (sum.dataset.key !== key) {
    // الشريحة التي تغيّرت فقط هي التي تنبض
    const before = (sum.dataset.key || '').split('|');
    sum.innerHTML = parts.map(([i, text, c], n) => `<li class="${[c, sum.dataset.key && before[n] !== text ? 'new' : ''].filter(Boolean).join(' ')}">${ic(i)}${esc(text)}</li>`).join('');
    sum.dataset.key = key;
  }
  const next = $('next');
  let label;
  $('back').hidden = state.step === 1;
  if (state.step === 1) {
    const n = freeIn(ALL);
    next.disabled = !known() || !n;
    label = !known() ? 'جارٍ تحميل الحجوزات…' : n ? `اعرض ${tablesLabel(n)} متاحة` : 'لا طاولات متاحة، غيّر الوقت';
  } else if (state.step === 2) {
    next.disabled = !pickable();
    label = pickable() ? `تابع بطاولة ${t.id}` : 'اختر طاولة متاحة';
  } else {
    next.disabled = state.sending;
    label = state.sending ? 'جارٍ تأكيد الحجز…' : 'أكّد الحجز';
  }
  const out = $('nextLabel');
  if (out.textContent !== label) {
    out.textContent = label;
    if (sum.dataset.ready) play(out, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320 });
  }
  sum.dataset.ready = '1';
}

function paintHint() {
  const s = state.step === 2 && known() && !state.table ? 'اضغط على طاولة مضيئة لتختارها، واسحب الخريطة أو كبّرها بالعجلة.' : '';
  const el = $('stageHint');
  if (el.textContent !== s) {
    el.textContent = s;
    el.hidden = !s;
    if (s) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
  }
}

function liveLine() {
  const d = B.dates[0];
  if (!known(d)) return;
  const t = Math.max(20 * 60, minTime(d));
  const free = ALL.filter((x) => !busyAt(x.id, t, d)).length;
  $('live').textContent = `${d === B.today.date ? 'الليلة' : 'غداً'} الساعة ${timeLabel(t)}: ${tablesLabel(free)} متاحة من ${ALL.length}`;
}

/* ---------- الطاولات المتاحة ---------- */
let freeKey = '';
function paintFree() {
  if (state.step !== 2) return;
  const f = floorOf(state.floor);
  const ok = known();
  const list = ok ? f.tables.filter((t) => status(t) === 'free').sort((a, b) => a.seats - b.seats || a.id.localeCompare(b.id)) : [];
  $('freeHead').textContent = !ok ? '…' : list.length ? `${tablesLabel(list.length)} في ${f.name}` : `لا شيء متاح في ${f.name}`;
  const key = [f.id, list.map((t) => t.id).join(), state.table].join('|');
  if (key === freeKey) return;
  const fresh = !freeKey.startsWith(f.id + '|');
  freeKey = key;
  const box = $('freeList');
  if (!ok) { box.innerHTML = ''; return; }
  if (!list.length) {
    // لا نترك الضيف أمام شاشة فارغة: نعرض المساحات التي فيها مكان
    const others = floors.filter((x) => x !== f && freeIn(x.tables));
    box.innerHTML = `<p class="free-empty">${ic('alert')}<span>كل طاولات هذه المساحة محجوزة أو لا تناسب طلبك في هذا الوقت.</span></p>`
      + others.map((x) => `<button type="button" class="area-jump" data-floor="${x.id}">${ic(x.icon || 'ground')}${esc(x.name)}<small>${freeIn(x.tables)}</small></button>`).join('');
    return;
  }
  box.innerHTML = list.map((t) => `<button type="button" class="ft${t.id === state.table ? ' on' : ''}" data-id="${t.id}" aria-pressed="${t.id === state.table}" aria-label="طاولة ${t.id}، ${seatsLabel(t.seats)}، ${esc(zones[t.zone].name)}">`
    + `<span class="ft-top"><b>${t.id}</b><span>${ic('chair')}${t.seats}</span></span><small>${esc(zones[t.zone].name)}</small></button>`).join('');
  box.querySelectorAll('.ft').forEach((el, i) => {
    el.style.setProperty('--i', fresh ? i : 0);
    if (!fresh) el.style.animation = 'none';
  });
}

$('freeList').addEventListener('click', (e) => {
  const b = e.target.closest('.ft, .area-jump');
  if (!b) return;
  if (b.dataset.id) selectTable(b.dataset.id);
  else enterFloor(b.dataset.floor);
});
// المرور على طاولة في القائمة يضيئها على الخريطة
$('freeList').addEventListener('pointerover', (e) => {
  const b = e.target.closest('.ft');
  tableEls.forEach((g) => g.classList.toggle('hl', Boolean(b) && g.dataset.id === b.dataset.id));
});
$('freeList').addEventListener('pointerleave', () => tableEls.forEach((g) => g.classList.remove('hl')));

/* ---------- تفاصيل الطاولة المختارة ---------- */
const shownPhotos = new Set();
let headFor = '';
let noteKey = '';

function whenLoaded(img) {
  const done = () => { img.classList.add('loaded'); img.parentElement.classList.add('ready'); };
  if (img.complete && img.naturalWidth) done();
  else img.addEventListener('load', done, { once: true });
}

function nearestFree(t) {
  for (let d = hours.step; d <= hours.lastSlot - hours.firstSlot; d += hours.step) {
    for (const time of [state.time + d, state.time - d]) {
      if (time >= minTime(state.date) && time <= hours.lastSlot && !busyAt(t.id, time)) return time;
    }
  }
  return null;
}

function paintDetail() {
  if (state.step !== 2) return;
  const t = tables.get(state.table);
  const head = $('dHead');
  const live = $('dLive');
  if (!t) {
    if (headFor !== 'empty') {
      headFor = 'empty';
      noteKey = '';
      live.innerHTML = '';
      head.innerHTML = `<p class="pick-hint">${ic('pin')}اختر طاولة من القائمة أو من الخريطة لترى صورتها وتفاصيلها.</p>`;
    }
    return;
  }
  const zone = zones[t.zone];
  if (headFor !== t.id + shownPhotos.has(t.zone)) {
    const fresh = !headFor.startsWith(t.id);
    headFor = t.id + shownPhotos.has(t.zone);
    const photo = !slowNet || shownPhotos.has(t.zone)
      ? `<img src="img/${zone.photo}.webp" width="480" height="600" alt="${esc(zone.name)}" decoding="async">`
      : `<button type="button" class="load" data-act="photo" aria-label="اعرض صورة المكان">${ic('sparkle')}</button>`;
    head.innerHTML = `<div class="sel-card"><figure class="sc-photo">${photo}</figure><div class="sc-info">
<div class="sc-top"><h4>طاولة ${t.id}</h4><span class="seats">${ic('chair')}${seatsLabel(t.seats)}</span></div>
<p>${esc(zone.name)}، ${esc(t.floor.name)}</p>
${t.features.length ? `<ul class="chips">${t.features.map((f) => `<li>${ic(FEAT_IC[f] || 'sparkle')}${esc(features[f])}</li>`).join('')}</ul>` : ''}</div></div>`;
    head.querySelectorAll('.chips li').forEach((el, i) => el.style.setProperty('--i', i));
    const img = head.querySelector('img');
    if (img) whenLoaded(img);
    if (fresh) play(head.firstElementChild, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 460 });
  }

  const key = [t.id, state.date, state.time, state.guests, state.meeting, known()].join();
  if (key === noteKey) return;
  noteKey = key;
  const no = (text, acts = '') => `<div class="note no">${ic('alert')}<div><p>${text}</p>${acts ? `<div class="acts">${acts}</div>` : ''}</div></div>`;
  let note = '';
  if (!known()) note = '';
  else if (busyAt(t.id)) {
    const next = nearestFree(t);
    note = no(`محجوزة الساعة ${timeLabel(state.time)}.`, next === null ? '' : `<button type="button" class="btn ghost sm" data-act="time" data-time="${next}">${ic('clock')}احجزها ${timeLabel(next)}</button>`);
  } else if (t.seats < state.guests) {
    note = no(`تتسع حتى ${guestsLabel(t.seats)} فقط. اختر طاولة من القائمة.`);
  } else if (state.meeting && !forMeeting(t)) {
    note = no('ليست مهيأة لاجتماعات العمل. اختر طاولة من القائمة.');
  } else {
    note = `<div class="note yes">${ic('check')}<p>متاحة لك ${timeLabel(state.time)} لمدة ${hoursLabel(hours.duration)}.</p></div>`;
  }
  live.innerHTML = note;
}

$('v2').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'photo') { shownPhotos.add(tables.get(state.table).zone); paint(); }
  if (b.dataset.act === 'time') setTime(Number(b.dataset.time));
});

/* ---------- الخطوات ---------- */
const views = [...document.querySelectorAll('.view')];
// أول دخول للخطوة الثانية: المساحة التي فيها أكثر طاولات متاحة
const bestFloor = () => floors.reduce((a, b) => (freeIn(b.tables) > freeIn(a.tables) ? b : a)).id;

function go(step, { scroll = true } = {}) {
  if (step === 3 && !pickable()) step = 2;
  if (step === 2 && known() && !freeIn(ALL)) step = 1;
  const prev = state.step;
  state.step = step;
  state.view = step === 3 ? 'focus' : 'floor';
  if (step === 3) state.floor = tables.get(state.table).floor.id;
  const enter = step === 2 && prev === 1;
  if (enter) {
    const t = tables.get(state.table);
    if (t && status(t) === 'free') state.floor = t.floor.id;
    else { state.table = null; state.floor = bestFloor(); }
    camFloor = null;
  }
  if (prev !== step) {
    const dir = step > prev ? 1 : -1;
    views[prev - 1].hidden = true;
    views[step - 1].hidden = false;
    play(views[step - 1], [{ opacity: 0, transform: `translateX(${-dir * 36}px)` }, { opacity: 1, transform: 'none' }], { duration: 460 });
    $('views').scrollTop = 0;
  }
  paint();
  if (enter) { resetCam(); focusTable(tables.get(state.table)); }
  if (step === 3) focusTable(tables.get(state.table));
  camera();
  fitViews();
  if (scroll) bringStudio();
  if (step === 3 && wide.matches && !form.elements.name.value) setTimeout(() => form.elements.name.focus({ preventScroll: true }), 500);
}

// الخطوة كلها تظهر دائماً بدون تمرير داخلي: إن كانت أطول من المساحة المتاحة نصغّرها بنسبة مناسبة
const viewsBox = $('views');
const canZoom = CSS.supports('zoom', '0.5');
if (!canZoom) viewsBox.classList.add('scroll');
function fitViews() {
  if (!canZoom) return;
  const v = views[state.step - 1];
  v.style.zoom = '';
  const cs = getComputedStyle(viewsBox);
  const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const need = viewsBox.scrollHeight - pad;
  const room = viewsBox.clientHeight - pad - 2;
  if (need > room + 1) v.style.zoom = Math.max(0.6, room / need).toFixed(3);
  viewsBox.scrollTop = 0;
}
const fitter = new ResizeObserver(() => requestAnimationFrame(fitViews));
fitter.observe(viewsBox);
views.forEach((v) => fitter.observe(v));

function bringStudio() {
  const r = studio.getBoundingClientRect();
  const target = wide.matches ? 0 : 56;
  if (Math.abs(r.top - target) > 8) scroller.to(scrollY + r.top - target);
}

function selectTable(id) {
  const t = tables.get(id);
  state.table = id;
  state.floor = t.floor.id;
  if (state.step === 1) { go(2); return; }
  paint();
  focusTable(t);
  live('quick', 600);
  camera();
}

function enterFloor(id) {
  if (state.step === 1) { state.floor = id; go(2); return; }
  state.floor = id;
  paint();
  resetCam();
  camera();
}

$('next').addEventListener('click', () => {
  if (state.step === 1) go(2);
  else if (state.step === 2) go(3);
  else form.requestSubmit();
});
$('back').addEventListener('click', () => go(state.step - 1));
$('steps').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && !b.disabled) go(Number(b.dataset.go));
});
$('floors').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) enterFloor(b.dataset.floor);
});

building.addEventListener('click', (e) => {
  const g = e.target.closest('.tb');
  if (g && tableEls.get(g.dataset.id) === g && !g.closest('.away')) selectTable(g.dataset.id);
});
building.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const g = e.target.closest('.tb');
  if (g) { e.preventDefault(); selectTable(g.dataset.id); }
});

// بطاقة صغيرة فوق الطاولة عند المرور بالماوس
const tip = $('tip');
const fineHover = matchMedia('(hover: hover) and (pointer: fine)');
let tipFor = null;
function hideTip() { tip.hidden = true; tipFor = null; }
building.addEventListener('pointerover', (e) => {
  if (!fineHover.matches || state.step === 1) return;
  const g = e.target.closest('.tb');
  if (!g || g === tipFor || tableEls.get(g.dataset.id) !== g || g.closest('.away')) return;
  tipFor = g;
  const t = tables.get(g.dataset.id);
  const st = known() ? status(t) : 'off';
  const word = { free: 'متاحة', busy: 'محجوزة في هذا الوقت', off: t.seats < state.guests ? 'أصغر من عدد ضيوفك' : 'لا تناسب طلبك' }[st];
  tip.innerHTML = `<b>طاولة ${t.id}</b><span>${seatsLabel(t.seats)}، ${esc(zones[t.zone].name)}</span><span class="st-${st}">${word}</span>`;
  const r = g.querySelector('.body').getBoundingClientRect();
  const sr = stage.getBoundingClientRect();
  tip.style.left = `${r.left + r.width / 2 - sr.left}px`;
  tip.style.top = `${r.top - sr.top}px`;
  tip.hidden = false;
});
building.addEventListener('pointerout', (e) => {
  if (tipFor && !tipFor.contains(e.relatedTarget)) hideTip();
});

/* ---------- اليوم والوقت والضيوف ---------- */
async function loadDate(date) {
  if (known(date)) return;
  try {
    busyByDate[date] = (await api.availability(date)).busy;
    if (date === state.date) paint();
  } catch {
    if (date === state.date) toast('تعذّر تحميل الحجوزات لهذا اليوم. تحقق من الاتصال ثم اختر اليوم مرة أخرى.');
  }
}

function setDate(date) {
  if (date === state.date) return;
  state.date = date;
  state.time = Math.max(state.time, minTime(date));
  paint();
  loadDate(date);
}
rail.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  setDate(b.dataset.date);
  rail.scrollTo({ left: b.offsetLeft - (rail.clientWidth - b.offsetWidth) / 2, behavior: calm.matches ? 'auto' : 'smooth' });
});
rail.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const next = B.dates[B.dates.indexOf(state.date) + step];
  if (next) { setDate(next); rail.querySelector(`[data-date="${next}"]`).focus(); }
});

function setTime(t) {
  const v = Math.min(hours.lastSlot, Math.max(minTime(state.date), t));
  if (v === state.time) return;
  state.time = v;
  paint();
}
timeInput.addEventListener('input', () => setTime(Number(timeInput.value)));
const scrub = $('scrub');
function scrubAt(x) {
  const r = $('bars').getBoundingClientRect();
  const i = Math.min(SLOTS.length - 1, Math.max(0, Math.floor(((r.right - x) / r.width) * SLOTS.length)));
  setTime(SLOTS[i]);
}
scrub.addEventListener('pointerdown', (e) => {
  scrub.setPointerCapture(e.pointerId);
  scrub.classList.add('drag');
  scrubAt(e.clientX);
});
scrub.addEventListener('pointermove', (e) => { if (scrub.hasPointerCapture(e.pointerId)) scrubAt(e.clientX); });
const endDrag = () => scrub.classList.remove('drag');
scrub.addEventListener('pointerup', endDrag);
scrub.addEventListener('pointercancel', endDrag);

function setGuests(n) {
  const dir = n > state.guests ? 1 : -1;
  state.guests = n;
  paint();
  play($('guests').firstChild, [{ transform: `translateY(${dir * 80}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300 });
}
$('plus').addEventListener('click', () => setGuests(state.guests + 1));
$('minus').addEventListener('click', () => setGuests(state.guests - 1));
$('meeting').addEventListener('change', (e) => {
  state.meeting = e.target.checked;
  paint();
});

/* ---------- النموذج ---------- */
const form = $('form');
$('addons').insertAdjacentHTML('beforeend', B.addons.map((a) => `<label class="addon"><input type="checkbox" name="addons" value="${a.id}"><span class="ad-card">${ic(ADDON_IC[a.id] || 'sparkle')}${ic('check', 'ck')}${esc(a.label)}</span></label>`).join(''));

const draft = store.get('draft') || {};
for (const k of ['name', 'phone', 'note']) form.elements[k].value = draft[k] || '';
form.addEventListener('input', (e) => {
  e.target.removeAttribute('aria-invalid');
  store.set('draft', { name: form.elements.name.value, phone: form.elements.phone.value, note: form.elements.note.value });
});

function paintRecap() {
  if (state.step !== 3) return;
  const t = tables.get(state.table);
  if (!t) return;
  const key = [state.date, state.time, state.guests, t.id].join();
  if ($('recap').dataset.key === key) return;
  $('recap').dataset.key = key;
  $('recap').innerHTML = `<div class="recap-row"><span class="rc-ic">${ic('cal')}</span><div><b>${longDate.format(day(state.date))}</b><small>${timeLabel(state.time)}، ${guestsLabel(state.guests)}</small></div><button type="button" class="edit" data-go="1" aria-label="عدّل الموعد">${ic('edit')}</button></div>
<div class="recap-row"><span class="rc-ic">${ic(t.floor.icon || 'pin')}</span><div><b>طاولة ${t.id}</b><small>${esc(zones[t.zone].name)}، ${esc(t.floor.name)}</small></div><button type="button" class="edit" data-go="2" aria-label="عدّل المكان">${ic('edit')}</button></div>`;
}
$('recap').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (b) go(Number(b.dataset.go));
});

function fail(message, field) {
  const box = $('error');
  box.innerHTML = ic('alert') + esc(message);
  box.hidden = false;
  box.style.animation = 'none';
  void box.offsetWidth;
  box.style.animation = '';
  if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
}

let toastTimer;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 5000);
}

// معرّف ثابت للطلب نفسه، حتى لا تتكرر الحجوزات عند إعادة الإرسال على نت ضعيف
function requestId(key) {
  const saved = store.get('request');
  if (saved && saved.key === key) return saved.id;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  store.set('request', { key, id });
  return id;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (state.sending) return;
  $('error').hidden = true;
  const t = tables.get(state.table);
  const { name, phone, note } = form.elements;
  if (!pickable()) { go(2); return; }
  if (name.value.trim().length < 2) return fail('اكتب اسمك.', name);
  if (phone.value.replace(/[\s()+-]/g, '').length < 8) return fail('اكتب رقم هاتف صحيحاً، مثال: 09XX XXX XXX', phone);

  const payload = {
    tableId: t.id, date: state.date, time: state.time, guests: state.guests,
    name: name.value, phone: phone.value, note: note.value,
    addons: [...form.querySelectorAll('[name=addons]:checked')].map((x) => x.value),
  };
  payload.requestId = requestId([payload.date, payload.time, payload.tableId, payload.guests].join());

  state.sending = true;
  paintFoot();
  try {
    const { status, data } = await api.book(payload);
    if (status < 300) {
      store.set('last', { code: data.code, date: data.date });
      store.set('request', null);
      ((busyByDate[data.date] ||= {})[data.tableId] ||= []).push(data.time);
      history.pushState(null, '', `?t=${data.code}`);
      showTicket(data);
    } else if (status === 409) {
      delete busyByDate[state.date];
      toast(data.error);
      state.sending = false;
      await loadDate(state.date);
      go(2);
    } else {
      fail(data.error);
    }
  } catch {
    fail('الاتصال ضعيف ولم يصل الرد. بياناتك محفوظة، اضغط «أكّد الحجز» مرة أخرى ولن يتكرر الحجز.');
  }
  state.sending = false;
  paintFoot();
});

/* ---------- التذكرة ---------- */
const layer = $('ticket');

function showTicket(k) {
  const floor = floors.find((f) => f.id === k.floorId);
  const invite = [`أدعوك إلى مطعم ${B.restaurant.name}`, `${k.dateLabel} الساعة ${k.timeLabel}`, `${k.zone}، طاولة ${k.tableId}`, B.restaurant.address].join('\n');
  layer.innerHTML = `<button type="button" class="tk-close" id="tkClose" aria-label="إغلاق التذكرة">×</button>
<div class="tk-print"><div class="tk-flip" id="tkFlip">
<article class="tk-face tk-front">
  <img class="tk-mark" src="img/mark.webp" width="62" height="58" alt="">
  <h2 class="tk-title" id="tkTitle">طاولتك بانتظارك</h2>
  <div class="tk-code" dir="ltr">${esc(k.tableId)}</div>
  <p class="tk-zone">${esc(k.zone)}، ${esc(k.floorName)}</p>
  <dl><dt>الاسم</dt><dd>${esc(k.name)}</dd><dt>اليوم</dt><dd>${esc(k.dateLabel)}</dd><dt>الوقت</dt><dd>${esc(k.timeLabel)}</dd><dt>العدد</dt><dd>${guestsLabel(k.guests)}</dd>${k.addons.length ? `<dt>الإضافات</dt><dd>${esc(k.addons.join('، '))}</dd>` : ''}</dl>
  <div class="perf"></div>
  ${k.qr ? `<div class="qr-wrap"><svg viewBox="0 0 ${k.qr.size} ${k.qr.size}" role="img" aria-label="رمز QR للحجز"><path fill="#0c262f" d="${k.qr.d}"/></svg><i class="scan"></i></div>` : ''}
  <p class="tk-note">أظهر هذا الرمز للموظف عند وصولك.</p>
  <span class="stamp" aria-hidden="true">مؤكد</span>
</article>
<article class="tk-face tk-back" aria-hidden="true">
  <h2 class="tk-title">مكان طاولتك</h2>
  <svg class="tk-map plan" viewBox="0 0 360 520" role="img" aria-label="مخطط ${esc(k.floorName)} وعليه طاولتك">${planSvg(floor, k.tableId)}</svg>
  <p class="tk-zone">طاولة ${esc(k.tableId)}، ${esc(k.zone)}، ${esc(k.floorName)}</p>
</article>
</div></div>
<div class="tk-actions">
  <button type="button" class="btn gold" id="tkSave">${ic('download')}احفظ التذكرة كصورة</button>
  <div class="tk-row">
    <button type="button" class="btn ghost" id="tkFlipBtn">${ic('pin')}<span>أين طاولتي؟</span></button>
    <a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(invite)}">${ic('chat')}ادعُ ضيوفك</a>
  </div>
  <button type="button" class="link" id="tkNew">احجز طاولة أخرى</button>
</div>`;
  layer.hidden = false;
  document.body.classList.add('locked');
  layer.scrollTop = 0;
  const flip = $('tkFlip');
  $('tkFlipBtn').addEventListener('click', (e) => {
    const on = flip.classList.toggle('flipped');
    e.currentTarget.querySelector('span').textContent = on ? 'اعرض رمز QR' : 'أين طاولتي؟';
    flip.children[0].setAttribute('aria-hidden', String(on));
    flip.children[1].setAttribute('aria-hidden', String(!on));
  });
  $('tkSave').addEventListener('click', () => saveImage(k));
  $('tkNew').addEventListener('click', closeTicket);
  $('tkClose').addEventListener('click', closeTicket);
  $('tkClose').focus({ preventScroll: true });
  fitTicket();
}

// التذكرة تظهر كاملة في الشاشة، فلا تمرير خلفها ولا داخلها
function fitTicket() {
  const card = layer.querySelector('.tk-print');
  if (!card || !canZoom) return;
  card.style.zoom = '';
  const side = innerWidth >= 760;
  const acts = layer.querySelector('.tk-actions');
  const room = innerHeight - 48 - (side ? 0 : acts.offsetHeight + 14);
  const roomW = side ? innerWidth - acts.offsetWidth - 120 : innerWidth - 32;
  const z = Math.min(1, room / card.offsetHeight, roomW / card.offsetWidth);
  if (z < 1) card.style.zoom = Math.max(0.45, z).toFixed(3);
}
addEventListener('resize', () => { if (!layer.hidden) fitTicket(); });

function hideTicket() {
  layer.hidden = true;
  layer.innerHTML = '';
  document.body.classList.remove('locked');
}

function closeTicket() {
  hideTicket();
  if (location.search) history.pushState(null, '', location.pathname);
  state.table = null;
  form.elements.note.value = '';
  form.querySelectorAll('[name=addons]').forEach((x) => { x.checked = false; });
  showLast();
  go(1, { scroll: false });
  studio.scrollIntoView({ behavior: 'auto', block: 'start' });
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !layer.hidden) closeTicket(); });
const ticketParam = () => new URLSearchParams(location.search).get('t');
window.addEventListener('popstate', () => {
  if (!ticketParam() && !layer.hidden) hideTicket();
  else if (ticketParam() && layer.hidden) location.reload();
});

// ترسم التذكرة على الجهاز نفسه، فلا تحتاج أي تحميل إضافي
async function saveImage(k) {
  try { await document.fonts.load('52px Ruqaa'); } catch { /* نكمل بخط الجهاز */ }
  const ui = getComputedStyle(document.body).fontFamily;
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 1140;
  const x = c.getContext('2d');
  x.fillStyle = '#0a2730';
  x.fillRect(0, 0, 720, 1140);
  const arch = (inset) => {
    x.beginPath();
    x.moveTo(40 + inset, 1100 - inset);
    x.lineTo(40 + inset, 360);
    x.arc(360, 360, 320 - inset, Math.PI, 0);
    x.lineTo(680 - inset, 1100 - inset);
    x.closePath();
  };
  x.fillStyle = '#f4ecdd';
  arch(0);
  x.fill();
  x.strokeStyle = '#cfa866';
  x.lineWidth = 2;
  arch(14);
  x.stroke();
  const mark = document.querySelector('.brand img');
  if (mark.complete && mark.naturalWidth) x.drawImage(mark, 305, 92, 110, 102);
  x.textAlign = 'center';
  x.direction = 'rtl';
  const text = (s, y, font, color = '#0c262f') => { x.font = font; x.fillStyle = color; x.fillText(s, 360, y, 580); };
  text('طاولتك بانتظارك', 262, '52px Ruqaa, serif', '#175262');
  text(k.tableId, 360, `700 92px ${ui}`, '#175262');
  text(`${k.zone}، ${k.floorName}`, 420, `400 30px ${ui}`, '#3d5b63');
  text(k.name, 480, `600 34px ${ui}`);
  text(`${k.dateLabel}، ${k.timeLabel}`, 528, `400 30px ${ui}`);
  text(guestsLabel(k.guests), 572, `400 27px ${ui}`, '#5b747a');
  if (!k.qr) return;
  const scale = Math.floor(380 / k.qr.size);
  const side = scale * k.qr.size;
  x.save();
  x.translate((720 - side) / 2, 610);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, side, side);
  x.scale(scale, scale);
  x.fillStyle = '#0c262f';
  x.fill(new Path2D(k.qr.d));
  x.restore();
  text('أظهر هذا الرمز للموظف عند وصولك', 610 + side + 50, `400 27px ${ui}`, '#5b747a');
  c.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `eiffelya-${k.tableId}-${k.date}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}

/* ---------- تمرير ناعم بتأخير خفيف ----------
   للماوس فقط؛ اللمس يبقى على تمرير الجهاز الطبيعي لأنه ناعم أصلاً */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const scroller = (() => {
  let target = scrollY;
  let pos = scrollY;
  let running = false;
  let last = 0;
  let tween = null;
  const maxY = () => document.documentElement.scrollHeight - innerHeight;
  const active = () => fine.matches && !calm.matches && !document.body.classList.contains('locked');
  function inner(el, dy) {
    for (; el && el !== document.body; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 1) continue;
      const o = getComputedStyle(el).overflowY;
      if (o !== 'auto' && o !== 'scroll') continue;
      if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    return false;
  }
  function frame(now) {
    const dt = Math.min(64, last ? now - last : 16.7);
    last = now;
    if (tween) {
      const k = clamp((now - tween.t0) / tween.d);
      pos = tween.from + (tween.to - tween.from) * easeInOut(k);
      if (k === 1) { target = pos; tween = null; }
    } else {
      pos += (target - pos) * (1 - Math.pow(1 - 0.085, dt / 16.7));
      if (Math.abs(target - pos) < 0.4) pos = target;
    }
    scrollTo(0, pos);
    if (tween || pos !== target) requestAnimationFrame(frame);
    else { running = false; last = 0; }
  }
  function run() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }
  function stop() {
    if (!running) return;
    tween = null;
    target = pos = scrollY;
  }
  addEventListener('wheel', (e) => {
    if (!active() || e.ctrlKey || e.defaultPrevented) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1);
    if (!dy || Math.abs(e.deltaX) > Math.abs(dy) || inner(e.target, dy)) return;
    e.preventDefault();
    if (!running) target = pos = scrollY;
    if (tween) { target = pos; tween = null; }
    target = clamp(target + dy, 0, maxY());
    run();
  }, { passive: false });
  addEventListener('scroll', () => { if (!running) target = pos = scrollY; }, { passive: true });
  addEventListener('keydown', stop);
  addEventListener('touchstart', stop, { passive: true });
  return {
    to(y) {
      y = clamp(y, 0, maxY());
      if (calm.matches) { scrollTo(0, y); return; }
      if (!fine.matches) { scrollTo({ top: y, behavior: 'smooth' }); return; }
      const from = scrollY;
      tween = { from, to: y, t0: performance.now(), d: clamp(Math.abs(y - from) * 0.45, 700, 1700) };
      pos = from;
      run();
    },
  };
})();

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const el = document.getElementById(a.getAttribute('href').slice(1));
  if (!el) return;
  e.preventDefault();
  if (el === studio) bringStudio();
  else scroller.to(scrollY + el.getBoundingClientRect().top);
});

/* ---------- الواجهة: الباب ---------- */
const H = {
  sec: $('hero'), pin: $('heroPin'), door: $('door'), img: $('heroImg'), line: $('doorLine'),
  halves: [...document.querySelectorAll('.split .half')], copy: $('heroCopy'), side: $('heroSide'), say: $('heroSay'), veil: $('doorVeil'), cap: $('doorCap'),
};
H.say.innerHTML = H.say.textContent.trim().split(/\s+/).map((w) => `<span class="w">${esc(w)}</span>`).join(' ');
const sayWords = [...H.say.children];
const linePaths = [...H.line.children];
const probe = document.createElement('i');
probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:var(--dw);height:var(--dh)';
H.pin.append(probe);
const blurOK = () => wide.matches && !slowNet && !calm.matches;
let HW = 0, HH = 0, DW = 0, DH = 0;

function archPath(w, h, r, o) {
  const cx = HW / 2;
  const x0 = cx - w / 2 - o;
  const x1 = cx + w / 2 + o;
  const top = HH - h - o;
  const R = Math.max(0, Math.min(r + o, (x1 - x0) / 2));
  return `M${x0} ${HH + 2}V${top + R}A${R} ${R} 0 0 1 ${x0 + R} ${top}H${x1 - R}A${R} ${R} 0 0 1 ${x1} ${top + R}V${HH + 2}`;
}

// في البداية يركّز الباب على العمود الذهبي، ثم تتراجع الكاميرا لتكشف الصالة كاملة
const IW = 1080, IH = 1140, FX = 0.3, FY = 0.32;
let cover = { rw: 0, rh: 0, ox: 0, oy: 0 };
function fitImage() {
  const cs = Math.max(HW / IW, HH / IH);
  cover = { rw: IW * cs, rh: IH * cs, ox: (HW - IW * cs) * 0.5, oy: (HH - IH * cs) * 0.6 };
  H.img.style.width = `${cover.rw}px`;
  H.img.style.height = `${cover.rh}px`;
}
function focusOn(a) {
  const { rw, rh, ox, oy } = cover;
  const S = 1.26 - 0.22 * a;
  const X = HW / 2 + (ox - HW / 2) * S;
  const Y = HH / 2 + (oy - HH / 2) * S;
  const tx = clamp(HW / 2 - (X + FX * rw * S), (HW + DW) / 2 - (X + rw * S), (HW - DW) / 2 - X);
  const ty = clamp(HH - DH * 0.55 - (Y + FY * rh * S), HH - (Y + rh * S), HH - DH - Y);
  const k = 1 - easeOut(a);
  return `translate(${(X + tx * k).toFixed(1)}px, ${(Y + ty * k).toFixed(1)}px) scale(${S.toFixed(4)})`;
}

function heroFrame(p) {
  const a = easeInOut(clamp(p / 0.7));
  const w = DW + (HW - DW) * a;
  const h = DH + (HH + 4 - DH) * a;
  const r = (w / 2) * (1 - a * a * a);
  H.door.style.clipPath = `inset(${(HH - h).toFixed(1)}px ${((HW - w) / 2).toFixed(1)}px 0px round ${r.toFixed(1)}px ${r.toFixed(1)}px 0px 0px)`;
  H.img.style.transform = focusOn(a);
  linePaths[0].setAttribute('d', archPath(w, h, r, 12));
  linePaths[1].setAttribute('d', archPath(w, h, r, 26));
  H.line.style.opacity = (1 - clamp((a - 0.12) / 0.3)).toFixed(3);

  // الكلمتان تنفتحان للجانبين كدفتي باب
  const open = easeOut(clamp(p / 0.5));
  H.halves.forEach((el, i) => {
    el.style.transform = `translateX(${((i ? -1 : 1) * open * HW * 0.3).toFixed(1)}px)`;
    el.style.opacity = (1 - clamp(open * 1.25)).toFixed(3);
    el.style.filter = blurOK() && open > 0.01 ? `blur(${(open * 14).toFixed(1)}px)` : '';
  });

  const c = clamp(p / 0.26);
  for (const el of [H.copy, H.side]) {
    el.style.opacity = (1 - c).toFixed(3);
    el.style.transform = `translateY(${(-c * 70).toFixed(1)}px)`;
    el.style.visibility = c > 0.98 ? 'hidden' : '';
  }
  H.cap.style.opacity = (clamp((a - 0.5) / 0.2) * (1 - clamp((p - 0.56) / 0.08))).toFixed(3);
  H.veil.style.opacity = clamp((p - 0.5) / 0.42).toFixed(3);
  const out = 1 - clamp((p - 0.9) / 0.1);
  sayWords.forEach((el, i) => {
    const k = clamp((p - 0.55 - i * 0.032) / 0.1);
    el.style.opacity = (k * out).toFixed(3);
    el.style.filter = k < 1 ? `blur(${((1 - k) * 12).toFixed(1)}px)` : '';
    el.style.transform = `translateY(${((1 - k) * 0.35).toFixed(3)}em)`;
  });
}

/* ---------- محرك المشاهد المرتبطة بالتمرير ---------- */
const bar = $('bar');
const progressOf = (sec, pinH) => {
  const r = sec.getBoundingClientRect();
  return { p: clamp(-r.top / Math.max(1, r.height - pinH)), live: r.bottom > 0 && r.top < innerHeight };
};
function measure() {
  HW = H.pin.clientWidth;
  HH = H.pin.clientHeight;
  DW = probe.offsetWidth;
  DH = probe.offsetHeight;
  H.line.setAttribute('viewBox', `0 0 ${HW} ${HH}`);
  fitImage();
}
let lastHero = -1;
function scenes(force) {
  const y = scrollY;
  const hero = progressOf(H.sec, HH);
  bar.classList.toggle('solid', y > 30);
  bar.style.setProperty('--sp', (y / Math.max(1, document.documentElement.scrollHeight - innerHeight)).toFixed(4));
  if ((hero.live || force) && (force || hero.p !== lastHero)) { heroFrame(hero.p); lastHero = hero.p; }
}
addEventListener('scroll', () => scenes(), { passive: true });
addEventListener('resize', () => { measure(); scenes(true); });
measure();
scenes(true);

/* ---------- دخول الأقسام ---------- */
const io = new IntersectionObserver((list) => list.forEach((e) => {
  if (!e.isIntersecting) return;
  e.target.classList.add('in');
  if (e.target === studio) setTimeout(() => studio.classList.remove('intro'), 1800);
  io.unobserve(e.target);
}), { rootMargin: '0px 0px -12% 0px' });
document.querySelectorAll('[data-words]').forEach((el) => {
  el.innerHTML = el.textContent.trim().split(/\s+/).map((w) => `<span class="w">${esc(w)}</span>`).join(' ');
  [...el.children].forEach((w, i) => w.style.setProperty('--i', i));
  io.observe(el);
});
studio.classList.add('intro');
io.observe(studio);
document.fonts?.ready.then(() => { measure(); scenes(true); });

/* ---------- البداية ---------- */
function showLast() {
  const last = store.get('last');
  const el = $('last');
  el.hidden = !(last && last.date >= B.today.date);
  if (!el.hidden) el.href = `?t=${last.code}`;
}


$('call').href = 'tel:' + B.restaurant.phone;
$('footCall').href = 'tel:' + B.restaurant.phone;
$('footMap').href = B.restaurant.map;
$('heroMap').href = B.restaurant.map;
$('footCall').textContent = B.restaurant.phone;
$('copy').textContent = `© ${B.today.date.slice(0, 4)} ${B.restaurant.name}، حلب`;
$('address').textContent = B.restaurant.address;
$('hoursLine').textContent = `يومياً من ${timeLabel(hours.firstSlot)} حتى ${timeLabel(hours.lastSlot)}`;
whenLoaded($('heroImg'));
showLast();

paint();
camera();
new ResizeObserver(camera).observe(stage);
resetCam();
fitViews();
addEventListener('resize', paint);
requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.add('ready')));
if (B.ticket) showTicket(B.ticket);
else if (B.static && ticketParam()) {
  const d = Shared.decodeTicket(ticketParam(), B.addons);
  if (d && tables.get(d.tableId)) showTicket(ticketOf(d, ticketParam()));
}
})();
