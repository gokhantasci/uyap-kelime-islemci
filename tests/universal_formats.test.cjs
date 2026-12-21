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

  // 1. ODT
  const odtZip = new JSZip();
  odtZip.file('content.xml',
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0">' +
    '<office:automatic-styles><style:style style:name="B1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles>' +
    '<office:body><office:text><text:p><text:span text:style-name="B1">Başlık</text:span><text:tab/>Değer</text:p></office:text></office:body>' +
    '</office:document-content>'
  );
  const odtBuf = await odtZip.generateAsync({ type: 'nodebuffer' });
  const odtHtml = await F.parseOdtToHtml(odtBuf);
  assert.ok(odtHtml.includes('font-weight:bold') && odtHtml.includes('Başlık') && odtHtml.includes('udf-tab'));

  // 2. RTF (Türkçe Windows-1254 + \par + \b + skipping fonttbl)
  const rtf = '{\\rtf1\\ansi{\\fonttbl{\\f0 Times New Roman;}}\\pard\\qc \\b T\\\'fcrk\\\'e7e \\\'fe\\\'f0\\\'fd\\b0\\par \\u304?\\u350?LEM\\par}';
  const rtfHtml = F.parseRtfToHtml(rtf);
  assert.ok(!rtfHtml.includes('Times New Roman;'));
  assert.ok(rtfHtml.includes('Türkçe şğı') && rtfHtml.includes('İŞLEM') && rtfHtml.includes('font-weight:bold'));

  // 3. Güvenli HTML (script temizlenir)
  const cleanHtml = F.sanitizeHtmlToEditor('<p onclick="alert(1)">Güvenli</p><script>evil()</script><table><tr><th>Ad</th></tr><tr><td>Ali</td></tr></table>');
  assert.ok(!cleanHtml.includes('<script') && !cleanHtml.includes('onclick') && cleanHtml.includes('Güvenli') && cleanHtml.includes('<table'));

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

test('Evrensel dönüştürücüler: RTF, HTML, TXT, CSV ve e-imzalı belge koruma', () => {
  const env = createEnv();
  const F = env.w.UkiFormats;
  const ed = env.w.document.getElementById('editor');
  ed.innerHTML = '<p style="text-align:center"><b>Başlık Türkçe ŞİĞÜÖÇ</b></p><table><tr><td>Alan</td><td>Değer</td></tr></table>';

  const rtf = F.exportRtfString(ed);
  assert.ok(rtf.startsWith('{\\rtf1') && rtf.includes('\\qc') && rtf.includes('\\b ') && rtf.includes('\\trowd') && rtf.includes('\\u350?'));

  const html = F.exportHtmlString(ed, 'Örnek');
  assert.ok(html.includes('<!DOCTYPE html>') && html.includes('Başlık Türkçe ŞİĞÜÖÇ'));

  const txt = F.exportPlainText(ed);
  assert.ok(txt.includes('Başlık Türkçe ŞİĞÜÖÇ') && txt.includes('Alan\tDeğer'));

  const csv = F.exportCsvString(ed);
  assert.ok(csv.startsWith('\ufeff') && csv.includes('Alan;Değer'));

  // E-imzalı belge kilit açılmadan dönüştürülür, isSigned korunur
  const docModel = { isSigned: true };
  env.w.__ukiGetCurrentDocModel = () => docModel;
  const orig = env.w.document.getElementById('editor').innerHTML;
  F.exportRtfString(ed);
  assert.equal(docModel.isSigned, true);
  assert.equal(env.w.document.getElementById('editor').innerHTML, orig);

  env.close();
});
