const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const oku = (f) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');

test('Eski araç çubuğundaki ve menülerdeki her komut şeritte de vardır', () => {
    const serit = oku('assets/js/uki-ribbon.js');
    const d = new JSDOM(oku('index.html')).window.document;
    const cubuk = [...d.querySelectorAll('.header-actions button, .ude-top-viewer-toolbar button, .toolbar button, .toolbar select, .toolbar input')]
        .filter((e) => !e.closest('#ude-convert-menu, .quick-styles-dropdown-panel') && (e.id || e.dataset.command));
    assert.ok(cubuk.length > 40);
    const eksik = cubuk.filter((e) => !(e.id ? serit.includes(e.id) : serit.includes(`'c:${e.dataset.command}'`))).map((e) => e.id || e.dataset.command)
        .filter((x) => !['btn-quick-styles', 'ude-btn-convert'].includes(x));
    assert.deepEqual(eksik, []);
    const menu = oku('assets/js/uki-topbar.js');
    const etiket = [...new Set([...menu.matchAll(/icon: [^,]+, label: '([^']+)'/g)].map((m) => m[1]))];
    assert.ok(etiket.length > 30);
    assert.deepEqual(etiket.filter((x) => !serit.includes(`'m:${x}`) && !serit.includes(`'${x}'`)), []);
});

test('Sekme sırası resmî editörle aynıdır, ekler sondadır', () => {
    const s = oku('assets/js/uki-ribbon.js');
    const t = s.slice(s.indexOf('const SEKME = ['), s.indexOf('const AYNI'));
    const ad = [...t.matchAll(/^ {8}\['([^']+)', \[/gm)].map((m) => m[1]);
    assert.deepEqual(ad, ['Dosya', 'Giriş', 'Düzenle', 'Ekle', 'Görünüm', 'Biçim', 'Araçlar', 'İnceleme', 'Tablo', 'Şablon', '657 Araçları', 'Kişisel']);
});

function ortam(html) {
    const w = new JSDOM(`<!doctype html><body><div id="editor" contenteditable="true">${html}</div></body>`, { runScripts: 'outside-only' }).window;
    w.UkiCore = { formatNumberMarker: (t, n) => (t === 'NUMBER_TYPE_CHAR_SMALL_PARANTHESE' ? 'abc'[n - 1] + ')' : n + '.'), formatBulletGlyph: () => '●' };
    w.eval(oku('assets/js/uki-duzen.js'));
    w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    const e = w.document.getElementById('editor');
    const sec = (a, b) => {
        const r = w.document.createRange();
        r.setStart(a, 0);
        r.setEnd(b || a, (b || a).childNodes.length);
        const s = w.getSelection();
        s.removeAllRanges();
        s.addRange(r);
    };
    return { w, e, D: w.UkiDuzen, sec, im: () => [...e.querySelectorAll('.udf-list-marker')].map((x) => x.textContent) };
}

test('Numaralandırma UDF paragraf özelliğiyle yazılır, alt düzey ayrı sayılır, kaldırınca iz kalmaz', () => {
    const { e, D, sec, im } = ortam('<p>bir</p><p>iki</p><p>üç</p>');
    const p = e.querySelectorAll('p');
    sec(p[0], p[2]);
    D.liste('numbered');
    assert.deepEqual(im(), ['1.', '2.', '3.']);
    assert.equal(p[1].getAttribute('data-li'), '25');
    sec(p[1]);
    D.listeDuzeyi(1);
    assert.deepEqual(im(), ['1.', 'a)', '2.']);
    assert.equal(p[1].getAttribute('data-listlevel'), '2');
    assert.notEqual(p[1].getAttribute('data-listid'), p[0].getAttribute('data-listid'));
    sec(p[0], p[2]);
    D.liste('numbered');
    assert.deepEqual(im(), []);
    assert.equal(e.innerHTML.includes('data-list'), false);
    assert.equal(p[1].getAttribute('data-li'), '0');
});

test('Tablo komutları birleşik hücrelerde ızgarayı bozmaz', () => {
    const { e, D, sec } = ortam('<table data-col-spans="100,200,300" data-col-count="3"><tbody>' + [0, 1, 2].map((r) => '<tr>' + [0, 1, 2].map((c) => `<td><p>${r}${c}</p></td>`).join('') + '</tr>').join('') + '</tbody></table>');
    const t = e.querySelector('table'), g = () => D.izgara(t).map((r) => [...r].map((h) => h.textContent.trim()));
    const tam = (s, n) => { const x = D.izgara(t); assert.equal(x.length, s); x.forEach((r) => { assert.equal(r.length, n); for (let i = 0; i < n; i++) assert.ok(r[i]); }); };
    sec(D.izgara(t)[0][0], D.izgara(t)[1][1]);
    D.Tablo.birlestir();
    tam(3, 3);
    assert.equal(D.izgara(t)[0][0], D.izgara(t)[1][1]);
    assert.equal(g()[0][0], '00011011');
    sec(D.izgara(t)[0][2]);
    D.Tablo.satirEkle(true);
    tam(4, 3);
    assert.equal(D.izgara(t)[0][0].rowSpan, 3);
    D.Tablo.sutunEkle(false);
    tam(4, 4);
    assert.equal(t.getAttribute('data-col-count'), '4');
    assert.equal(t.getAttribute('data-col-spans').split(',').length, 4);
    sec(D.izgara(t)[0][0]);
    D.Tablo.satirSil();
    tam(3, 4);
    D.Tablo.bol();
    tam(3, 4);
    D.Tablo.sutunSil();
    tam(3, 3);
});

test('Türkçe harf çevirme i ve ı harflerini karıştırmaz', () => {
    const { e, D, sec } = ortam('<p>istanbul ığdır</p>');
    sec(e.querySelector('p').firstChild.parentNode);
    D.harf('buyuk');
    assert.equal(e.textContent, 'İSTANBUL IĞDIR');
});
