const test = require('node:test'), assert = require('node:assert/strict');
const { ortam, zenginModel, karsilastir, JSZip } = require('./yardimci/donusum.cjs');
const w = ortam('<div id="editor"></div>', ['uki-core', 'uki-donusum', 'uki-donusum-odt', 'uki-donusum-rtf', 'uki-donusum-html', 'uki-formats']);
const D = w.UkiDonusum, U = D._, bayt = async d => typeof d === 'string' ? Buffer.from(d, 'latin1') : Buffer.from(await d.arrayBuffer());
const esit = (a, b) => { const k = karsilastir(w, a, b); assert.deepEqual([k.eksik, k.fazla], [[], []]); };
const kaydet = async m => { const ed = w.document.createElement('div'); ed.innerHTML = w.UkiCore.udfModelToHtml(m); return w.UkiCore.parseUdf(await bayt(await w.UkiCore.exportUdfBlob(ed, { ...m.pageProperties, headerInfo: m.headerInfo, headerElement: m.headerElement, footerElement: m.footerElement, footerInfo: { showFooter: true }, webId: m.webId }, null))); };

test('bütün özellikleri taşıyan belge her biçime çevrilip geri okunduğunda aynı kalır', async t => {
  const m = zenginModel(w);
  await t.test('UDF', async () => esit(m, await kaydet(m)));
  for (const b of ['docx', 'odt', 'rtf']) await t.test(b.toUpperCase(), async () => esit(m, await D[b + 'Oku'](await bayt(await D[b + 'Yaz'](m)))));
  await t.test('HTML', async () => { const ed = w.document.createElement('div'); ed.innerHTML = w.UkiCore.udfModelToHtml(m); esit(m, await D.htmlOku(w.UkiFormats.exportHtmlString(ed, 'Deneme', m))); });
});

test('imza bloğu: çerçevesiz tablo hiçbir biçimde çizgi taşımaz', async () => {
  const p = (x, o) => U.yeniParagraf({ alignment: 'center', runs: [U.yeniParca({ text: x })], ...o }), h = (...x) => U.yeniHucre({ blocks: x.map(y => p(y)) });
  const m = U.yeniModel([U.yeniTablo({ border: 'borderNone', columnCount: 2, columnSpans: [100, 100], rows: [{ type: 'row', rowType: 'dataRow', height: 0, columnSpans: [], cells: [h('Katip 1', 'e-imzalıdır'), h('Hâkim 2', 'e-imzalıdır')] }] })]);
  const dx = await (await JSZip.loadAsync(await bayt(await D.docxYaz(m)))).file('word/document.xml').async('string');
  assert.equal((dx.match(/<w:tcBorders><w:top w:val="nil"\/><w:left w:val="nil"\/><w:bottom w:val="nil"\/><w:right w:val="nil"\/><\/w:tcBorders>/g) || []).length, 2);
  assert.ok(!/w:val="(single|dashed|dotted)"/.test(dx) && /<w:tblBorders><w:top w:val="none"/.test(dx));
  const ox = await (await JSZip.loadAsync(await bayt(await D.odtYaz(m)))).file('content.xml').async('string');
  assert.ok(/fo:border-top="none"/.test(ox) && !/fo:border-\w+="[\d.]+pt/.test(ox));
  const rx = await D.rtfYaz(m); assert.ok(rx.includes('\\clbrdrt\\brdrnone') && !/\\brdrs|\\brdrdash/.test(rx));
  assert.ok(/<table[^>]*data-border="borderNone"/.test(w.UkiCore.udfModelToHtml(m)));
});

test('Word’den gelen kenarlıksız tablo UDF’de çerçevesiz, "Tablo Kılavuzu" stilli tablo çerçeveli açılır', async () => {
  const yap = async (tblPr, stil = '') => { const z = new JSZip(), n = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'; z.file('word/document.xml', `<w:document ${n}><w:body><w:tbl><w:tblPr>${tblPr}</w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>Katip</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Hâkim</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`); z.file('word/styles.xml', `<w:styles ${n}>${stil}</w:styles>`); return (await D.docxOku(await z.generateAsync({ type: 'nodebuffer' }))).elements.find(e => e.type === 'table'); };
  assert.equal((await yap('')).border, 'borderNone');
  const k = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(a => `<w:${a} w:val="single" w:sz="4"/>`).join('');
  assert.equal((await yap('<w:tblStyle w:val="TK"/>', `<w:style w:type="table" w:styleId="TK"><w:tblPr><w:tblBorders>${k}</w:tblBorders></w:tblPr></w:style>`)).border, 'borderCell');
});

test('RTF okuyucu: Windows-1254 baytları, Unicode kaçışı, yazı tipi tablosu, tablo ve listeler', async () => {
  const m = await D.rtfOku(Buffer.from("{\\rtf1\\ansi\\ansicpg1254{\\fonttbl{\\f0\\fcharset162 Times New Roman;}}\\pard\\qc\\f0 \\b T\\'fcrk\\'e7e \\'fe\\'f0\\'fd\\b0\\par \\u304?\\u350?LEM\\par\\trowd\\cellx3000\\cellx6000\\pard\\intbl Katip\\cell H\\'e2kim\\cell\\row\\pard son\\par}", 'latin1'));
  const metin = p => p.runs.map(r => r.text).join('');
  assert.equal(metin(m.elements[0]), 'Türkçe şğı'); assert.equal(m.elements[0].alignment, 'center'); assert.equal(m.elements[0].runs[0].bold, true); assert.equal(m.elements[0].runs[0].family, 'Times New Roman');
  assert.equal(metin(m.elements[1]), 'İŞLEM'); assert.equal(m.elements[2].border, 'borderNone'); assert.equal(metin(m.elements[2].rows[0].cells[1].paragraphs[0]), 'Hâkim'); assert.equal(metin(m.elements[3]), 'son');
  await assert.rejects(D.rtfOku(Buffer.from('düz metin')), /geçerli bir RTF/);
});

test('HTML okuyucu: betik ve dış adres geçmez; liste, tablo, hizalama okunur', async () => {
  const m = await D.htmlOku('<p onclick="alert(1)" style="text-align:center">Güvenli <b>kalın</b></p><script>evil()</script><img src="https://ornek.test/iz.png"><ol start="3"><li>üç</li><li>dört</li></ol><table border="1"><tr><td style="border:1px solid #000">Ali</td></tr></table><table><tr><td>imza</td></tr></table>');
  const t = JSON.stringify(m.elements); assert.ok(!/evil|alert|ornek\.test/.test(t));
  assert.equal(m.elements[0].alignment, 'center'); assert.equal(m.elements[0].runs[1].bold, true); assert.equal(m.elements.filter(e => e.type === 'table').map(e => e.border).join(), 'borderCell,borderNone');
});

test('bozuk ve kötü niyetli paketler anlaşılır iletiyle reddedilir', async () => {
  await assert.rejects(D.docxOku(Buffer.from('bozuk')), /geçerli bir Word/); await assert.rejects(D.odtOku(Buffer.from('bozuk')), /geçerli bir OpenDocument/);
  const z = new JSZip(), n = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'; z.file('word/document.xml', `<w:document ${n}><w:body><w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="900000000"/></w:tcPr><w:p/></w:tc></w:tr></w:tbl><w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="__proto__"/></w:numPr></w:pPr></w:p></w:body></w:document>`);
  const m = await D.docxOku(await z.generateAsync({ type: 'nodebuffer' })); assert.ok(m.elements[0].columnCount <= 63); assert.equal({}.aid, undefined);
});

test('masaüstü UDF Dönüştürücü’nün HTML dosyası kayıpsız okunur', async () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, 'yardimci/masaustu.html'), 'utf8');
  esit(zenginModel(w), await D.htmlOku(html));
});

test('A4 dışındaki kâğıt boyu ve yönü Word, ODT ve RTF gidiş dönüşünde korunur; A4 olduğu gibi kalır', async () => {
  const { yeniModel, yeniParagraf, yeniParca } = U, yap = pp => yeniModel([yeniParagraf({ runs: [yeniParca({ text: 'kâğıt' })] })], pp);
  for (const b of ['docx', 'odt', 'rtf']) for (const yon of [1, 2]) {
    const cevir = async m => (await D[b + 'Oku'](await bayt(await D[b + 'Yaz'](m)))).pageProperties;
    const a5 = await cevir(yap({ paperOrientation: yon, kagit: { w: 419.5, h: 595.3 } }));
    assert.equal(a5.paperOrientation, yon, b);
    assert.ok(Math.abs(a5.kagit.w - 419.5) < 0.5 && Math.abs(a5.kagit.h - 595.3) < 0.5, b + JSON.stringify(a5.kagit));
    assert.equal((await cevir(yap({ paperOrientation: yon }))).kagit, undefined, b);
  }
});

test('çok bölümlü Word belgesinde en uzun bölümün sayfa düzeni ve üst bilgisi alınır', async () => {
  const { yeniModel, yeniParagraf, yeniParca, bilgiBolumu } = U, p = t => yeniParagraf({ runs: [yeniParca({ text: t })] });
  const zip = await JSZip.loadAsync(await bayt(await D.docxYaz(yeniModel(['a', 'b', 'c', 'd'].map(p), {}, bilgiBolumu('header', [p('ÜST')], 1)))));
  let x = await zip.file('word/document.xml').async('string');
  const son = /<w:sectPr>.*<\/w:sectPr>(?=<\/w:body>)/s.exec(x)[0];
  const ek = '<w:p><w:r><w:t>Tablo eki</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="300" w:footer="300" w:gutter="0"/></w:sectPr>';
  x = x.replace(son, `<w:p><w:pPr>${son}</w:pPr></w:p>${ek}`);
  zip.file('word/document.xml', x);
  const m = await D.docxOku(await zip.generateAsync({ type: 'nodebuffer' }));
  assert.equal(m.pageProperties.paperOrientation, 1);
  assert.ok(JSON.stringify(m.headerElement || m.headerInfo).includes('ÜST'));
  assert.ok(JSON.stringify(m.elements).includes('Tablo eki'));
});

test('kendine atıf yapan Word dipnotu döngüye girmez', { timeout: 20000 }, async () => {
  const n = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', ref = id => `<w:r><w:footnoteReference w:id="${id}"/></w:r>`, z = new JSZip();
  z.file('word/document.xml', `<w:document ${n}><w:body><w:p><w:r><w:t>Metin</w:t></w:r>${ref(1)}</w:p></w:body></w:document>`);
  z.file('word/footnotes.xml', `<w:footnotes ${n}><w:footnote w:id="1"><w:p><w:r><w:t>Bir</w:t></w:r>${ref(1)}${ref(2)}</w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:t>İki</w:t></w:r>${ref(1)}</w:p></w:footnote></w:footnotes>`);
  const m = await D.docxOku(await z.generateAsync({ type: 'nodebuffer' }));
  assert.deepEqual(Array.from(m.elements, p => Array.from(p.runs, r => r.text).join('')).slice(2), ['1 Bir12', '2 İki1']);
});

const odt = tablo => { const z = new JSZip(), ns = ['office', 'table', 'text', 'style'].map(a => `xmlns:${a}="urn:oasis:names:tc:opendocument:xmlns:${a}:1.0"`).join(' ');
  z.file('mimetype', 'application/vnd.oasis.opendocument.text'); z.file('styles.xml', `<office:document-styles ${ns}/>`);
  z.file('content.xml', `<office:document-content ${ns}><office:body><office:text>${tablo}</office:text></office:body></office:document-content>`); return z.generateAsync({ type: 'nodebuffer' }); };
const T = (ic, sutun = 200, satir = 200) => `<table:table><table:table-column table:number-columns-repeated="${sutun}"/><table:table-row table:number-rows-repeated="${satir}"><table:table-cell table:number-columns-repeated="${sutun}">${ic}</table:table-cell></table:table-row></table:table>`;

test('ODT tekrar sayıları sekmeyi kilitleyemez', { timeout: 40000 }, async () => {
  await assert.rejects(D.odtOku(await odt(T(T(T('<text:p>x</text:p>'))))), /güvenle açılamayacak/);
  const m = await D.odtOku(await odt(T('<text:p>x</text:p>', 3, 4))); assert.equal(m.elements[0].rows.length, 4); assert.equal(m.elements[0].rows[3].cells.length, 3);
  const bos = '<table:table><table:table-column table:number-columns-repeated="200"/><table:table-row table:number-rows-repeated="200"/></table:table>';
  await assert.rejects(D.odtOku(await odt(T(bos))), /güvenle açılamayacak/);
  const kalabalik = '<table:table><table:table-column/><table:table-row table:number-rows-repeated="200">' + '<table:table-cell/>'.repeat(20000) + '</table:table-row></table:table>', t0 = Date.now();
  await D.odtOku(await odt(kalabalik)); assert.ok(Date.now() - t0 < 15000);
  const g = await D.odtOku(await odt('<table:table><table:table-column table:number-columns-repeated="999999999"/><table:table-row><table:table-cell><text:p>a</text:p></table:table-cell></table:table-row></table:table>'));
  assert.equal(g.elements[0].columnCount, 200);
});

test('binlerce dipnot ve uzun stil zinciri okumayı yavaşlatmaz', { timeout: 20000 }, async () => {
  const n = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', N = 3000, z = new JSZip(), no = [...Array(N).keys()];
  z.file('word/document.xml', `<w:document ${n}><w:body>${no.map(i => `<w:p><w:pPr><w:pStyle w:val="s0"/></w:pPr><w:r><w:footnoteReference w:id="${N - 1 - i}"/></w:r></w:p>`).join('')}</w:body></w:document>`);
  z.file('word/footnotes.xml', `<w:footnotes ${n}>${no.map(i => `<w:footnote w:id="${i}"><w:p><w:r><w:t>N${i}</w:t></w:r></w:p></w:footnote>`).join('')}</w:footnotes>`);
  z.file('word/styles.xml', `<w:styles ${n}>${no.map(i => `<w:style w:type="paragraph" w:styleId="s${i}"><w:basedOn w:val="s${i + 1}"/></w:style>`).join('')}</w:styles>`);
  const m = await D.docxOku(await z.generateAsync({ type: 'nodebuffer' })), p = m.elements[m.elements.length - 1];
  assert.equal(Array.from(p.runs, r => r.text).join(''), N + ' N0');
});

test('ODT okuma süre sınırını aşınca durur', async () => {
  const veri = await odt('<text:p>a</text:p><text:p>b</text:p>'), asil = w.Date.now; let t = 0;
  try { w.Date.now = () => (t += 20000); await assert.rejects(D.odtOku(veri), /güvenle açılamayacak/); } finally { w.Date.now = asil; }
  assert.equal((await D.odtOku(veri)).elements.length, 2);
});
