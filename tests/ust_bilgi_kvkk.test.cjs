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
