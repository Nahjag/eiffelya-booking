'use strict';
// يجمع الصفحة الرئيسية في ملف واحد (التصميم والكود داخله) للسيرفر وللنسخة الثابتة معاً
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
// المتصفح يحوّل نهايات أسطر ويندوز قبل حساب البصمة، فنوحّدها هنا حتى تطابق بصمة CSP
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n?/g, '\n');
const hash = (s) => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;

function assemble() {
  const css = read('public/styles.css');
  // مولّد الـQR والكود المشترك يدخلان قبل كود الصفحة (في النسخة الثابتة يرسم المتصفح الـQR بنفسه)
  const js = `(() => {\n${read('lib/qr.js')}\n})();\n${read('lib/shared.js')}\n${read('public/app.js')}`;
  const shell = read('public/index.html').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
  return { css, js, shell, cssHash: hash(css), jsHash: hash(js), read, hash };
}

module.exports = { assemble, read, hash, ROOT };
