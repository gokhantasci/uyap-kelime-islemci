const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

function ortam(html) {
    const w = new JSDOM(`<!doctype html><body><div id="editor">${html}</div></body>`, { runScripts: 'outside-only' }).window;
    w.eval(fs.readFileSync(path.resolve(__dirname, '../assets/js/uki-toplu.js'), 'utf8'));
    return { w, T: w.UkiToplu, ed: w.document.getElementById('editor') };
}

test('Alanlar biçim parçalarına bölünse de bulunur; ekran katmanı sayılmaz', () => {
    const { T, ed } = ortam('<div class="page-boundaries-layer"><p>{{Gizli}}</p></div><p>Sayın <b>{{Ad</b><i> Soyad}}</i>, {{ad soyad}} {{ADRES}}</p>');
    assert.deepEqual([...T.alanlar(ed)], ['Ad Soyad', 'ADRES']);
});

test('Excel ve CSV listesi okunur', () => {
    const { T } = ortam('');
    const a = T.listeOku('Ad Soyad\tAdres\r\nAyşe Işık\tSakarya\r\n\r\nAli Can\tİzmir\r\n');
    assert.deepEqual(JSON.parse(JSON.stringify(a)), { basliklar: ['Ad Soyad', 'Adres'], satirlar: [['Ayşe Işık', 'Sakarya'], ['Ali Can', 'İzmir']] });
    const b = T.listeOku('\uFEFFAd;Not\n"Can; Ali";"tırnak ""iç"""');
    assert.deepEqual(JSON.parse(JSON.stringify(b.satirlar)), [['Can; Ali', 'tırnak "iç"']]);
});

test('Doldurma ilk parçanın biçimini korur, bilinmeyen alana dokunmaz, metni HTML saymaz', () => {
    const { T, ed } = ortam('<p>Sayın <b>{{Ad</b><i> Soyad}}</i>, no {{No}} {{Yok}} son</p>');
    T.doldur(ed, ad => ({ 'ad soyad': 'IŞIL <img src=x>', no: '7' })[ad]);
    assert.equal(ed.textContent, 'Sayın IŞIL <img src=x>, no 7 {{Yok}} son');
    assert.equal(ed.querySelector('b').textContent, 'IŞIL <img src=x>');
    assert.equal(ed.querySelector('img'), null);
});

test('Dosya adı güvenli ve sıralıdır', () => {
    const { T } = ortam('');
    assert.equal(T.dosyaAdi(['', 'A/B: "C"'], 7), '007 A B C .udf'.replace(' .udf', '.udf'));
});
