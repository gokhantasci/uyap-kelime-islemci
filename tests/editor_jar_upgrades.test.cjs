'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');

function createEnv() {
  const dom = new JSDOM('<!doctype html><html><body><div id="editor" class="a4-page"><div id="page-boundaries-layer" class="page-boundaries-layer"></div></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  w.JSZip = JSZip;
    w.TextDecoder = TextDecoder;
  w.qrcode = () => ({ addData() {}, make() {}, getModuleCount() { return 21; }, isDark() { return false; } });
  const load = (name) => {
    const code = fs.readFileSync(path.resolve(__dirname, `../assets/js/${name}.js`), 'utf8');
    vm.runInContext(code, dom.getInternalVMContext(), { filename: `${name}.js` });
  };
  load('uki-core');
  load('uki-pages');
  return { w, close: () => w.close() };
}

async function makeUdf(xml) {
  const z = new JSZip();
  z.file('content.xml', xml);
  return z.generateAsync({ type: 'nodebuffer' });
}

test('editor.jar: formatVersion, real BULLET_TYPE_* and NUMBER_TYPE_* + SecListTypeLevel1 + listColor', async () => {
  const { w, close } = createEnv();
  try {
    const core = w.UkiCore;
    const text = 'A\nB\nC\nD\nE\nF\nG\nH\n';
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<template format_id="1.8">
  <content><![CDATA[${text}]]></content>
  <properties><pageFormat mediaSizeName="1" paperOrientation="1" leftMargin="56" rightMargin="56" topMargin="56" bottomMargin="56"/></properties>
  <elements>
    <paragraph Bulleted="true" BulletType="BULLET_TYPE_ARROW" ListColor="-16776961"><content startOffset="0" length="1"/></paragraph>
    <paragraph Bulleted="true" BulletType="BULLET_TYPE_DIAMOND"><content startOffset="2" length="1"/></paragraph>
    <paragraph Bulleted="true" BulletType="BULLET_TYPE_TRIANGLE"><content startOffset="4" length="1"/></paragraph>
    <paragraph Numbered="true" ListId="L1" NumberType="NUMBER_TYPE_NUMBER_PARANTHESE"><content startOffset="6" length="1"/></paragraph>
    <paragraph Numbered="true" ListId="L1" NumberType="NUMBER_TYPE_NUMBER_PARANTHESE"><content startOffset="8" length="1"/></paragraph>
    <paragraph Numbered="true" ListId="L2" SecListTypeLevel1="NUMBER_TYPE_ROMAN_BIG_DOT"><content startOffset="10" length="1"/></paragraph>
    <paragraph Numbered="true" ListId="L3" NumberType="NUMBER_TYPE_CHAR_SMALL_D_PARANTHESE"><content startOffset="12" length="1"/></paragraph>
    <paragraph Bulleted="true" BulletType="BULLET_TYPE_RECTANGLE_D"><content startOffset="14" length="1"/></paragraph>
  </elements>
</template>`;
    const doc = await core.parseUdf(await makeUdf(xml));
    assert.equal(doc.formatVersion, '1.8');
    assert.equal(doc.elements[0].listColor, '#0000ff');
    assert.equal(doc.elements[3].numberType, 'NUMBER_TYPE_NUMBER_PARANTHESE');
    assert.equal(doc.elements[5].numberType, 'NUMBER_TYPE_ROMAN_BIG_DOT');

    const counters = {};
    const m = (i) => core.paragraphToDom(doc.elements[i], i, counters).querySelector('.udf-list-marker');
    assert.equal(m(0).textContent.trim(), '➢');
    assert.equal(m(0).style.color, 'rgb(0, 0, 255)');
    assert.equal(m(1).textContent.trim(), '◆');
    assert.equal(m(2).textContent.trim(), '▸');
    assert.equal(m(3).textContent.trim(), '1)');
    assert.equal(m(4).textContent.trim(), '2)');
    assert.equal(m(5).textContent.trim(), 'I.');
    assert.equal(m(6).textContent.trim(), '(a)');
    assert.equal(m(7).textContent.trim(), '□');
  } finally {
    close();
  }
});

test('editor.jar: table row/cell border overrides, dottedDashed, row.height and row.columnSpans', async () => {
  const { w, close } = createEnv();
  try {
    const core = w.UkiCore;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<template format_id="1.8">
  <content><![CDATA[X\nY\n]]></content>
  <properties><pageFormat mediaSizeName="1" paperOrientation="1" leftMargin="56" rightMargin="56" topMargin="56" bottomMargin="56"/></properties>
  <elements>
    <table tableName="T1" columnCount="2" columnSpans="100,200" border="borderCell" borderStyle="borderStyle-dottedDashed" borderWidth="1.0" rowSpans="32">
      <row height="40" border="borderCell" columnSpans="150,150">
        <cell border="borderNone"><paragraph><content startOffset="0" length="1"/></paragraph></cell>
        <cell borderWidth="2.0" borderColor="-65536"><paragraph><content startOffset="2" length="1"/></paragraph></cell>
      </row>
    </table>
  </elements>
</template>`;
    const doc = await core.parseUdf(await makeUdf(xml));
    const tbl = doc.elements[0];
    assert.equal(tbl.rows[0].height, 40);
    assert.deepEqual(Array.from(tbl.rows[0].columnSpans), [150, 150]);
    assert.equal(tbl.rows[0].cells[0].border, 'borderNone');
    assert.equal(tbl.rows[0].cells[1].borderWidth, 2.0);
    assert.equal(tbl.rows[0].cells[1].borderColor, '#ff0000');

    const ed = w.document.getElementById('editor');
    ed.innerHTML = core.udfModelToHtml(doc);
    const tr = ed.querySelector('tr');
    const tds = ed.querySelectorAll('td');
    assert.equal(tr.style.height, '40pt');
    assert.equal(tds[0].style.padding, '0px');
    assert.ok(!(tds[0].getAttribute('style') || '').includes('solid'), 'borderNone cell must not render solid border');
    assert.equal(tds[0].style.width, '50%');
    assert.equal(tds[1].getAttribute('data-border-style'), 'dottedDashed');
    assert.ok((tds[1].getAttribute('style') || '').includes('2pt'), 'cell 1 borderWidth 2pt expected: ' + tds[1].getAttribute('style'));
  } finally {
    close();
  }
});

test('editor.jar: pageNumber-afterStr, bold/italic/underline, stopPage and safe bgImage (rejects SVG)', async () => {
  const { w, close } = createEnv();
  try {
    const core = w.UkiCore;
    const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<template format_id="1.8">
  <content><![CDATA[H\nF\n]]></content>
  <properties>
    <pageFormat mediaSizeName="1" paperOrientation="1" leftMargin="56" rightMargin="56" topMargin="56" bottomMargin="56"/>
    <bgImage bgImageData="${tinyPngB64}" bgImageSource="logo.png" bgImageLeftMargin="10" bgImageRigtMargin="12" bgImageUpMargin="14" bgImageBottomMargin="16"/>
  </properties>
  <elements>
    <header startPage="1" stopPage="3"><paragraph><content startOffset="0" length="1"/></paragraph></header>
    <footer startPage="1" stopPage="5" pageNumber-spec="BSP32_72" pageNumber-foreStr="Sayfa " pageNumber-afterStr=" / son" pageNumber-fontBold="true" pageNumber-fontItalic="true" pageNumber-fontUnderline="true"><paragraph><content startOffset="2" length="1"/></paragraph></footer>
  </elements>
</template>`;
    const doc = await core.parseUdf(await makeUdf(xml));
    assert.equal(doc.headerElement.stopPage, 3);
    assert.equal(doc.footerElement.stopPage, 5);
    assert.equal(doc.footerElement.pageNumberAfterStr, ' / son');
    assert.equal(doc.footerElement.pageNumberFontBold, true);
    assert.equal(doc.footerElement.pageNumberFontItalic, true);
    assert.equal(doc.footerElement.pageNumberFontUnderline, true);
    assert.ok(doc.pageProperties.bgImage);
    assert.equal(doc.pageProperties.bgImage.mime, 'image/png');
    assert.equal(doc.pageProperties.bgImage.rightMargin, 12);

    // Real UkiPages chrome render check: bgImage + pageNumber-afterStr/bold/italic/underline
    const ed = w.document.getElementById('editor');
    const layer = ed.querySelector('.page-boundaries-layer');
    w.UkiPages.init(ed, layer);
    w.UkiPages.configure(doc);
    w.UkiPages.repaginate();
    const bgImg = layer.querySelector('img.pb-bg-image');
    assert.ok(bgImg && bgImg.getAttribute('src').startsWith('data:image/png;base64,'));
    const pn = layer.querySelector('.pb-pagenum');
    assert.ok(pn && pn.textContent.includes('Sayfa ') && pn.textContent.includes(' / son'));
    assert.equal(pn.style.fontWeight, '700');
    assert.equal(pn.style.fontStyle, 'italic');
    assert.equal(pn.style.textDecoration, 'underline');

    // Security: SVG payload MUST be rejected
    const svgXml = `<?xml version="1.0" encoding="UTF-8"?>
<template format_id="1.8">
  <content><![CDATA[X]]></content>
  <properties>
    <pageFormat mediaSizeName="1" paperOrientation="1" leftMargin="56" rightMargin="56" topMargin="56" bottomMargin="56"/>
    <bgImage bgImageData="PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+" bgImageSource="evil.svg"/>
  </properties>
  <elements><paragraph><content startOffset="0" length="1"/></paragraph></elements>
</template>`;
    const svgDoc = await core.parseUdf(await makeUdf(svgXml));
    assert.equal(svgDoc.pageProperties.bgImage, null);
  } finally {
    close();
  }
});
