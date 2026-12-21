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

test('Swing sekme paritesi, sağ üst mühür rozeti ve tek sayfada 1/1 gizleme', async () => {
  const env = createEnv('<div id="editor" class="a4-page"><div class="page-boundaries-layer"></div></div>');
  env.load('uki-core');
  env.load('uki-pages');

  // 1. TabSet varken son duraktan sonraki her sekme yalnız +5pt (=6.67px) ilerler; TabSet yoksa 72pt (=96px) ızgara kullanılır
  const ed = env.w.document.getElementById('editor');
  const layer = ed.querySelector('.page-boundaries-layer');
  ed.insertAdjacentHTML('beforeend',
    '<p id="p-with-stops" data-tabset="34.0:0:0" data-li="0">Etiket<span class="udf-tab"></span><span class="udf-tab"></span><span class="udf-tab"></span>Sağ</p>' +
    '<p id="p-no-stops" data-li="0"><span class="udf-tab"></span><span class="udf-tab"></span>İmza</p>'
  );
  // jsdom layout rect stub (0px -> x=0 + sequential widths)
  const pWith = ed.querySelector('#p-with-stops');
  const pNo = ed.querySelector('#p-no-stops');
  pWith.getBoundingClientRect = () => ({ left: 0, width: 678, top: 0, height: 20 });
  pNo.getBoundingClientRect = () => ({ left: 0, width: 678, top: 20, height: 20 });
  let curWith = 50;
  pWith.querySelectorAll('.udf-tab').forEach((t) => {
    t.getBoundingClientRect = () => ({ left: curWith, width: 0, top: 0, height: 10 });
    const origSet = t.style;
    Object.defineProperty(t, 'style', {
      value: new Proxy(origSet, {
        set(obj, prop, val) {
          obj[prop] = val;
          if (prop === 'minWidth' && val.endsWith('px')) curWith += parseFloat(val);
          return true;
        }
      }),
      configurable: true
    });
  });
  let curNo = 0;
  pNo.querySelectorAll('.udf-tab').forEach((t) => {
    t.getBoundingClientRect = () => ({ left: curNo, width: 0, top: 20, height: 10 });
    const origSet = t.style;
    Object.defineProperty(t, 'style', {
      value: new Proxy(origSet, {
        set(obj, prop, val) {
          obj[prop] = val;
          if (prop === 'minWidth' && val.endsWith('px')) curNo += parseFloat(val);
          return true;
        }
      }),
      configurable: true
    });
  });
  env.w.UkiCore.layoutTabs(ed);
  const wTabs = [...pWith.querySelectorAll('.udf-tab')].map(t => parseFloat(t.style.width));
  assert.ok(wTabs.every(w => w > 5 && w < 8), `TabSet sonrası sekmeler +5pt (~6.67px) olmalı: ${wTabs}`);
  const nTabs = [...pNo.querySelectorAll('.udf-tab')].map(t => parseFloat(t.style.width));
  assert.ok(Math.abs(nTabs[0] - 96) < 1 && Math.abs(nTabs[1] - 96) < 1, `TabSet yokken 72pt (96px) olmalı: ${nTabs}`);

  // 2. Tek sayfalık belgede pageNumber-spec olsa bile boş pageNumber-foreStr ile 1/1 gizlenir
  env.w.UkiPages.init(ed, layer);
  env.w.UkiPages.configure({
    footerElement: { hasPageNumber: true, pageNumberForeStr: '', pageNumberStartNum: 1, paragraphs: [] },
    webId: 'TEST-123'
  });
  env.w.UkiPages.repaginate();
  assert.equal(layer.querySelector('.pb-pagenum'), null);

  // 3. Mühür rozeti sağ üstte (sol üst logoyu kapatmaz)
  const refCss = fs.readFileSync(path.resolve(__dirname, '../assets/css/editor-refinements.css'), 'utf8');
  const m = refCss.match(/\.ude-page-seal-ribbon\s*\{[^}]*\}/);
  assert.ok(m && m[0].includes('right: 18px') && m[0].includes('left: auto'));

  // 4. Ortalı paragrafta çoklu sekmeler sol kenardan ölçülür (textAlign ölçüm sırasında sola alınır ve geri yüklenir)
  const pCen = env.w.document.createElement('p');
  pCen.style.textAlign = 'center';
  pCen.setAttribute('data-li', '0');
  pCen.innerHTML = '<span class="udf-tab"></span><span class="udf-tab"></span>Ad Soyad';
  pCen.getBoundingClientRect = () => ({ left: 0, width: 678, top: 40, height: 20 });
  let curCen = 0;
  pCen.querySelectorAll('.udf-tab').forEach((t) => {
    t.getBoundingClientRect = () => ({ left: pCen.style.textAlign === 'left' ? curCen : 250, width: 0, top: 40, height: 10 });
    const origSet = t.style;
    Object.defineProperty(t, 'style', {
      value: new Proxy(origSet, {
        set(obj, prop, val) {
          obj[prop] = val;
          if (prop === 'minWidth' && val.endsWith('px')) curCen += parseFloat(val);
          return true;
        }
      }),
      configurable: true
    });
  });
  ed.appendChild(pCen);
  env.w.UkiCore.layoutTabs(pCen);
  assert.equal(pCen.style.textAlign, 'center');
  const cTabs = [...pCen.querySelectorAll('.udf-tab')].map(t => parseFloat(t.style.width));
  assert.ok(Math.abs(cTabs[0] - 96) < 1 && Math.abs(cTabs[1] - 96) < 1, `Ortalı sekme 72pt (96px) olmalı: ${cTabs}`);

  // 5. Sicilsiz (imzasız) UDF belgesinde sahte 657.com.tr filigranı çizilmez
  const appJs = fs.readFileSync(path.resolve(__dirname, '../assets/js/app.js'), 'utf8');
  assert.ok(/function watermarkTextFor\(model\)\s*\{[\s\S]*?return sicil \? sicil : '';/.test(appJs));

  env.close();
});

test('DOCX dışa aktarım paritesi: borderNone gizli kenarlık, hanging+paddingLeft, hücre içi paragraflar/renk ve rich footer', async () => {
  const env = createEnv(
    '<div id="editor">' +
      '<p data-tabset="54.0:0:0" style="padding-left:78pt;text-indent:-78pt"><span style="font-weight:bold">Sayı</span><span class="udf-tab"></span><span>: 2026/1</span></p>' +
      '<table data-border="borderNone"><tr><td style="width:100%">' +
        '<p style="text-align:center"><span style="font-weight:bold">Ad Soyad</span></p>' +
        '<p style="text-align:center"><span style="color:#fd0000;font-style:italic">e-imzalıdır</span></p>' +
      '</td></tr></table>' +
    '</div>'
  );
  env.load('uki-core');
  const blob = await env.w.UkiCore.exportDocxBlob(
    env.w.document.getElementById('editor'),
    { leftMarginCm: '2.5', rightMarginCm: '2.5', topMarginCm: '2.5', bottomMarginCm: '2.5' },
    {
      webId: 'TEST-WEBID',
      footerElement: {
        hasPageNumber: false,
        paragraphs: [
          { alignment: 'center', runs: [{ text: 'Güvenli e-imza notu', size: 8, foreground: '#fd0000' }] },
          { tabSet: '185.0:0:0,344.0:0:0', runs: [{ text: 'Adres: A\t\t\t\tSağ: B', size: 8 }] }
        ]
      }
    }
  );
  const zip = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()));
  const docXml = await zip.file('word/document.xml').async('string');
  const ftrXml = await zip.file('word/footer1.xml').async('string');

  // 1. Hanging paragrafta w:left = w:hanging = 1560 (sol kenara taşma yok)
  assert.ok(docXml.includes('w:left="1560"') && docXml.includes('w:hanging="1560"'), docXml);
  // 2. borderNone tablo kenarlıkları w:val="none"
  assert.ok(docXml.includes('<w:top w:val="none" w:sz="0"'), docXml);
  assert.ok(!docXml.includes('<w:top w:val="single"'), docXml);
  // 3. Hücre içi 2 ayrı <w:p>, merkez hizalama ve kırmızı renk korunur
  assert.ok((docXml.match(/<w:jc w:val="center"\/>/g) || []).length >= 2, docXml);
  assert.ok(docXml.includes('<w:color w:val="fd0000"/>'), docXml);
  assert.ok(docXml.includes('<w:i/>'), docXml);
  // 4. Rich footer içerikleri word/footer1.xml içine yazılır ve fazla sekmeler tek durağa indirgenir
  assert.ok(ftrXml.includes('Güvenli e-imza notu'), ftrXml);
  assert.ok(ftrXml.includes('<w:color w:val="fd0000"/>'), ftrXml);
  assert.ok(ftrXml.includes('Adres: A') && ftrXml.includes('Sağ: B'), ftrXml);
  assert.equal((ftrXml.match(/<w:tab\/>/g) || []).length, 1, ftrXml);
  assert.ok(ftrXml.includes('TEST-WEBID'), ftrXml);

  env.close();
});

test('DOCX dışa aktarım: boş TabSet="" + çoklu sekme ve tek satır aralığı (240 dxa)', async () => {
  const env = createEnv(
    '<div id="editor">' +
      '<p data-tabset="" style="font-size:12pt">' +
        '<span class="udf-tab"></span><span class="udf-tab"></span><span class="udf-tab"></span><span class="udf-tab"></span><span class="udf-tab"></span>' +
        '<span style="color:#ff0000;font-weight:bold">Taraflardan</span><span class="udf-tab"></span><span>not</span>' +
      '</p>' +
      '<p data-tabset="146.0:0:0"><span style="font-weight:bold">KATİP</span><span class="udf-tab"></span><span>: A.B.</span><span class="udf-tab"></span><span class="udf-tab"></span></p>' +
    '</div>'
  );
  env.load('uki-core');
  const blob = await env.w.UkiCore.exportDocxBlob(
    env.w.document.getElementById('editor'),
    { leftMarginCm: '1.5', rightMarginCm: '1.5', topMarginCm: '1.5', bottomMarginCm: '0.5' },
    {}
  );
  const zip = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()));
  const docXml = await zip.file('word/document.xml').async('string');
  assert.ok(docXml.includes('w:pos="100"') && docXml.includes('w:pos="500"'), docXml);
  assert.ok(!docXml.includes('w:pos="720"'), docXml);
  assert.ok(docXml.includes('w:line="240"'), docXml);
  assert.ok(!docXml.includes('w:line="269"'), docXml);
  assert.ok(docXml.includes('w:pos="2920"'), docXml);
  assert.ok(docXml.includes('xml:space="preserve">  </w:t>'), docXml);
  env.close();
});

test('parseDocx: borderNone tablo, hücre içi orta hizalama, renk ve tcW sütun genişliği korunur', async () => {
  const env = createEnv(
    '<div id="editor">' +
      '<table data-border="borderNone"><tr>' +
        '<td style="width:25%"><p style="text-align:center"><span style="font-size:12pt">Rol A</span></p><p style="text-align:center"><span style="color:#c00000;font-style:italic;font-weight:bold">e-imzalıdır.</span></p></td>' +
        '<td style="width:75%"><p style="text-align:right"><span style="font-size:11pt">Rol B</span></p></td>' +
      '</tr></table>' +
    '</div>'
  );
  env.load('uki-core');
  const blob = await env.w.UkiCore.exportDocxBlob(
    env.w.document.getElementById('editor'),
    { leftMarginCm: '1.5', rightMarginCm: '1.5', topMarginCm: '1.5', bottomMarginCm: '0.5' },
    {}
  );
  const model = await env.w.UkiCore.parseDocx(Buffer.from(await blob.arrayBuffer()));
  const tbl = model.elements.find(el => el.type === 'table');
  assert.ok(tbl, 'table exists');
  assert.equal(tbl.border, 'borderNone');
  assert.equal(tbl.rows[0].cells[0].paragraphs[0].alignment, 'center');
  assert.equal(tbl.rows[0].cells[0].paragraphs[1].runs[0].foreground, '#c00000');
  assert.equal(tbl.rows[0].cells[0].paragraphs[1].runs[0].italic, true);
  assert.equal(tbl.rows[0].cells[0].paragraphs[1].runs[0].bold, true);
  assert.equal(tbl.rows[0].cells[1].paragraphs[0].alignment, 'right');
  assert.ok(tbl.columnSpans[1] > tbl.columnSpans[0], JSON.stringify(tbl.columnSpans));
  env.close();
});

test('exportHtmlString: gerçek kenar boşlukları, pt sekme genişliği ve webId altbilgisi', () => {
  const env = createEnv(
    '<div id="editor"><p><span class="udf-tab" style="width:100px;min-width:100px"></span><span>Başlık</span></p></div>'
  );
  env.w.currentDocModel = {
    webId: 'SYNTH - TEST - 1234 - ABCD',
    pageProperties: { topMargin: 42.52, rightMargin: 42.52, bottomMargin: 14.17, leftMargin: 42.52, paperOrientation: 1 },
  };
  env.load('uki-formats');
  const html = env.w.UkiFormats.exportHtmlString(env.w.document.getElementById('editor'), 'Test');
  assert.ok(html.includes('padding: 42.52pt 42.52pt 14.17pt 42.52pt;'), html);
  assert.ok(html.includes('width: 75pt') || html.includes('width: 75.00pt'), html);
  assert.ok(html.includes('@page { size: 210mm 297mm; margin: 0; }'), html);
  assert.ok(!html.includes('.page { box-shadow: none; padding: 0; }'), html);
  assert.ok(html.includes('SYNTH - TEST - 1234 - ABCD'), html);
  env.close();
});
