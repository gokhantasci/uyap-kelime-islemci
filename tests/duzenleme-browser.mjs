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
  'Dönüştür üst çubuktadır': async () => { const p = await sayfa('<p>x</p>'); const d = p.locator('.rb-hizli .rb-cevir > button, .rb-hizli.rb-cevir > button, .rb-cevir > button').first(); assert.match(await d.textContent() + await d.getAttribute('title'), /Dönüştür/); await d.click(); assert.ok(await p.getByText('Word (.docx)').first().isVisible()); },
};
await Promise.all(Object.entries(T).map(async ([ad, is]) => { try { await is(); console.log('TAMAM', ad); } catch (e) { kotu++; console.log('HATA', ad, String(e.message).slice(0, 400)); } }));
if (hata.length) { kotu++; console.log('Sayfa hatası', hata); } await b.close(); s.close(); process.exitCode = kotu ? 1 : 0;
