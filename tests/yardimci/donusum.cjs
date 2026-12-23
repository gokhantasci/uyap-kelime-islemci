// Dönüşüm denetimlerinin ortak zemini: bütün özellikleri taşıyan yapay belge ve model karşılaştırması
const fs = require('node:fs'), path = require('node:path'), { JSDOM } = require('jsdom'), JSZip = require('../../assets/vendor/jszip.min.js');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAABQAAAAKCAYAAAC0VX7mAAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC';
function ortam(govde = '<div id="editor"></div>', moduller = ['uki-core', 'uki-donusum']) {
  const w = new JSDOM(govde, { url: 'http://localhost', runScripts: 'outside-only' }).window;
  Object.assign(w, { JSZip, Uint8Array, ArrayBuffer, Blob, TextDecoder, TextEncoder, DecompressionStream, Response });
  for (const m of moduller) { const f = path.resolve(__dirname, '../../assets/js', m + '.js'); if (fs.existsSync(f)) w.eval(fs.readFileSync(f, 'utf8')); }
  return w;
}
function zenginModel(w) {
  const { yeniParca: r, yeniParagraf: p, yeniHucre: h, yeniTablo: t, yeniModel, bilgiBolumu, sayfaNumarasiKoy } = w.UkiDonusum._;
  const m = (x, o) => p({ runs: [r({ text: x })], ...o }), satir = (cells, o) => ({ type: 'row', rowType: 'dataRow', height: 0, border: '', borderWidth: 0, columnSpans: [], cells, ...o }), hc = (x, o) => h({ blocks: [m(x)], ...o });
  const L = (x, o) => m(x, { leftIndent: 25, listId: '1', ...o });
  const imza = t({ border: 'borderNone', columnCount: 2, columnSpans: [100, 100], rows: [satir([h({ blocks: [m('Katip 111111', { alignment: 'center' }), m('e-imzalıdır', { alignment: 'center' })] }), h({ blocks: [m('Hâkim 222222', { alignment: 'center' }), m('e-imzalıdır', { alignment: 'center' })] })])] });
  const E = [
    m('T.C.\u00a0YAPAY MAHKEME', { alignment: 'center', runs: [r({ text: 'T.C. YAPAY MAHKEME', bold: true, size: 14 })] }),
    p({ alignment: 'justify', firstLineIndent: 35.4, lineSpacing: 0.5, spaceAbove: 6, spaceBelow: 12, runs: [r({ text: 'Şıkça ğüzel ' }), r({ text: 'kalın', bold: true }), r({ text: ' eğik', italic: true }), r({ text: ' altı çizili', underline: true }), r({ text: ' üstü çizili', strikethrough: true }), r({ text: ' x' }), r({ text: '2', superscript: true }), r({ text: ' H' }), r({ text: '2', subscript: true }), r({ text: ' renkli', foreground: '#c00000' }), r({ text: ' zeminli', background: '#ffff00' }), r({ text: ' <&"> 𝔘 “€”', family: 'Arial', size: 10 })] }),
    m('Asılı girintili paragraf', { leftIndent: 20, hanging: 30, rightIndent: 15 }),
    m('Sağa yaslı', { alignment: 'right' }),
    p({ hasTabSet: true, tabSet: '146.0:0:0,300.0:1:0,400.0:2:0', runs: [r({ text: 'DAVACI\t: Ad\tsağ\torta' })] }),
    p({ runs: [r({ text: 'Öntanımlı\tsekme\t\tiki' })] }),
    p({ hasTabSet: true, tabSet: '', runs: [r({ text: '\t\t\tboş sekme dizisi' })] }),
    L('birinci', { numbered: true, numberType: 'NUMBER_TYPE_NUMBER_DOT' }), L('ikinci', { numbered: true, numberType: 'NUMBER_TYPE_NUMBER_DOT' }),
    L('harfli', { numbered: true, numberType: 'NUMBER_TYPE_CHAR_SMALL_PARANTHESE', listId: '2', leftIndent: 50, listLevel: 2 }), L('üçüncü', { numbered: true, numberType: 'NUMBER_TYPE_NUMBER_DOT' }),
    L('romen', { numbered: true, numberType: 'NUMBER_TYPE_ROMAN_BIG_D_PARANTHESE', listId: '3', listColor: '#ff0000' }),
    L('madde', { bulleted: true, bulletType: 'BULLET_TYPE_ELLIPSE', listId: '' }), L('ok imi', { bulleted: true, bulletType: 'BULLET_TYPE_ARROW', listId: '' }),
    p({ alignment: 'center', runs: [r({ type: 'image', text: '\u00b8', imageData: PNG, imgWidth: '120.0', imgHeight: '60.0' })] }),
    p({ runs: [r({ text: '', size: 9 })] }),
    t({ columnCount: 3, columnSpans: [60, 120, 180], rows: [satir([hc('A'), hc('B'), hc('C')], { rowType: 'headerRow' }), satir([hc('iki sütun', { colSpan: 2 }), hc('c')], { height: 40 }), satir([hc('iki satır', { rowSpan: 2 }), hc('x'), hc('y')]), satir([hc('z'), hc('t')])] }),
    m('Tablolar arası'),
    t({ border: 'borderTable', borderColor: '#0000ff', borderWidth: 1.5, columnCount: 2, columnSpans: [50, 50], rows: [satir([hc('1'), hc('2')]), satir([hc('3'), hc('4')])] }),
    m('ara'), t({ border: 'borderRow', borderStyle: 'borderStyle-dashed', columnCount: 2, columnSpans: [50, 50], rows: [satir([hc('1'), hc('2')]), satir([hc('3'), hc('4')])] }),
    m('iç içe'), t({ columnCount: 2, columnSpans: [50, 50], rows: [satir([hc('dış'), h({ blocks: [t({ columnCount: 2, columnSpans: [30, 70], rows: [satir([hc('iç1'), hc('iç2')])] })] })])] }),
    { type: 'page-break' }, m('İkinci sayfa'), imza, m('Son')
  ];
  const ust = bilgiBolumu('header', [p({ hasTabSet: true, tabSet: '440.0:1:0', runs: [r({ text: 'Mahkeme', bold: true, size: 10 }), r({ text: '\tDosya No: 1', size: 10 })] })], 2);
  const alt = sayfaNumarasiKoy(bilgiBolumu('footer', [m('Adres satırı', { alignment: 'center', runs: [r({ text: 'Adres satırı', size: 8, foreground: '#800000' })] })]), { yer: 'right', toplam: true, ayrac: '/', once: 'Sayfa ', bicim: { size: 9, family: 'Arial', bold: true } });
  return yeniModel(E, { leftMargin: 70.9, rightMargin: 56.7, topMargin: 85, bottomMargin: 42.5, headerFOffset: 30, footerFOffset: 20 }, ust, alt, 'aB1cD2 - eF3gH4');
}
const y = (v, b = 1) => Math.round((Number(v) || 0) * b) / b;
/** Belgenin görünüşünü belirleyen her özellik ayrı satır; iki belge satır satır karşılaştırılır. */
function izler(w, model) {
  const U = w.UkiDonusum._, z = [], liste = U.listeler(model.elements).paragraf;
  const par = (p, yol) => {
    const d = U.duzParcalar(p), im = liste.get(p), k = (a, v) => z.push(`${yol} ${a}=${v}`);
    k('metin', d.map(x => x.tur === 'metin' ? x.metin : x.tur === 'sekme' ? '\t' : x.tur === 'resim' ? '[R]' : '[B]').join(''));
    k('hiza', p.alignment); k('girinti', [p.leftIndent, p.rightIndent, p.firstLineIndent, p.hanging].map(v => y(v)).join('|')); k('aralık', [y(p.spaceAbove), y(p.spaceBelow), y(p.lineSpacing, 20)].join('|'));
    if (d.some(x => x.tur === 'sekme')) k('sekme', p.hasTabSet ? 'T:' + (p.tabSet || '').split(',').map(s => { const [a, b] = s.split(':'); return a && y(a) + ':' + (b || 0); }).join(',') : '-');
    k('liste', im ? im.im + (p.listColor || '') : '-');
    const harf = []; d.forEach(x => { if (x.tur === 'metin') for (const c of x.metin) harf.push([x.bold ? 'B' : '', x.italic ? 'I' : '', x.underline ? 'U' : '', x.strikethrough ? 'S' : '', x.superscript ? '^' : '', x.subscript ? '_' : '', x.size, x.family, x.foreground && x.foreground !== '#000000' ? x.foreground : '', x.background && x.background !== '#ffffff' ? x.background : ''].join('/')); });
    [['kalın', 0], ['eğik', 1], ['altçizgi', 2], ['üstçizgi', 3], ['üs', 4], ['alt', 5], ['boy', 6], ['yazı', 7], ['renk', 8], ['zemin', 9]].forEach(([a, i]) => { let s = '', o = null, n = 0; harf.concat(['\u0001']).forEach(h => { const v = h.split('/')[i] ?? '\u0001'; if (v !== o) { if (o !== null && n) s += o + '×' + n + ' '; o = v; n = 0; } n++; }); if (s) k(a, s); });
    d.filter(x => x.tur === 'resim').forEach(x => k('resim', y(x.w) + 'x' + y(x.h)));
  };
  const tab = (t, yol) => {
    const g = U.izgara(t); z.push(`${yol} kenarlık=${t.border === 'borderOuter' ? 'borderTable' : t.border}|${t.borderColor || ''}|${t.borderStyle || ''}|${y(t.borderWidth, 4)}`);
    z.push(`${yol} sütunlar=${g.sutunlar.map(v => y(v * 100)).join('|')}`);
    t.rows.forEach((r, i) => { z.push(`${yol}.${i} boy=${y(U.satirBoyu(t, i))}`, `${yol}.${i} başlık=${r.rowType === 'headerRow'}`, `${yol}.${i} birleşim=${g.satirlar[i].hucreler.filter(h => !h.devam && !h.bos).map(h => h.son - h.bas + 'x' + (h.rowSpan || 1)).join('|')}`); r.cells.forEach((c, j) => blok(U.hucreBloklari(c), `${yol}.${i}.${j}`)); });
  };
  const blok = (l, yol) => l.forEach((e, i) => e.type === 'paragraph' ? par(e, `${yol}/${i}`) : e.type === 'table' ? tab(e, `${yol}/${i}`) : z.push(`${yol}/${i} kesme`));
  blok(model.elements, 'g');
  const P = model.pageProperties; z.push('sayfa=' + ['leftMargin', 'rightMargin', 'topMargin', 'bottomMargin', 'paperOrientation'].map(k => y(P[k])).join('|'), 'web=' + (model.webId || ''));
  for (const [a, b] of [['üst', model.headerElement], ['alt', model.footerElement]]) { if (!b) continue; if (a === 'üst') z.push('üst ilk=' + b.startPage); const n = U.sayfaNumarasi(model); if (a === 'alt') z.push('numara=' + (n ? [n.yer, n.toplam, n.ayrac, n.once, n.sonra, n.bicim.size, n.bicim.family, n.bicim.bold].join('|') : '-')); blok(b.paragraphs.filter((p, i, l) => l.length > 1 || U.duzParcalar(p).length), a); }
  return z;
}
/** Dönüş: { oran, kayip: [özellik → adet], ornek } */
function karsilastir(w, a, b) {
  const x = izler(w, a), s = new Map(); izler(w, b).forEach(k => s.set(k, (s.get(k) || 0) + 1));
  const eksik = x.filter(k => { const n = s.get(k) || 0; if (n) { s.set(k, n - 1); return false; } return true; }), tur = {};
  eksik.forEach(k => { const t = (/ ([^ =]+)=/.exec(k) || /([^ =]+)/.exec(k))[1]; tur[t] = (tur[t] || 0) + 1; });
  return { toplam: x.length, eksik, tur, fazla: [...s].filter(([, n]) => n > 0).map(([k]) => k), oran: 1 - eksik.length / x.length };
}
module.exports = { ortam, zenginModel, izler, karsilastir, JSZip, PNG };
