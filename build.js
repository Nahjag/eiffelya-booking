'use strict';
/*
  يبني نسخة ثابتة من الموقع في مجلد docs لرفعها على GitHub Pages: node build.js
  - لا سيرفر: التوفر يُحسب على الجهاز (الحجوزات الوهمية + حجوزات هذا الجهاز)
  - بيانات الحجز كلها داخل رابط الـQR، وصفحة الموظف c.html تقرؤها من الرابط نفسه
*/
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./data');
const { assemble, read, hash, ROOT } = require('./lib/page');

const OUT = path.join(ROOT, 'docs');
const { restaurant, hours, floors, zones, features, addons, demoBusy } = config;
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const meta = (scripts, styles) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${scripts}; style-src ${styles}; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'">`;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

/* الصفحة الرئيسية */
const { shell, cssHash, jsHash } = assemble();
const boot = { static: true, restaurant, hours, floors, zones, features, addons, demoBusy, ticket: null };
fs.writeFileSync(path.join(OUT, 'index.html'), shell
  .replace('<!--CSP-->', () => meta(jsHash, cssHash))
  .replace('/*DATA*/', () => json(boot)));

/* صفحة الموظف */
const Shared = require('./lib/shared');
const tables = {};
for (const f of floors) for (const t of f.tables) tables[t.id] = { zone: zones[t.zone].name, floor: f.name };
const staffBoot = {
  timeZone: hours.timeZone, tables, addons,
  // نسخة تجريبية: الرمز يُقارن داخل المتصفح، فلا يصلح لحماية بيانات حقيقية
  pinHash: crypto.createHash('sha256').update(config.staffPin).digest('hex'),
};
const staffJs = `${read('lib/shared.js')}
(() => {
'use strict';
const C = JSON.parse(document.getElementById('boot').textContent);
const app = document.querySelector('main');
const code = location.hash.slice(1);
const KEY = 'eiffelya.staff';
let message = '';
const unlocked = () => {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return Boolean(v && v.h === C.pinHash && v.until > Date.now()); } catch { return false; }
};
const timeOf = (iso) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: C.timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
function render() {
  const b = code ? Shared.decodeTicket(code, C.addons) : null;
  const t = b && C.tables[b.tableId];
  let v = { found: false, base: '', demo: true };
  if (t) {
    const at = localStorage.getItem('eiffelya.in.' + code);
    v = {
      ...v, found: true, tableId: b.tableId, zone: t.zone, floor: t.floor,
      dateLabel: Shared.dateLabel(b.date), timeLabel: Shared.timeLabel(b.time), guests: b.guests,
      notToday: b.date !== Shared.nowIn(C.timeZone).date, unlocked: unlocked(),
      name: b.name, phone: b.phone, note: b.note, addons: C.addons.filter((a) => b.addons.includes(a.id)),
      checkedIn: at && timeOf(at), message, pinAction: '#', checkinAction: '#',
    };
  }
  app.innerHTML = Shared.staffBody(v);
  message = '';
}
async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}
app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const pin = e.target.elements.pin;
  if (pin) {
    if (await sha(pin.value.trim()) === C.pinHash) localStorage.setItem(KEY, JSON.stringify({ h: C.pinHash, until: Date.now() + 12 * 36e5 }));
    else message = 'الرمز غير صحيح.';
  } else {
    localStorage.setItem('eiffelya.in.' + code, new Date().toISOString());
  }
  render();
  const again = app.querySelector('.pin-in');
  if (again && !message) again.focus();
});
addEventListener('hashchange', () => location.reload());
render();
})();
`;
const staffCss = Shared.staffCss;
fs.writeFileSync(path.join(OUT, 'c.html'), `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
${meta(hash(staffJs), hash(staffCss))}
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0a2730">
<title>إيفيليا: بيانات الحجز</title>
<link rel="icon" href="img/icon.png">
<style>${staffCss}</style>
</head>
<body>
<main></main>
<noscript><p>فعّل جافاسكربت لعرض بيانات الحجز.</p></noscript>
<script type="application/json" id="boot">${json(staffBoot)}</script>
<script>${staffJs}</script>
</body>
</html>
`);

/* الصور والخطوط */
for (const dir of ['img', 'fonts']) {
  fs.mkdirSync(path.join(OUT, dir));
  for (const f of fs.readdirSync(path.join(ROOT, 'public', dir))) fs.copyFileSync(path.join(ROOT, 'public', dir, f), path.join(OUT, dir, f));
}
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

const size = (f) => `${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1)} KB`;
console.log(`docs/index.html ${size('index.html')}, docs/c.html ${size('c.html')}`);
