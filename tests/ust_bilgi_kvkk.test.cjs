const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom'), JSZip = require('../assets/vendor/jszip.min.js');
const oku = ad => fs.readFileSync(path.resolve(__dirname, '../assets/js', ad + '.js'), 'utf8');
const ortam = () => {
  const w = new JSDOM('<div id="editor"><p>Gövde</p></div>', { url: 'http://localhost', runScripts: 'outside-only' }).window;
  Object.assign(w, { JSZip, Uint8Array, ArrayBuffer, Blob, TextDecoder, TextEncoder });
  w.eval(oku('uki-core')); w.eval(oku('uki-kvkk'));
  return w;
};
const run = (text, ek) => ({ type: 'content', text, size: 12, family: 'Arial', ...ek });
const bilgi = () => ({ startPage: 1, attrs: {}, paragraphs: [{ alignment: 'left', runs: [run('Davacı: Ayşe '), run('YILMAZ', { bold: true }), { type: 'barcode', barcodeData: '12345678950', text: '' }] }] });

test('KVKK: üst ve alt bilgideki parçalara bölünmüş ad ve barkod kaydedilen dosyada kalmaz', async () => {
  const w = ortam(), ed = w.document.getElementById('editor'), headerElement = bilgi(), footerElement = bilgi();
  const docModel = { headerElement, footerElement, headerInfo: w.UkiCore.extractHeaderInfo(headerElement), pageProperties: { headerInfo: { left: 'Ayşe YILMAZ' } } };
  footerElement.attrs = { 'pageNumber-foreStr': 'Ayşe YILMAZ ', 'pageNumber-afterStr': '' };
  w.UkiKvkk.applyRedaction(ed, [{ original: 'Ayşe YILMAZ', replacement: 'A. Y.' }], { stripMeta: true, docModel, onPurgeMeta() {} });
  assert.equal(docModel.headerInfo.left, 'Davacı: A. Y.');
  assert.equal(docModel.pageProperties.headerInfo.left, 'A. Y.');
  const xml = await (await JSZip.loadAsync(Buffer.from(await (await w.UkiCore.exportUdfBlob(ed, { headerElement, footerElement, headerInfo: docModel.headerInfo, footerInfo: { showFooter: true } }, null)).arrayBuffer()))).file('content.xml').async('string');
  assert.ok(!/YILMAZ|Ayşe|12345678950/.test(xml), xml);
  assert.equal((xml.match(/A\. Y\./g) || []).length, 3, xml);
});

test('Kaldırılan üst bilgi kaydedilen dosyaya geri yazılmaz; değişmeyen üst bilgi biçimiyle yazılır', async () => {
  const w = ortam(), ed = w.document.getElementById('editor'), headerElement = bilgi();
  const yaz = async headerInfo => (await JSZip.loadAsync(Buffer.from(await (await w.UkiCore.exportUdfBlob(ed, { headerElement, headerInfo, footerInfo: {} }, null)).arrayBuffer()))).file('content.xml').async('string');
  for (const bos of [null, { left: '', right: '' }]) assert.ok(!/YILMAZ|<header/.test(await yaz(bos)));
  const xml = await yaz({ left: 'Davacı: Ayşe YILMAZ', right: '', startPage: 1 });
  assert.match(xml, /<header[^>]*><paragraph[^>]*><content[^>]*\/><content[^>]*bold="true"/);
});

test('KVKK: ad iki üst bilgi paragrafına bölünmüşse ve alt bilgi ekranda değiştirilmişse de eski metin geri gelmez', () => {
  const w = ortam(), ed = w.document.getElementById('editor');
  const headerElement = { startPage: 1, attrs: {}, paragraphs: [{ alignment: 'left', runs: [run('Ayşe')] }, { alignment: 'left', runs: [run('YILMAZ')] }] };
  const docModel = { headerElement, footerElement: null, headerInfo: w.UkiCore.extractHeaderInfo(headerElement), pageProperties: {} };
  const footerParas = [{ runs: [run('Sayın Ayşe')] }, { runs: [run('YILMAZ'), run(' dikkatine')] }];
  let ekran = { left: 'Ayşe YILMAZ', right: '', startPage: 1 };
  w.UkiPages = { getHeader: () => ({ ...ekran }), setHeader(h) { ekran = h; }, getConfig: () => ({ footerParas }), setPageNumber() {}, setFooter() {}, repaginate() {} };
  w.UkiKvkk.applyRedaction(ed, [{ original: 'Ayşe YILMAZ', replacement: 'A. Y.' }], { stripMeta: true, docModel, onPurgeMeta() {} });
  assert.equal(ekran.left, 'A. Y.');
  assert.equal(footerParas.map(p => p.runs.map(r => r.text).join('')).join('|'), 'Sayın A. Y.| dikkatine');
  assert.ok(!/YILMAZ/.test(JSON.stringify([docModel, footerParas])), JSON.stringify(docModel));
});

test('KVKK: karartılan belge kaydedilirken asıl paketin sicil ve doğrulama kodu geri gelmez', async () => {
  for (const stripMeta of [true, false]) {
    const w = ortam(), ed = w.document.getElementById('editor'), zip = new JSZip();
    zip.file('content.xml', '<template format_id="1.8"><content><![CDATA[Gövde\n]]></content><properties><pageFormat mediaSizeName="1"/></properties><elements><paragraph><content startOffset="0" length="6"/></paragraph></elements></template>');
    zip.file('documentproperties.xml', '<properties><entry key="uyapsicil">ab123456</entry><entry key="uyapdogrulamakodu">Xy9-Zz1</entry></properties>');
    zip.file('editor-settings.json', JSON.stringify({ webId: 'aB1cD2 - eF3gH4', qrCode: 'Xy9-Zz1' }));
    const docModel = await w.UkiCore.parseUdf(new Uint8Array(await zip.generateAsync({ type: 'uint8array' })));
    assert.ok(docModel.zipInstance);
    w.UkiKvkk.applyRedaction(ed, [{ original: 'Gövde', replacement: 'G.' }], { stripMeta, docModel, onPurgeMeta() {} });
    const son = await JSZip.loadAsync(Buffer.from(await (await w.UkiCore.exportUdfBlob(ed, {}, docModel.zipInstance)).arrayBuffer()));
    assert.ok(!/ab123456|Xy9/.test(await son.file('documentproperties.xml').async('string')));
    if (stripMeta) { assert.equal(docModel.editorSettings.webId, undefined); assert.equal(docModel.editorSettings.qrCode, undefined); assert.equal(docModel.webId, ''); }
  }
});

test('KVKK: açıklama metni ve yazan kişi karartılır, meta temizliğinde açıklama tümüyle kalkar', async () => {
  const hazirla = () => {
    const w = ortam(), ed = w.document.getElementById('editor');
    const id = w.UkiCore.yorumEkle({ kullanici: 'Ayşe YILMAZ', zaman: 1700000000000, tur: '1', metin: 'Tanık Ayşe YILMAZ aransın, 10000000146' });
    ed.innerHTML = '<p>Belge <span data-yorum="' + id + '">metni</span> burada.</p>';
    return { w, ed };
  };
  const paket = async (w, ed) => JSZip.loadAsync(Buffer.from(await (await w.UkiCore.exportUdfBlob(ed, {}, null)).arrayBuffer()));
  const degisim = [{ original: 'Ayşe YILMAZ', replacement: 'A. Y.' }, { original: '10000000146', replacement: '[TCKN]' }];
  let { w, ed } = hazirla();
  assert.match(await (await paket(w, ed)).file('comments.xml').async('string'), /usr="Ayşe YILMAZ" time="1700000000000" type="1" strtOffs="6" endOffs="11" indx="1"/);
  assert.ok(w.UkiKvkk.scanDocument(ed, null, {}).some((b) => b.original === '10000000146'), 'açıklamadaki kimlik numarası taranır');
  assert.ok(w.UkiKvkk.lastMetaFindings.some((m) => m.key === 'yorum'));
  w.UkiKvkk.applyRedaction(ed, degisim, { stripMeta: false });
  const y = await (await paket(w, ed)).file('comments.xml').async('string');
  assert.ok(!/YILMAZ|10000000146/.test(y), y);
  assert.match(y, /usr=""/, 'yazan kişinin adı taramada seçilmese de silinir');
  assert.match(y, /Tanık A\. Y\. aransın, \[TCKN\]/);
  ({ w, ed } = hazirla());
  w.UkiKvkk.applyRedaction(ed, degisim, { stripMeta: true, onPurgeMeta() {} });
  assert.equal((await paket(w, ed)).file('comments.xml'), null);
  assert.equal(ed.innerHTML, '<p>Belge metni burada.</p>');
});
