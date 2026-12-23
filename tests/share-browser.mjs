import { chromium, webkit } from 'playwright-core';
import { createServer } from '../transfer/server.cjs';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const live = process.argv.includes('--live');
const root = path.resolve(import.meta.dirname, '..');
const headers = {'.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.svg':'image/svg+xml'};
const site = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root + path.sep) || !fs.statSync(file, {throwIfNoEntry:false})?.isFile()) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type':headers[path.extname(file)] || 'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
});
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port)));
const origin = live ? 'https://udf.657.com.tr' : await listen(site);
const relay = createServer({ origin });
const service = live ? null : await listen(relay);
const api = 'https://657.com.tr/_657-servis/udf-transfer/';
const errors = [];
let puts = 0, gets = 0;
const marker = 'Örnek paylaşım Çığ 657';
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? {channel: 'msedge'} : {});
async function newPage(mobile = false) {
    const p = await browser.newPage({viewport:mobile ? {width:390,height:844} : {width:1440,height:900}});
    p.setDefaultTimeout(6500);
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', async route => {
        const r = route.request();
        if (r.url().startsWith(api)) {
            const body = r.postDataBuffer();
            assert.ok(body && !body.includes(Buffer.from(marker)) && !body.includes(Buffer.from('test-belge.udf')));
            if (r.url() === api + 'put') puts++;
            else { assert.equal(body.length,32); gets++; }
            if (live) return route.continue();
            const response = await route.fetch({url:service + '/' + r.url().slice(api.length),headers:{...r.headers(),origin}});
            return route.fulfill({response});
        }
        if (r.url().startsWith(origin + '/')) return route.continue();
        return route.abort();
    });
    return p;
}
// Geniş ekranda paylaşım komutları şeridin "657 Araçları" sekmesinde, telefonda üst çubuktadır.
async function komut(p, id, ad) {
    if (await p.locator(id).isVisible()) return p.click(id);
    const sekme = p.locator('.rb-sekme[data-ad="657 Araçları"]');
    if (await sekme.isVisible()) { await sekme.click(); return p.locator('.rb-buyuk:visible', {hasText:ad}).click(); }
    await p.click('#ude-pill-more'); return p.click(id);
}
try {
    const s = await newPage();
    await s.goto(origin + '/');
    await s.waitForFunction(() => window.UkiApp && window.UkiShare && document.querySelector('#ude-pill-more'));
    await s.evaluate(marker => window.UkiApp.replaceDocument('<p><b>'+marker+'</b></p>', 'test-belge', {clean:true}),marker);
    await komut(s, '#ude-pill-share', 'UDF paylaş');
    await s.click('#ude-btn-share-current');
    const link = s.locator('#ude-share-link-input');
    await link.waitFor();
    const local = await link.inputValue();
    assert.ok(local.includes('#udfpaylas=v2.'));
    assert.equal(puts,0);
    const r = await newPage(true);
    await r.goto(local);
    await r.waitForFunction(t => window.UkiApp?.text().includes(t),marker);
    assert.equal(new URL(r.url()).hash,'');
    await r.click('#ude-btn-close-shared-doc');
    assert.ok((await r.locator('#editor').textContent()).includes(marker));
    console.log('PASS local full link / separate mobile / no upload / non-destructive banner');
    const pill = r.locator('#ude-pill-share');
    const pos = await pill.boundingBox();
    assert.ok(pos.x >= 0 && pos.x + pos.width <= 390, 'Mobile share action must fit');
    await pill.click();
    await r.click('#ude-btn-share-current');
    await r.locator('#ude-share-link-input').waitFor();
    const bounds = await r.locator('.ude-share-dialog').boundingBox();
    console.log('Mobile share dialog',bounds);
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 391 && bounds.height <= 844);
    assert.equal(puts,0);
    await s.click('#ude-btn-relay');
    await s.waitForFunction(() => document.querySelector('#ude-share-link-input').value.includes('#udfpaylas=r2.'));
    const short = await link.inputValue();
    assert.ok(short.length < 180);
    assert.equal(puts,1);
    await s.locator('#ude-share-qr-container svg').waitFor();
    if (process.argv.includes('--qr')) {
        const png = await s.locator('#ude-share-qr-container svg').screenshot();
        const check = spawnSync('py', ['-3','-c', 'import cv2,sys,numpy as np; print(cv2.QRCodeDetector().detectAndDecode(cv2.imdecode(np.frombuffer(sys.stdin.buffer.read(),np.uint8),0))[0])'], {input:png});
        assert.ok(check.status === 0 && check.stdout.toString().trim() === short, 'QR decode mismatch');
        console.log('PASS QR decoded from screenshot');
    }
    await s.close();
    const receiver = await newPage();
    await receiver.goto(short);
    await receiver.waitForFunction(t => window.UkiApp?.text().includes(t),marker);
    assert.equal(gets,1);
    assert.equal(await receiver.locator('#doc-title').inputValue(),'test-belge');
    console.log('PASS consent / ciphertext / QR / short link after sender closed / title');
    await komut(receiver, '#ude-pill-access-code', 'Kodla aç');
    await receiver.fill('#ude-input-access-code','123456');
    await receiver.click('#ude-btn-submit-code');
    await receiver.locator('#ude-access-error').waitFor();
    assert.ok((await receiver.locator('#editor').textContent()).includes(marker));
    await receiver.fill('#ude-input-access-code',short);
    await receiver.press('#ude-input-access-code','Enter');
    await receiver.locator('#modal-udf-access-code').waitFor({state:'hidden'});
    assert.equal(gets,2);
    console.log('PASS paste / foreign code rejected / Enter');
    await komut(receiver, '#ude-pill-share', 'UDF paylaş');
    const picker = receiver.locator('#ude-share-file-input');
    await picker.setInputFiles({name:'bozuk.udf',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
    await receiver.locator('#ude-share-error').waitFor();
    const file = path.join(root,'examples/ornek-metin.udf');
    await picker.setInputFiles(file);
    await receiver.locator('#ude-share-link-input').waitFor();
    const download = receiver.waitForEvent('download');
    await receiver.click('#ude-btn-save-file');
    assert.deepEqual(fs.readFileSync(await (await download).path()),fs.readFileSync(file));
    assert.equal(puts,1);
    console.log('PASS invalid package / real file / byte-exact download / no implicit second upload');
    if (process.argv.includes('--print') && !live && engine === chromium) {
        const pdf = await newPage();
        await pdf.goto(origin + '/', {waitUntil:'networkidle'});
        await pdf.locator('#file-input').setInputFiles(path.join(root, 'examples/örnek karar.udf'));
        await pdf.waitForFunction(() => document.querySelector('#doc-title').value === 'örnek karar');
        await pdf.evaluate(() => document.fonts.ready);
        await pdf.waitForTimeout(800);
        fs.mkdirSync(path.join(root,'scratch'),{recursive:true});
        const printHTML = await pdf.evaluate(() => window.UkiPrint.build().contentDocument.documentElement.outerHTML);
        await pdf.setContent('<!doctype html>' + printHTML);
        await pdf.evaluate(() => document.fonts.ready);
        await pdf.pdf({path:path.join(root,'scratch','actual_print.pdf'),format:'A4',preferCSSPageSize:true,printBackground:true});
    }
    assert.deepEqual(errors,[]);
} finally {
    await browser.close();
    if (!live) { site.close(); relay.close(); }
}
