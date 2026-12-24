// Cetvel girintileri, "/" menüsü, otomatik metin, e-posta ve Dönüştür düğmesi: gerçek tarayıcıda uçtan uca.
// node tests/duzenleme-browser.mjs [adres]
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const kok = path.resolve(import.meta.dirname, '..'), tur = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const s = http.createServer((q, r) => { const y = decodeURIComponent(new URL(q.url, 'http://x').pathname), d = path.resolve(kok, y === '/' ? 'index.html' : '.' + y); if (!d.startsWith(kok + path.sep) || !fs.statSync(d, { throwIfNoEntry: false })?.isFile()) return r.writeHead(404).end(); r.writeHead(200, { 'Content-Type': tur[path.extname(d)] || 'application/octet-stream' }); fs.createReadStream(d).pipe(r); });
let adres = process.argv[2]; if (!adres) { await new Promise(r => s.listen(0, '127.0.0.1', r)); adres = `http://127.0.0.1:${s.address().port}/`; }
const b = await chromium.launch({ channel: 'chrome' }), hata = []; let kotu = 0;
const sayfa = async (html) => { const x = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await x.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => hata.push(e.message)); await p.goto(adres); await p.waitForFunction(() => window.UkiApp); await p.waitForTimeout(1200); await p.evaluate(h => window.UkiApp.replaceDocument(h, 'Deneme', { clean: true }), html); await p.waitForTimeout(300); return p; };
const metin = p => p.evaluate(() => [...document.querySelectorAll('#editor > p')].map(x => x.textContent.replace(/\u200b/g, '')));
const T = {
  'cetvel üçgenleri sürüklenir': async () => {
    const p = await sayfa('<p>' + 'uzun metin örneği '.repeat(14) + '</p>'); await p.locator('#editor > p').first().click();
    const sur = async (sec, dx) => { const k = await p.locator(sec).boundingBox(), x = k.x + k.width / 2, y = k.y + 3; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx / 2, y); await p.mouse.move(x + dx, y); await p.mouse.up(); await p.waitForTimeout(200); };
    const d = () => p.evaluate(() => { const q = document.querySelector('#editor > p'), c = getComputedStyle(q); return [parseFloat(c.textIndent), parseFloat(c.paddingLeft)].map(v => Math.round(v / 37.8 * 10) / 10); });
    await sur('.ruler-first-indent', 37.8); assert.equal((await d())[0], 1); await sur('.ruler-hanging-indent', 75.6); assert.equal((await d())[1], 2);
  },
  '"/" komutu metinde iz bırakmaz': async () => {
    const p = await sayfa('<p>davanın reddine</p><p>kabul</p>'); await p.locator('#editor > p').first().click(); await p.keyboard.press('End'); await p.keyboard.type(' /harf'); await p.waitForTimeout(250); await p.keyboard.press('Enter'); await p.waitForTimeout(250);
    assert.equal((await metin(p))[0].trim(), 'DAVANIN REDDİNE');
    await p.locator('#editor > p').nth(1).click(); await p.keyboard.press('End'); await p.keyboard.type('/ret'); await p.waitForTimeout(200); assert.equal((await metin(p))[1], 'kabul/ret'); await p.keyboard.type(' 1 / 2'); await p.keyboard.press('Enter'); await p.keyboard.type('ve /veya'); await p.keyboard.press('Enter'); await p.keyboard.type('son /buyuk'); await p.keyboard.press('Enter'); await p.waitForTimeout(250); assert.deepEqual((await metin(p)).slice(1).map(x => x.trim()), ['kabul/ret 1 / 2', 'Ve /veya', 'SON']); assert.equal(await p.evaluate(() => [...document.querySelectorAll('[class*=slash]')].some(x => x.offsetWidth)), false);
  },
  'Otomatik metin kendi penceresini açar': async () => {
    const p = await sayfa('<p>x</p>'); await p.locator('.rb-sekme', { hasText: 'Şablon' }).click(); await p.locator('.rb-panel:not([hidden]) button', { hasText: 'Otomatik metin' }).first().click();
    assert.ok(await p.locator('#snippet-new-val').isVisible()); assert.equal(await p.locator('#modal-templates-manager').isVisible().catch(() => false), false);
  },
  'e-posta iletisi bütün satırları taşır': async () => {
    const p = await sayfa('<p>Sayın yetkili,</p><p>İkinci satır ğüş.</p><p>son</p>');
    await p.evaluate(() => { window.__m = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.href.startsWith('mailto:')) window.__m.push(this.href); else if (!this.download) c.call(this); }; });
    await p.locator('.rb-sekme', { hasText: 'Dosya' }).click(); await p.locator('.rb-panel:not([hidden]) button', { hasText: 'E-posta ile gönder' }).click(); await p.locator('[data-field=kime]').fill('a@ornek.com'); await p.locator('.uki-dialog-backdrop .tool-btn-primary').click(); await p.waitForFunction(() => window.__m.length);
    const g = decodeURIComponent((await p.evaluate(() => window.__m[0])).split('body=')[1].split('&')[0]); for (const x of ['Sayın yetkili,', 'İkinci satır ğüş.', 'son']) assert.ok(g.includes(x), x); assert.ok(g.split(/\r?\n/).length >= 3);
  },
  'kâğıt arka plan resmi kaydedilince korunur': async () => {
    const p = await sayfa('<p>x</p>'), r = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 8; const data = c.toDataURL('image/png').split(',')[1], f = await window.UkiCore.exportUdfBlob(document.querySelector('#editor'), { bgImage: { data, source: 'a"b.png', leftMargin: 10, rightMargin: 12, upMargin: 14, bottomMargin: 16 } }); const x = await (await JSZip.loadAsync(f)).file('content.xml').async('string'), n = new DOMParser().parseFromString(x, 'text/xml').querySelector('template > properties > bgImage'); return n && [n.getAttribute('bgImageData') === data, n.getAttribute('bgImageSource'), +n.getAttribute('bgImageRigtMargin'), +n.getAttribute('bgImageUpMargin')]; });
    assert.deepEqual(r, [true, 'a"b.png', 12, 14]);
  },
  'KVKK düğmesi üst çubuktadır': async () => { const p = await sayfa('<p>Ayşe YILMAZ 345678</p>'); await p.locator('.rb-hizli .rb-kvkk').first().click(); assert.ok(await p.locator('#modal-kvkk-setup').isVisible()); },
  'sayfa düzeni ekran daralınca değişmez, cetvel sayfaya bağlı kalır': async () => {
    const p = await sayfa(Array.from({ length: 60 }, (_, i) => `<p style="text-indent:36pt;text-align:justify">${i} ${'hizası bozulmaması gereken örnek metin '.repeat(6)}</p>`).join('') + '<table style="width:100%"><tbody><tr><td><p>sol hücre</p></td><td><p>sağ hücre</p></td></tr></tbody></table>');
    const olc = async w => { await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(700); return p.evaluate(() => { const e = document.querySelector('#editor'), k = e.getBoundingClientRect(), s = k.width / e.offsetWidth, l = []; for (const x of e.querySelectorAll('p')) { const r = document.createRange(); r.selectNodeContents(x); for (const a of r.getClientRects()) l.push([Math.round((a.left - k.left) / s), Math.round((a.top - k.top) / s)]); } return { l, tasma: document.documentElement.scrollWidth - innerWidth }; }); };
    const ilk = await olc(1440); for (const w of [1000, 700, 390, 320]) { const q = await olc(w); assert.equal(q.l.length, ilk.l.length, w + ' satır sayısı'); assert.ok(q.l.every((v, i) => v.every((y, j) => Math.abs(y - ilk.l[i][j]) <= 1)), w + ' hizalar'); assert.ok(q.tasma <= 0, w + ' yana taşma'); }
    await p.setViewportSize({ width: 1440, height: 900 }); await p.evaluate(() => { const z = document.getElementById('zoom-select'); z.value = '125'; z.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(500); await p.evaluate(() => { document.querySelector('#workspace-container').scrollTop = 900; }); await p.waitForTimeout(400);
    const c = await p.evaluate(() => { const e = document.querySelector('#editor').getBoundingClientRect(), r = document.querySelector('.ruler-scale').getBoundingClientRect(), w = document.querySelector('#workspace-container').getBoundingClientRect(); return [r.left - e.left, r.width - e.width, r.top - w.top]; }); assert.ok(Math.abs(c[0]) < 2 && Math.abs(c[1]) < 3 && c[2] >= -2 && c[2] < 40, 'cetvel ' + c);
  },
  'Dönüştür üst çubuktadır': async () => { const p = await sayfa('<p>x</p>'); const d = p.locator('.rb-hizli .rb-cevir > button, .rb-hizli.rb-cevir > button, .rb-cevir > button').first(); assert.match(await d.textContent() + await d.getAttribute('title'), /Dönüştür/); await d.click(); assert.ok(await p.getByText('Word (.docx)').first().isVisible()); },
};
await Promise.all(Object.entries(T).map(async ([ad, is]) => { try { await is(); console.log('TAMAM', ad); } catch (e) { kotu++; console.log('HATA', ad, String(e.message).slice(0, 400)); } }));
if (hata.length) { kotu++; console.log('Sayfa hatası', hata); } await b.close(); s.close(); process.exitCode = kotu ? 1 : 0;
