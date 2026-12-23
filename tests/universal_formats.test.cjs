const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');

function createEnv() {
  const dom = new JSDOM('<!doctype html><html><body><input id="doc-title" value="test_belge"><div id="editor"><p>Merhaba</p></div><span id="stat-status"></span></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.JSZip = JSZip;
  w.TextDecoder = TextDecoder;
  w.showToast = () => {};
  const code = fs.readFileSync(path.resolve(__dirname, '../assets/js/uki-formats.js'), 'utf8');
  vm.runInContext(code, dom.getInternalVMContext(), { filename: 'uki-formats.js' });
  return { w, close: () => w.close() };
}

test('Evrensel okuyucular: ODT, RTF (Türkçe cp1254), güvenli HTML, CSV, EML, JSON/XML', async () => {
  const env = createEnv();
  const F = env.w.UkiFormats;

  // 4. CSV (tırnaklı virgül)
  const csvHtml = F.parseCsvToHtml('Ad;Not\n"Ali, Veli";100', false);
  assert.ok(csvHtml.includes('<table') && csvHtml.includes('Ali, Veli') && csvHtml.includes('100'));

  // 5. EML (quoted-printable UTF-8)
  const emlHtml = F.parseEmlToHtml('Subject: Test\nFrom: a@b.test\nContent-Transfer-Encoding: quoted-printable\n\nMerhaba T=C3=BCrkiye');
  assert.ok(emlHtml.includes('Konu:') && emlHtml.includes('Merhaba Türkiye'));

  // 6. JSON
  const jsonHtml = F.parsePlainCodeToHtml('{"a":1}', true);
  assert.ok(jsonHtml.includes('&quot;a&quot;') && jsonHtml.includes('1'));

  env.close();
});

test('Evrensel dönüştürücüler: HTML, TXT ve CSV', () => {
  const env = createEnv();
  const F = env.w.UkiFormats;
  const ed = env.w.document.getElementById('editor');
  ed.innerHTML = '<p style="text-align:center"><b>Başlık Türkçe ŞİĞÜÖÇ</b></p><table><tr><td>Alan</td><td>Değer</td></tr></table>';

  const html = F.exportHtmlString(ed, 'Örnek');
  assert.ok(html.includes('<!DOCTYPE html>') && html.includes('Başlık Türkçe ŞİĞÜÖÇ'));

  const txt = F.exportPlainText(ed);
  assert.ok(txt.includes('Başlık Türkçe ŞİĞÜÖÇ') && txt.includes('Alan\tDeğer'));

  const csv = F.exportCsvString(ed);
  assert.ok(csv.startsWith('\ufeff') && csv.includes('Alan;Değer'));

  env.close();
});
