const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');

function createEnv(html = '<div id="editor" class="a4-page"><div class="page-boundaries-layer"></div></div>') {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.JSZip = JSZip;
  w.qrcode = () => ({ addData() {}, make() {}, getModuleCount() { return 21; }, isDark() { return false; } });
  const load = (name) => {
    const code = fs.readFileSync(path.resolve(__dirname, `../assets/js/${name}.js`), 'utf8');
    vm.runInContext(code, dom.getInternalVMContext(), { filename: `${name}.js` });
  };
  return { w, load, close: () => w.close() };
}

async function buildSampleUdf(xml) {
  const zip = new JSZip();
  zip.file('content.xml', xml);
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('UDF paragraf içi gömülü satır sonları boş satır üretmez; borderNone hücre padding=0; footer rich ve hasPageNumber=false korunur', async () => {
  const cdata = [
    'İlk satır',
    '\n\n\n\n',
    'İmza Adı',
    'Alt satır 1',
    'Alt satır 2',
    'Kırmızı uyarı',
    'Doğrulama: https://example.test',
    '______________________________',
    'Sol: A\tSağ: B',
  ].join('\n');

  const off = (needle) => cdata.indexOf(needle);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<template format_id="1.8">
<content><![CDATA[${cdata}]]></content>
<properties><pageFormat mediaSizeName="1" leftMargin="70.875" rightMargin="70.875" topMargin="70.875" bottomMargin="70.875" paperOrientation="1" headerFOffset="20.0" footerFOffset="20.0" /></properties>
<elements>
  <paragraph Alignment="3" SpaceAbove="1.0" SpaceBelow="1.0">
    <content startOffset="${off('İlk satır')}" length="${'İlk satır'.length}" />
    <content startOffset="${off('\n\n\n\n')}" length="2" />
    <content startOffset="${off('\n\n\n\n') + 2}" length="3" />
  </paragraph>
  <table border="borderNone"><row><cell>
    <paragraph Alignment="1"><content bold="true" startOffset="${off('İmza Adı')}" length="${'İmza Adı'.length}" /></paragraph>
  </cell></row></table>
  <paragraph><content startOffset="${off('Alt satır 1')}" length="${'Alt satır 1'.length}" /></paragraph>
  <paragraph><content startOffset="${off('Alt satır 2')}" length="${'Alt satır 2'.length}" /></paragraph>
  <footer>
    <paragraph Alignment="1"><content size="8" foreground="-196608" startOffset="${off('Kırmızı uyarı')}" length="${'Kırmızı uyarı'.length}" /></paragraph>
    <paragraph Alignment="2"><content size="8" startOffset="${off('Doğrulama:')}" length="${'Doğrulama: https://example.test'.length}" /></paragraph>
    <paragraph><content size="8" startOffset="${off('____')}" length="30" /></paragraph>
    <paragraph TabSet="185.0:0:0"><content size="8" startOffset="${off('Sol: A')}" length="${'Sol: A\tSağ: B'.length}" /></paragraph>
  </footer>
</elements>
<webID id="TEST-ID-1234" />
</template>`;

  const env = createEnv();
  env.load('uki-core');
  env.load('uki-pages');

  const bytes = await buildSampleUdf(xml);
  const model = await env.w.UkiCore.parseUdf(bytes);
  assert.equal(model.footerElement.hasPageNumber, false);

  const html = env.w.UkiCore.udfModelToHtml(model);
  const ed = env.w.document.getElementById('editor');
  const layer = ed.querySelector('.page-boundaries-layer');
  const bodyWrap = env.w.document.createElement('div');
  bodyWrap.innerHTML = html;
  for (const child of Array.from(bodyWrap.childNodes)) ed.appendChild(child);

  // 1. Mid-paragraph \n runs must NOT leave raw newlines in DOM
  const firstP = ed.querySelector('p');
  assert.equal(firstP.textContent, 'İlk satır');

  // 2. borderNone table cell must have 0 padding
  const td = ed.querySelector('table[data-border="borderNone"] td');
  assert.ok(td);
  assert.equal(td.style.padding, '0px');

  // 3. Footer without pageNumber-* must NOT show page number and MUST render rich paragraphs
  env.w.UkiPages.init(ed, layer);
  env.w.UkiPages.configure(model);
  assert.equal(env.w.UkiPages.getConfig().showPageNumber, false);
  env.w.UkiPages.repaginate();

  assert.equal(layer.querySelector('.pb-pagenum'), null);
  const fRich = layer.querySelector('.pb-footer-text.pb-footer-rich');
  assert.ok(fRich, 'Zengin alt yazı (.pb-footer-text.pb-footer-rich) render edilmeli');
  const fPs = fRich.querySelectorAll('p');
  assert.equal(fPs.length, 4);
  assert.equal(fPs[0].style.textAlign, 'center');
  assert.equal(fPs[1].style.textAlign, 'right');
  assert.ok(fPs[2].classList.contains('pb-footer-rule'));
  assert.equal(fPs[0].querySelector('span').style.color, 'rgb(253, 0, 0)');
  assert.equal(fPs[0].querySelector('span').getAttribute('data-size'), '8');
  assert.ok(fPs[3].querySelector('.udf-tab'));

  // 4. Watermark & seal ribbon must not be stripped from #editor or excluded wrongly
  const css = fs.readFileSync(path.resolve(__dirname, '../assets/css/style.css'), 'utf8');
  assert.ok(css.includes(':not(.a4-watermark-layer)'));
  assert.ok(css.includes(':not(.ude-page-seal-ribbon)'));
  assert.ok(css.includes('.pb-footer-text:not(.pb-footer-rich)'));

  env.close();
});
