'use strict';
/*
  كود مشترك بين السيرفر (Node) والنسخة الثابتة (GitHub Pages):
  - نصوص الوقت والتاريخ
  - رمز التذكرة في النسخة الثابتة: بيانات الحجز نفسها مضغوطة داخل الرابط، لأن لا سيرفر يحفظها
  - صفحة الموظف التي تظهر عند مسح الـQR
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Shared = api;
}(typeof self !== 'undefined' ? self : globalThis, () => {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  function timeLabel(t) {
    const h = Math.floor(t / 60) % 24;
    const part = h < 12 ? 'صباحاً' : h < 16 ? 'ظهراً' : 'مساءً';
    return `${h % 12 || 12}:${String(t % 60).padStart(2, '0')} ${part}`;
  }
  const dateLabel = (d) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  }).format(new Date(d + 'T00:00:00Z'));
  const guestsLabel = (n) => (n === 1 ? 'شخص واحد' : n === 2 ? 'شخصان' : n <= 10 ? `${n} أشخاص` : `${n} شخصاً`);

  // التاريخ والدقيقة الآن بتوقيت المطعم
  function nowIn(timeZone) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
  }

  /* ---------- رمز التذكرة (النسخة الثابتة) ---------- */
  const b64 = (str) => {
    let bin = '';
    new TextEncoder().encode(str).forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64 = (code) => {
    const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  };
  function encodeTicket(b, addons) {
    const mask = addons.reduce((m, a, i) => (b.addons.includes(a.id) ? m | (1 << i) : m), 0);
    return b64(JSON.stringify([1, b.tableId, b.date.replace(/-/g, ''), b.time, b.guests, b.name, b.phone, mask, b.note || '', b.nonce]));
  }
  function decodeTicket(code, addons) {
    try {
      const a = JSON.parse(unb64(code));
      if (!Array.isArray(a) || a[0] !== 1) return null;
      const d = String(a[2]);
      return {
        code, tableId: String(a[1]), date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
        time: Number(a[3]), guests: Number(a[4]), name: String(a[5]), phone: String(a[6]),
        addons: addons.filter((x, i) => a[7] & (1 << i)).map((x) => x.id), note: String(a[8] || ''),
      };
    } catch {
      return null;
    }
  }

  /* ---------- صفحة الموظف ---------- */
  const ICONS = {
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.7.6 2.7 2.2 3 4.7"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    phone: '<path d="M6.6 3.5h2.6l1.4 4-2 1.3a11 11 0 0 0 6.6 6.6l1.3-2 4 1.4v2.6a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/>',
    chat: '<path d="M4.5 19.5l1.2-3.6A7.5 7.5 0 1 1 8.6 18.6z"/><path d="M9 10.5h6M9 13.5h4"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16.3v.2"/>',
    note: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>',
    screen: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M9 20h6M12 16v4"/>',
    coffee: '<path d="M5 9.5h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5v3M12.5 3.5v3"/>',
    flowers: '<path d="M12 20.5V12.5"/><circle cx="12" cy="8.2" r="1.8"/><path d="M12 6.4a2.4 2.4 0 1 1 2.3 3.1M12 6.4a2.4 2.4 0 1 0-2.3 3.1M9.7 9.5a2.4 2.4 0 1 0 2.3 2.9M14.3 9.5a2.4 2.4 0 1 1-2.3 2.9"/>',
    sparkle: '<path d="M11 3.5l1.8 5.2L18 10.5l-5.2 1.8L11 17.5l-1.8-5.2L4 10.5l5.2-1.8z"/>',
  };
  const svg = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.sparkle}</svg>`;

  const staffCss = `*{box-sizing:border-box}
body{margin:0;min-height:100svh;background:radial-gradient(120% 60% at 50% 0%,#175262,#0a2730 70%);color:#0c262f;font:16px/1.6 system-ui,"Segoe UI","Noto Sans Arabic",Tahoma,sans-serif;-webkit-font-smoothing:antialiased}
.i{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
main{width:min(100%,440px);margin:0 auto;padding:18px 16px 28px;display:grid;gap:14px}
.top{display:flex;align-items:center;gap:10px;color:#cfa866}
.top img{width:34px;height:auto}
.top b{font-size:1.15rem;font-weight:700}
.top small{color:#a3bcc1;font-size:.8rem}
.pill{margin-inline-start:auto;display:inline-flex;align-items:center;gap:6px;padding:5px 12px 5px 10px;border-radius:999px;background:rgba(159,209,154,.14);color:#bfe3b9;font-size:.8rem;font-weight:700}
.pill .i{width:15px;height:15px;stroke-width:2.4}
.pill.in{background:#cfa866;color:#0c262f}
.card{position:relative;padding:26px 20px 20px;border-radius:160px 160px 22px 22px;background:#f4ecdd;text-align:center;box-shadow:0 40px 70px -40px rgba(0,0,0,.9)}
.card::before{content:"";position:absolute;inset:7px;border:1px solid rgba(207,168,102,.7);border-radius:153px 153px 16px 16px;pointer-events:none}
.k{margin:18px 0 0;color:#5b747a;font-size:.85rem}
.id{margin:0;font-size:4.2rem;font-weight:800;line-height:1;color:#175262;letter-spacing:.02em}
.where{display:inline-flex;align-items:center;gap:6px;margin:8px 0 0;color:#3d5b63;font-weight:600}
.where .i{width:17px;height:17px;color:#b08a47}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:18px}
.tile{display:grid;justify-items:center;gap:4px;padding:12px 4px;border-radius:16px;background:#fffaf1;border:1px solid rgba(23,82,98,.12);line-height:1.3}
.tile .i{color:#b08a47}
.tile b{font-size:.92rem}
.tile small{color:#5b747a;font-size:.72rem}
.warn{display:flex;align-items:center;gap:10px;margin-top:14px;padding:10px 12px;border-radius:14px;background:#f6dfae;color:#5a4110;font-weight:600;font-size:.88rem;text-align:start}
.box{padding:18px;border-radius:22px;background:#f4ecdd;box-shadow:0 30px 60px -40px rgba(0,0,0,.9)}
.gate{display:grid;gap:12px;text-align:center}
.lock{display:grid;place-items:center;width:52px;height:52px;margin:0 auto;border-radius:50%;background:#175262;color:#f4ecdd}
.gate h2,.box h2{margin:0;font-size:1.05rem}
.gate p{margin:0;color:#5b747a;font-size:.88rem}
.pin-in{width:100%;padding:14px;border-radius:16px;border:1.5px solid rgba(23,82,98,.25);background:#fffaf1;color:#0c262f;font:700 1.6rem/1 system-ui,sans-serif;letter-spacing:.5em;text-align:center}
.pin-in:focus{outline:none;border-color:#175262;box-shadow:0 0 0 4px rgba(23,82,98,.15)}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 18px;border:0;border-radius:999px;background:#175262;color:#f4ecdd;font:inherit;font-weight:700;line-height:1.2;text-decoration:none;cursor:pointer}
.btn.line{background:transparent;color:#175262;border:1.5px solid rgba(23,82,98,.35)}
.msg{display:flex;align-items:center;justify-content:center;gap:8px;margin:0;color:#a5432c;font-weight:700;font-size:.9rem}
.person{display:flex;align-items:center;gap:12px}
.ava{display:grid;place-items:center;flex:none;width:52px;height:52px;border-radius:50%;background:linear-gradient(180deg,#e6c98f,#c69c55);font-weight:800;font-size:1.4rem}
.person b{display:block;font-size:1.2rem}
.person a{color:#175262;font-weight:600}
.acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}
.acts .btn{min-height:46px;font-size:.92rem}
.box h2{display:flex;align-items:center;gap:8px;margin-top:18px;color:#3d5b63;font-size:.88rem}
.gate h2{display:block;margin:0;color:#0c262f;font-size:1.05rem}
.prefs{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0;padding:0;list-style:none}
.prefs li{display:inline-flex;align-items:center;gap:8px;padding:8px 14px 8px 12px;border-radius:14px;background:#175262;color:#f4ecdd;font-weight:600;font-size:.9rem}
.prefs li .i{color:#e6c98f}
.prefs .none{background:#ece2cf;color:#5b747a;font-weight:400}
.note{margin-top:10px;padding:12px 14px;border-radius:14px;background:#fffaf1;border:1px solid rgba(207,168,102,.45);font-size:.95rem}
.note.none{color:#5b747a;border-color:rgba(23,82,98,.12)}
.go{width:100%;min-height:60px;font-size:1.1rem;background:linear-gradient(180deg,#e6c98f,#c69c55);color:#0c262f;box-shadow:0 14px 30px -14px rgba(207,168,102,.9)}
.done{display:flex;align-items:center;justify-content:center;gap:10px;padding:16px;border-radius:18px;background:#cfe3cd;color:#1d4a24;font-weight:800}
.foot{margin:4px 0 0;text-align:center;color:#a3bcc1;font-size:.75rem}
.empty{text-align:center}
.empty .lock{background:#a5432c}`;

  // v: { found, base, demo, tableId, zone, floor, dateLabel, timeLabel, guests, notToday, unlocked,
  //      name, phone, addons:[{id,label}], note, checkedIn, message, pinAction, checkinAction }
  function staffBody(v) {
    const top = `<div class="top"><img src="${v.base}img/mark.webp" width="54" height="50" alt=""><div><b>إيفيليا</b><br><small>شاشة الموظف</small></div>`
      + (v.found ? `<span class="pill${v.checkedIn ? ' in' : ''}">${svg('check')}${v.checkedIn ? 'وصل العميل' : 'حجز مؤكد'}</span>` : '') + '</div>';
    if (!v.found) {
      return `${top}<section class="box empty gate"><span class="lock">${svg('alert')}</span><h2>الحجز غير موجود</h2><p>تأكد من أن العميل يعرض تذكرة إيفيليا الصحيحة، ثم امسح الرمز مرة أخرى.</p></section>`;
    }
    const msg = v.message ? `<p class="msg" role="alert">${svg('alert')}${esc(v.message)}</p>` : '';
    let out = `${top}<section class="card" aria-label="بيانات الطاولة">
<p class="k">طاولة</p><h1 class="id" dir="ltr">${esc(v.tableId)}</h1>
<p class="where">${svg('pin')}${esc(v.zone)}، ${esc(v.floor)}</p>
<div class="tiles"><div class="tile">${svg('cal')}<b>${esc(v.dateLabel)}</b><small>اليوم</small></div><div class="tile">${svg('clock')}<b>${esc(v.timeLabel)}</b><small>الوقت</small></div><div class="tile">${svg('users')}<b>${esc(guestsLabel(v.guests))}</b><small>العدد</small></div></div>
${v.notToday ? `<p class="warn">${svg('alert')}انتبه: هذا الحجز ليس لليوم.</p>` : ''}</section>`;
    if (!v.unlocked) {
      out += `<form class="box gate" method="post" action="${esc(v.pinAction)}">
<span class="lock">${svg('lock')}</span><h2>بيانات العميل للموظفين فقط</h2>
<p>أدخل رمز الموظف لعرض الاسم والهاتف وتفضيلات العميل وتسجيل وصوله.</p>
<input class="pin-in" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" aria-label="رمز الموظف" placeholder="••••" required>
${msg}<button>عرض بيانات العميل</button></form>`;
    } else {
      const wa = String(v.phone).replace(/[^\d]/g, '').replace(/^0/, '963');
      const prefs = v.addons.length
        ? v.addons.map((a) => `<li>${svg(a.id)}${esc(a.label)}</li>`).join('')
        : '<li class="none">لم يطلب إضافات</li>';
      out += `<section class="box" aria-label="بيانات العميل">
<div class="person"><span class="ava" aria-hidden="true">${esc([...String(v.name).trim()][0] || '؟')}</span><div><b>${esc(v.name)}</b><a href="tel:${esc(v.phone)}" dir="ltr">${esc(v.phone)}</a></div></div>
<div class="acts"><a class="btn" href="tel:${esc(v.phone)}">${svg('phone')}اتصال</a><a class="btn line" href="https://wa.me/${wa}" target="_blank" rel="noopener">${svg('chat')}واتساب</a></div>
<h2>${svg('sparkle')}تفضيلات العميل</h2><ul class="prefs">${prefs}</ul>
<h2>${svg('note')}ملاحظة العميل</h2><p class="note${v.note ? '' : ' none'}">${v.note ? esc(v.note) : 'لا توجد ملاحظة'}</p></section>`;
      out += v.checkedIn
        ? `<p class="done">${svg('check')}تم تسجيل الوصول الساعة ${esc(v.checkedIn)}</p>`
        : `<form method="post" action="${esc(v.checkinAction)}">${msg}<button class="go">${svg('check')}سجّل وصول العميل</button></form>`;
    }
    return out + `<p class="foot">${v.demo ? 'نسخة تجريبية ببيانات وهمية' : 'إيفيليا، حلب'}</p>`;
  }

  return { esc, timeLabel, dateLabel, guestsLabel, nowIn, encodeTicket, decodeTicket, staffCss, staffBody };
}));
