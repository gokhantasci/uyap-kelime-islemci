/**
 * UkiDonusum — HTML okuyucu. Word, LibreOffice, e-posta ve web sayfalarından kaydedilmiş HTML'i ortak belge modeline çevirir.
 * Belge, betik çalıştırmayan ve ağa çıkmayan yalıtılmış bir çerçevede çizilir; biçimler tarayıcının hesapladığı değerlerden okunur.
 */
(function (window, document) {
    'use strict';
    const D = window.UkiDonusum, U = D._, { C, yuv, VARSAYILAN_YAZI } = U;
    const PX = 0.75, ISARET = 'UDF Belge Editörü';

    const renkOku = v => { const m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(v || ''); if (m) return m[4] !== undefined && +m[4] === 0 ? null : '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join(''); return /^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : null; };
    const olcu = v => { const m = /^(-?[\d.]+)\s*(px|pt|cm|mm|in|pc)?$/.exec(String(v || '').trim()); return m ? m[1] * ({ px: PX, pt: 1, cm: 72 / 2.54, mm: 72 / 25.4, in: 72, pc: 12 }[m[2]] || PX) : 0; };

    /** Etkin içeriği ayıklar; stil ve gömülü resim kalır, dış adres kalmaz. */
    function temizle(ham) {
        const d = new window.DOMParser().parseFromString(ham, 'text/html');
        d.querySelectorAll('script,iframe,frame,object,embed,applet,link,base,noscript,template,form>input[type=hidden],audio,video,meta[http-equiv]').forEach(e => e.remove());
        d.querySelectorAll('*').forEach(e => { for (const a of Array.from(e.attributes)) if (/^on|^(src|srcset|href|xlink:href|background|poster|action|formaction|ping|data)$/i.test(a.name) && !(a.name === 'src' && /^data:image\/(png|jpe?g|gif|bmp);base64,/i.test(a.value))) e.removeAttribute(a.name); });
        return d;
    }
    async function cerceve(d, genislik) {
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-same-origin'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
        f.style.cssText = `position:fixed;left:-20000px;top:0;width:${Math.round(genislik / PX)}px;height:1000px;border:0;visibility:hidden`;
        const kural = d.createElement('meta'); kural.setAttribute('http-equiv', 'Content-Security-Policy'); kural.setAttribute('content', "default-src 'none'; style-src 'unsafe-inline'; img-src data:"); d.head.insertBefore(kural, d.head.firstChild);
        const ek = d.createElement('style'); ek.textContent = `html,body{margin:0!important;padding:0!important;width:auto!important;max-width:none!important}`; d.head.appendChild(ek);
        const geldi = new Promise(t => { f.onload = t; setTimeout(t, 8000); });
        f.srcdoc = '<!DOCTYPE html>' + d.documentElement.outerHTML;
        document.body.appendChild(f); await geldi;
        return f;
    }

    const PARAGRAF_DISI = /^(inline|inline-block|inline-flex|inline-table|contents|ruby|none)$/;
    async function htmlOku(ham) {
        if (typeof ham !== 'string') { const b = new Uint8Array(ham), bas = new window.TextDecoder('latin1').decode(b.subarray(0, 2048)), k = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : (/charset\s*=\s*["']?([\w-]+)/i.exec(bas) || [0, 'utf-8'])[1]; try { ham = new window.TextDecoder(k).decode(b); } catch (_) { ham = new window.TextDecoder().decode(b); } }
        const d = temizle(ham), sayfaEl = d.querySelector('[data-udf-sayfa]');
        if (sayfaEl && d.querySelector(`meta[name="generator"][content="${ISARET}"]`)) return kendiHtml(d, sayfaEl);

        if (sayfaEl && d.querySelector('meta[name="generator"][content="UDF Dönüştürücü"]') && sayfaEl.getAttribute('data-udf-sayfa').includes('|')) return masaustuHtml(d, sayfaEl);

        // Sayfa ölçüleri: Word ve LibreOffice @page kuralına yazar
        const css = Array.from(d.querySelectorAll('style')).map(s => s.textContent).join('\n'), sayfa = {}, kural = (/@page\s+(?:WordSection1|Section1)\s*\{([^}]*)\}/i.exec(css) || /@page[^{]*\{([^}]*)\}/i.exec(css) || [0, ''])[1];
        const boy = /size\s*:\s*([\d.]+\w+)\s+([\d.]+\w+)/i.exec(kural), pay = /margin\s*:\s*([^;]+)/i.exec(kural);
        if (boy && olcu(boy[1]) > olcu(boy[2])) sayfa.paperOrientation = 2; else if (/size\s*:[^;]*landscape/i.test(kural)) sayfa.paperOrientation = 2;
        if (pay) { const p = pay[1].trim().split(/\s+/).map(olcu); if (p.length && p.every(v => v >= 0 && v < 300)) Object.assign(sayfa, { topMargin: p[0], rightMargin: p[1] ?? p[0], bottomMargin: p[2] ?? p[0], leftMargin: p[3] ?? p[1] ?? p[0] }); }
        for (const [y, a] of [['left', 'leftMargin'], ['right', 'rightMargin'], ['top', 'topMargin'], ['bottom', 'bottomMargin']]) { const m = new RegExp(`margin-${y}\\s*:\\s*([\\d.]+\\w+)`, 'i').exec(kural); if (m) sayfa[a] = olcu(m[1]); }
        const genislik = (sayfa.paperOrientation === 2 ? 841.89 : 595.28) - (sayfa.leftMargin ?? 56.69) - (sayfa.rightMargin ?? 70.86);

        const f = await cerceve(d, genislik), ic = f.contentDocument, W = f.contentWindow;
        try {
            const govde = ic && ic.body && ic.body.childNodes.length ? ic.body : d.body, hesap = govde === d.body ? e => e.style : e => W.getComputedStyle(e);
            const elements = okuyucu(hesap, genislik).bloklar(govde);
            return U.yeniModel(elements, sayfa);
        } finally { f.remove(); }
    }

    function okuyucu(S, sayfaGen) {
        const udfSayac = U.bosHarita(); let listeNo = 0, derin = 0;
        const blokEtiket = /^(P|DIV|H[1-6]|UL|OL|LI|DL|DT|DD|TABLE|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|NAV|ASIDE|ADDRESS|FIGURE|FIGCAPTION|HR|FORM|FIELDSET|DETAILS|SUMMARY|CENTER)$/;
        const blokMu = e => { const g = S(e).display; return g ? !PARAGRAF_DISI.test(g) : blokEtiket.test(e.tagName); };
        const gizliMi = e => { const s = S(e); return s.display === 'none' || s.visibility === 'hidden' || /mso-hide\s*:\s*all/i.test(e.getAttribute('style') || ''); };
        const yazi = (e, u) => {
            const s = S(e), t = e.tagName, r = Object.assign({}, u), px = parseFloat(s.fontSize), kalin = s.fontWeight;
            const ustAlt = s.verticalAlign === 'super' || t === 'SUP' ? 'superscript' : s.verticalAlign === 'sub' || t === 'SUB' ? 'subscript' : '';
            if (ustAlt) { r.superscript = ustAlt === 'superscript'; r.subscript = !r.superscript; } else if (px) r.size = Math.max(1, Math.round(/pt$/.test(s.fontSize) ? px : px * PX));
            if (kalin) r.bold = kalin === 'bold' || kalin === 'bolder' || parseInt(kalin, 10) >= 600; else if (/^(B|STRONG|TH|H[1-6])$/.test(t)) r.bold = true;
            if (s.fontStyle) r.italic = /italic|oblique/.test(s.fontStyle); else if (/^(I|EM|CITE)$/.test(t)) r.italic = true;
            const cizgi = (s.textDecorationLine || '') + (s.textDecoration || ''); if (/underline/.test(cizgi) || /^(U|INS)$/.test(t)) r.underline = true; if (/line-through/.test(cizgi) || /^(S|STRIKE|DEL)$/.test(t)) r.strikethrough = true;
            if (s.fontFamily) { const a = s.fontFamily.split(',')[0].replace(/['"]/g, '').trim(); r.family = { serif: VARSAYILAN_YAZI, 'sans-serif': 'Arial', monospace: 'Courier New', 'system-ui': 'Arial', '-apple-system': 'Arial' }[a] || a; }
            const on = renkOku(s.color), arka = renkOku(s.backgroundColor); if (on) r.foreground = on === '#000000' ? null : on; if (arka) r.background = arka === '#ffffff' ? null : arka;
            r.caps = s.textTransform === 'uppercase'; r.bosluk = s.whiteSpace || r.bosluk; return r;
        };
        const kenar = (s, y) => { const st = s['border' + y + 'Style'], w = parseFloat(s['border' + y + 'Width']); return !st || /none|hidden/.test(st) || w === 0 ? null : { kalin: Math.max(0.25, yuv((w || 1) * PX)), tur: st === 'dotted' ? 'borderStyle-dotted' : st === 'dashed' ? 'borderStyle-dashed' : '', renk: renkOku(s['border' + y + 'Color']) || '' }; };

        /** kok'un içindeki blokları model bloklarına çevirir. y: { sol, sag, hiza, yazi, liste } — üst öğelerden birikenler. */
        function bloklar(kok, y0) {
            const cikti = []; let m = null, acik = null, sonBosluk = true, ilkSatir = true;
            const y = y0 || { sol: 0, sag: 0, yazi: yazi(kok, { size: 12, family: VARSAYILAN_YAZI }), g: sayfaGen };
            const bitir = zorla => {
                if (!m) { if (!zorla) return; m = U.akis({}, {}); }
                const c = m.bitti(); m = null; sonBosluk = true;
                const son = c[c.length - 1].runs, r = son[son.length - 1]; if (r && !r.imageData && / $/.test(r.text) && !/^pre/.test(acik.yazi.bosluk || '')) { r.text = r.text.replace(/ +$/, ''); if (!r.text) son.pop(); }
                if (!zorla && c.length === 1 && !son.length) return;
                const s = acik.stil, tek = ilkSatir, fs = acik.yazi.size, sat = s && s.lineHeight, satir = !sat || sat === 'normal' ? undefined : /%$/.test(sat) ? fs * parseFloat(sat) / 100 : /^[\d.]+$/.test(sat) ? fs * parseFloat(sat) : olcu(sat);
                const o = { sol: acik.sol, sag: acik.sag, ilk: tek && s ? olcu(s.textIndent) : 0, ust: tek ? acik.ust : 0, alt: 0, hiza: acik.hiza, kes: tek && acik.kes };
                if (satir) { const LS = satir / (fs * 1.15); o.satir = Math.max(1, LS < 1.03 ? 1 : LS) * 12; o.kural = 'auto'; }
                let N = null; if (acik.liste && !acik.liste.yazildi) { acik.liste.yazildi = true; N = acik.liste.N; o.ilk = -12.5; }
                cikti.push(...U.paragrafYap(c, o, acik.yazi, N, { varsSekme: 36, udfSayac, duzey: acik.liste ? acik.liste.d : 0 })); ilkSatir = false;
            };
            const ak = () => m || (m = U.akis({}, {}));
            const metin = (t, r) => {
                if (/^pre|break-spaces/.test(r.bosluk || '')) { t.split(/\r?\n/).forEach((s, i) => { if (i) ak().bol('satir'); ak().koy(s, r); }); sonBosluk = false; return; }
                t = t.replace(/[\t\r\n\f ]+/g, ' '); if (sonBosluk) t = t.replace(/^ /, ''); if (!t) return; sonBosluk = / $/.test(t); ak().koy(r.caps ? t.toLocaleUpperCase('tr-TR') : t, r);
            };
            const gez = (n, ust) => {
                for (let c = n.firstChild; c; c = c.nextSibling) {
                    if (c.nodeType === 3) { metin(c.nodeValue, ust.yazi); continue; }
                    if (c.nodeType !== 1 || /^(STYLE|SCRIPT|TITLE|HEAD|COLGROUP|COL|SELECT|TEXTAREA|SVG|svg)$/.test(c.tagName) || gizliMi(c)) continue;
                    const s = S(c), ham = c.getAttribute('style') || '', T = c.tagName;
                    if (T === 'BR') { if (/page-break-before\s*:\s*always|break-before\s*:\s*page/i.test(ham)) ak().bol('sayfa'); else if (c.nextSibling || m) ak().bol('satir'); sonBosluk = true; continue; }
                    if (T === 'IMG') { const b = /^data:image\/[\w+]+;base64,(.+)$/i.exec(c.getAttribute('src') || ''); if (!b) continue; let g = null; try { g = U.resimBilgisi(U.cozB64(b[1])); } catch (_) { g = null; } if (g) { const w = parseFloat(s.width) || +c.getAttribute('width') || g.w, h = parseFloat(s.height) || +c.getAttribute('height') || (g.w ? g.h * w / g.w : g.h); ak().resim({ b64: b[1], w: g.w, h: g.h }, w * PX, h * PX, ust.yazi, c.getAttribute('alt') || ''); sonBosluk = false; } continue; }
                    const sekme = /mso-tab-count\s*:\s*(\d+)/i.exec(ham); if (sekme) { ak().koy('\t'.repeat(Math.min(50, +sekme[1])), ust.yazi); sonBosluk = true; continue; }
                    if (c.classList.contains('udf-tab') || c.classList.contains('Apple-tab-span')) { ak().koy('\t', ust.yazi); sonBosluk = false; continue; }
                    if (/mso-list\s*:\s*Ignore/i.test(ham)) { const im = c.textContent.replace(/[\s\u00a0]+/g, ' ').trim(); if (im && ust.liste === undefined) { ust.liste = { d: 0, N: imdenNumara(im) }; if (acik) acik.liste = ust.liste; } continue; }
                    const r = yazi(c, ust.yazi);
                    if (T === 'TABLE' || s.display === 'table') { bitir(); cikti.push(...tablo(c, ust, r)); continue; }
                    if (!blokMu(c)) { gez(c, Object.assign({}, ust, { yazi: r })); continue; }
                    // --- yeni blok
                    if (++derin > 400) { derin--; metin(c.textContent, r); continue; }
                    bitir();
                    if (/^(always|page|left|right)$/.test(s.breakBefore || s.pageBreakBefore || '') && cikti.length) cikti.push({ type: 'page-break' });
                    if (T === 'HR') { cikti.push(...U.paragrafYap(((a) => (a.koy('_'.repeat(60), ust.yazi), a.bitti()))(U.akis({}, {})), { hiza: 'center' }, ust.yazi, null, {})); derin--; continue; }
                    const mL = olcu(s.marginLeft), hz = { center: 'center', '-webkit-center': 'center', right: 'right', '-webkit-right': 'right', end: 'right', justify: 'justify', left: 'left', start: 'left', '-webkit-left': 'left' }[s.textAlign] || (c.getAttribute('align') || '').toLowerCase() || (T === 'CENTER' ? 'center' : ust.hiza);
                    const yeni = { sol: ust.sol + (s.marginLeft === 'auto' ? 0 : mL) + olcu(s.paddingLeft), sag: Math.max(0, ust.sag + (s.marginRight === 'auto' ? 0 : olcu(s.marginRight)) + olcu(s.paddingRight)), hiza: ['left', 'center', 'right', 'justify'].includes(hz) ? hz : 'left', yazi: r, stil: s, ust: olcu(s.marginTop), g: ust.g, liste: ust.liste };
                    if (T === 'UL' || T === 'OL') yeni.dizi = { no: ++listeNo, sirali: T === 'OL', n: (parseInt(c.getAttribute('start'), 10) || 1) - 1, d: ust.dizi ? ust.dizi.d + 1 : 0, tur: s.listStyleType || { a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman' }[c.getAttribute('type')] || '' }; else yeni.dizi = ust.dizi;
                    if (T === 'LI') { const L = ust.dizi || { no: 0, d: 0, sirali: false, tur: '' }, v = parseInt(c.getAttribute('value'), 10); L.n = isFinite(v) ? v : (L.n || 0) + 1; const st = s.listStyleType || L.tur; yeni.liste = st === 'none' ? null : { d: L.d, N: liNumarasi(L, st) }; if (!olcu(S(c.parentNode).paddingLeft)) yeni.sol += 25; } else if (!/^(P|DIV|H[1-6]|SPAN)$/.test(T)) yeni.liste = ust.liste;
                    const onceki = acik, oncekiIlk = ilkSatir, adet = cikti.length; acik = yeni; ilkSatir = true;
                    gez(c, yeni); bitir(cikti.length === adet && /^(P|LI|PRE|H[1-6])$/.test(T) && !c.querySelector('table'));
                    // Alt boşluk son paragrafa; komşu üst boşlukla çakışan kısım HTML'de zaten birleşir
                    const alt = olcu(s.marginBottom), son = cikti[cikti.length - 1]; if (alt > 0 && son && son.type === 'paragraph' && cikti.length > adet) son.spaceBelow = Math.max(son.spaceBelow, yuv(alt));
                    const ilk = cikti[adet], once = cikti[adet - 1]; if (ilk && ilk.type === 'paragraph' && once && once.type === 'paragraph') { if (T !== 'P' && yeni.ust > ilk.spaceAbove) ilk.spaceAbove = yuv(yeni.ust); if (once.spaceBelow > 0) ilk.spaceAbove = yuv(Math.max(0, ilk.spaceAbove - once.spaceBelow)); }
                    if (/^(always|page)$/.test(s.breakAfter || s.pageBreakAfter || '')) cikti.push({ type: 'page-break' });
                    acik = onceki; ilkSatir = oncekiIlk; derin--;
                }
            };
            acik = Object.assign({ hiza: 'left', ust: 0, stil: null }, y);
            if (y0 && y0.hucre) { const s = S(kok); acik.stil = s; acik.hiza = { center: 'center', '-webkit-center': 'center', right: 'right', '-webkit-right': 'right', end: 'right', justify: 'justify' }[s.textAlign] || (kok.getAttribute('align') || '').toLowerCase() || y.hiza || 'left'; acik.sol = 0; acik.sag = 0; }
            gez(kok, acik); bitir();
            return cikti;
        }
        const LIS = { 'lower-alpha': 'lowerLetter', 'lower-latin': 'lowerLetter', 'upper-alpha': 'upperLetter', 'upper-latin': 'upperLetter', 'lower-roman': 'lowerRoman', 'upper-roman': 'upperRoman', decimal: 'decimal', 'decimal-leading-zero': 'decimal' };
        function liNumarasi(L, st) {
            const l = { p: {}, r: {}, ek: 'tab' }, f = LIS[st] || (L.sirali && !/disc|circle|square/.test(st) ? 'decimal' : '');
            if (!f) return { l, madde: true, metin: '•', sayi: 1, tur: U.imTuru(st === 'square' ? '■' : '•'), id: '' };
            const tur = U.sayiTuru(f, '', '.'); return { l, madde: false, metin: C.formatNumberMarker(tur, L.n), sayi: L.n, tur, id: 'h' + L.no };
        }
        /** Word'ün HTML'de düz yazıya çevirdiği liste imi ("1.", "a)", "·"). */
        function imdenNumara(im) { const madde = !/[0-9a-zçğıöşü]/i.test(im.replace(/^[o§·]$/, '')), g = { 'o': '○', '§': '▪', '·': '•', 'Ø': '➢', 'ü': '✓', 'v': '❖', 'q': '□' }[im] || im; return { l: { p: {}, r: {}, ek: 'tab' }, madde: madde || g !== im, metin: g, sayi: -1, tur: madde || g !== im ? U.imTuru(g) : '', id: '' }; }

        function tablo(e, ust, r) {
            const satirlar = []; const topla = n => { for (const c of n.children) { if (c.tagName === 'TR') { if (!gizliMi(c)) satirlar.push({ e: c, baslik: n.tagName === 'THEAD' }); } else if (/^(THEAD|TBODY|TFOOT)$/.test(c.tagName)) topla(c); } }; topla(e);
            if (!satirlar.length) return bloklar(e, ust);
            const izle = new Map(), rows = []; let n = 0; const ham = [];
            satirlar.forEach(({ e: tr }, ri) => { let c = 0; const h = []; for (const td of tr.children) { if (!/^T[DH]$/.test(td.tagName) || gizliMi(td)) continue; while (izle.has(ri + '|' + c)) c++; const cs = Math.max(1, U.sinirli(td.getAttribute('colspan'), 250) || 1), rs = Math.max(1, Math.min(satirlar.length - ri, U.sinirli(td.getAttribute('rowspan') || 1, 1e4) || satirlar.length - ri)); if (c + cs > 250) break; const x = { td, c, cs, rs }; for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) izle.set((ri + i) + '|' + (c + j), x); h.push(x); c += cs; n = Math.max(n, c); } ham.push(h); });
            if (!n) return [];
            const gen = new Array(n).fill(0); ham.flat().sort((a, b) => a.cs - b.cs).forEach(x => { const w = (x.td.offsetWidth || olcu(S(x.td).width || x.td.getAttribute('width')) / PX) * PX, var0 = gen.slice(x.c, x.c + x.cs), bos = var0.filter(v => !v).length; if (w > 0 && bos) { const pay = Math.max(1, (w - var0.reduce((a, b) => a + b, 0)) / bos); for (let i = x.c; i < x.c + x.cs; i++) if (!gen[i]) gen[i] = pay; } });
            const dolu = gen.filter(Boolean), ort = dolu.length ? dolu.reduce((a, b) => a + b, 0) / dolu.length : 100; for (let i = 0; i < n; i++) gen[i] = gen[i] || ort;
            const toplam = gen.reduce((a, b) => a + b, 0), ts = S(e), dis = { Top: kenar(ts, 'Top'), Bottom: kenar(ts, 'Bottom'), Left: kenar(ts, 'Left'), Right: kenar(ts, 'Right') }, eskiKenar = !ts.borderTopStyle && +e.getAttribute('border') > 0 ? { kalin: 0.75, tur: '', renk: '' } : null;
            ham.forEach((h, ri) => {
                const cells = h.map(x => {
                    const s = S(x.td), al = (y, k) => kenar(s, y) || (k ? dis[y] : null) || eskiKenar, hr = yazi(x.td, r), w = gen.slice(x.c, x.c + x.cs).reduce((a, b) => a + b, 0);
                    const _k = { top: al('Top', ri === 0), bottom: al('Bottom', ri + x.rs === satirlar.length), left: al('Left', x.c === 0), right: al('Right', x.c + x.cs === n) };
                    const ic = bloklar(x.td, { sol: 0, sag: 0, yazi: Object.assign({}, hr, { background: null }), g: w, hucre: true }).filter(b => b.type !== 'page-break'), zemin = renkOku(s.backgroundColor);
                    if (zemin) U.gez(ic, p => p.runs.forEach(q => { if (!q.background && q.foreground && U.parlaklik(q.foreground) > 200) q.background = zemin; }));
                    const o = U.yeniHucre({ colSpan: x.cs, rowSpan: x.rs, blocks: ic }); o._k = _k; x.o = o; return o;
                });
                rows.push({ type: 'row', rowType: satirlar[ri].baslik ? 'headerRow' : 'dataRow', height: yuv(olcu(satirlar[ri].e.style.height || satirlar[ri].e.getAttribute('height'))), border: '', borderWidth: 0, columnSpans: [], cells });
            });
            const model = new Map(); izle.forEach((v, k) => model.set(k, v.o)); U.ortakKenarlar(model, rows.length, n);
            const t = U.tabloKenarligi(U.yeniTablo({ columnCount: n, columnSpans: gen.map(g => Math.max(1, Math.round(g))), rows })), orta = (e.getAttribute('align') || '').toLowerCase() === 'center' || (e.style.marginLeft === 'auto' && e.style.marginRight === 'auto') || (e.parentNode && /center/.test(S(e.parentNode).textAlign || ''));
            // Genişliği içeriğine göre belirlenen tablo sayfaya yayılır; yalnız açıkça dar olan yerinde tutulur
            const belirli = e.style.width || e.getAttribute('width') || !/^(auto|)$/.test(ts.width || '');
            return [ust.hucre || !belirli || !e.offsetWidth ? t : U.tabloyuYerlestir(t, toplam, { yer: orta ? 'center' : (e.getAttribute('align') || '').toLowerCase(), girinti: Math.max(0, olcu(ts.marginLeft)), kullanilir: ust.g })];
        }
        return { bloklar };
    }

    // ------------------------------------------------------------------ bu editörün yazdığı HTML
    /** Kendi çıktımız editör işaretlemesini taşır; biçim kaybı olmadan kayıt yolundan geçirilir. */
    async function kendiHtml(d, sayfaEl) {
        const s = k => sayfaEl.getAttribute('data-' + k), pp = {}; (s('udf-sayfa') || '').split(',').forEach((v, i) => { pp[['paperOrientation', 'leftMargin', 'rightMargin', 'topMargin', 'bottomMargin', 'headerFOffset', 'footerFOffset'][i]] = parseFloat(v) || 0; });
        const cevir = async e => { const k = document.createElement('div'); k.innerHTML = guvenli(e); return (await D.editordenModel(k, pp, { pageProperties: pp }, true)).elements; };
        const govde = await cevir(sayfaEl.querySelector('.page-body') || sayfaEl), u = sayfaEl.querySelector('.udf-html-ust'), a = sayfaEl.querySelector('.udf-html-alt');
        const ust = u ? U.bilgiBolumu('header', (await cevir(u)).filter(p => p.type === 'paragraph'), +u.getAttribute('data-ilk') || 1) : null; let alt = null;
        if (a) { const no = a.querySelector('[data-numara]'); let n = null; if (no) { try { n = JSON.parse(no.getAttribute('data-numara')); } catch (_) { n = null; } no.remove(); } alt = U.bilgiBolumu('footer', (await cevir(a)).filter(p => p.type === 'paragraph'), 1); if (n && typeof n === 'object') U.sayfaNumarasiKoy(alt, { yer: ['left', 'center', 'right'].includes(n.yer) ? n.yer : 'right', toplam: !!n.toplam, ayrac: String(n.ayrac || ''), once: String(n.once || ''), sonra: String(n.sonra || ''), ilkteYok: !!n.ilkteYok, basla: parseInt(n.basla, 10) || 1, bicim: Object.assign({ size: 11, family: 'Arial' }, typeof n.bicim === 'object' ? n.bicim : null) }); }
        return U.yeniModel(govde, pp, ust, alt, String(s('web') || '').slice(0, 200));
    }
    /** Masaüstü UDF Dönüştürücü'nün HTML'i: değerler data-udf-* niteliklerinde sırayla, | ile ayrılmış ve kaçışlı durur. */
    function masaustuHtml(d, sayfaEl) {
        const coz = v => { try { return decodeURIComponent(v); } catch (_) { return ''; } };
        const al = (e, ad) => { const a = String((e && e.getAttribute('data-udf-' + ad)) || '').split('|').map(coz); return { m: i => a[i] || '', s: i => { const n = parseFloat(a[i]); return Number.isFinite(n) ? n : 0; }, e: i => a[i] === '1' }; };
        const renk = v => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null), oranlar = v => v.split(',').map(parseFloat).filter(Number.isFinite).slice(0, 400), tam = (v, az, cok) => Math.min(cok, Math.max(az, Math.trunc(v) || 0));
        const parca = (b, text, ek) => { const e = al(b, 'r'), r = renk(e.m(8)); return U.yeniParca(Object.assign({ text, family: e.m(0) || VARSAYILAN_YAZI, size: e.s(1) > 0 ? e.s(1) : 12, bold: e.e(2), italic: e.e(3), underline: e.e(4), strikethrough: e.e(5), subscript: e.e(6), superscript: e.e(7), foreground: r === '#000000' ? null : r, background: renk(e.m(9)) }, ek)); };
        const paragraf = p => {
            const e = al(p, 'p'), runs = [];
            const gez = (k, bicim) => k.childNodes.forEach(c => {
                if (c.nodeType === 3) { if (c.data) runs.push(parca(bicim, c.data)); return; }
                if (c.nodeType !== 1 || c.classList.contains('udf-list-marker') || c.tagName === 'BR' || c.hasAttribute('data-udf-yok')) return;
                const b = c.hasAttribute('data-udf-r') ? c : bicim, r = al(b, 'r');
                if (c.classList.contains('udf-tab')) runs.push(parca(b, '\t'));
                else if (c.classList.contains('udf-barcode')) runs.push(parca(b, '\u00b8', { type: 'barcode', barcodeData: r.m(12) }));
                else if (c.tagName === 'IMG') { const g = /^data:image\/[\w+.-]+;base64,(.+)$/s.exec(c.getAttribute('src') || ''); if (g) runs.push(parca(b, '\u00b8', { type: 'image', imageData: g[1], imgWidth: r.s(10) ? r.s(10).toFixed(1) : '', imgHeight: r.s(11) ? r.s(11).toFixed(1) : '' })); } else gez(c, b);
            });
            gez(p, p); if (!runs.length) runs.push(parca(p, ''));
            return U.yeniParagraf({ alignment: ['left', 'center', 'right', 'justify'][tam(e.s(0), 0, 3)], leftIndent: e.s(1), rightIndent: e.s(2), firstLineIndent: e.s(3), hanging: e.s(4), spaceAbove: e.s(5), spaceBelow: e.s(6), lineSpacing: e.s(7), hasTabSet: e.e(8), tabSet: e.m(9), bulleted: e.e(10), bulletType: e.m(11), numbered: e.e(12), numberType: e.m(13), listId: e.m(14), listLevel: Math.max(1, tam(e.s(15), 0, 9)), listColor: renk(e.m(16)) || '', runs });
        };
        const kenar = (e, i) => ({ border: e.m(i), borderColor: renk(e.m(i + 1)) || '', borderStyle: e.m(i + 2), borderSpec: e.m(i + 3), borderWidth: e.s(i + 4) });
        const bloklar = k => Array.from(k.children).flatMap(c => {
            if (c.hasAttribute('data-udf-p')) return (al(c, 'p').e(17) ? [{ type: 'page-break' }] : []).concat(paragraf(c));
            if (!c.hasAttribute('data-udf-t')) return bloklar(c);
            const t = al(c, 't'), satirlar = Array.from(c.children).flatMap(x => (x.tagName === 'TR' ? [x] : Array.from(x.children))).filter(x => x.tagName === 'TR');
            return (t.e(8) ? [{ type: 'page-break' }] : []).concat(U.yeniTablo(Object.assign({ columnCount: tam(t.s(0), 1, 400), columnSpans: oranlar(t.m(1)) }, kenar(t, 2), { rows: satirlar.map(tr => {
                const s = al(tr, 's');
                return { type: 'row', rowType: s.m(0) || 'dataRow', height: s.s(1), border: s.m(2), borderWidth: s.s(3), columnSpans: oranlar(s.m(4)), cells: Array.from(tr.children).filter(x => x.hasAttribute('data-udf-h') && al(x, 'h').m(8) !== 'continue').map(td => { const h = al(td, 'h'); return U.yeniHucre(Object.assign({ colSpan: tam(h.s(0), 1, 400), rowSpan: tam(h.s(1), 1, 10000) }, kenar(h, 2), { blocks: bloklar(td) })); }) };
            }) })));
        });
        const s = al(sayfaEl, 'sayfa'), kagit = U.kagitBoyu(s.s(8), s.s(9)), pp = { paperOrientation: s.e(0) ? 2 : 1, leftMargin: s.s(1), rightMargin: s.s(2), topMargin: s.s(3), bottomMargin: s.s(4), headerFOffset: s.s(5), footerFOffset: s.s(6) };
        if (kagit) pp.kagit = kagit;
        const bolum = (ad, id, tur) => {
            if (!sayfaEl.hasAttribute('data-udf-' + ad)) return null;
            const e = al(sayfaEl, ad), x = document.implementation.createDocument(null, tur, null).documentElement, k = d.getElementById(id);
            x.setAttribute('startPage', String(Math.max(1, tam(e.s(0), 1, 9999))));
            e.m(1).split('&').forEach(c => { const i = c.indexOf('='), n = c.slice(0, i); if (/^pageNumber-\w+$/.test(n)) x.setAttribute(n, coz(c.slice(i + 1))); });
            return Object.assign(C.parseHeaderFooterNode(x, '', tur), { paragraphs: k ? bloklar(k).filter(p => p.type === 'paragraph') : [] });
        };
        const govde = d.getElementById('raw-source');
        return U.yeniModel(govde ? bloklar(govde) : [], pp, bolum('ust', 'raw-header', 'header'), bolum('alt', 'raw-footer', 'footer'), s.m(7).slice(0, 200));
    }
    /** İşaretlemeden yalnız bilinen etiket, sınıf ve veri nitelikleri geçer. Kaynak temizle()'den gelir; stilde dış adres bırakılmaz. */
    function guvenli(e) {
        const k = e.cloneNode(true), IZIN = new Set(['P', 'DIV', 'SPAN', 'TABLE', 'COLGROUP', 'COL', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'IMG', 'BR', 'B', 'I', 'U', 'S', 'SUB', 'SUP']);
        k.querySelectorAll('*').forEach(x => { if (!IZIN.has(x.tagName)) { x.replaceWith(...x.childNodes); return; } for (const a of Array.from(x.attributes)) if (!/^(style|class|colspan|rowspan|width|height|alt|src|data-[\w-]+)$/i.test(a.name) || (a.name === 'style' && /url\s*\(|expression|@import|\\/i.test(a.value))) x.removeAttribute(a.name); });
        return k.innerHTML;
    }
    Object.assign(D, { htmlOku, HTML_ISARET: ISARET });
})(window, document);
