/**
 * UkiDonusum — belge dönüştürmenin ortak zemini ve Word (.docx) okuyucu/yazıcısı. Tarayıcı içinde çalışır.
 * Bütün biçimler parseUdf'nin döndürdüğü belge modelinden yazılır ve o modele okunur; böylece bir özellik
 * bir biçimde destekleniyorsa hepsinde aynı anlama gelir.
 */
(function (window, document) {
    'use strict';
    const C = window.UkiCore;
    const kacis = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const tw = pt => Math.round((Number(pt) || 0) * 20);
    const yuv = (v, b = 100) => Math.round((Number(v) || 0) * b) / b;
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const VARSAYILAN_YAZI = 'Times New Roman';

    // ------------------------------------------------------------------ model kurucuları
    const yeniParca = o => Object.assign({
        type: 'content', fieldName: '', fieldType: '', isList: '', resolver: '', imageData: '', imgWidth: '', imgHeight: '', barcodeData: '', text: '',
        bold: false, italic: false, underline: false, strikethrough: false, subscript: false, superscript: false,
        size: 12, family: VARSAYILAN_YAZI, foreground: null, background: null
    }, o);
    const yeniParagraf = o => Object.assign({
        type: 'paragraph', alignment: 'left', leftIndent: 0, rightIndent: 0, firstLineIndent: 0, spaceAbove: 0, spaceBelow: 0, lineSpacing: 0, hanging: 0,
        tabSet: '', hasTabSet: false, bulleted: false, bulletType: '', numbered: false, numberType: '', secListTypes: ['', '', '', '', '', ''],
        listColor: '', listId: '', listLevel: 1, repeatingLabel: '', groupName: '', runs: []
    }, o);
    const yeniHucre = o => {
        const h = Object.assign({ type: 'cell', colSpan: 1, rowSpan: 1, border: '', borderWidth: 0, borderColor: '', borderStyle: '', borderSpec: '', blocks: [] }, o);
        if (!h.blocks.length) h.blocks.push(yeniParagraf());
        h.paragraphs = h.blocks.filter(b => b.type === 'paragraph');
        return h;
    };
    const yeniTablo = o => Object.assign({ type: 'table', tableName: 'Tablo', columnCount: 1, columnSpans: [100], rowSpans: [], border: 'borderCell', borderColor: '', borderSpec: '', borderStyle: '', borderWidth: 0, rows: [] }, o);

    function yeniModel(elements, sayfa = {}, ust = null, alt = null, webId = '') {
        const s = Object.assign({ leftMargin: 56.69, rightMargin: 70.86, topMargin: 70.86, bottomMargin: 70.86, headerFOffset: 15, footerFOffset: 60, paperOrientation: 1 }, sayfa);
        const pageProperties = Object.assign({ mediaSizeName: '1', bgImage: null }, s);
        for (const k of ['leftMargin', 'rightMargin', 'topMargin', 'bottomMargin', 'headerFOffset', 'footerFOffset']) {
            pageProperties[k] = yuv(Math.max(0, s[k]));
            pageProperties[k + 'Cm'] = C.ptToCm(pageProperties[k]);
        }
        if (!elements.length) elements.push(yeniParagraf());
        return {
            rawContent: '', formatVersion: '', pageProperties, elements, headerElement: ust, footerElement: alt,
            headerInfo: ust ? C.extractHeaderInfo(ust) : null, hasTemplateData: false, isSigned: false, signatures: [], docProperties: {},
            webId, rawWebId: webId, originalStylesXml: '', styles: Object.create(null), originalXmlText: '', sgnRawBytes: null, editorSettings: {}, zipInstance: null
        };
    }

    const bilgiBolumu = (type, paragraphs, startPage = 1) => ({ type, startPage, stopPage: 0, hasPageNumber: false, pageNumberSep: '', pageNumberForeStr: '', pageNumberAfterStr: '', pageNumberStartNum: 1, attrs: {}, paragraphs });

    /** Sayfa numarası alanını UYAP'ın alt bilgi niteliklerine çevirir. Bit bayrakları: 16 sol, 32 orta, 64 sağ, 2048 toplamı da yaz, 4096 ilk sayfada gösterme. */
    function sayfaNumarasiKoy(alt, n) {
        const r = n.bicim || {}, sayi = 8 | ({ left: 16, center: 32, right: 64 }[n.yer] || 64) | (n.toplam ? 2048 : 0) | (n.ilkteYok ? 4096 : 0);
        Object.assign(alt, {
            hasPageNumber: true, pageNumberSep: n.ayrac || '', pageNumberForeStr: n.once || '', pageNumberAfterStr: n.sonra || '', pageNumberStartNum: n.basla || 1,
            pageNumberFontFace: r.family || 'Arial', pageNumberFontSize: r.size || 11, pageNumberFontBold: !!r.bold, pageNumberFontItalic: !!r.italic, pageNumberFontUnderline: !!r.underline, pageNumberColor: r.foreground || '#000000'
        });
        alt.attrs = Object.assign({}, alt.attrs, {
            'pageNumber-spec': 'BSP32_' + sayi, 'pageNumber-seperator': alt.pageNumberSep, 'pageNumber-foreStr': alt.pageNumberForeStr, 'pageNumber-afterStr': alt.pageNumberAfterStr,
            'pageNumber-pageStartNumStr': String(alt.pageNumberStartNum), 'pageNumber-fontFace': alt.pageNumberFontFace, 'pageNumber-fontSize': String(Math.round(alt.pageNumberFontSize)),
            'pageNumber-fontBold': String(alt.pageNumberFontBold), 'pageNumber-fontItalic': String(alt.pageNumberFontItalic), 'pageNumber-fontUnderline': String(alt.pageNumberFontUnderline),
            'pageNumber-color': C.hexToArgb(alt.pageNumberColor)
        });
        return alt;
    }

    /** Alt bilgideki sayfa numarasının çizime esas özellikleri; numara yoksa null. */
    function sayfaNumarasi(model, sayfaSayisi) {
        const f = model.footerElement;
        if (!f || !f.hasPageNumber) return null;
        if (sayfaSayisi === 1 && !f.pageNumberForeStr && !f.pageNumberAfterStr) return null; // UYAP tek sayfalık belgede numara yazmaz
        const kod = parseInt(String((f.attrs || {})['pageNumber-spec'] || '').replace(/^BSP32_/, ''), 10) || 0;
        const toplam = kod ? !!(kod & 2048) : !!f.pageNumberSep;
        return {
            yer: kod & 32 ? 'center' : kod & 16 && !(kod & 64) ? 'left' : 'right', toplam, ilkteYok: !!(kod & 4096), ayrac: f.pageNumberSep || (toplam ? ' ' : ''),
            once: f.pageNumberForeStr || '', sonra: f.pageNumberAfterStr || '', basla: f.pageNumberStartNum || 1,
            bicim: { size: f.pageNumberFontSize || 11, family: f.pageNumberFontFace || 'Arial', bold: f.pageNumberFontBold, italic: f.pageNumberFontItalic, underline: f.pageNumberFontUnderline, foreground: f.pageNumberColor || '#000000' }
        };
    }
    const webYazisi = id => `UYAP Bilişim Sistemindeki bu dokümana http://vatandas.uyap.gov.tr adresinden ${id} ile erişebilirsiniz.`;
    const WEB_DESENI = /UYAP Bilişim Sistemi\S* .*?adresinden\s+(.+?)\s+ile erişebilirsiniz/;

    // ------------------------------------------------------------------ paragraf içeriği
    const bicimi = r => ({ bold: !!r.bold, italic: !!r.italic, underline: !!r.underline, strikethrough: !!r.strikethrough, subscript: !!r.subscript, superscript: !!r.superscript, size: Number(r.size) || 12, family: r.family || VARSAYILAN_YAZI, foreground: r.foreground || null, background: r.background || null });
    const ayniBicim = (a, b) => ['bold', 'italic', 'underline', 'strikethrough', 'subscript', 'superscript', 'size', 'family', 'foreground', 'background'].every(k => (a[k] || '') === (b[k] || ''));

    /** Parçaları metin/sekme/resim olarak düzleştirir; aynı biçimli komşular birleşir. */
    function duzParcalar(p) {
        const cikti = [];
        for (const r of p.runs || []) {
            if (r.imageData) { cikti.push(Object.assign({ tur: 'resim', veri: r.imageData, w: parseFloat(r.imgWidth) || 0, h: parseFloat(r.imgHeight) || 0 }, bicimi(r))); continue; }
            if (r.barcodeData || r.type === 'barcode') { if (r.barcodeData) cikti.push(Object.assign({ tur: 'barkod', veri: r.barcodeData }, bicimi(r))); continue; }
            String(r.text || '').replace(/[\r\n\u200b]+/g, '').split('\t').forEach((metin, i) => {
                if (i) cikti.push(Object.assign({ tur: 'sekme' }, bicimi(r)));
                if (!metin) return;
                const son = cikti[cikti.length - 1];
                if (son && son.tur === 'metin' && ayniBicim(son, r)) son.metin += metin;
                else cikti.push(Object.assign({ tur: 'metin', metin }, bicimi(r)));
            });
        }
        return cikti;
    }
    const bosBicim = p => bicimi((p.runs || [])[0] || {});

    /** Sekme durakları (pt). TabSet="" iken UYAP her sekmede 5 punto ilerler; son duraktan sonrası da böyledir. */
    function sekmeler(p, genislik) {
        const temel = C.parseTabStops(p.tabSet || '').map(s => ({ yer: s.rawPos !== undefined ? s.rawPos : s.pos, hiza: s.align === 1 ? 'right' : s.align === 2 ? 'center' : 'left' })).filter(s => s.yer > 0).sort((a, b) => a.yer - b.yer);
        if (!p.hasTabSet) return temel;
        const parcalar = duzParcalar(p), sayi = parcalar.filter(x => x.tur === 'sekme').length;
        if (sayi <= temel.length) return temel;
        const bas = temel.length ? temel[temel.length - 1].yer : 0, bastaki = parcalar.findIndex(x => x.tur !== 'sekme');
        const adet = bastaki < 0 || bastaki === sayi ? sayi - temel.length : Math.max(sayi - temel.length, Math.min(60 - temel.length, Math.ceil((genislik - bas) / 5)));
        for (let i = 1; i <= adet; i++) temel.push({ yer: bas + i * 5, hiza: 'left', ek: true });
        return temel;
    }
    /** sekmeler()'in eklediği 5 puntoluk dizi okurken ayıklanır. */
    function tabSetYaz(duraklar) {
        const d = duraklar.filter(s => s.yer > 0.5).sort((a, b) => a.yer - b.yer);
        let n = d.length;
        while (n > 0 && d[n - 1].hiza === 'left' && Math.abs(d[n - 1].yer - (n > 1 ? d[n - 2].yer : 0) - 5) < 0.11) n--;
        return { hasTabSet: d.length > 0, tabSet: d.slice(0, n).map(s => `${yuv(s.yer).toFixed(1)}:${s.hiza === 'right' ? 1 : s.hiza === 'center' ? 2 : 0}:0`).join(',') };
    }

    // ------------------------------------------------------------------ listeler
    const gez = (ogeler, f) => ogeler.forEach(e => {
        if (e.type === 'paragraph') f(e);
        else if (e.type === 'table') e.rows.forEach(r => r.cells.forEach(c => gez(c.blocks && c.blocks.length ? c.blocks : c.paragraphs || [], f)));
    });
    const SAYI_TURLERI = {
        decimal: { '.': 'NUMBER_TYPE_NUMBER_DOT', ')': 'NUMBER_TYPE_NUMBER_PARANTHESE', '()': 'NUMBER_TYPE_NUMBER_D_PARANTHESE', '-': 'NUMBER_TYPE_NUMBER_TRE' },
        lowerLetter: { '.': 'NUMBER_TYPE_CHAR_SMALL_DOT', ')': 'NUMBER_TYPE_CHAR_SMALL_PARANTHESE', '()': 'NUMBER_TYPE_CHAR_SMALL_D_PARANTHESE', '-': 'NUMBER_TYPE_CHAR_SMALL_TRE' },
        upperLetter: { '.': 'NUMBER_TYPE_CHAR_BIG_DOT', ')': 'NUMBER_TYPE_CHAR_BIG_PARANTHESE', '()': 'NUMBER_TYPE_CHAR_BIG_D_PARANTHESE', '-': 'NUMBER_TYPE_CHAR_BIG_TRE' },
        upperRoman: { '.': 'NUMBER_TYPE_ROMAN_BIG_DOT', ')': 'NUMBER_TYPE_ROMAN_BIG_PARANTHESE', '()': 'NUMBER_TYPE_ROMAN_BIG_D_PARANTHESE', '-': 'NUMBER_TYPE_ROMAN_BIG_TRE' },
        lowerRoman: { '.': 'NUMBER_TYPE_ROMAN_SMALL_DOT', ')': 'NUMBER_TYPE_ROMAN_SMALL_PARANTHESE', '()': 'NUMBER_TYPE_ROMAN_SMALL_D_PARANTHESE', '-': 'NUMBER_TYPE_ROMAN_SMALL_TRE' }
    };
    /** Numara türünün Word/ODF karşılığı: sayı biçimi ve önü ile arkası. */
    function sayiBicimi(tur) {
        const m = C.formatNumberMarker(tur, 1).match(/^(\(?)(.+?)([.)\-]?)$/);
        return { fmt: { 1: 'decimal', a: 'lowerLetter', A: 'upperLetter', I: 'upperRoman', i: 'lowerRoman' }[m[2]] || 'decimal', on: m[1], art: m[3] };
    }
    const sayiTuru = (fmt, on, art) => (SAYI_TURLERI[fmt] || {})[on === '(' && art === ')' ? '()' : on ? '?' : art.trim()] || '';
    const IMLER = { '•': 'ELLIPSE', '●': 'ELLIPSE', '·': 'ELLIPSE', '\uf0b7': 'ELLIPSE', '\uf06c': 'ELLIPSE', '○': 'ELLIPSE', 'o': 'ELLIPSE', '◦': 'ELLIPSE', '■': 'RECTANGLE', '▪': 'RECTANGLE', '\uf0a7': 'RECTANGLE', '\uf06e': 'RECTANGLE', '□': 'RECTANGLE_D', '\uf0a8': 'RECTANGLE_D', '\uf071': 'RECTANGLE_D', '➢': 'ARROW', '\uf0d8': 'ARROW', '►': 'TRIANGLE', '▸': 'TRIANGLE', '▶': 'TRIANGLE', '◆': 'DIAMOND', '\uf075': 'DIAMOND', '❖': 'DIAMOND_2', '\uf076': 'DIAMOND_2', '-': 'HYPHEN', '–': 'HYPHEN', '—': 'HYPHEN' };
    const imTuru = g => { const t = IMLER[String(g || '').trim()]; return t ? 'BULLET_TYPE_' + t : ''; };

    /** Her liste paragrafına (p) grubunu, sıra numarasını ve imini hesaplar; dönüş: Map ve gruplar. */
    function listeler(ogeler) {
        const say = {}, son = {}, gruplar = [], paragraf = new Map();
        gez(ogeler, p => {
            if (!p.bulleted && !p.numbered) return;
            const renk = p.listColor || '';
            let anahtar, sayi = 1, im;
            if (p.bulleted) { im = C.formatBulletGlyph(p.bulletType); anahtar = 'm|' + im + '|' + renk; }
            else {
                const id = p.listId || ('lvl_' + (p.listLevel || 1));
                sayi = say[id] = (say[id] || 0) + 1;
                im = C.formatNumberMarker(p.numberType, sayi);
                anahtar = 'n|' + id + '|' + p.numberType + '|' + renk;
            }
            let g = son[anahtar];
            if (!g || (!p.bulleted && g.sonraki !== sayi)) gruplar.push(g = son[anahtar] = { no: gruplar.length + 1, madde: !!p.bulleted, im, renk, basla: sayi, tur: p.numberType, bicim: p.bulleted ? null : sayiBicimi(p.numberType) });
            g.sonraki = sayi + 1;
            paragraf.set(p, { grup: g, sayi, im, kalin: !!(((p.runs || []).find(r => r.text && String(r.text).trim()) || {}).bold) });
        });
        return { gruplar, paragraf };
    }

    // ------------------------------------------------------------------ tablolar
    /**
     * Tabloyu ortak bir sütun ızgarasına oturtur: satırların kendi sütun oranları ve birleşik hücreler dahil.
     * Dönüş: { sutunlar: [oran], satirlar: [{ hucreler: [{ hucre, bas, son, devam, bos }] }] }
     */
    function izgara(t) {
        const n = Math.max(1, t.columnCount || 0, ...t.rows.map(r => r.cells.reduce((a, c) => a + (c.colSpan || 1), 0)));
        let temel = (t.columnSpans || []).slice(0, n);
        if (temel.length !== n || temel.some(v => !(v > 0))) temel = new Array(n).fill(100);
        const sinirlar = a => { const top = a.reduce((x, y) => x + y, 0); let k = 0; return [0, ...a.map(v => (k += v) / top)]; };
        const acik = {}, satirlar = t.rows.map((r, ri) => {
            const s = sinirlar(r.columnSpans && r.columnSpans.length >= r.cells.length && r.columnSpans.length ? r.columnSpans : temel), x = i => s[Math.min(i, s.length - 1)], hucreler = [];
            let c = 0, i = 0;
            while (c < n) {
                const d = acik[c];
                if (d && d.kalan > 0) { d.kalan--; hucreler.push({ hucre: d.hucre, b: d.b, s: d.s, devam: true, sonSatir: d.kalan === 0 }); c += d.k; continue; }
                const h = r.cells[i++];
                if (!h) { if (!Object.keys(acik).some(k => +k > c && acik[k].kalan > 0)) break; hucreler.push({ bos: true, b: x(c), s: x(c + 1) }); c++; continue; }
                const k = Math.max(1, h.colSpan || 1), rs = Math.min(Math.max(1, h.rowSpan || 1), t.rows.length - ri), kayit = { hucre: h, b: x(c), s: x(c + k), rowSpan: rs };
                hucreler.push(kayit);
                if (rs > 1) acik[c] = { kalan: rs - 1, hucre: h, b: kayit.b, s: kayit.s, k };
                c += k;
            }
            const sonu = hucreler.length ? hucreler[hucreler.length - 1].s : 0;
            if (sonu < 0.9995) hucreler.push({ bos: true, ek: true, b: sonu, s: 1 });
            return { satir: r, hucreler };
        });
        const nokta = [];
        satirlar.forEach(r => r.hucreler.forEach(h => { for (const v of [h.b, h.s]) if (!nokta.some(q => Math.abs(q - v) < 0.0005)) nokta.push(v); }));
        nokta.sort((a, b) => a - b);
        const yer = v => nokta.findIndex(q => Math.abs(q - v) < 0.0005);
        satirlar.forEach(r => r.hucreler.forEach(h => { h.bas = yer(h.b); h.son = Math.max(yer(h.s), yer(h.b) + 1); }));
        return { sutunlar: nokta.slice(1).map((v, i) => v - nokta[i]), satirlar };
    }

    /** Hücrenin çizilecek kenarları; çizilmeyecek kenar null. icte: dış çerçevesi üst hücreyle çakışan iç tablo. */
    function kenarlar(t, r, h, ri, satirSayisi, sutunSayisi, icte) {
        const c = h.hucre || {}, etkin = h.bos ? 'borderNone' : c.border || r.border || t.border || 'borderCell';
        if (etkin === 'borderNone') return { ust: null, alt: null, sol: null, sag: null };
        const kalin = c.borderWidth > 0 ? c.borderWidth : r.borderWidth > 0 ? r.borderWidth : t.borderWidth, st = c.borderStyle || t.borderStyle || '';
        const k = { kalin: kalin > 0 ? Math.max(0.5, Math.min(3, kalin)) : 0.5, tur: /dottedDashed|dashed/.test(st) ? 'dashed' : /dotted/.test(st) ? 'dotted' : 'solid', renk: c.borderColor || t.borderColor || '#000000' };
        const satirAlti = h.devam ? (h.sonSatir ? ri : -1) : ri + (h.rowSpan || 1) - 1;
        const dis = { ust: !h.devam && ri === 0, alt: satirAlti === satirSayisi - 1, sol: h.bas === 0, sag: h.son === sutunSayisi };
        const cerceve = etkin === 'borderTable' || etkin === 'borderOuter', satirli = etkin === 'borderRow', sonuc = {};
        for (const y of ['ust', 'alt', 'sol', 'sag']) {
            const yatay = y === 'ust' || y === 'alt';
            sonuc[y] = (icte && dis[y]) || (cerceve && !dis[y]) || (satirli && !yatay && !dis[y]) ? null : k;
        }
        return sonuc;
    }
    /** Yalnız çerçeveli tablolar içeren hücrede iç tablonun dış çizgisi hücrenin çizgisiyle birleşir. */
    const yalnizCerceveliTablo = b => b.length > 0 && b.every(x => x.type === 'table' && x.border !== 'borderNone');
    const hucreBloklari = c => (c.blocks && c.blocks.length ? c.blocks : c.paragraphs || []);
    const satirBoyu = (t, i) => t.rows[i].height > 0 ? t.rows[i].height : (t.rowSpans && t.rowSpans[i]) || 0;

    // ------------------------------------------------------------------ resimler
    const cozB64 = b64 => { const s = window.atob(String(b64).replace(/\s+/g, '')), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
    const yazB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return window.btoa(s); };
    /** Dosya imzasından tür ve piksel boyutu; tanınmayan veri (SVG, WMF, EMF) null. */
    function resimBilgisi(b) {
        const u16 = (o, k) => k ? b[o] | b[o + 1] << 8 : b[o] << 8 | b[o + 1];
        if (b[0] === 0x89 && b[1] === 0x50) return { uz: 'png', mime: 'image/png', w: u16(18), h: u16(22) };
        if (b[0] === 0x47 && b[1] === 0x49) return { uz: 'gif', mime: 'image/gif', w: u16(6, 1), h: u16(8, 1) };
        if (b[0] === 0x42 && b[1] === 0x4d) return { uz: 'bmp', mime: 'image/bmp', w: u16(18, 1), h: Math.abs((u16(22, 1) | u16(24, 1) << 16) | 0) };
        if (b[0] === 0xff && b[1] === 0xd8) {
            for (let i = 2; i + 9 < b.length;) {
                if (b[i] !== 0xff) { i++; continue; }
                const m = b[i + 1];
                if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { uz: 'jpg', mime: 'image/jpeg', w: u16(i + 7), h: u16(i + 5) };
                i += m === 0xff ? 1 : (m >= 0xd0 && m <= 0xd9) || m === 1 ? 2 : 2 + u16(i + 2);
            }
            return { uz: 'jpg', mime: 'image/jpeg', w: 0, h: 0 };
        }
        return null;
    }
    /** Resim parçasını (veya barkodu resme çevirerek) yazılmaya hazırlar. */
    async function resimHazirla(x, genislik) {
        let veri = x.veri, w = x.w, h = x.h, ad = '';
        if (x.tur === 'barkod') {
            const c = await barkodResmi(x.veri);
            if (!c) return null;
            ({ veri, w, h } = c); ad = 'UDF-BARKOD:' + x.veri;
        }
        let b; try { b = cozB64(veri); } catch (_) { return null; }
        const bilgi = resimBilgisi(b);
        if (!bilgi) return null;
        if (!w && !h) { w = bilgi.w || 100; h = bilgi.h || 100; }
        else if (!w) w = bilgi.h ? h * bilgi.w / bilgi.h : h;
        else if (!h) h = bilgi.w ? w * bilgi.h / bilgi.w : w;
        if (genislik > 20 && w > genislik) { h *= genislik / w; w = genislik; }
        return { b, w, h, ad, uz: bilgi.uz, mime: bilgi.mime };
    }
    async function barkodResmi(kod) {
        const svg = C.generateBarcodeSvg(kod), o = svg.match(/width="([\d.]+)pt" height="([\d.]+)pt"/);
        if (!o) return null;
        const w = +o[1], h = +o[2], k = 4, t = document.createElement('canvas');
        t.width = Math.ceil(w * k); t.height = Math.ceil(h * k);
        const c = t.getContext && t.getContext('2d');
        if (!c) return null;
        c.fillStyle = '#fff'; c.fillRect(0, 0, t.width, t.height); c.fillStyle = '#000';
        for (const m of svg.matchAll(/<rect x="([\d.]+)" y="0" width="([\d.]+)" height="([\d.]+)"/g)) c.fillRect(m[1] * k, 0, m[2] * k, m[3] * k);
        c.font = 9 * k + 'px Arial'; c.textAlign = 'center'; c.fillText(kod, w * k / 2, (h - 2) * k);
        return { veri: t.toDataURL('image/png').split(',')[1], w, h };
    }
    /** Modeldeki bütün resimleri bir kez hazırlar: Map(düz parça anahtarı → resim). */
    async function resimleriTopla(model, kullanilir) {
        const m = new Map(), isle = async p => { for (const x of duzParcalar(p)) if (x.tur === 'resim' || x.tur === 'barkod') { const a = x.tur + '|' + x.w + '|' + x.h + '|' + x.veri; if (!m.has(a)) m.set(a, await resimHazirla(x, kullanilir)); } };
        const l = [];
        gez(model.elements, p => l.push(p));
        for (const b of [model.headerElement, model.footerElement]) if (b) l.push(...b.paragraphs);
        for (const p of l) await isle(p);
        let i = 0; m.forEach(r => { if (r) r.no = ++i; });
        return x => m.get(x.tur + '|' + x.w + '|' + x.h + '|' + x.veri);
    }
    /** Alt bilgi, alt boşluğa sığmıyorsa gövdeyi yukarı itmesin. */
    const kirpAltUzaklik = pp => Math.min(pp.footerFOffset, Math.max(12, pp.bottomMargin - 14));
    /** A4 dışındaki kâğıdın boyu; A4'e 4 noktadan yakın olan tam A4 sayılır. UDF yalnız A4 taşır, bu değer Word, ODT ve RTF çıktısı içindir. */
    const kagitBoyu = (w, h) => { if (!(w >= 100 && h >= 100 && w <= 4000 && h <= 4000)) return null; const a = Math.min(w, h), b = Math.max(w, h); return Math.abs(a - 595.28) < 4 && Math.abs(b - 841.89) < 4 ? null : { w: yuv(a), h: yuv(b) }; };
    const KAGITLAR = { 2: { w: 419.53, h: 595.28 }, 3: { w: 612, h: 792 } };
    const sayfaOlculeri = pp => { const y = pp.paperOrientation === 2, k = pp.kagit || KAGITLAR[pp.mediaSizeName] || { w: 595.28, h: 841.89 }, w = y ? k.h : k.w, h = y ? k.w : k.h; return { w, h, yatay: y, ic: Math.max(72, w - pp.leftMargin - pp.rightMargin) }; };

    // ================================================================== DOCX yazıcı
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const TUR = 'application/vnd.openxmlformats-officedocument.wordprocessingml.', ILI = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    const altigen = r => String(r).replace('#', '').toLowerCase();
    // Öğe sırası ECMA-376 CT_RPr şemasına uyar; Word sırası yanlış öğeyi yok sayabilir.
    const docxRPr = r => `<w:rFonts w:ascii="${kacis(r.family)}" w:hAnsi="${kacis(r.family)}" w:eastAsia="${kacis(r.family)}" w:cs="${kacis(r.family)}"/>`
        + (r.bold ? '<w:b/><w:bCs/>' : '') + (r.italic ? '<w:i/><w:iCs/>' : '') + (r.strikethrough ? '<w:strike/>' : '')
        + (r.foreground ? `<w:color w:val="${altigen(r.foreground)}"/>` : '') + `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>`
        + (r.underline ? '<w:u w:val="single"/>' : '') + (r.background && altigen(r.background) !== 'ffffff' ? `<w:shd w:val="clear" w:color="auto" w:fill="${altigen(r.background)}"/>` : '')
        + (r.superscript ? '<w:vertAlign w:val="superscript"/>' : r.subscript ? '<w:vertAlign w:val="subscript"/>' : '');
    const docxMetin = (metin, r) => `<w:r><w:rPr>${docxRPr(r)}</w:rPr><w:t xml:space="preserve">${kacis(metin)}</w:t></w:r>`;
    const docxAlan = (ad, r) => `<w:r><w:rPr>${docxRPr(r)}</w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr>${docxRPr(r)}</w:rPr><w:instrText xml:space="preserve"> ${ad} </w:instrText></w:r><w:r><w:rPr>${docxRPr(r)}</w:rPr><w:fldChar w:fldCharType="separate"/></w:r>${docxMetin('1', r)}<w:r><w:rPr>${docxRPr(r)}</w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
    // Görünmez ara satır: Word bitişik tabloları birleştirir ve hücrenin paragrafla bitmesini ister.
    const ARA = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr></w:p>';

    function docxParagraf(p, cx, onceKes) {
        const l = cx.liste && cx.liste.paragraf.get(p), H = p.hanging || 0, F = p.firstLineIndent || 0, sol = (p.leftIndent || 0) + H, ilk = F - H - (l ? 12.5 : 0);
        const duraklar = sekmeler(p, cx.genislik);
        if (l && F !== H) duraklar.push({ yer: (p.leftIndent || 0) + F, hiza: 'left' });
        duraklar.sort((a, b) => a.yer - b.yer);
        const im = Object.assign({}, bosBicim(p), l ? { bold: l.kalin } : null), jc = { center: 'center', right: 'right', justify: 'both' }[p.alignment];
        let x = '<w:p><w:pPr>' + (onceKes ? '<w:pageBreakBefore/>' : '') + (l ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${l.grup.no}"/></w:numPr>` : '')
            + (duraklar.length ? '<w:tabs>' + duraklar.map(s => `<w:tab w:val="${s.hiza}" w:pos="${tw(s.yer)}"/>`).join('') + '</w:tabs>' : '')
            + `<w:spacing w:before="${tw(p.spaceAbove)}" w:after="${tw(p.spaceBelow)}" w:line="${Math.round(240 * (1 + (p.lineSpacing || 0)))}" w:lineRule="auto"/>`
            + `<w:ind w:left="${tw(sol)}" w:right="${tw(p.rightIndent)}" ${ilk < 0 ? `w:hanging="${-tw(ilk)}"` : `w:firstLine="${tw(ilk)}"`}/>`
            + (jc ? `<w:jc w:val="${jc}"/>` : '') + `<w:rPr>${docxRPr(im)}</w:rPr></w:pPr>`;
        for (const r of duzParcalar(p)) {
            if (r.tur === 'metin') x += docxMetin(r.metin, r);
            else if (r.tur === 'sekme') x += `<w:r><w:rPr>${docxRPr(r)}</w:rPr><w:tab/></w:r>`;
            else {
                const g = cx.resim(r);
                if (!g) { if (r.tur === 'barkod') x += docxMetin(r.veri, r); continue; }
                const w = Math.round(g.w * 12700), h = Math.round(g.h * 12700), no = ++cx.sayac.no;
                cx.resimler.add(g);
                x += `<w:r><w:rPr>${docxRPr(r)}</w:rPr><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="${no}" name="Resim ${no}" descr="${kacis(g.ad)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${no}" name="resim${g.no}.${g.uz}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdR${g.no}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
            }
        }
        return x + '</w:p>';
    }

    const docxKenar = (ad, k) => k ? `<w:${ad} w:val="${k.tur === 'solid' ? 'single' : k.tur}" w:sz="${Math.max(2, Math.round(k.kalin * 8))}" w:space="0" w:color="${altigen(k.renk)}"/>` : `<w:${ad} w:val="nil"/>`;
    function docxTablo(t, cx, icte) {
        const iz = izgara(t), gen = iz.sutunlar.map(v => Math.max(20, tw(v * cx.genislik))), n = gen.length, yok = !iz.satirlar.some(r => r.hucreler.some(h => Object.values(kenarlar(t, r.satir, h, 1, 3, 9)).some(Boolean)));
        const ana = yok ? null : { kalin: Math.max(0.5, Math.min(3, t.borderWidth || 0.5)), tur: 'solid', renk: t.borderColor || '#000000' };
        let x = `<w:tbl><w:tblPr><w:tblW w:w="${gen.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblInd w:w="0" w:type="dxa"/><w:tblBorders>`
            + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(a => yok ? `<w:${a} w:val="none" w:sz="0" w:space="0" w:color="auto"/>` : docxKenar(a, icte && !/^inside/.test(a) ? null : ana)).join('')
            + '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>'
            + `<w:tblGrid>${gen.map(g => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>`;
        iz.satirlar.forEach((r, ri) => {
            const boy = satirBoyu(t, ri), sonra = r.hucreler.find(h => h.ek);
            x += '<w:tr><w:trPr>' + (sonra ? `<w:gridAfter w:val="${sonra.son - sonra.bas}"/>` : '') + '<w:cantSplit/>' + (boy ? `<w:trHeight w:val="${tw(boy)}" w:hRule="atLeast"/>` : '') + (r.satir.rowType === 'headerRow' ? '<w:tblHeader/>' : '') + '</w:trPr>';
            for (const h of r.hucreler) {
                if (h.ek) continue;
                const w = gen.slice(h.bas, h.son).reduce((a, b) => a + b, 0), k = kenarlar(t, r.satir, h, ri, iz.satirlar.length, n, icte);
                x += `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>` + (h.son - h.bas > 1 ? `<w:gridSpan w:val="${h.son - h.bas}"/>` : '') + (h.devam ? '<w:vMerge/>' : h.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : '')
                    // Kenarlık her hücrede açıkça yazılır: tablo düzeyindeki "yok" değerini kimi programlar uygulamayıp çerçeve çizer.
                    + `<w:tcBorders>${docxKenar('top', k.ust)}${docxKenar('left', k.sol)}${docxKenar('bottom', k.alt)}${docxKenar('right', k.sag)}</w:tcBorders></w:tcPr>`;
                const b = h.devam || h.bos ? [] : hucreBloklari(h.hucre);
                x += (b.length ? docxBloklar(b, Object.assign({}, cx, { genislik: w / 20 }), yalnizCerceveliTablo(b) && !!(k.ust || k.sol)) : ARA) + '</w:tc>';
            }
            x += '</w:tr>';
        });
        return x + '</w:tbl>';
    }
    function docxBloklar(bloklar, cx, icte) {
        let x = '', kes = false, son = '';
        for (const b of bloklar) {
            if (b.type === 'page-break') { if (kes) x += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; kes = true; continue; }
            if (b.type === 'table') {
                if (kes) { x += ARA.replace('<w:pPr>', '<w:pPr><w:pageBreakBefore/>'); kes = false; } else if (son === 'table') x += ARA;
                x += docxTablo(b, cx, icte);
            } else { x += docxParagraf(b, cx, kes); kes = false; }
            son = b.type;
        }
        if (kes) x += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        return son === 'table' ? x + ARA : x;
    }

    async function docxYaz(model, ayar = {}) {
        const pp = model.pageProperties, o = sayfaOlculeri(pp), zip = new window.JSZip(), liste = listeler(model.elements), resim = await resimleriTopla(model, o.ic);
        const cx = { genislik: o.ic, liste, resim, sayac: { no: 0 }, resimler: new Set() };
        const govde = docxBloklar(model.elements, cx), iliskiler = [], turler = [], ekle = (dosya, tur, xml) => {
            const id = 'rId' + (iliskiler.length + 1);
            zip.file('word/' + dosya, XML + xml); iliskiler.push(`<Relationship Id="${id}" Type="${ILI + tur}" Target="${dosya}"/>`);
            turler.push(`<Override PartName="/word/${dosya}" ContentType="${TUR}${tur}+xml"/>`);
            return id;
        };
        const resimIliskileri = kume => [...kume].map(g => `<Relationship Id="rIdR${g.no}" Type="${ILI}image" Target="media/resim${g.no}.${g.uz}"/>`).join(''), butun = new Set(cx.resimler);
        const bilgi = (dosya, tur, etiket, ic) => {
            const y = Object.assign({}, cx, { resimler: new Set(), liste: null }), xml = ic(y);
            const id = ekle(dosya, tur, `<w:${etiket} ${NS}>${xml}</w:${etiket}>`);
            if (y.resimler.size) { zip.file(`word/_rels/${dosya}.rels`, `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${resimIliskileri(y.resimler)}</Relationships>`); y.resimler.forEach(g => butun.add(g)); }
            return id;
        };
        ekle('styles.xml', 'styles', `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${VARSAYILAN_YAZI}" w:hAnsi="${VARSAYILAN_YAZI}" w:eastAsia="${VARSAYILAN_YAZI}" w:cs="${VARSAYILAN_YAZI}"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="tr-TR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl w:val="0"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="NormalTablo"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`);
        ekle('settings.xml', 'settings', `<w:settings ${NS}><w:defaultTabStop w:val="1440"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`);
        if (liste.gruplar.length) ekle('numbering.xml', 'numbering', `<w:numbering ${NS}>` + liste.gruplar.map(g => `<w:abstractNum w:abstractNumId="${g.no}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="${g.basla}"/><w:numFmt w:val="${g.madde ? 'bullet' : g.bicim.fmt}"/><w:lvlText w:val="${g.madde ? kacis(g.im) : g.bicim.on + '%1' + g.bicim.art}"/><w:lvlJc w:val="center"/><w:pPr><w:ind w:left="500" w:hanging="250"/></w:pPr><w:rPr>${g.madde ? '<w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol" w:hint="default"/>' : ''}${g.renk ? `<w:color w:val="${altigen(g.renk)}"/>` : ''}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:lvl></w:abstractNum>`).join('') + liste.gruplar.map(g => `<w:num w:numId="${g.no}"><w:abstractNumId w:val="${g.no}"/></w:num>`).join('') + '</w:numbering>');

        const ust = model.headerElement, ustVar = ust && ust.paragraphs.some(p => duzParcalar(p).some(r => r.tur !== 'metin' || r.metin.trim())), gecUst = ustVar && (ust.startPage || 1) > 1;
        const num = sayfaNumarasi(model, ayar.sayfaSayisi), alt = model.footerElement, ilkAyri = gecUst || (num && num.ilkteYok), web = String(model.webId || '').trim();
        const altIc = numarali => y => {
            const ps = (alt && alt.paragraphs || []).filter((p, i, a) => a.length > 1 || duzParcalar(p).length);
            const r = num && numarali ? num.bicim : null, [once, sonra] = num ? (num.once.includes('{page}') ? num.once.split('{page}') : [num.once, '']) : [];
            return ps.map(p => docxParagraf(p, y)).join('')
                + (r ? `<w:p><w:pPr><w:jc w:val="${num.yer}"/><w:rPr>${docxRPr(r)}</w:rPr></w:pPr>${once ? docxMetin(once, r) : ''}${docxAlan('PAGE', r)}${num.toplam ? docxMetin(num.ayrac, r) + docxAlan('NUMPAGES', r) : ''}${(sonra || '') + num.sonra ? docxMetin((sonra || '') + num.sonra, r) : ''}</w:p>` : '')
                + (web ? `<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="2" w:color="333333"/></w:pBdr></w:pPr>${docxMetin(webYazisi(web), { size: 7, family: VARSAYILAN_YAZI, foreground: '#222222' })}</w:p>` : '') || '<w:p/>';
        };
        let baglar = '';
        const bagla = (tur, yer, id) => { baglar += `<w:${tur}Reference w:type="${yer}" r:id="${id}"/>`; };
        if (ustVar) bagla('header', 'default', bilgi('header1.xml', 'header', 'hdr', y => ust.paragraphs.map(p => docxParagraf(p, y)).join('')));
        if (ustVar && ilkAyri) bagla('header', 'first', gecUst ? bilgi('header2.xml', 'header', 'hdr', () => '<w:p/>') : bilgi('header2.xml', 'header', 'hdr', y => ust.paragraphs.map(p => docxParagraf(p, y)).join('')));
        if (num || web || (alt && alt.paragraphs.some(p => duzParcalar(p).length))) {
            bagla('footer', 'default', bilgi('footer1.xml', 'footer', 'ftr', altIc(true)));
            if (ilkAyri) bagla('footer', 'first', bilgi('footer2.xml', 'footer', 'ftr', altIc(!(num && num.ilkteYok))));
        }
        const altUzaklik = kirpAltUzaklik(pp);
        zip.file('word/document.xml', `${XML}<w:document ${NS}><w:body>${govde}<w:sectPr>${baglar}<w:pgSz w:w="${tw(o.w)}" w:h="${tw(o.h)}"${o.yatay ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(pp.topMargin)}" w:right="${tw(pp.rightMargin)}" w:bottom="${tw(pp.bottomMargin)}" w:left="${tw(pp.leftMargin)}" w:header="${tw(pp.headerFOffset)}" w:footer="${tw(altUzaklik)}" w:gutter="0"/>${num && num.basla > 1 ? `<w:pgNumType w:start="${num.basla}"/>` : ''}${ilkAyri ? '<w:titlePg/>' : ''}</w:sectPr></w:body></w:document>`);
        butun.forEach(g => zip.file(`word/media/resim${g.no}.${g.uz}`, g.b));
        zip.file('word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${iliskiler.join('')}${resimIliskileri(cx.resimler)}</Relationships>`);
        zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${ILI}officeDocument" Target="word/document.xml"/></Relationships>`);
        zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Default Extension="bmp" ContentType="image/bmp"/><Override PartName="/word/document.xml" ContentType="${TUR}document.main+xml"/>${turler.join('')}</Types>`);
        return zip.generateAsync({ type: 'blob', mimeType: TUR + 'document', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    }

    // ================================================================== DOCX okuyucu
    const PAKET_SINIRI = 256 * 1024 * 1024;
    const ad = e => e.localName || e.nodeName.replace(/^.*:/, '');
    const cocuk = (e, a) => { if (e) for (let c = e.firstElementChild; c; c = c.nextElementSibling) if (ad(c) === a) return c; return null; };
    const cocuklar = (e, a) => { const l = []; if (e) for (let c = e.firstElementChild; c; c = c.nextElementSibling) if (!a || ad(c) === a) l.push(c); return l; };
    const nit = (e, a) => { if (!e) return null; for (const n of e.attributes) if (n.localName === a || n.name === a || n.name.endsWith(':' + a)) return n.value; return null; };
    const deger = (e, a) => nit(cocuk(e, a), 'val');
    const acik = e => e ? !/^(0|false|off|none)$/i.test(nit(e, 'val') || '1') : undefined;
    const xmlOku = metin => { const d = new window.DOMParser().parseFromString(metin.replace(/^\uFEFF/, ''), 'text/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('Belgenin bir bölümü bozuk olduğu için okunamadı.'); return d.documentElement; };
    const VURGU = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000' };
    const renkOku = v => /^[0-9a-f]{6}$/i.test(v || '') ? '#' + v.toLowerCase() : null;
    const parlaklik = h => { const n = parseInt(String(h).slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000; };
    const buyuk = s => s.toLocaleUpperCase('tr-TR');

    /** Paketi açar. Açılmış boyut, başlıkta yazan değere değil gerçekten çıkan bayta bakılarak bütün belge için sınırlanır. */
    async function paketAc(veri, gerekli, tur) {
        let zip; try { zip = await window.JSZip.loadAsync(veri); } catch (_) { throw new Error(`Bu dosya geçerli bir ${tur} belgesi değil ya da parola korumalı.`); }
        const adlar = Object.keys(zip.files).filter(f => !zip.files[f].dir);
        if (!adlar.some(f => gerekli.test(f))) throw new Error(`Bu dosya geçerli bir ${tur} belgesi değil.`);
        let kalan = PAKET_SINIRI;
        const bayt = f => new Promise((tamam, hata) => {
            const parca = []; let n = 0, bitti = false;
            const akim = zip.file(f).internalStream('uint8array');
            akim.on('data', b => {
                if (bitti) return;
                n += b.length; kalan -= b.length;
                if (kalan < 0) { bitti = true; akim.pause(); hata(new Error('Belgenin açılmış boyutu çok büyük; güvenlik nedeniyle açılmadı.')); return; }
                parca.push(b);
            }).on('error', e => { bitti = true; hata(e); }).on('end', () => { if (bitti) return; const t = new Uint8Array(n); let y = 0; for (const p of parca) { t.set(p, y); y += p.length; } tamam(t); }).resume();
        });
        return { adlar, var: f => adlar.includes(f), bayt: async f => adlar.includes(f) ? bayt(f) : null, xml: async f => adlar.includes(f) ? xmlOku(new window.TextDecoder().decode(await bayt(f))) : null };
    }
    const bosHarita = () => Object.create(null);
    /** Word en çok 63 sütun yazar; daha büyüğü bozuk veya kötü niyetli dosyadır. */
    const EN_COK_SUTUN = 63, sinirli = (v, en) => Math.min(en, Math.max(0, parseInt(v, 10) || 0));

    // ------------------------------------------------------------------ okuyucuların ortak paragraf kurucusu
    /** Metin akışını biriktirir: aynı biçimli komşular birleşir, satır ve sayfa sonları paragrafı böler. */
    function akis(o, y) {
        const cikti = []; let runs = [];
        return {
            koy(text, f, ek) {
                if (!text && !ek) return;
                const s = runs[runs.length - 1], b = { bold: !!f.bold, italic: !!f.italic, underline: !!f.underline, strikethrough: !!f.strikethrough, subscript: !!f.subscript, superscript: !!f.superscript, size: Math.max(1, Math.round(f.size || 12)), family: f.family || VARSAYILAN_YAZI, foreground: f.foreground || null, background: f.background || o.zemin || (y.zemin && f.foreground && parlaklik(f.foreground) > 200 ? y.zemin : null) };
                if (s && !ek && !s.imageData && !s.barcodeData && !s._alan && ayniBicim(s, b)) s.text += text; else runs.push(yeniParca(Object.assign(b, { text }, ek)));
            },
            resim(g, w, h, f, aciklama) {
                const b = /^UDF-BARKOD:(.+)$/.exec(aciklama || '');
                if (b) this.koy('', f, { type: 'barcode', barcodeData: b[1] });
                else if (g) this.koy(String.fromCharCode(184), f, { type: 'image', imageData: g.b64, imgWidth: String(yuv(w || g.w * 0.75 || 50)), imgHeight: String(yuv(h || g.h * 0.75 || 50)) });
            },
            bol(tur) { cikti.push({ runs, sonra: tur }); runs = []; },
            bitti() { cikti.push({ runs, sonra: null }); runs = []; return cikti; },
            get bos() { return !runs.length && !cikti.length; }
        };
    }
    /**
     * Çözülmüş paragraf özelliklerinden (o: punto cinsinden sol, sag, ilk, ust, alt, satir, kural, sekme, hiza, kes) model blokları kurar.
     * imR: paragraf iminin yazı biçimi, N: numara bilgisi, y: { varsSekme, udfSayac, duzey, stilId, zemin, bilgi, bolumSonu }
     */
    function paragrafYap(cikti, o, imR, N, y) {
        const VS = y.varsSekme || 36;
        const sekme = new Map(); (o.sekme || []).forEach(t => { if (t.tur === 'clear') sekme.delete(Math.round(t.yer * 20)); else if (t.tur !== 'bar') sekme.set(Math.round(t.yer * 20), { yer: t.yer, hiza: { right: 'right', end: 'right', decimal: 'right', center: 'center' }[t.tur] || 'left' }); });
        const boy = Math.max(1, ...cikti.flatMap(c => c.runs.map(r => r.size)), cikti.every(c => !c.runs.length) ? Math.round(imR.size || 12) : 0);
        const LS = o.satir === undefined ? 0 : (o.kural === 'auto' ? o.satir / 12 : o.kural === 'exact' ? o.satir / (boy * 1.15) : Math.max(1, o.satir / (boy * 1.15))) - 1;
        let sol = o.sol || 0, ilk = o.ilk || 0;
        const p = { alignment: o.hiza || 'left', rightIndent: yuv(o.sag), spaceAbove: yuv(o.ust), spaceBelow: yuv(o.alt), lineSpacing: Math.max(0, yuv(LS, 1000)) };
        if (o.baglam) { p._baglam = y.stilId; }
        let onEk = null;
        if (N) {
            const f = Object.assign({}, imR, N.l.r), beklenen = N.madde ? 0 : (y.udfSayac[N.id] || 0) + 1;
            if (N.tur && (N.madde || N.sayi === beklenen)) {
                if (N.madde) Object.assign(p, { bulleted: true, bulletType: N.tur }); else { Object.assign(p, { numbered: true, numberType: N.tur, listId: N.id }); y.udfSayac[N.id] = N.sayi; }
                p.listLevel = (y.duzey || 0) + 1; p.listColor = N.l.r.foreground || '';
                // UYAP imi, metnin 12,5 punto soluna koyar; metnin yeri Word'dekiyle aynı kalır. Kendi yazdığımız 12,5 puntoluk pay geri alınır.
                const durak = [...sekme.values()].find(s => s.yer > sol + ilk);
                if (ilk < 0) { if (Math.abs(ilk + 12.5) > 0.11 && durak && Math.abs(durak.yer - (sol + ilk + 12.5)) < 0.11) { sekme.delete(Math.round(durak.yer * 20)); ilk += 12.5; } else ilk = 0; }
                else ilk += durak && Math.abs(durak.yer - (sol + ilk + 12.5)) < 0.11 ? (sekme.delete(Math.round(durak.yer * 20)), 12.5) : 25;
            } else if (N.metin.trim()) onEk = { metin: N.madde ? ({ '\uf0fc': '✓', '\uf0fb': '✗' }[N.metin] || (N.metin.charCodeAt(0) >= 0xf000 ? '•' : N.metin)) : N.metin, f: Object.assign({}, f, N.madde ? { family: 'Segoe UI Symbol' } : null), ek: N.l.ek };
        }
        if (onEk) { const a = akis(o, y); a.koy(onEk.metin, onEk.f); if (onEk.ek !== 'nothing') a.koy(onEk.ek === 'space' ? ' ' : '\t', onEk.f); cikti[0].runs = a.bitti()[0].runs.concat(cikti[0].runs); }
        if (ilk < 0) Object.assign(p, { leftIndent: yuv(sol + ilk), hanging: yuv(-ilk) }); else Object.assign(p, { leftIndent: yuv(sol), firstLineIndent: yuv(ilk) });
        let duraklar = [...sekme.values()].sort((a, b) => a.yer - b.yer);
        const sekmeSayisi = c => c.runs.reduce((a, r) => a + (r.text || '').split('\t').length - 1, 0), enCok = Math.max(0, ...cikti.map(sekmeSayisi));
        // Word asılı girintiyi sekme durağı sayar; özel duraklar bitince de belgenin varsayılan aralığına geçer.
        if (enCok && ilk < 0 && !p.bulleted && !p.numbered && !duraklar.some(s => s.yer > sol + ilk && s.yer <= sol + 0.1)) duraklar.push({ yer: sol, hiza: 'left' });
        const kendiDizisi = duraklar.length > 1 && Math.abs(duraklar[duraklar.length - 1].yer - duraklar[duraklar.length - 2].yer - 5) < 0.11;
        if (enCok && !kendiDizisi && (duraklar.length ? enCok > duraklar.length || VS !== 72 : Math.abs(VS - 72) > 0.1)) {
            const bas = duraklar.length ? Math.max(...duraklar.map(s => s.yer)) : 0;
            for (let d = (Math.floor(bas / VS + 0.001) + 1) * VS, i = 0; d < 760 && i < 40; d += VS, i++) duraklar.push({ yer: d, hiza: 'left' });
        }
        Object.assign(p, tabSetYaz(duraklar));

        const sonuc = [];
        if (o.kes && !y.bilgi) sonuc.push({ type: 'page-break' });
        cikti.forEach((c, i) => {
            const q = yeniParagraf(Object.assign({}, p, { runs: c.runs }));
            if (i > 0) { Object.assign(q, { spaceAbove: 0, firstLineIndent: 0, leftIndent: yuv(p.leftIndent + (p.hanging || 0)), hanging: 0, bulleted: false, numbered: false }); }
            if (i < cikti.length - 1) q.spaceBelow = 0;
            if (!c.runs.length) q.runs = [yeniParca({ text: '', bold: !!imR.bold, italic: !!imR.italic, size: Math.round(imR.size || 12), family: imR.family })];
            const bosKes = c.sonra === 'sayfa' && !c.runs.length, artik = i > 0 && cikti[i - 1].sonra === 'sayfa' && !c.runs.length && i === cikti.length - 1;
            if (!bosKes && !artik) sonuc.push(q);
            if (c.sonra === 'sayfa') sonuc.push({ type: 'page-break' });
        });
        if (y.bolumSonu && !y.bilgi) sonuc.push({ type: 'page-break' });
        // Tablo ve hücre sonlarındaki görünmez ara satır belgeye taşınmaz.
        if (sonuc.length === 1 && !cikti[0].runs.length && o.kural === 'exact' && o.satir <= 2) { sonuc.length = 0; if (o.kes) sonuc.push({ type: 'page-break' }); }
        return sonuc;
    }

    /** Word ve RTF numaralarını sayar: (numara kimliği, tanımı { aid, d: düzeyler, sifirla }, düzey) → im metni, sırası ve UYAP türü. */
    function numaralayici() {
    const sayac = bosHarita(), kullanilan = bosHarita(), listeNo = bosHarita();
    return (num, n, duzey) => {
        if (!n || !n.d[duzey]) return null;
        const l = n.d[duzey], s = sayac[n.aid] = sayac[n.aid] || bosHarita();
        if (!kullanilan[num]) { kullanilan[num] = true; Object.keys(n.sifirla).forEach(i => { delete s[i]; }); }
        const yeni = s[duzey] === undefined;
        s[duzey] = yeni ? l.basla : s[duzey] + 1;
        Object.keys(s).forEach(i => { if (+i > duzey && (n.d[i] || {}).yenile !== '0') delete s[i]; });
        const bicimle = (v, f) => { const t = { lowerLetter: 'NUMBER_TYPE_CHAR_SMALL_DOT', upperLetter: 'NUMBER_TYPE_CHAR_BIG_DOT', lowerRoman: 'NUMBER_TYPE_ROMAN_SMALL_DOT', upperRoman: 'NUMBER_TYPE_ROMAN_BIG_DOT' }[f]; return t ? C.formatNumberMarker(t, v).slice(0, -1) : f === 'decimalZero' ? String(v).padStart(2, '0') : f === 'none' ? '' : String(v); };
        const madde = l.fmt === 'bullet', metin = madde ? l.metin : l.metin.replace(/%(\d)/g, (_, i) => { const d = n.d[i - 1] || l, v = s[i - 1] === undefined ? (s[i - 1] = d.basla) : s[i - 1]; return bicimle(v, d.fmt); });
        const anahtar = n.aid + '_' + duzey;
        if (yeni) listeNo[anahtar] = (listeNo[anahtar] || 0) + 1;
        const m = l.metin.match(/^(\(?)%(\d)([.)\-–]?)$/), tur = madde ? imTuru(l.metin) : m && +m[2] === duzey + 1 ? sayiTuru(l.fmt, m[1], m[3].replace('–', '-')) : '';
        return { l, madde, metin, sayi: s[duzey], tur, id: `${n.aid}${duzey ? '.' + duzey : ''}${listeNo[anahtar] > 1 ? '-' + listeNo[anahtar] : ''}`, ilk: yeni };
    };
    }

    async function docxOku(veri) {
        const BELGE = /^word\/document\d*\.xml$/i, zip = await paketAc(veri, BELGE, 'Word (.docx)');
        const oku = zip.xml;
        const anaYol = zip.adlar.find(f => BELGE.test(f)), anaAd = anaYol.replace(/^word\//, '');
        const [belge, stilX, numX, ayarX, temaX, dipX, sonX] = await Promise.all([oku(anaYol), oku('word/styles.xml'), oku('word/numbering.xml'), oku('word/settings.xml'), oku('word/theme/theme1.xml'), oku('word/footnotes.xml'), oku('word/endnotes.xml')]);
        const iliskiOku = async f => { const x = await oku(`word/_rels/${f}.rels`), m = bosHarita(); cocuklar(x).forEach(r => { m[r.getAttribute('Id')] = { hedef: r.getAttribute('Target') || '', dis: r.getAttribute('TargetMode') === 'External', tur: (r.getAttribute('Type') || '').split('/').pop() }; }); return m; };

        // --- yazı tipi teması
        const tema = {}; if (temaX) for (const [k, y] of [['major', 'majorFont'], ['minor', 'minorFont']]) { const f = temaX.getElementsByTagNameNS('*', y)[0]; tema[k] = f ? nit(cocuk(f, 'latin'), 'typeface') || '' : ''; }
        // --- biçim okuyucuları
        const rPr = e => {
            const o = {}; if (!e) return o;
            for (const c of cocuklar(e)) switch (ad(c)) {
                case 'rStyle': o.stil = nit(c, 'val'); break;
                case 'rFonts': { const t = nit(c, 'asciiTheme') || nit(c, 'hAnsiTheme'), f = (t && tema[/^major/.test(t) ? 'major' : 'minor']) || nit(c, 'ascii') || nit(c, 'hAnsi') || nit(c, 'cs'); if (f) o.family = f; break; }
                case 'b': o.bold = acik(c); break; case 'i': o.italic = acik(c); break;
                case 'strike': case 'dstrike': o.strikethrough = acik(c); break;
                case 'u': o.underline = acik(c); break;
                case 'color': o.foreground = renkOku(nit(c, 'val')); break;
                case 'sz': o.size = (parseFloat(nit(c, 'val')) || 24) / 2; break;
                case 'highlight': o.background = VURGU[nit(c, 'val')] || null; break;
                case 'shd': if (!('background' in o) || !o.background) o.background = renkOku(nit(c, 'fill')); break;
                case 'vertAlign': o.superscript = nit(c, 'val') === 'superscript'; o.subscript = nit(c, 'val') === 'subscript'; break;
                case 'caps': o.caps = acik(c); break; case 'smallCaps': o.caps = acik(c); break;
                case 'vanish': o.gizli = acik(c); break;
            }
            return o;
        };
        const tv = (e, ...a) => { for (const k of a) { const v = nit(e, k); if (v !== null && v !== '') { const n = /pt$/.test(v) ? parseFloat(v) * 20 : /cm$/.test(v) ? parseFloat(v) * 566.93 : /in$/.test(v) ? parseFloat(v) * 1440 : parseFloat(v); if (isFinite(n)) return n / 20; } } return undefined; };
        const pPr = e => {
            const o = {}; if (!e) return o;
            const koy = (k, v) => { if (v !== undefined && v !== null) o[k] = v; };
            for (const c of cocuklar(e)) switch (ad(c)) {
                case 'pStyle': o.stil = nit(c, 'val'); break;
                case 'jc': o.hiza = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify', lowKashida: 'justify', mediumKashida: 'justify', highKashida: 'justify', thaiDistribute: 'justify' }[nit(c, 'val')] || 'left'; break;
                case 'ind': {
                    koy('sol', tv(c, 'left', 'start')); koy('sag', tv(c, 'right', 'end'));
                    const h = tv(c, 'hanging'), f = tv(c, 'firstLine');
                    if (h !== undefined) o.ilk = -h; else if (f !== undefined) o.ilk = f; break;
                }
                case 'spacing': {
                    koy('ust', /^(1|true|on)$/.test(nit(c, 'beforeAutospacing') || '') ? 14 : tv(c, 'before')); koy('alt', /^(1|true|on)$/.test(nit(c, 'afterAutospacing') || '') ? 14 : tv(c, 'after'));
                    if (nit(c, 'line') !== null) { o.satir = tv(c, 'line'); o.kural = nit(c, 'lineRule') || 'auto'; } break;
                }
                case 'contextualSpacing': o.baglam = acik(c); break;
                case 'pageBreakBefore': o.kes = acik(c); break;
                case 'tabs': o.sekme = cocuklar(c, 'tab').map(t => ({ yer: tv(t, 'pos') || 0, tur: nit(t, 'val') })); break;
                case 'numPr': { const n = deger(c, 'numId'), l = deger(c, 'ilvl'); if (n !== null) o.num = n; if (l !== null) o.duzey = sinirli(l, 8); break; }
                case 'shd': o.zemin = renkOku(nit(c, 'fill')); break;
                case 'rPr': o.im = rPr(c); break;
                case 'sectPr': o.bolum = c; break;
            }
            return o;
        };
        const pBirlestir = (a, b) => { const o = Object.assign({}, a, b); if (a.sekme && b.sekme) o.sekme = a.sekme.concat(b.sekme); return o; };
        const kenarOku = e => { const o = {}; cocuklar(e).forEach(c => { const v = nit(c, 'val'), k = { start: 'left', end: 'right' }[ad(c)] || ad(c); o[k] = !v || v === 'nil' || v === 'none' ? null : { kalin: Math.max(0.25, (parseFloat(nit(c, 'sz')) || 4) / 8), tur: /dot/i.test(v) && !/dash/i.test(v) ? 'borderStyle-dotted' : /dash/i.test(v) ? 'borderStyle-dashed' : '', renk: renkOku(nit(c, 'color')) || '' }; }); return o; };

        // --- stiller
        const stiller = bosHarita(), ilkStil = {};
        cocuklar(stilX, 'style').forEach(s => { const id = nit(s, 'styleId'), tur = nit(s, 'type') || 'paragraph'; stiller[id] = { id, tur, ata: deger(s, 'basedOn'), p: pPr(cocuk(s, 'pPr')), r: rPr(cocuk(s, 'rPr')), t: cocuk(s, 'tblPr'), kosul: cocuklar(s, 'tblStylePr') }; if (/^(1|true)$/.test(nit(s, 'default') || '')) ilkStil[tur] = id; });
        const zincir = id => { const l = [], g = new Set(); while (id && stiller[id] && !g.has(id) && g.size < 100) { g.add(id); l.unshift(stiller[id]); id = stiller[id].ata; } return l; };
        const vars = cocuk(stilX, 'docDefaults'), varsR = rPr(cocuk(cocuk(vars, 'rPrDefault'), 'rPr')), varsP = pPr(cocuk(cocuk(vars, 'pPrDefault'), 'pPr'));
        if (!varsR.family) varsR.family = VARSAYILAN_YAZI; if (!varsR.size) varsR.size = 10;
        const varsSekme = ayarX && cocuk(ayarX, 'defaultTabStop') ? tv(cocuk(ayarX, 'defaultTabStop'), 'val') || 36 : 36;

        // --- numaralar
        const soyut = bosHarita(), numaralar = bosHarita();
        cocuklar(numX, 'abstractNum').forEach(a => { soyut[nit(a, 'abstractNumId')] = a; });
        const duzeyOku = l => ({ basla: parseInt(deger(l, 'start') ?? '1', 10), fmt: deger(l, 'numFmt') || 'decimal', metin: deger(l, 'lvlText') || '', p: pPr(cocuk(l, 'pPr')), r: rPr(cocuk(l, 'rPr')), ek: deger(l, 'suff') || 'tab', yenile: deger(l, 'lvlRestart') });
        const soyutDuzeyler = (a, derin = 0) => {
            const bag = deger(a, 'numStyleLink');
            if (bag && derin < 4) { const s = stiller[bag], n = s && s.p.num && cocuklar(numX, 'num').find(x => nit(x, 'numId') === s.p.num); const h = n && soyut[deger(n, 'abstractNumId')]; if (h && h !== a) return soyutDuzeyler(h, derin + 1); }
            const d = bosHarita(); cocuklar(a, 'lvl').forEach(l => { d[nit(l, 'ilvl')] = duzeyOku(l); }); return d;
        };
        cocuklar(numX, 'num').forEach(n => {
            const aid = deger(n, 'abstractNumId'), d = soyut[aid] ? soyutDuzeyler(soyut[aid]) : bosHarita(), o = bosHarita();
            cocuklar(n, 'lvlOverride').forEach(v => { const i = nit(v, 'ilvl'), l = cocuk(v, 'lvl'), b = deger(v, 'startOverride'); if (l) d[i] = duzeyOku(l); if (b !== null) { if (d[i]) d[i] = Object.assign({}, d[i], { basla: +b }); o[i] = true; } });
            numaralar[nit(n, 'numId')] = { aid, d, sifirla: o };
        });
        const numaraVer = numaralayici();
        const udfSayac = bosHarita();

        // --- içerik
        const notlar = [], notNo = new Map(), notDizini = new Map(), notMetni = (x, id) => { if (!x) return undefined; let d = notDizini.get(x); if (!d) { d = new Map(); cocuklar(x).forEach(n => { const a = nit(n, 'id'); if (!d.has(a)) d.set(a, n); }); notDizini.set(x, d); } return d.get(id); };
        let sonStil = null;

        /** Paragraf birden çok parçaya bölünebilir (satır sonu, sayfa sonu, metin kutusu); dönüş blok listesi. */
        function paragraf(e, k) {
            const dogrudan = pPr(cocuk(e, 'pPr')), stilId = dogrudan.stil && stiller[dogrudan.stil] ? dogrudan.stil : ilkStil.paragraph, z = zincir(stilId);
            let o = Object.assign({}, varsP), R = Object.assign({}, varsR), stilNum = null, stilDuzey = 0;
            const cizelge = k.stil || [];
            cizelge.forEach(s => { o = pBirlestir(o, s.p); Object.assign(R, s.r); });
            z.forEach(s => { if (s.p.num !== undefined) stilNum = s.p.num; if (s.p.duzey !== undefined) stilDuzey = s.p.duzey; });
            const num = dogrudan.num !== undefined ? dogrudan.num : stilNum, duzey = dogrudan.duzey !== undefined ? dogrudan.duzey : dogrudan.num !== undefined ? 0 : stilDuzey;
            const N = num && num !== '0' ? numaraVer(num, numaralar[num], duzey) : null;
            z.forEach(s => { if (N && s.p.num !== undefined && dogrudan.num === undefined) o = pBirlestir(o, N.l.p); o = pBirlestir(o, s.p); Object.assign(R, s.r); });
           
            if (N && dogrudan.num !== undefined) o = pBirlestir(o, N.l.p);
            o = pBirlestir(o, dogrudan);
            const imR = Object.assign({}, R, dogrudan.im || {});

            const ekBloklar = [], metin = akis(o, k), parcaKoy = metin.koy, bitir = metin.bol;
            const bicimle = b => { const y = Object.assign({}, R); zincir(b.stil).forEach(s => Object.assign(y, s.r)); Object.assign(y, b); return y; };
            const alan = [];
            const metinGec = () => alan.every(a => a.sonuc);
            const alanBasi = kod => { const a = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.exec(kod); return a ? (a[1].toUpperCase() === 'PAGE' ? 'sayfa' : 'toplam') : ''; };
            const icerik = (n, f) => {
                for (const c of cocuklar(n)) switch (ad(c)) {
                    case 'r': { const b = rPr(cocuk(c, 'rPr')), y = bicimle(b); if (!y.gizli) icerik(c, y); else cocuklar(c, 'fldChar').forEach(x => icerik({ firstElementChild: x }, y)); break; }
                    case 't': if (metinGec() && f) parcaKoy(f.caps ? buyuk(c.textContent) : c.textContent.replace(/[\r\n]+/g, ' '), f); break;
                    case 'tab': case 'ptab': if (metinGec() && f) parcaKoy('\t', f); break;
                    case 'noBreakHyphen': if (f) parcaKoy('-', f); break;
                    case 'sym': if (f) { const kod = parseInt(nit(c, 'char') || '', 16) || 0, h = String.fromCharCode(kod < 256 ? 0xf000 + kod : kod); parcaKoy({ '\uf0b7': '•', '\uf0fc': '✓', '\uf0fb': '✗', '\uf0a8': '□', '\uf0fe': '☑', '\uf0d8': '➢', '\uf0e0': '→', '\uf0df': '←', '\uf0a7': '▪', '\uf06f': '□', '\uf028': '☎', '\uf02a': '✉' }[h] || (kod >= 0xf000 ? String.fromCharCode(kod - 0xf000) : h), f); } break;
                    case 'br': case 'cr': { const t = nit(c, 'type'); bitir(t === 'page' ? 'sayfa' : 'satir'); break; }
                    case 'fldChar': { const t = nit(c, 'fldCharType'); if (t === 'begin') alan.push({ kod: '', sonuc: false }); else if (t === 'separate' && alan.length) { const a = alan[alan.length - 1], s = alanBasi(a.kod); a.sonuc = !s; if (s) { a.sayfa = s; parcaKoy('', f || R, { _alan: s }); } } else if (t === 'end') { const a = alan.pop(); if (a && !a.sonuc && !a.sayfa) { const s = alanBasi(a.kod); if (s) parcaKoy('', f || R, { _alan: s }); } } break; }
                    case 'instrText': if (alan.length) alan[alan.length - 1].kod += c.textContent; break;
                    case 'fldSimple': { const s = alanBasi(nit(c, 'instr') || ''); if (s) { const r = cocuk(c, 'r'); parcaKoy('', bicimle(rPr(cocuk(r, 'rPr'))), { _alan: s }); } else icerik(c, f); break; }
                    case 'hyperlink': case 'ins': case 'moveTo': case 'smartTag': case 'sdtContent': case 'customXml': case 'dir': case 'bdo': case 'sdt': case 'oMath': case 'oMathPara': icerik(c, f); break;
                    case 'AlternateContent': icerik(cocuk(c, 'Choice') || cocuk(c, 'Fallback'), f); break;
                    case 'drawing': case 'pict': case 'object': resimAra(c, f || R); break;
                    case 'footnoteReference': case 'endnoteReference': { const x = notMetni(ad(c) === 'footnoteReference' ? dipX : sonX, nit(c, 'id')); if (x) { if (!notNo.has(x)) notNo.set(x, notlar.push(x)); /* her not bir kez yazılır: kendine atıf yapan not döngüye girmez */ parcaKoy(String(notNo.get(x)), Object.assign({}, f, { superscript: true })); } break; }
                    default: if (/^m$|^(num|den|sup|sub|e|rad|deg|f|sSup|sSub|d|nary|func|fName|r)$/.test(ad(c))) icerik(c, f);
                }
            };
            const resimAra = (n, f) => {
                const kutu = [], blip = [], gezici = x => { for (const c of cocuklar(x)) { const a = ad(c); if (a === 'txbxContent') kutu.push(c); else if (a === 'blip' || a === 'imagedata') blip.push(c); else if (a === 'AlternateContent') gezici(cocuk(c, 'Choice') || cocuk(c, 'Fallback')); else gezici(c); } };
                gezici(n);
                const olcu = n.getElementsByTagNameNS('*', 'extent')[0], tanim = n.getElementsByTagNameNS('*', 'docPr')[0], sekil = [...n.getElementsByTagNameNS('*', 'shape')][0], st = (sekil && sekil.getAttribute('style')) || '';
                const punto = a => { const m = new RegExp('(?:^|;)\\s*' + a + ':\\s*([\\d.]+)(pt|in|cm|px)?').exec(st); return m ? m[1] * ({ in: 72, cm: 28.35, px: 0.75 }[m[2]] || 1) : 0; };
                blip.forEach(b => metin.resim(k.resimler[nit(b, 'embed') || nit(b, 'id') || nit(b, 'link')], olcu ? nit(olcu, 'cx') / 12700 : punto('width'), olcu ? nit(olcu, 'cy') / 12700 : punto('height'), f, tanim && tanim.getAttribute('descr')));
                kutu.forEach(x => ekBloklar.push(...bloklar(x, k)));
            };
            icerik(e, null);
            const cikti = metin.bitti();
            return paragrafYap(cikti, o, imR, N, { duzey, stilId, varsSekme, udfSayac, zemin: k.zemin, bilgi: k.bilgi, bolumSonu: !!o.bolum && !/continuous/.test(deger(o.bolum, 'type') || '') }).concat(ekBloklar);
        }

        function tablo(e, k) {
            const pr = cocuk(e, 'tblPr'), stilId = deger(pr, 'tblStyle'), z = zincir(stilId && stiller[stilId] ? stilId : ilkStil.table), bak = cocuk(pr, 'tblLook'), bakV = parseInt(nit(bak, 'val') || '0', 16) || 0;
            const ilkSatirVar = nit(bak, 'firstRow') !== null ? /^(1|true)$/.test(nit(bak, 'firstRow')) : !!(bakV & 0x20), ilkSutunVar = nit(bak, 'firstColumn') !== null ? /^(1|true)$/.test(nit(bak, 'firstColumn')) : !!(bakV & 0x80);
            const cizgi = {}; z.forEach(s => { Object.assign(cizgi, kenarOku(cocuk(s.t, 'tblBorders'))); }); Object.assign(cizgi, kenarOku(cocuk(pr, 'tblBorders')));
            const kosul = tur => { const o = { p: {}, r: {}, kenar: {}, zemin: null }; z.forEach(s => s.kosul.filter(x => nit(x, 'type') === tur).forEach(x => { o.p = pBirlestir(o.p, pPr(cocuk(x, 'pPr'))); Object.assign(o.r, rPr(cocuk(x, 'rPr'))); const t = cocuk(x, 'tcPr'); Object.assign(o.kenar, kenarOku(cocuk(t, 'tcBorders'))); const r = renkOku(nit(cocuk(t, 'shd'), 'fill')); if (r) o.zemin = r; })); return o; };
            const ilkS = ilkSatirVar ? kosul('firstRow') : null, ilkK = ilkSutunVar ? kosul('firstCol') : null;
            let genler = cocuklar(cocuk(e, 'tblGrid'), 'gridCol').map(g => tv(g, 'w') || 0);
            const satirlar = [], satirAc = n => cocuklar(n).forEach(c => { if (ad(c) === 'tr') satirlar.push(c); else if (/^(sdt|sdtContent|ins|customXml)$/.test(ad(c))) satirAc(c); });
            satirAc(e);
            const ham = satirlar.map(tr => {
                const tp = cocuk(tr, 'trPr'), h = []; let c = sinirli(deger(tp, 'gridBefore'), EN_COK_SUTUN);
                if (c) h.push({ bas: 0, son: c, bosluk: true });
                const hucreAc = n => cocuklar(n).forEach(x => {
                    if (ad(x) === 'tc') { const t = cocuk(x, 'tcPr'), g = Math.max(1, sinirli(deger(t, 'gridSpan'), EN_COK_SUTUN)), v = cocuk(t, 'vMerge'); h.push({ e: x, t, bas: c, son: c + g, gen: tv(cocuk(t, 'tcW'), 'w'), genTur: nit(cocuk(t, 'tcW'), 'type'), birles: v ? (nit(v, 'val') === 'restart' ? 'bas' : 'devam') : '' }); c += g; }
                    else if (/^(sdt|sdtContent|ins|customXml)$/.test(ad(x))) hucreAc(x);
                });
                hucreAc(tr);
                const sonra = sinirli(deger(tp, 'gridAfter'), EN_COK_SUTUN); if (sonra) h.push({ bas: c, son: c + sonra, bosluk: true });
                return { tr, tp, h, sil: !!cocuk(tp, 'del') };
            }).filter(r => r.h.length && !r.sil);
            if (!ham.length) return [];
            const n = Math.max(...ham.map(r => r.h[r.h.length - 1].son));
            if (n > EN_COK_SUTUN * 4) throw new Error('Belgedeki bir tablo desteklenenden çok sütun içeriyor.');
            while (genler.length < n) genler.push(0);
            genler = genler.slice(0, n);
            if (genler.some(g => !(g > 0))) { // ızgara eksikse genişlikler hücrelerden okunur
                ham.forEach(r => r.h.forEach(h => { if (h.gen > 0 && h.son - h.bas === 1 && !(genler[h.bas] > 0)) genler[h.bas] = h.gen; }));
                const dolu = genler.filter(g => g > 0), ort = dolu.length ? dolu.reduce((a, b) => a + b, 0) / dolu.length : 100; genler = genler.map(g => g > 0 ? g : ort);
            }
            const genislik = genler.reduce((a, b) => a + b, 0);
            // Kenarlar: hücrenin kendi kenarı, yoksa tablonunki; komşu hücrelerin ortak kenarında çizgisi olan kazanır.
            const S = ham.length;
            ham.forEach((r, ri) => r.h.forEach(h => {
                if (h.bosluk) { h.k = { top: null, bottom: null, left: null, right: null }; return; }
                const o = kenarOku(cocuk(h.t, 'tcBorders')), ks = ri === 0 && ilkS ? ilkS.kenar : {};
                const al = (y, dis) => y in o ? o[y] : y in ks ? ks[y] : (dis ? cizgi[y] : cizgi[y === 'top' || y === 'bottom' ? 'insideH' : 'insideV']) || null;
                h.k = { top: al('top', ri === 0), bottom: al('bottom', ri === S - 1), left: al('left', h.bas === 0), right: al('right', h.son === n) };
                h.acik = o;
            }));
            const birlesik = (a, y, b, z2) => { if (a.k[y] && !b.k[z2]) { if (!(b.acik && z2 in b.acik && b.acik[z2] === null && !(a.acik && y in a.acik))) b.k[z2] = a.k[y]; else a.k[y] = null; } else if (!a.k[y] && b.k[z2]) { if (!(a.acik && y in a.acik && a.acik[y] === null && !(b.acik && z2 in b.acik))) a.k[y] = b.k[z2]; else b.k[z2] = null; } };
            ham.forEach((r, ri) => r.h.forEach((h, i) => { if (r.h[i + 1]) birlesik(h, 'right', r.h[i + 1], 'left'); if (ham[ri + 1]) ham[ri + 1].h.filter(x => x.bas < h.son && x.son > h.bas).forEach(x => { if (h.birles && x.birles === 'devam') return; birlesik(h, 'bottom', x, 'top'); }); }));
            const rows = ham.map((r, ri) => {
                const cells = [];
                r.h.forEach(h => {
                    if (h.birles === 'devam' && ham[ri - 1] && ham[ri - 1].h.some(x => x.bas === h.bas && x.birles)) return;
                    if (h.bosluk) { cells.push(yeniHucre({ colSpan: h.son - h.bas, border: 'borderNone' })); return; }
                    let rs = 1; if (h.birles) while (ham[ri + rs] && ham[ri + rs].h.some(x => x.bas === h.bas && x.birles === 'devam')) { const x = ham[ri + rs].h.find(q => q.bas === h.bas); h.k.bottom = x.k.bottom; rs++; }
                    const zemin = renkOku(nit(cocuk(h.t, 'shd'), 'fill')) || (ri === 0 && ilkS && ilkS.zemin) || k.zemin || null;
                    const icK = Object.assign({}, k, { icte: true, cerceveli: Object.values(h.k).some(Boolean), zemin, stil: (k.stil || []).concat(z.map(s => ({ p: s.p, r: s.r })), h.bas === 0 && ilkK ? [ilkK] : [], ri === 0 && ilkS ? [ilkS] : []) });
                    const hucre = yeniHucre({ colSpan: h.son - h.bas, rowSpan: rs, blocks: bloklar(h.e, icK).filter(b => b.type !== 'page-break') });
                    hucre._k = h.k; cells.push(hucre);
                });
                return { type: 'row', rowType: cocuk(r.tp, 'tblHeader') && acik(cocuk(r.tp, 'tblHeader')) ? 'headerRow' : 'dataRow', height: yuv(tv(cocuk(r.tp, 'trHeight'), 'val') || 0), border: '', borderWidth: 0, columnSpans: [], cells };
            });
            const t = yeniTablo({ columnCount: n, columnSpans: genler.map(g => Math.max(1, Math.round(g))), rows });
            tabloKenarligi(t, k.cerceveli);
            return [tabloyuYerlestir(t, genislik, { yer: deger(pr, 'jc'), girinti: tv(cocuk(pr, 'tblInd'), 'w') || 0, kullanilir: k.icte ? 0 : k.genislik })];
        }

        function bloklar(e, k) {
            const l = [];
            for (const c of cocuklar(e)) switch (ad(c)) {
                case 'p': l.push(...paragraf(c, k)); break;
                case 'tbl': l.push(...tablo(c, k)); break;
                case 'sdt': case 'sdtContent': case 'ins': case 'moveTo': case 'customXml': case 'smartTag': l.push(...bloklar(c, k)); break;
                case 'AlternateContent': l.push(...bloklar(cocuk(c, 'Choice') || cocuk(c, 'Fallback'), k)); break;
            }
            return l;
        }
        const resimleriOku = async il => { const o = bosHarita(); for (const id in il) if (il[id].tur === 'image' && !il[id].dis) { const h = il[id].hedef, f = [('word/' + h.replace(/^\/word\//, '').replace(/^\.\//, '')).replace(/^word\/\.\.\//, ''), h.replace(/^\//, '')].find(zip.var); if (!f) continue; const b = await zip.bayt(f), g = resimBilgisi(b); if (g) o[id] = Object.assign({ b64: yazB64(b) }, g); } return o; };

        // UDF tek sayfa düzeni taşır: çok bölümlü belgede en çok içerik barındıran bölümün düzeni alınır
        const govde = cocuk(belge, 'body'), bolumler = []; let ana = 0, enCok = -1, say = 0;
        for (const c of Array.from(govde ? govde.children : [])) { say++; const sp = ad(c) === 'sectPr' ? c : ad(c) === 'p' ? cocuk(cocuk(c, 'pPr'), 'sectPr') : null; if (!sp) continue; bolumler.push(sp); if (say > enCok) { enCok = say; ana = bolumler.length - 1; } say = 0; }
        const bolum = bolumler[ana] || [...belge.getElementsByTagNameNS('*', 'sectPr')].pop(), boy = cocuk(bolum, 'pgSz'), pay = cocuk(bolum, 'pgMar');
        const w = tv(boy, 'w') || 595.28, h = tv(boy, 'h') || 841.89, sol = (tv(pay, 'left') ?? 72) + (tv(pay, 'gutter') || 0), sag = tv(pay, 'right') ?? 72;
        const sayfa = { paperOrientation: nit(boy, 'orient') === 'landscape' || w > h ? 2 : 1, leftMargin: sol, rightMargin: sag, topMargin: Math.abs(tv(pay, 'top') ?? 72), bottomMargin: Math.abs(tv(pay, 'bottom') ?? 72), headerFOffset: tv(pay, 'header') ?? 35.4, footerFOffset: tv(pay, 'footer') ?? 35.4 };
        if (kagitBoyu(w, h)) sayfa.kagit = kagitBoyu(w, h);
        const iliski = await iliskiOku(anaAd), k = { resimler: await resimleriOku(iliski), genislik: w - sol - sag };
        let elements = baglamAraligi(bloklar(govde, k));
        if (notlar.length) { elements.push(yeniParagraf({ runs: [yeniParca({ text: '____________________', size: 10 })] })); for (let i = 0; i < notlar.length; i++) { const b = bloklar(notlar[i], k).filter(x => x.type === 'paragraph'); if (b[0]) b[0].runs.unshift(yeniParca({ text: String(i + 1) + ' ', superscript: true, size: 10 })); elements.push(...b); } }
        if (elements.length > 1 && elements[elements.length - 1].type === 'page-break') elements.pop();

        // --- üst ve alt bilgi
        const ilkAyri = acik(cocuk(bolum, 'titlePg')) === true;
        const basvuru = async (tur, yer) => { const r = (bolumler.length ? bolumler.slice(0, ana + 1).reverse() : [bolum]).map(b => cocuklar(b, tur + 'Reference').find(x => (nit(x, 'type') || 'default') === yer)).find(Boolean), il = r && iliski[nit(r, 'id')]; if (!il) return null; const dosya = il.hedef.replace(/^\/word\//, ''); if (!/^[\w.-]+\.xml$/i.test(dosya)) return null; const x = await oku('word/' + dosya); if (!x) return null; const kk = { resimler: await resimleriOku(await iliskiOku(dosya)), genislik: k.genislik, bilgi: true }; return duzlestir(bloklar(x, kk)); };
        const dolu = l => !!l && l.some(p => p.runs.some(r => (r.text || '').trim() || r.imageData || r.barcodeData || r._alan));
        const ustler = { d: await basvuru('header', 'default'), f: ilkAyri ? await basvuru('header', 'first') : null }, altlar = { d: await basvuru('footer', 'default'), f: ilkAyri ? await basvuru('footer', 'first') : null };
        let ust = null, alt = null, webId = '';
        if (dolu(ustler.d)) ust = bilgiBolumu('header', ustler.d, ilkAyri && !dolu(ustler.f) ? 2 : 1); else if (dolu(ustler.f)) ust = bilgiBolumu('header', ustler.f, 1);
        const altP = dolu(altlar.d) ? altlar.d : dolu(altlar.f) ? altlar.f : null;
        if (altP) {
            alt = bilgiBolumu('footer', altP, 1);
            webId = webAyikla(alt);
            numaraAyikla(alt, ilkAyri && dolu(altlar.d) && !(altlar.f || []).some(p => p.runs.some(r => r._alan)), parseInt(nit(cocuk(bolum, 'pgNumType'), 'start') || '1', 10) || 1);
        }
        if (ust) alanlariYaz(ust.paragraphs);
        gez(elements, p => alanlariYaz([p]));
        return yeniModel(elements, sayfa, ust, alt, webId);
    }

    // ------------------------------------------------------------------ okuyucuların ortak son işlemleri
    const alanlariYaz = ps => ps.forEach(p => { p.runs = p.runs.filter(r => !r._alan || r._alan === 'sayfa' || r._alan === 'toplam').map(r => { if (r._alan) { r.text = '1'; delete r._alan; } return r; }); });
    /** Üst/alt bilgideki tablo hücreleri sekmeyle ayrılmış satıra çevrilir. */
    const duzlestir = l => l.flatMap(b => b.type === 'paragraph' ? [b] : b.type === 'table' ? b.rows.map(r => {
        let c = 0, yer = 0; const p = yeniParagraf(), durak = [];
        r.cells.forEach((h, i) => { const g = b.columnSpans.slice(c, c + h.colSpan).reduce((x, y) => x + y, 0), ic = duzlestir(h.blocks); if (i) { const hz = ic[0] && ic[0].alignment; durak.push({ yer: hz === 'right' ? yer + g : hz === 'center' ? yer + g / 2 : yer, hiza: hz === 'right' || hz === 'center' ? hz : 'left' }); p.runs.push(yeniParca({ text: '\t' })); } ic.forEach((q, j) => { if (j) p.runs.push(yeniParca({ text: ' ' })); p.runs.push(...q.runs); }); c += h.colSpan; yer += g; });
        return Object.assign(p, tabSetYaz(durak));
    }) : []);
    function webAyikla(alt) {
        let id = '';
        alt.paragraphs = alt.paragraphs.filter(p => { const m = WEB_DESENI.exec(p.runs.map(r => r.text || '').join('')); if (m) id = m[1].trim(); return !m; });
        return id;
    }
    function numaraAyikla(alt, ilkteYok, basla) {
        for (const p of alt.paragraphs) {
            const i = p.runs.findIndex(r => r._alan === 'sayfa'); if (i < 0) continue;
            let b = i; while (b > 0 && !/\t/.test(p.runs[b - 1].text || '') && !p.runs[b - 1].imageData) b--;
            let once = p.runs.slice(b, i).map(r => r.text || '').join(''), hiza = p.alignment === 'justify' ? 'left' : p.alignment, onceki = b > 0 ? p.runs[b - 1] : null, sekmeSayisi = 0;
            if (onceki) { const t = onceki.text || '', s = t.lastIndexOf('\t'); once = t.slice(s + 1) + once; onceki.text = t.slice(0, s).replace(/\t+$/, ''); sekmeSayisi = p.runs.slice(0, b).reduce((x, r) => x + (r.text || '').split('\t').length - 1, 1); const d = C.parseTabStops(p.tabSet || '')[sekmeSayisi - 1]; hiza = d && d.align === 2 ? 'center' : 'right'; }
            const j = p.runs.findIndex((r, q) => q > i && r._alan === 'toplam'), son = j < 0 ? i : j;
            sayfaNumarasiKoy(alt, { yer: hiza, toplam: j >= 0, ayrac: j >= 0 ? p.runs.slice(i + 1, j).map(r => r.text || '').join('') : '', once, sonra: p.runs.slice(son + 1).map(r => r.text || '').join('').replace(/\t+$/, ''), bicim: bicimi(p.runs[i]), ilkteYok, basla });
            p.runs = p.runs.slice(0, onceki ? b : 0);
            if (!p.runs.some(r => (r.text || '').trim() || r.imageData)) alt.paragraphs.splice(alt.paragraphs.indexOf(p), 1);
            break;
        }
        alanlariYaz(alt.paragraphs);
        if (!alt.paragraphs.length) alt.paragraphs.push(yeniParagraf({ runs: [yeniParca({ text: '' })] }));
    }
    /** "Aynı stildeki paragraflar arasına boşluk ekleme" seçeneği. */
    function baglamAraligi(l) {
        l.forEach((p, i) => { const o = l[i - 1]; if (o && p._baglam && o.type === 'paragraph' && o._baglam === p._baglam) { p.spaceAbove = 0; o.spaceBelow = 0; } });
        l.forEach(p => { delete p._baglam; if (p.type === 'table') p.rows.forEach(r => r.cells.forEach(c => baglamAraligi(c.blocks))); });
        return l;
    }
    /** Hücre kenarlarından (_k) UYAP'ın tablo ve hücre kenarlık türünü çıkarır. */
    function tabloKenarligi(t, ustHucreCerceveli) {
        const n = t.columnCount, S = t.rows.length, h = [], acikK = new Map();
        t.rows.forEach((r, ri) => { let c = 0; r.cells.forEach(x => { while ((acikK.get(ri + '|' + c))) c++; if (x._k) h.push({ x, ri, c, cs: x.colSpan, rs: x.rowSpan }); for (let i = 1; i < x.rowSpan; i++) for (let j = 0; j < x.colSpan; j++) acikK.set((ri + i) + '|' + (c + j), 1); c += x.colSpan; }); });
        if (!h.length) return t;
        const ic = { d: 0, dV: 0, y: 0, yV: 0, k: 0, kV: 0 }; let ornek = null;
        h.forEach(({ x, ri, c, cs, rs }) => { const e = (v, a) => { ic[a + 'V']++; if (v) { ic[a]++; ornek = ornek || v; } }; e(x._k.top, ri === 0 ? 'd' : 'y'); e(x._k.bottom, ri + rs >= S ? 'd' : 'y'); e(x._k.left, c === 0 ? 'd' : 'k'); e(x._k.right, c + cs >= n ? 'd' : 'k'); });
        // İç tablonun dış çizgisi, içinde durduğu hücrenin çizgisidir
        if (ustHucreCerceveli && !ic.d && (ic.y || ic.k)) ic.d = ic.dV;
        const tam = a => ic[a + 'V'] === 0 || ic[a] / ic[a + 'V'] > 0.85, yok = a => ic[a] === 0;
        const toplam = ic.d + ic.y + ic.k, hepsi = ic.dV + ic.yV + ic.kV;
        if (!toplam) t.border = 'borderNone';
        else if (tam('d') && tam('y') && tam('k')) t.border = 'borderCell';
        else if (tam('d') && yok('y') && yok('k')) t.border = 'borderTable';
        else if (tam('d') && tam('y') && yok('k')) t.border = 'borderRow';
        else {
            const cizgili = v => Object.values(v._k).filter(Boolean).length;
            t.border = toplam / hepsi >= 0.5 ? 'borderCell' : 'borderNone';
            h.forEach(({ x }) => { const v = cizgili(x); if (t.border === 'borderCell' && v === 0) x.border = 'borderNone'; else if (t.border === 'borderNone' && v >= 3) x.border = 'borderCell'; });
        }
        if (ornek && t.border !== 'borderNone') { if (ornek.kalin > 0.76) t.borderWidth = yuv(ornek.kalin); if (ornek.renk && ornek.renk !== '#000000') t.borderColor = ornek.renk; if (ornek.tur) t.borderStyle = ornek.tur; }
        h.forEach(({ x }) => { delete x._k; });
        return t;
    }
    /** Ortak kenar iki komşu hücreden yalnız birinde yazılı olabilir; izle: "satır|sütun" → hücre. */
    function ortakKenarlar(izle, S, n) {
        const es = (a, x, b, y) => { if (a && b && a !== b) { if (a._k[x] && !b._k[y]) b._k[y] = a._k[x]; else if (!a._k[x] && b._k[y]) a._k[x] = b._k[y]; } };
        for (let i = 0; i < S; i++) for (let j = 0; j < n; j++) { es(izle.get(i + '|' + j), 'right', izle.get(i + '|' + (j + 1)), 'left'); es(izle.get(i + '|' + j), 'bottom', izle.get((i + 1) + '|' + j), 'top'); }
    }
    /** UYAP tabloyu hep sayfa genişliğine yayar. Dar veya kaydırılmış tablo, çizgisiz boş sütunlarla aynı yerde tutulur. */
    function tabloyuYerlestir(t, genislik, { yer, girinti, kullanilir }) {
        if (!(kullanilir > 0) || !(genislik > 0)) return t;
        const bosluk = kullanilir - genislik, solda = /^(right|end)$/.test(yer || '') ? bosluk : yer === 'center' ? bosluk / 2 : Math.max(0, girinti), sagda = kullanilir - genislik - solda;
        const ekle = (pay, basa) => {
            if (pay < kullanilir * 0.04 || pay < 14) return;
            const oran = Math.max(1, Math.round(pay * t.columnSpans.reduce((a, b) => a + b, 0) / (genislik + (t._ek || 0)))); t._ek = (t._ek || 0) + pay;
            t.columnSpans[basa ? 'unshift' : 'push'](oran); t.columnCount++;
            t.rows.forEach(r => r.cells[basa ? 'unshift' : 'push'](yeniHucre({ border: t.border === 'borderNone' ? '' : 'borderNone' })));
        };
        if (t.border === 'borderTable' || t.border === 'borderRow') return t;
        ekle(solda, true); ekle(sagda, false);
        delete t._ek;
        return t;
    }

    window.UkiDonusum = {
        docxYaz, docxOku, model: yeniModel,
        _: { kagitBoyu, C, kacis, yuv, yeniParca, yeniParagraf, yeniHucre, yeniTablo, yeniModel, bilgiBolumu, sayfaNumarasiKoy, sayfaNumarasi, webYazisi, webAyikla, numaraAyikla, alanlariYaz, duzlestir, duzParcalar, bosBicim, bicimi, ayniBicim, sekmeler, tabSetYaz, listeler, gez, sayiBicimi, sayiTuru, imTuru, izgara, kenarlar, yalnizCerceveliTablo, hucreBloklari, satirBoyu, resimleriTopla, resimBilgisi, cozB64, yazB64, sayfaOlculeri, paketAc, xmlOku, ad, cocuk, cocuklar, nit, renkOku, parlaklik, tabloKenarligi, tabloyuYerlestir, baglamAraligi, akis, paragrafYap, bosHarita, sinirli, numaralayici, ortakKenarlar, tw, kirpAltUzaklik, VARSAYILAN_YAZI }
    };

    /** Editördeki belge → model. Kayıt yolu ile aynı yoldan geçer; dışa aktarılan her biçim, kaydedilen UDF ile aynı içeriği taşır. */
    window.UkiDonusum.editordenModel = async (editorEl, pageProps = {}, docModel = null, yalniz = false) => {
        const pp = Object.assign({}, docModel && docModel.pageProperties, pageProps), pt = k => pageProps[k] === undefined && pageProps[k + 'Cm'] !== undefined ? { [k]: C.cmToPt(parseFloat(pageProps[k + 'Cm'])), ['raw' + k[0].toUpperCase() + k.slice(1)]: null } : null;
        ['leftMargin', 'rightMargin', 'topMargin', 'bottomMargin', 'headerFOffset', 'footerFOffset'].forEach(k => Object.assign(pp, pt(k)));
        const P = yalniz ? null : window.UkiPages, d = docModel || {}; // yalniz: ekrandaki belgenin üst/alt bilgisi karışmaz
        const blob = await C.exportUdfBlob(editorEl, Object.assign(pp, { headerInfo: P && P.getHeader ? P.getHeader() : d.headerInfo, headerElement: d.headerElement, footerElement: d.footerElement, footerInfo: P && P.getConfig ? P.getConfig() : { showFooter: !!d.footerElement }, webId: d.webId || '' }), null);
        return C.parseUdf(await (blob.arrayBuffer ? blob.arrayBuffer() : new window.Response(blob).arrayBuffer()));
    };
    C.parseDocx = docxOku;
    C.exportDocxBlob = async (editorEl, pageProps, docModel) => docxYaz(await window.UkiDonusum.editordenModel(editorEl, pageProps, docModel), { sayfaSayisi: window.UkiPages && window.UkiPages.getConfig ? window.UkiPages.getConfig().pageCount : undefined });
})(window, document);
