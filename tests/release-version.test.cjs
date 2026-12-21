const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const read = file => readFileSync(join(__dirname, '..', file), 'utf8').replaceAll('\r\n','\n');
const {version} = JSON.parse(read('package.json'));
const html = read('index.html'), app = read('assets/js/app.js');
test('Web sürümü paket, kilit dosyası ve yayın etiketiyle eşleşir', () => {
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version,version);
  assert.equal(lock.packages[''].version,version);
  assert.equal(html.match(/id="app-version-badge"[^>]*>v([^<]+)/)?.[1],version);
  if(process.env.GITHUB_REF_TYPE==='tag') assert.equal(process.env.GITHUB_REF_NAME,'v'+version);
});
test('İlk sürüm notu, çevrimdışı not ve önbellek anahtarı güncel', () => {
  const text=read('assets/data/surum-duyurusu.md').trim();
  assert.equal(text.match(/SÜRÜM\s*:\s*v([\d.]+)/u)?.[1],version);
  assert.equal(html.split('class="whats-new-timeline"')[1].match(/>v([\d.]+)</)?.[1],version);
  assert.equal(app.split('const EMBEDDED_SURUM_DUYURUSU_MD = \x60')[1].split('\x60;')[0].trim(),text);
  assert(app.includes('surum-duyurusu.md?v='+version));
  assert(html.match(/assets\/js\/app\.js\?v=([^"]+)/)?.[1].endsWith('-'+version));
});
test('WordPress paket başlığı, kararlı sürüm ve README eşleşir',()=>{
  const base='wordpress-plugin/uyap-kelime-islemci/';
  assert(read(base+'readme.txt').includes('Stable tag: '+version));
  assert(read(base+'uyap-kelime-islemci.php').includes('Version: '+version));
  assert(read('README.md').includes('Son Sürüm: v'+version+' ('));
});

test('Pages rozeti her dağıtımda koşu numarası taşır, paket ve geçmiş değişmez', () => {
  const stamp = require('../tools/stamp-pages.cjs');
  const rendered = stamp(html, '421');
  assert.equal(rendered.replace('v'+version+'+421', 'v'+version), html);
  assert.equal(rendered.split('+421').length, 2);
  assert.notEqual(rendered, stamp(html, '422'));
  assert.throws(() => stamp(rendered, '422'));
  assert.throws(() => stamp(html, ''));
  assert.throws(() => stamp(html, '421<'));
});
