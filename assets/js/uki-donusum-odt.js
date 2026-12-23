/** UkiDonusum — OpenDocument (.odt) yazıcı ve okuyucu. Ortak belge modelini kullanır (uki-donusum.js). */
(function (window) {
    'use strict';
    const D = window.UkiDonusum, U = D._, { C, kacis, yuv, ad, cocuk, cocuklar, nit, VARSAYILAN_YAZI } = U;
    const XML = '<?xml version="1.0" encoding="UTF-8"?>\n', ODF = 'urn:oasis:names:tc:opendocument:xmlns:';
    const NS = ['office', 'style', 'text', 'table'].map(a => `xmlns:${a}="${ODF}${a}:1.0"`).join(' ') + ` xmlns:draw="${ODF}drawing:1.0" xmlns:fo="${ODF}xsl-fo-compatible:1.0" xmlns:svg="${ODF}svg-compatible:1.0" xmlns:meta="${ODF}meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.3"`;
    const pt = v => yuv(v) + 'pt';

    // ================================================================== yazıcı
    /** Aynı özellikli stiller tek kez yazılır. */
    function stilDefteri(onEk) {
        const adlar = new Map(), xml = [];
        return {
            al(aile, ic, nitelik = '') { const a = aile + '|' + nitelik + '|' + ic; let n = adlar.get(a); if (!n) { n = onEk + (adlar.size + 1); adlar.set(a, n); xml.push(`<style:style style:name="${n}" style:family="${aile}"${nitelik}>${ic}</style:style>`); } return n; },
            ekle(x) { xml.push(x); }, get xml() { return xml.join(''); }
        };
    }
    const yaziNit = r => `<style:text-properties style:font-name="${kacis(r.family)}" fo:font-family="'${kacis(String(r.family).replace(/'/g, ''))}'" fo:font-size="${yuv(r.size)}pt" style:font-size-asian="${yuv(r.size)}pt" style:font-size-complex="${yuv(r.size)}pt" fo:font-weight="${r.bold ? 'bold' : 'normal'}" fo:font-style="${r.italic ? 'italic' : 'normal'}" fo:color="${r.foreground || '#000000'}"`
        + (r.underline ? ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"' : '') + (r.strikethrough ? ' style:text-line-through-style="solid"' : '')
        + (r.superscript ? ' style:text-position="super 58%"' : r.subscript ? ' style:text-position="sub 58%"' : '') + (r.background && r.background !== '#ffffff' ? ` fo:background-color="${r.background}"` : '') + '/>';
    /** ODF art arda boşlukları teke indirir; ilk boşluktan sonrası <text:s> ile yazılır. */
    const metinYaz = t => kacis(t).replace(/^ +| {2,}/g, (b, i) => { const say = b.length - (i ? 1 : 0); return (i ? ' ' : '') + `<text:s${say > 1 ? ` text:c="${say}"` : ''}/>`; });

    function paragrafStili(p, cx, l, ek = {}) {
        const H = p.hanging || 0, F = p.firstLineIndent || 0, duraklar = U.sekmeler(p, cx.genislik);
        if (l && F !== H) duraklar.push({ yer: (p.leftIndent || 0) + F, hiza: 'left' });
        duraklar.sort((a, b) => a.yer - b.yer);
        const n = `<style:paragraph-properties fo:margin-left="${pt((p.leftIndent || 0) + H)}" fo:margin-right="${pt(p.rightIndent)}" fo:text-indent="${pt(F - H - (l ? 12.5 : 0))}" style:auto-text-indent="false" fo:margin-top="${pt(p.spaceAbove)}" fo:margin-bottom="${pt(p.spaceBelow)}" fo:line-height="${yuv((1 + (p.lineSpacing || 0)) * 100)}%" fo:text-align="${{ center: 'center', right: 'end', justify: 'justify' }[p.alignment] || 'start'}"`
            + (ek.kes ? ' fo:break-before="page"' : '') + (ek.sayfaNo ? ` style:page-number="${ek.sayfaNo}"` : '')
            + (duraklar.length ? '><style:tab-stops>' + duraklar.map(s => `<style:tab-stop style:position="${pt(s.yer)}"${s.hiza === 'left' ? '' : ` style:type="${s.hiza}"`}/>`).join('') + '</style:tab-stops></style:paragraph-properties>' : '/>');
        return cx.stil.al('paragraph', n + yaziNit(Object.assign({}, U.bosBicim(p), l ? { bold: l.kalin } : null)), ' style:parent-style-name="Standard"' + (ek.ana ? ` style:master-page-name="${ek.ana}"` : ''));
    }
    function paragraf(p, cx, ek) {
        const l = cx.liste && cx.liste.paragraf.get(p);
        let ic = '';
        for (const r of U.duzParcalar(p)) {
            if (r.tur === 'sekme') { ic += '<text:tab/>'; continue; }
            const g = r.tur === 'metin' ? null : cx.resim(r);
            if (g) {
                cx.resimler.add(g);
                ic += `<draw:frame draw:style-name="grResim" draw:name="Resim ${++cx.sayac.no}" text:anchor-type="as-char" svg:width="${pt(g.w)}" svg:height="${pt(g.h)}"><draw:image xlink:href="Pictures/resim${g.no}.${g.uz}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${g.ad ? `<svg:desc>${kacis(g.ad)}</svg:desc>` : ''}</draw:frame>`;
            } else if (r.metin || r.tur === 'barkod') ic += `<text:span text:style-name="${cx.stil.al('text', yaziNit(r))}">${metinYaz(r.metin || r.veri)}</text:span>`;
        }
        const stil = paragrafStili(p, cx, l, ek);
        return { l, xml: `<text:p text:style-name="${stil}">${ic}</text:p>` };
    }
    const kenarNit = (ad2, k) => ` fo:border-${ad2}="${k ? `${k.kalin}pt ${k.tur} ${k.renk}` : 'none'}"`;
    function tablo(t, cx, icte, ek) {
        const iz = U.izgara(t), gen = iz.sutunlar.map(v => yuv(v * cx.genislik)), n = gen.length, no = ++cx.sayac.tablo;
        const stil = cx.stil.al('table', `<style:table-properties style:width="${pt(cx.genislik)}" table:align="left" fo:margin-left="0pt" fo:margin-top="0pt" fo:margin-bottom="0pt" table:border-model="collapsing"${ek.kes ? ' fo:break-before="page"' : ''}/>`, ek.ana ? ` style:master-page-name="${ek.ana}"` : '');
        let x = `<table:table table:name="${kacis((t.tableName || 'Tablo') + ' ' + no)}" table:style-name="${stil}">` + gen.map(g => `<table:table-column table:style-name="${cx.stil.al('table-column', `<style:table-column-properties style:column-width="${pt(g)}"/>`)}"/>`).join('');
        let baslikta = false;
        iz.satirlar.forEach((r, ri) => {
            const b = r.satir.rowType === 'headerRow' && (ri === 0 || baslikta), boy = U.satirBoyu(t, ri);
            if (b !== baslikta) { x += b ? '<table:table-header-rows>' : '</table:table-header-rows>'; baslikta = b; }
            x += `<table:table-row table:style-name="${cx.stil.al('table-row', `<style:table-row-properties${boy ? ` style:min-row-height="${pt(boy)}"` : ''} fo:keep-together="always"/>`)}">`;
            for (const h of r.hucreler) {
                const k = U.kenarlar(t, r.satir, h, ri, iz.satirlar.length, n, icte), say = h.son - h.bas;
                if (h.devam) { x += '<table:covered-table-cell/>'.repeat(say); continue; }
                const w = gen.slice(h.bas, h.son).reduce((a, c) => a + c, 0), bl = h.bos ? [] : U.hucreBloklari(h.hucre);
                x += `<table:table-cell table:style-name="${cx.stil.al('table-cell', `<style:table-cell-properties fo:padding="0pt"${kenarNit('top', k.ust)}${kenarNit('bottom', k.alt)}${kenarNit('left', k.sol)}${kenarNit('right', k.sag)}/>`)}"${say > 1 ? ` table:number-columns-spanned="${say}"` : ''}${h.rowSpan > 1 ? ` table:number-rows-spanned="${h.rowSpan}"` : ''} office:value-type="string">${bl.length ? bloklar(bl, Object.assign({}, cx, { genislik: w }), U.yalnizCerceveliTablo(bl) && !!(k.ust || k.sol)) : '<text:p/>'}</table:table-cell>` + '<table:covered-table-cell/>'.repeat(say - 1);
            }
            x += '</table:table-row>';
        });
        return x + (baslikta ? '</table:table-header-rows>' : '') + '</table:table>';
    }
    function bloklar(l, cx, icte, ilkEk) {
        let x = '', acik = null, kes = false, ek = ilkEk || {};
        const kapat = () => { if (acik) x += '</text:list>'; acik = null; };
        for (const b of l) {
            if (b.type === 'page-break') { kapat(); if (kes) { x += `<text:p text:style-name="${paragrafStili({}, cx, null, { kes: true })}"/>`; } kes = true; continue; }
            const e = Object.assign(kes ? { kes: true } : {}, ek); kes = false; ek = {};
            if (b.type === 'table') { kapat(); x += tablo(b, cx, icte, e); continue; }
            const p = paragraf(b, cx, e);
            if (!p.l) { kapat(); x += p.xml; continue; }
            const g = p.l.grup;
            if (acik !== g) {
                kapat(); const once = cx.sonListe.get(g), id = 'liste' + (++cx.sayac.liste);
                x += `<text:list xml:id="${id}" text:style-name="L${g.no}"${once ? ` text:continue-list="${once}"` : ''}>`; cx.sonListe.set(g, id); acik = g;
            }
            x += `<text:list-item>${p.xml}</text:list-item>`;
        }
        kapat();
        if (kes) x += `<text:p text:style-name="${paragrafStili({}, cx, null, { kes: true })}"/>`;
        return x;
    }
    const listeStili = g => `<text:list-style style:name="L${g.no}">` + (g.madde ? `<text:list-level-style-bullet text:level="1" text:style-name="Im${g.no}" text:bullet-char="${kacis(g.im)}">` : `<text:list-level-style-number text:level="1" text:style-name="Im${g.no}"${g.bicim.on ? ` style:num-prefix="${g.bicim.on}"` : ''}${g.bicim.art ? ` style:num-suffix="${g.bicim.art}"` : ''} style:num-format="${{ decimal: '1', lowerLetter: 'a', upperLetter: 'A', lowerRoman: 'i', upperRoman: 'I' }[g.bicim.fmt]}" text:start-value="${g.basla}">`)
        + `<style:list-level-properties fo:text-align="center" text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-12.5pt" fo:margin-left="25pt"/></style:list-level-properties><style:text-properties${g.madde ? ' fo:font-family="\'Segoe UI Symbol\'"' : ''}${g.renk ? ` fo:color="${g.renk}"` : ''} fo:font-size="12pt"/>` + (g.madde ? '</text:list-level-style-bullet>' : '</text:list-level-style-number>') + '</text:list-style>'
        + `<style:style style:name="Im${g.no}" style:family="text"><style:text-properties fo:font-size="12pt"${g.renk ? ` fo:color="${g.renk}"` : ''}/></style:style>`;

    async function odtYaz(model, ayar = {}) {
        const pp = model.pageProperties, o = U.sayfaOlculeri(pp), zip = new window.JSZip(), liste = U.listeler(model.elements), resim = await U.resimleriTopla(model, o.ic);
        const ortak = { genislik: o.ic, resim, sayac: { no: 0, tablo: 0, liste: 0 }, resimler: new Set(), sonListe: new Map() };
        const num = U.sayfaNumarasi(model, ayar.sayfaSayisi), ust = model.headerElement, alt = model.footerElement, web = String(model.webId || '').trim();
        const govdeCx = Object.assign({}, ortak, { liste, stil: stilDefteri('G') }), bilgiCx = Object.assign({}, ortak, { stil: stilDefteri('B') });
        const govde = bloklar(model.elements, govdeCx, false, num && num.basla > 1 ? { ana: 'Standard', sayfaNo: num.basla } : {});

        const bilgi = ps => ps.map(p => paragraf(p, bilgiCx).xml).join('');
        const dolu = ps => (ps || []).some(p => U.duzParcalar(p).some(r => r.tur !== 'metin' || r.metin.trim()));
        const ustVar = ust && dolu(ust.paragraphs), gecUst = ustVar && (ust.startPage || 1) > 1, ilkAyri = gecUst || (num && num.ilkteYok);
        const altIc = numarali => {
            const r = num && numarali ? num.bicim : null, [once, sonra] = num ? (num.once.includes('{page}') ? num.once.split('{page}') : [num.once, '']) : [];
            const tek = (nitelik, r2, ic) => `<text:p text:style-name="${bilgiCx.stil.al('paragraph', nitelik + yaziNit(r2), ' style:parent-style-name="Standard"')}">${ic}</text:p>`, bic = r && bilgiCx.stil.al('text', yaziNit(r)), s = ic => `<text:span text:style-name="${bic}">${ic}</text:span>`;
            const ps = (alt && alt.paragraphs || []).filter((p, i, a) => a.length > 1 || U.duzParcalar(p).length);
            return bilgi(ps) + (r ? tek(`<style:paragraph-properties fo:text-align="${{ center: 'center', left: 'start' }[num.yer] || 'end'}"/>`, r, (once ? s(metinYaz(once)) : '') + s('<text:page-number text:select-page="current">1</text:page-number>') + (num.toplam ? s(metinYaz(num.ayrac)) + s('<text:page-count>1</text:page-count>') : '') + ((sonra || '') + num.sonra ? s(metinYaz((sonra || '') + num.sonra)) : '')) : '')
                + (web ? tek('<style:paragraph-properties fo:border-top="0.5pt solid #333333" fo:border-bottom="none" fo:border-left="none" fo:border-right="none" fo:padding-top="2pt"/>', { size: 7, family: VARSAYILAN_YAZI, foreground: '#222222' }, kacis(U.webYazisi(web))) : '');
        };
        const altVar = !!(num || web || (alt && dolu(alt.paragraphs))), altUzaklik = altVar ? U.kirpAltUzaklik(pp) : pp.bottomMargin;
        const ustIc = ustVar ? bilgi(ust.paragraphs) : '';
        const ustX = ustVar ? `<style:header>${ustIc}</style:header>${ilkAyri ? `<style:header-first>${gecUst ? '<text:p/>' : ustIc}</style:header-first>` : ''}` : '';
        const altX = altVar ? `<style:footer>${altIc(true)}</style:footer>${ilkAyri ? `<style:footer-first>${altIc(!num.ilkteYok) || '<text:p/>'}</style:footer-first>` : ''}` : '';
        const ustBoy = ustVar ? Math.max(0, pp.topMargin - Math.min(pp.headerFOffset, pp.topMargin)) : 0, altBoy = altVar ? Math.max(0, pp.bottomMargin - altUzaklik) : 0;
        const varsayilan = `<style:default-style style:family="paragraph"><style:paragraph-properties style:tab-stop-distance="72pt" fo:orphans="0" fo:widows="0"/><style:text-properties fo:font-family="'${VARSAYILAN_YAZI}'" fo:font-size="12pt" fo:language="tr" fo:country="TR"/></style:default-style><style:style style:name="Standard" style:family="paragraph" style:class="text"/>`;
        zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
        zip.file('content.xml', `${XML}<office:document-content ${NS}><office:automatic-styles>${govdeCx.stil.xml}${liste.gruplar.map(listeStili).join('')}<style:style style:name="grResim" style:family="graphic"><style:graphic-properties style:vertical-pos="bottom" style:vertical-rel="baseline" fo:border="none"/></style:style></office:automatic-styles><office:body><office:text>${govde}</office:text></office:body></office:document-content>`);
        zip.file('styles.xml', `${XML}<office:document-styles ${NS}><office:styles>${varsayilan}</office:styles><office:automatic-styles>${bilgiCx.stil.xml}<style:style style:name="grResim" style:family="graphic"><style:graphic-properties style:vertical-pos="bottom" style:vertical-rel="baseline" fo:border="none"/></style:style><style:page-layout style:name="Sayfa1"><style:page-layout-properties fo:page-width="${pt(o.w)}" fo:page-height="${pt(o.h)}" style:print-orientation="${o.yatay ? 'landscape' : 'portrait'}" fo:margin-top="${pt(pp.topMargin - ustBoy)}" fo:margin-bottom="${pt(altVar ? pp.bottomMargin - altBoy : pp.bottomMargin)}" fo:margin-left="${pt(pp.leftMargin)}" fo:margin-right="${pt(pp.rightMargin)}"/>`
            + `<style:header-style>${ustVar ? `<style:header-footer-properties fo:min-height="${pt(ustBoy)}" fo:margin-bottom="0pt" fo:margin-left="0pt" fo:margin-right="0pt"/>` : ''}</style:header-style><style:footer-style>${altVar ? `<style:header-footer-properties fo:min-height="${pt(altBoy)}" fo:margin-top="0pt" fo:margin-left="0pt" fo:margin-right="0pt"/>` : ''}</style:footer-style></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="Sayfa1">${ustX}${altX}</style:master-page></office:master-styles></office:document-styles>`);
        zip.file('meta.xml', `${XML}<office:document-meta ${NS}><office:meta><meta:generator>UDF Belge Editörü</meta:generator></office:meta></office:document-meta>`);
        ortak.resimler.forEach(g => zip.file(`Pictures/resim${g.no}.${g.uz}`, g.b));
        const dosyalar = [['/', 'application/vnd.oasis.opendocument.text'], ['content.xml', 'text/xml'], ['styles.xml', 'text/xml'], ['meta.xml', 'text/xml'], ...[...ortak.resimler].map(g => [`Pictures/resim${g.no}.${g.uz}`, g.mime])];
        zip.file('META-INF/manifest.xml', `${XML}<manifest:manifest xmlns:manifest="${ODF}manifest:1.0" manifest:version="1.3">${dosyalar.map(([y, t]) => `<manifest:file-entry manifest:full-path="${y}" manifest:media-type="${t}"/>`).join('')}</manifest:manifest>`);
        return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.oasis.opendocument.text', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    }

    // ================================================================== okuyucu
    const BIRIM = { pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pc: 12, px: 0.75, '': 1 };
    const olcu = v => { const m = /^(-?[\d.]+)\s*(pt|in|cm|mm|pc|px)?$/.exec(String(v || '').trim()); return m ? m[1] * BIRIM[m[2] || ''] : undefined; };
    const renk = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : null;
    const kenar = v => { if (!v || /none|hidden/.test(v)) return null; const p = v.split(/\s+/), kalin = p.map(olcu).find(x => x > 0) || 0.5; return { kalin: Math.max(0.25, kalin), tur: /dotted/.test(v) ? 'borderStyle-dotted' : /dash/.test(v) ? 'borderStyle-dashed' : '', renk: p.map(renk).find(Boolean) || '' }; };

    async function odtOku(veri) {
        const zip = await U.paketAc(veri, /^content\.xml$/, 'OpenDocument (.odt)');
        const oku = zip.xml, H = U.bosHarita;
        const [icerik, stilX, bildirim] = await Promise.all([oku('content.xml'), oku('styles.xml'), oku('META-INF/manifest.xml').catch(() => null)]);
        if (bildirim && bildirim.getElementsByTagNameNS('*', 'encryption-data').length) throw new Error('Bu ODT belgesi parola korumalı. Parolayı kaldırıp yeniden kaydedin.');
        const govde = cocuk(cocuk(icerik, 'body'), 'text');
        if (!govde) throw new Error('Bu ODF dosyası bir metin belgesi değil.');

        // --- stiller: "aile|ad" → öğe; özellikler ata zincirinden toplanır
        const stiller = H(), varsayilan = H(), listeStilleri = H(), duzenler = H(), analar = H(), yaziTipleri = H();
        for (const kok of [stilX, icerik]) for (const bolum of cocuklar(kok)) for (const s of cocuklar(bolum)) switch (ad(s)) {
            case 'style': stiller[nit(s, 'family') + '|' + nit(s, 'name') + (kok === stilX && ad(bolum) === 'automatic-styles' ? '|b' : '')] = s; break;
            case 'default-style': varsayilan[nit(s, 'family')] = s; break;
            case 'list-style': listeStilleri[nit(s, 'name')] = s; break;
            case 'page-layout': duzenler[nit(s, 'name')] = s; break;
            case 'master-page': analar[nit(s, 'name')] = s; break;
            case 'font-face': yaziTipleri[nit(s, 'name')] = (nit(s, 'font-family') || '').replace(/['"]/g, ''); break;
        }
        const zincirler = new Map(), zincir = (aile, isim, bilgi) => { const anahtar = aile + '|' + isim + (bilgi ? '|b' : ''), hazir = zincirler.get(anahtar); if (hazir) return hazir; const l = [], g = new Set(); zincirler.set(anahtar, l); while (isim && !g.has(isim) && g.size < 100) { g.add(isim); const s = (bilgi && stiller[aile + '|' + isim + '|b']) || stiller[aile + '|' + isim]; if (!s) break; l.unshift(s); isim = nit(s, 'parent-style-name'); } return l; };
        const yazi = (e, taban) => {
            const o = {}; if (!e) return o;
            for (const n of e.attributes) { const v = n.value; switch (n.localName) {
                case 'font-name': o.family = o.family || yaziTipleri[v] || v; break;
                case 'font-family': o.family = v.split(',')[0].replace(/['"]/g, '').trim(); break;
                case 'font-size': o.size = /%$/.test(v) ? (taban || 12) * parseFloat(v) / 100 : olcu(v); break;
                case 'font-weight': o.bold = v === 'bold' || parseInt(v, 10) >= 600; break;
                case 'font-style': o.italic = v !== 'normal'; break;
                case 'color': o.foreground = renk(v); break;
                case 'background-color': o.background = renk(v); break;
                case 'text-underline-style': o.underline = v !== 'none'; break;
                case 'text-line-through-style': o.strikethrough = v !== 'none'; break;
                case 'text-line-through-type': if (v === 'none') o.strikethrough = false; break;
                case 'text-position': { const p = v.split(/\s+/)[0], y = parseFloat(p), sifir = /^0(%|\s|$)/.test(v); o.superscript = !sifir && (p === 'super' || y > 0); o.subscript = !sifir && (p === 'sub' || y < 0); break; }
                case 'text-transform': o.caps = v === 'uppercase'; break; case 'font-variant': if (v === 'small-caps') o.caps = true; break;
                case 'display': o.gizli = v === 'none'; break;
            } }
            if (!o.size) delete o.size; if (o.foreground === null) delete o.foreground;
            return o;
        };
        const yaziTopla = (R, z) => { z.forEach(s => Object.assign(R, yazi(cocuk(s, 'text-properties'), R.size))); return R; };
        const paragrafNit = (o, e) => {
            if (!e) return o; const tum = olcu(nit(e, 'margin'));
            if (tum !== undefined) Object.assign(o, { sol: tum, sag: tum, ust: tum, alt: tum });
            for (const n of e.attributes) { const v = n.value; switch (n.localName) {
                case 'margin-left': if (olcu(v) !== undefined) o.sol = olcu(v); break; case 'margin-right': if (olcu(v) !== undefined) o.sag = olcu(v); break;
                case 'margin-top': if (olcu(v) !== undefined) o.ust = olcu(v); break; case 'margin-bottom': if (olcu(v) !== undefined) o.alt = olcu(v); break;
                case 'text-indent': if (olcu(v) !== undefined) o.ilk = olcu(v); break;
                case 'text-align': o.hiza = { center: 'center', end: 'right', right: 'right', justify: 'justify' }[v] || 'left'; break;
                case 'line-height': if (/%$/.test(v)) { o.satir = parseFloat(v) * 0.12; o.kural = 'auto'; } else if (olcu(v)) { o.satir = olcu(v); o.kural = 'exact'; } else delete o.satir; break;
                case 'line-height-at-least': o.satir = olcu(v); o.kural = 'atLeast'; break;
                case 'break-before': o.kes = v === 'page'; break; case 'break-after': o.kesSonra = v === 'page'; break;
                case 'background-color': o.zemin = renk(v); break;
                case 'contextual-spacing': o.baglam = v === 'true'; break;
                case 'tab-stop-distance': o.vs = olcu(v); break;
            } }
            const t = cocuk(e, 'tab-stops'); if (t) o.sekme = cocuklar(t, 'tab-stop').map(s => ({ yer: olcu(nit(s, 'position')) || 0, tur: { right: 'right', center: 'center', char: 'right' }[nit(s, 'type')] || 'left' }));
            return o;
        };

        // --- resimler
        const resimler = H();
        for (const f of zip.adlar) if (/^(Pictures|media)\/|^[^/]+\.(png|jpe?g|gif|bmp)$/i.test(f)) { const b = await zip.bayt(f), g = U.resimBilgisi(b); if (g) resimler[f] = Object.assign({ b64: U.yazB64(b) }, g); }

        // --- listeler
        const udfSayac = H(), sayaclar = H(), sonSayac = H(); let listeSira = 0;
        const duzey = (stil, d) => cocuklar(listeStilleri[stil]).find(l => +nit(l, 'level') === d);
        function listeGez(e, k, bilgi, ust) {
            const stil = nit(e, 'style-name') || (ust && ust.stil), d = ust ? ust.d + 1 : 1, devam = nit(e, 'continue-list'), kimlik = nit(e, 'id') || 'i' + (++listeSira);
            let s;
            if (ust) s = ust.s; else if (devam && sayaclar[devam]) s = sayaclar[devam]; else if (nit(e, 'continue-numbering') === 'true' && sonSayac[stil]) s = sonSayac[stil]; else s = { no: ++listeSira, v: H() };
            if (!ust) { sayaclar[kimlik] = s; sonSayac[stil] = s; } else { delete s.v[d]; }
            const l = [], cx = { stil, d, s };
            for (const o of cocuklar(e)) {
                const baslik = ad(o) === 'list-header'; if (ad(o) !== 'list-item' && !baslik) continue;
                const b = nit(o, 'start-value'); if (b !== null) s.v[d] = U.sinirli(b, 1e6) - 1;
                let ilk = !baslik;
                for (const c of cocuklar(o)) {
                    if (ad(c) === 'list') l.push(...listeGez(c, k, bilgi, cx));
                    else if (ad(c) === 'p' || ad(c) === 'h') { l.push(...paragraf(c, Object.assign({}, k, { liste: cx, imli: ilk }))); ilk = false; }
                    else l.push(...bloklar(c.parentNode === o ? { firstElementChild: null, tek: c } : c, k));
                }
            }
            return l;
        }
        function numara(L, imli) {
            const e = duzey(L.stil, L.d); if (!e) return null;
            const hz = cocuk(cocuk(e, 'list-level-properties'), 'list-level-label-alignment'), eski = cocuk(e, 'list-level-properties'), p = {};
            if (hz) { p.sol = olcu(nit(hz, 'margin-left')) || 0; p.ilk = olcu(nit(hz, 'text-indent')) || 0; const t = olcu(nit(hz, 'list-tab-stop-position')); if (t !== undefined) p.sekme = [{ yer: t, tur: 'left' }]; }
            else if (eski) { const b = olcu(nit(eski, 'space-before')) || 0, w = olcu(nit(eski, 'min-label-width')) || 0; p.sol = b + w; p.ilk = -w; }
            const r = Object.assign({}, yaziTopla({}, zincir('text', nit(e, 'style-name'))), yazi(cocuk(e, 'text-properties')));
            if (!imli) return { p, bos: true };
            const madde = ad(e) !== 'list-level-style-number', bas = +(nit(e, 'start-value') || 1), v = L.s.v;
            v[L.d] = v[L.d] === undefined ? bas : v[L.d] + 1; Object.keys(v).forEach(i => { if (+i > L.d) delete v[i]; });
            const l = { p, r, ek: hz ? { space: 'space', nothing: 'nothing' }[nit(hz, 'label-followed-by')] || 'tab' : 'tab' };
            if (madde) { const g = nit(e, 'bullet-char') || '•'; return { l, madde, metin: g, tur: U.imTuru(g), sayi: 1, id: '' }; }
            const FMT = { 1: 'decimal', a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' }, bicim = x => { const f = FMT[nit(x, 'num-format')]; return !f ? null : f; };
            const f = bicim(e), on = nit(e, 'num-prefix') || '', art = nit(e, 'num-suffix') || '', goster = Math.min(L.d, +(nit(e, 'display-levels') || 1)), yaz = (x, n) => { const g = bicim(x); return !g ? '' : C.formatNumberMarker(U.sayiTuru(g, '', '.'), n).slice(0, -1); };
            const parca = []; for (let i = L.d - goster + 1; i <= L.d; i++) { const x = duzey(L.stil, i); if (x) parca.push(yaz(x, v[i] === undefined ? 1 : v[i])); }
            return { l, madde, metin: f ? on + parca.filter(Boolean).join('.') + art : '', tur: goster === 1 && f ? U.sayiTuru(f, on, art) : '', sayi: v[L.d], id: L.s.no + '-' + L.d };
        }

        // --- paragraf
        const notlar = [];
        // Tekrar sayıları iç içe tablolarda çarpılır: açılan hücrelerin toplam yükü belge başına sınırlıdır.
        // Süre sınırı, hesaba katılmamış her çoğaltmayı da keser; okuma tek seferde yürüdüğü için sekme ondan uzun kilitlenmez.
        let butce = Math.min(5e6, 1e6 + 20 * icerik.getElementsByTagName('*').length); /* gerçekten uzun belge elenmez */ const bitis = Date.now() + 30000, harca = n => { butce -= n; if (butce < 0 || Date.now() > bitis) throw new Error('Belgedeki tablolar güvenle açılamayacak kadar büyük.'); };
        function paragraf(e, k) {
            harca(0);
            const isim = nit(e, 'style-name'), z = zincir('paragraph', isim, k.bilgi), o = {}, v = varsayilan.paragraph;
            paragrafNit(o, cocuk(v, 'paragraph-properties')); const R = yaziTopla({ family: VARSAYILAN_YAZI, size: 12 }, v ? [v] : []);
            let L = k.liste; const kendi = z.map(s => nit(s, 'list-style-name')).filter(x => x !== null).pop();
            if (!L && kendi && ad(e) === 'h') L = { stil: kendi, d: +(nit(e, 'outline-level') || 1), s: (sonSayac[kendi] = sonSayac[kendi] || { no: ++listeSira, v: H() }) };
            const N = L && L.stil ? numara(kendi && k.liste && listeStilleri[kendi] && !listeStilleri[L.stil] ? Object.assign({}, L, { stil: kendi }) : L, k.imli !== false) : null;
            z.forEach(s => paragrafNit(o, cocuk(s, 'paragraph-properties'))); yaziTopla(R, z);
            if (N) { const P = N.p || N.l.p, son = z.length ? cocuk(z[z.length - 1], 'paragraph-properties') : null; if (!son || nit(son, 'margin-left') === null && nit(son, 'margin') === null) o.sol = P.sol; if (!son || nit(son, 'text-indent') === null) o.ilk = N.bos ? 0 : P.ilk; if (P.sekme && !o.sekme) o.sekme = P.sekme; }
            const m = U.akis(o, k), ekBlok = []; let onBosluk = true;
            const yaz = (t, f) => { t = t.replace(/[\t\r\n ]+/g, ' '); if (onBosluk) t = t.replace(/^ /, ''); if (!t) return; onBosluk = / $/.test(t); m.koy(f.caps ? t.toLocaleUpperCase('tr-TR') : t, f); };
            const ic = (n, f) => {
                for (let c = n.firstChild; c; c = c.nextSibling) {
                    if (c.nodeType === 3 || c.nodeType === 4) { yaz(c.nodeValue, f); continue; }
                    if (c.nodeType !== 1) continue;
                    switch (ad(c)) {
                        case 'span': { const g = yaziTopla(Object.assign({}, f), zincir('text', nit(c, 'style-name'), k.bilgi)); if (!g.gizli) ic(c, g); break; }
                        case 's': { const say = Math.min(500, U.sinirli(nit(c, 'c') || 1, 500)); harca(say / 50); m.koy(' '.repeat(say), f); } onBosluk = false; break;
                        case 'tab': m.koy('\t', f); onBosluk = false; break;
                        case 'line-break': m.bol('satir'); onBosluk = true; break;
                        case 'soft-page-break': case 'annotation': case 'annotation-end': case 'bookmark': case 'bookmark-start': case 'bookmark-end': case 'change': case 'change-start': case 'change-end': case 'sequence-decls': break;
                        case 'page-number': m.koy('', f, { _alan: 'sayfa' }); onBosluk = false; break;
                        case 'page-count': m.koy('', f, { _alan: 'toplam' }); onBosluk = false; break;
                        case 'note': notlar.push(cocuk(c, 'note-body')); m.koy(String(notlar.length), Object.assign({}, f, { superscript: true })); break;
                        case 'frame': cizim(c, f); onBosluk = false; break;
                        case 'a': case 'ruby': case 'ruby-base': case 'meta': case 'meta-field': ic(c, f); break;
                        case 'custom-shape': case 'g': case 'rect': cocuklar(c).forEach(x => /^(p|list|table)$/.test(ad(x)) ? ekBlok.push(...bloklar({ tek: x }, k)) : ad(x) === 'frame' && cizim(x, f)); break;
                        default: if (!/^(event-listeners|glue-point|enhanced-geometry|title|desc)$/.test(ad(c))) ic(c, f);
                    }
                }
            };
            const cizim = (c, f) => {
                const r = cocuklar(c, 'image').map(x => resimler[(nit(x, 'href') || '').replace(/^\.\//, '')]).find(Boolean), kutu = cocuk(c, 'text-box'), d = cocuk(c, 'desc');
                if (r || (d && /^UDF-BARKOD:/.test(d.textContent))) m.resim(r, olcu(nit(c, 'width')), olcu(nit(c, 'height')), f, d && d.textContent); else if (kutu) ekBlok.push(...bloklar(kutu, k));
            };
            ic(e, R);
            const cikti = m.bitti(), son = cikti[cikti.length - 1].runs, sr = son[son.length - 1];
            if (sr && / $/.test(sr.text) && !cocuk(e, 's') && onBosluk && cikti.length === 1 && son.length && !/\S/.test(sr.text) && son.length === 1) son.pop();
            const l = U.paragrafYap(cikti, o, R, N && !N.bos ? N : null, { varsSekme: o.vs || 35.4, udfSayac, duzey: L ? L.d - 1 : 0, stilId: isim, zemin: k.zemin, bilgi: k.bilgi, bolumSonu: o.kesSonra });
            return l.concat(ekBlok);
        }

        // --- tablo
        function tablo(e, k) {
            const nz = (aile, x, oz) => { const o = H(); zincir(aile, nit(x, 'style-name'), k.bilgi).forEach(s => { const p = cocuk(s, oz); if (p) for (const n of p.attributes) o[n.localName] = n.value; }); return o; };
            const T = nz('table', e, 'table-properties'), genler = [], satirlar = [], sutunVars = [];
            const topla = (x, baslik) => cocuklar(x).forEach(c => { const a = ad(c); if (a === 'table-column') { const w = olcu(nz('table-column', c, 'table-column-properties')['column-width']) || 0; for (let i = Math.min(200, +(nit(c, 'number-columns-repeated') || 1)); i > 0; i--) { harca(1); if (genler.length <= 250) genler.push(w); sutunVars.push(nit(c, 'default-cell-style-name')); } } else if (a === 'table-row') { for (let i = Math.min(200, +(nit(c, 'number-rows-repeated') || 1)); i > 0; i--) { harca(1); satirlar.push({ e: c, baslik }); } } else if (/^table-(header-)?(columns|rows|column-group|row-group)$/.test(a)) topla(c, baslik || a === 'table-header-rows'); });
            topla(e, false);
            const n = genler.length || 1; if (!satirlar.length) return [];
            if (n > 250) throw new Error('Belgedeki bir tablo desteklenenden çok sütun içeriyor.');
            harca(satirlar.length * n / 10); // ızgara, hücresi olmayan satırlarda da baştan sona gezilir
            if (genler.some(g => !(g > 0))) { const rel = []; cocuklar(e, 'table-column').forEach(c => { const v = parseFloat(nz('table-column', c, 'table-column-properties')['rel-column-width']) || 0; for (let i = Math.min(200, +(nit(c, 'number-columns-repeated') || 1)); i > 0 && rel.length < n; i--) rel.push(v); }); for (let i = 0; i < n; i++) genler[i] = rel.every(v => v > 0) ? rel[i] : genler[i] || 100; }
            const toplam = genler.reduce((a, b) => a + b, 0), genislik = olcu(T.width) || (toplam > 30 ? toplam : k.genislik);
            const izle = new Map(), rows = satirlar.map(({ e: tr, baslik }, ri) => {
                const cells = []; let c = 0; harca(1 + tr.childElementCount / 10);
                cocuklar(tr).forEach(x => {
                    if (c >= n) return; const a = ad(x); if (a !== 'table-cell' && a !== 'covered-table-cell') return;
                    const yuk = a === 'covered-table-cell' ? 1 : 1 + x.getElementsByTagName('*').length + x.textContent.length / 50;
                    for (let t = Math.min(200, +(nit(x, 'number-columns-repeated') || 1)); t > 0 && c < n; t--, c++) {
                        harca(yuk); if (a === 'covered-table-cell') continue;
                        const o = H(); zincir('table-cell', nit(x, 'style-name') || sutunVars[c], k.bilgi).forEach(s => { const p = cocuk(s, 'table-cell-properties'); if (p) for (const q of p.attributes) o[q.localName] = q.value; });
                        const al = y => o['border-' + y] !== undefined ? kenar(o['border-' + y]) : kenar(o.border), cs = Math.max(1, Math.min(n - c, U.sinirli(nit(x, 'number-columns-spanned'), 250))), rs = Math.max(1, Math.min(satirlar.length - ri, U.sinirli(nit(x, 'number-rows-spanned'), 1e4)));
                        harca(rs * cs / 10);
                        const _k = { top: al('top'), bottom: al('bottom'), left: al('left'), right: al('right') };
                        const h = U.yeniHucre({ colSpan: cs, rowSpan: rs, blocks: bloklar(x, Object.assign({}, k, { icte: true, cerceveli: Object.values(_k).some(Boolean), zemin: renk(o['background-color']) || k.zemin, liste: null })).filter(b => b.type !== 'page-break') });
                        h._k = _k; cells.push(h); for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) izle.set((ri + i) + '|' + (c + j), h);
                    }
                });
                return { type: 'row', rowType: baslik ? 'headerRow' : 'dataRow', height: yuv(olcu(nz('table-row', tr, 'table-row-properties')['min-row-height']) || olcu(nz('table-row', tr, 'table-row-properties')['row-height']) || 0), border: '', borderWidth: 0, columnSpans: [], cells };
            });
            U.ortakKenarlar(izle, rows.length, n); // LibreOffice ortak kenarı yalnız bir hücreye yazar
            const t = U.tabloKenarligi(U.yeniTablo({ columnCount: n, columnSpans: genler.map(g => Math.max(1, Math.round(g))), rows }), k.cerceveli);
            const tam = /^(margins|)$/.test(T.align || '') , yerli = tam && !olcu(T['margin-left']) ? t : U.tabloyuYerlestir(t, genislik, { yer: T.align, girinti: olcu(T['margin-left']) || 0, kullanilir: k.icte ? 0 : k.genislik });
            return (T['break-before'] === 'page' && !k.icte ? [{ type: 'page-break' }] : []).concat([yerli], T['break-after'] === 'page' && !k.icte ? [{ type: 'page-break' }] : []);
        }
        function bloklar(e, k) {
            harca(0);
            const l = [];
            for (const c of e.tek ? [e.tek] : cocuklar(e)) switch (ad(c)) {
                case 'p': case 'h': l.push(...paragraf(c, k)); break;
                case 'list': l.push(...listeGez(c, k, k.bilgi)); break;
                case 'table': l.push(...tablo(c, k)); break;
                case 'section': case 'index-body': case 'index-title': case 'table-of-content': case 'alphabetical-index': case 'bibliography': case 'illustration-index': case 'user-index': case 'note-body': case 'numbered-paragraph': l.push(...bloklar(c, k)); break;
                case 'frame': case 'custom-shape': { const y = c.ownerDocument.createElement('p'); y.appendChild(c.cloneNode(true)); l.push(...paragraf(y, k)); break; }
            }
            return l;
        }

        // --- sayfa
        const ilkP = govde.getElementsByTagNameNS('*', 'p')[0], anaAdi = zincir('paragraph', nit(ilkP, 'style-name')).map(s => nit(s, 'master-page-name')).filter(Boolean).pop();
        const ana = analar[anaAdi] || analar.Standard || Object.values(analar)[0], duzen = ana && duzenler[nit(ana, 'page-layout-name')], S = cocuk(duzen, 'page-layout-properties');
        const w = olcu(nit(S, 'page-width')) || 595.28, h = olcu(nit(S, 'page-height')) || 841.89, tum = olcu(nit(S, 'margin')), kb = y => olcu(nit(S, 'margin-' + y)) ?? tum ?? 56.7;
        const bolge = tur => { const p = cocuk(cocuk(duzen, tur + '-style'), 'header-footer-properties'), e = ana && cocuk(ana, tur); return e && nit(e, 'display') !== 'false' ? { e, ilk: cocuk(ana, tur + '-first'), boy: olcu(nit(p, 'min-height')) ?? olcu(nit(p, 'height')) ?? 14, ara: nit(p, 'min-height') !== null ? 0 : olcu(nit(p, tur === 'header' ? 'margin-bottom' : 'margin-top')) || 0 } : null; };
        const ub = bolge('header'), ab = bolge('footer'), sol = kb('left'), sag = kb('right');
        const sayfa = { paperOrientation: w > h ? 2 : 1, leftMargin: sol, rightMargin: sag, topMargin: kb('top') + (ub ? ub.boy + ub.ara : 0), bottomMargin: kb('bottom') + (ab ? ab.boy + ab.ara : 0), headerFOffset: ub ? kb('top') : 15, footerFOffset: ab ? kb('bottom') : 20 };
        if (U.kagitBoyu(w, h)) sayfa.kagit = U.kagitBoyu(w, h);
        const k = { genislik: w - sol - sag }, elements = U.baglamAraligi(bloklar(govde, k));
        if (notlar.length) { elements.push(U.yeniParagraf({ runs: [U.yeniParca({ text: '____________________', size: 10 })] })); notlar.slice().forEach((x, i) => { const b = bloklar(x, k).filter(p => p.type === 'paragraph'); if (b[0]) b[0].runs.unshift(U.yeniParca({ text: (i + 1) + ' ', superscript: true, size: 10 })); elements.push(...b); }); }
        if (elements[0] && elements[0].type === 'page-break') elements.shift();
        const dolu = l => l.some(p => p.runs.some(r => (r.text || '').trim() || r.imageData || r.barcodeData || r._alan)), bk = { genislik: k.genislik, bilgi: true }, cevir = e => e ? U.duzlestir(bloklar(e, bk)) : [];
        let ust = null, alt = null, webId = '';
        if (ub) { const p = cevir(ub.e); if (dolu(p)) { ust = U.bilgiBolumu('header', p, ub.ilk && !dolu(cevir(ub.ilk)) ? 2 : 1); U.alanlariYaz(p); } }
        if (ab) {
            const p = cevir(ab.e);
            if (dolu(p)) { alt = U.bilgiBolumu('footer', p, 1); webId = U.webAyikla(alt); const basla = zincir('paragraph', nit(ilkP, 'style-name')).map(s => +nit(cocuk(s, 'paragraph-properties'), 'page-number') || 0).pop() || 1; U.numaraAyikla(alt, !!ab.ilk && !cevir(ab.ilk).some(q => q.runs.some(r => r._alan)), basla); }
        }
        U.gez(elements, p => U.alanlariYaz([p]));
        return U.yeniModel(elements, sayfa, ust, alt, webId);
    }
    Object.assign(D, { odtYaz, odtOku });
})(window);
