// Beklenen değerler, kurulu UYAP Doküman Editörü'nün kendi PDF motoruna üretilen deneme belgelerinden ölçüldü.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');

function createEnv(initialHtml = '<div id="editor" class="a4-page"></div>') {
    const dom = new JSDOM(`<!doctype html><html><head></head><body>${initialHtml}</body></html>`, {
        url: 'http://localhost:8080',
        runScripts: 'outside-only',
        pretendToBeVisual: true,
        virtualConsole: new VirtualConsole()
    });
    const w = dom.window;
    w.JSZip = JSZip;
    w.Blob = Blob;
    w.TextDecoder = TextDecoder;
    w.TextEncoder = TextEncoder;
    w.document.queryCommandState = () => false;
    w.document.queryCommandValue = () => '';
    w.document.execCommand = () => true;

    return {
        w,
        load(name) {
            w.eval(fs.readFileSync(path.resolve(__dirname, '../assets/js/' + name + '.js'), 'utf8'));
        },
        close: () => w.close()
    };
}

function ortam(t, ...moduller) {
    const env = createEnv();
    t.after(env.close);
    moduller.forEach(m => env.load(m));
    return env;
}

test('Satır yüksekliği yazı tipine göre tam puntoya yukarı yuvarlanır', (t) => {
    const { rowHeightPt } = ortam(t, 'uki-core').w.UkiCore;
    for (const [aile, boy, aralik, beklenen] of [
        ['Times New Roman', 12, 0, 14], ['Times New Roman', 14, 0, 17], ['Arial', 11, 0, 13], ['Calibri', 12, 0, 15],
        ['Times New Roman', 12, 0.15, 16], ['Times New Roman', 12, 0.5, 20]
    ]) assert.equal(rowHeightPt(aile, boy, aralik), beklenen, `${aile} ${boy} aralık ${aralik}`);
});

test('Girinti ve paragraf boşlukları tam puntoya iner', (t) => {
    const p = ortam(t, 'uki-core').w.UkiCore.paragraphToDom({ runs: [{ size: 12, text: 'a' }], leftIndent: 2.83, firstLineIndent: 35.4, spaceAbove: 2.9, spaceBelow: 0 }, 0, {});
    assert.equal(p.style.marginLeft, '2pt');
    assert.equal(p.style.textIndent, '35pt');
    assert.equal(p.style.paddingTop, '2pt');
});

test('Barkod Code 39 ve sağlama karakteriyle basılır', (t) => {
    const svg = ortam(t, 'uki-core').w.UkiCore.generateBarcodeSvg('12345678911');
    const cizgi = [...svg.matchAll(/<rect x="([\d.]+)" y="0" width="([\d.]+)"/g)].map(m => [Number(m[1]), Number(m[2])]);
    assert.equal(cizgi.length, 14 * 5); // * + 11 rakam + sağlama + *, her karakterde beş çizgi
    assert.match(svg, /width="126\.7pt"/);
    // "*" ile başlar: dar, dar, geniş, geniş, dar
    assert.deepEqual(cizgi.slice(0, 5).map(c => (c[1] > 1 ? 1 : 0)), [0, 0, 1, 1, 0]);
    // Sağlama: (1+...+9+1+1) mod 43 = 4 → "4" karakterinin çizgileri 000110001
    assert.deepEqual(cizgi.slice(60, 65).map(c => (c[1] > 1 ? 1 : 0)), [0, 0, 1, 0, 1]);
});

test('Sayfa numarası kodu yeri, toplamı ve ilk sayfayı belirler', (t) => {
    const env = ortam(t, 'uki-core', 'uki-pages');
    env.w.UkiPages.init(env.w.document.getElementById('editor'));
    const oku = kod => {
        env.w.UkiPages.configure({ footerElement: { paragraphs: [], hasPageNumber: true, pageNumberSep: '/', attrs: kod ? { 'pageNumber-spec': kod } : {} } });
        const c = env.w.UkiPages.getConfig();
        return [c.pageNumberAlign, c.pageNumberFormat, c.showPageNumberOnFirstPage];
    };
    assert.deepEqual(oku('BSP32_24'), ['left', 'single', true]);
    assert.deepEqual(oku('BSP32_40'), ['center', 'single', true]);
    assert.deepEqual(oku('BSP32_72'), ['right', 'single', true]);
    assert.deepEqual(oku('BSP32_2120'), ['right', 'slash', true]);
    assert.deepEqual(oku('BSP32_4168'), ['right', 'single', false]);
    assert.deepEqual(oku(''), ['right', 'slash', true]);
});

test('Üst simge küçük görünür, özgün boyuyla kaydedilir', async (t) => {
    const env = ortam(t, 'uki-core');
    for (const size of [14, undefined]) {
        const p = env.w.UkiCore.paragraphToDom({ runs: [{ size, text: 'm2', superscript: true }] }, 0, {});
        const s = p.querySelector('[data-simge-boy]');
        assert.equal(s.style.fontSize, ((size || 12) - 2) + 'pt');
        const ed = env.w.document.getElementById('editor');
        ed.replaceChildren(p);
        const zip = await JSZip.loadAsync(Buffer.from(await (await env.w.UkiCore.exportUdfBlob(ed, {})).arrayBuffer()));
        const xml = await zip.file('content.xml').async('string');
        assert.match(xml, new RegExp(`size="${size || 12}"[^>]*superscript="true"|superscript="true"[^>]*size="${size || 12}"`));
        assert.doesNotMatch(xml, new RegExp(`<content[^>]*size="${(size || 12) - 2}"`));
    }
});

test('E-imza rozetinin metni kaydedilen belgeye sızmaz', async (t) => {
    const env = ortam(t, 'uki-core');
    const ed = env.w.document.getElementById('editor');
    ed.innerHTML = '<p>Karar</p><div class="ude-page-seal-ribbon">rozet yazısı</div>';
    const zip = await JSZip.loadAsync(Buffer.from(await (await env.w.UkiCore.exportUdfBlob(ed, {})).arrayBuffer()));
    const xml = await zip.file('content.xml').async('string');
    assert.match(xml, /Karar/);
    assert.doesNotMatch(xml, /rozet/);
});
