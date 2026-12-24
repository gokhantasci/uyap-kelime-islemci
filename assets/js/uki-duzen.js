/* Seçime ve tabloya uygulanan ek düzenleme komutları: punto adımı, üst/alt simge, vurgu, biçim temizleme,
   harf çevirme; tabloda satır, sütun, hücre birleştirme ve bölme. Her komut tek adımda geri alınır. */
(function () {
    'use strict';
    const ed = () => document.getElementById('editor');
    const uyar = (m) => window.showToast && window.showToast(m, 'info');
    const PUNTOLAR = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
    let sonSecim = null;

    document.addEventListener('selectionchange', () => {
        const s = window.getSelection(), e = ed();
        if (e && s && s.rangeCount && e.contains(s.anchorNode)) sonSecim = s.getRangeAt(0).cloneRange();
    });

    /** Belgedeki son seçimi geri kurar; seçim yoksa null. */
    function secim() {
        const e = ed(), s = window.getSelection();
        if (!e) return null;
        if (s.rangeCount && e.contains(s.anchorNode)) return s.getRangeAt(0);
        if (!sonSecim || !e.contains(sonSecim.startContainer)) return null;
        e.focus({ preventScroll: true });
        s.removeAllRanges();
        s.addRange(sonSecim);
        return sonSecim;
    }

    function uygula(ad, is) {
        const e = ed();
        if (!e) return;
        if (e.getAttribute('contenteditable') === 'false') { uyar('Belge salt okunur açık. Önce “Düzenlemeyi Etkinleştir” düğmesine basın.'); return; }
        const h = window.UkiHistory;
        if (h && h.record) h.record(ad + ' öncesi');
        if (is() === false) return;
        if (h && h.record) h.record(ad);
        e.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function metinler(r) {
        const kok = r.commonAncestorContainer;
        if (kok.nodeType === 3) return [kok];
        const w = document.createTreeWalker(kok, NodeFilter.SHOW_TEXT), o = [];
        while (w.nextNode()) if (r.intersectsNode(w.currentNode) && !w.currentNode.parentElement.closest('[contenteditable="false"]')) o.push(w.currentNode);
        return o;
    }
    const puntosu = (n) => Math.round(parseFloat(getComputedStyle(n.nodeType === 3 ? n.parentElement : n).fontSize) * 0.75 * 10) / 10;

    function seciliyse(is) {
        const r = secim();
        if (!r || r.collapsed) { uyar('Önce metni seçin.'); return; }
        is(r);
    }
    const stil = (ad, s) => seciliyse((r) => uygula(ad, () => window.UkiEditFix.applyInlineStyle(r, s)));

    function puntoAdim(yon) {
        seciliyse((r) => {
            const p = puntosu(metinler(r)[0] || r.startContainer);
            const y = yon > 0 ? PUNTOLAR.find((x) => x > p + 0.2) : PUNTOLAR.slice().reverse().find((x) => x < p - 0.2);
            if (y) uygula('Punto', () => window.UkiEditFix.applyInlineStyle(r, { fontSize: y + 'pt' }));
        });
    }

    function simge(tur) {
        seciliyse((r) => {
            const ilk = metinler(r)[0], var_ = ilk && ilk.parentElement.closest('[data-simge-boy]');
            const boy = var_ ? parseFloat(var_.getAttribute('data-simge-boy')) : puntosu(ilk || r.startContainer);
            const ac = !(var_ && var_.style.verticalAlign === tur);
            uygula(tur === 'super' ? 'Üst simge' : 'Alt simge', () => {
                window.UkiEditFix.applyInlineStyle(r, { verticalAlign: ac ? tur : '', fontSize: (ac ? Math.max(1, boy - 2) : boy) + 'pt' });
                metinler(window.getSelection().getRangeAt(0)).forEach((n) => { const s = n.parentElement; if (ac) s.setAttribute('data-simge-boy', String(boy)); else s.removeAttribute('data-simge-boy'); });
            });
        });
    }

    function temizle() {
        seciliyse((r) => uygula('Biçimi temizle', () => {
            const sade = ['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'font', 'sup', 'sub'];
            metinler(r).forEach((n) => {
                // Yalnız seçili parça sadeleşir: metin, biçim taşıyan üst öğelerinden çıkarılır.
                let t = n;
                if (n === r.endContainer && r.endOffset < n.length) t.splitText(r.endOffset);
                if (n === r.startContainer && r.startOffset > 0) t = n.splitText(r.startOffset);
                if (!t.length) return;
                for (let u = t.parentElement; u && (u.tagName === 'SPAN' || sade.includes(u.tagName.toLowerCase())) && !u.classList.length; u = t.parentElement) {
                    const son = u.cloneNode(false);
                    while (t.nextSibling) son.appendChild(t.nextSibling);
                    u.after(t);
                    if (son.childNodes.length) t.after(son);
                    if (!u.childNodes.length) u.remove();
                }
            });
        }));
    }

    const TR = 'tr-TR';
    const HARF = {
        buyuk: (s) => s.toLocaleUpperCase(TR),
        kucuk: (s) => s.toLocaleLowerCase(TR),
        ilk: (s) => s.toLocaleLowerCase(TR).replace(/(^|[^\p{L}\p{N}’'])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase(TR)),
        cevir: (s) => Array.from(s).map((c) => (c === c.toLocaleUpperCase(TR) ? c.toLocaleLowerCase(TR) : c.toLocaleUpperCase(TR))).join('')
    };
    function harf(tur) {
        seciliyse((r) => uygula('Harf çevir', () => {
            const a = r.startContainer, ao = r.startOffset, b = r.endContainer, bo = r.endOffset;
            metinler(r).forEach((n) => {
                const i = n === a ? ao : 0, j = n === b ? bo : n.length;
                n.nodeValue = n.nodeValue.slice(0, i) + HARF[tur](n.nodeValue.slice(i, j)) + n.nodeValue.slice(j);
            });
            const y = document.createRange(), s = window.getSelection();
            y.setStart(a, Math.min(ao, a.nodeType === 3 ? a.length : a.childNodes.length));
            y.setEnd(b, Math.min(bo, b.nodeType === 3 ? b.length : b.childNodes.length));
            s.removeAllRanges(); s.addRange(y);
        }));
    }

    // ---------------------------------------------------------------- tablo
    const satirlar = (t) => Array.from(t.rows).filter((r) => r.closest('table') === t && !r.classList.contains('pb-spacer') && r.getAttribute('contenteditable') !== 'false');
    /** Birleşik hücreler dahil mantıksal ızgara: g[satır][sütun] = hücre. */
    function izgara(t) {
        const g = [], s = satirlar(t);
        s.forEach((tr, r) => {
            g[r] = g[r] || [];
            let c = 0;
            Array.from(tr.cells).forEach((td) => {
                while (g[r][c]) c++;
                for (let y = 0; y < (td.rowSpan || 1) && r + y < s.length; y++) { g[r + y] = g[r + y] || []; for (let x = 0; x < (td.colSpan || 1); x++) g[r + y][c + x] = td; }
                c += td.colSpan || 1;
            });
        });
        return g;
    }
    const yer = (g, td) => { for (let r = 0; r < g.length; r++) { const c = g[r].indexOf(td); if (c >= 0) return { r, c }; } return null; };
    function bosHucre(ornek) {
        const td = ornek.cloneNode(false);
        td.removeAttribute('rowspan'); td.removeAttribute('colspan');
        const p = ornek.querySelector('p'), y = p ? p.cloneNode(false) : document.createElement('p');
        y.innerHTML = '<br>'; td.appendChild(y);
        return td;
    }
    function agirlik(t, is) {
        const n = Math.max(...izgara(t).map((r) => r.length));
        let a = (t.getAttribute('data-col-spans') || '').split(',').map(Number).filter((x) => x > 0);
        if (is) is(a);
        if (a.length !== n) a = new Array(n).fill(100);
        t.setAttribute('data-col-spans', a.join(',')); t.setAttribute('data-col-count', String(n));
        const top = a.reduce((x, y) => x + y, 0);
        let cg = t.querySelector(':scope > colgroup');
        if (!cg) { cg = document.createElement('colgroup'); t.prepend(cg); }
        cg.replaceChildren(...a.map((v) => { const c = document.createElement('col'); c.style.width = (v / top * 100) + '%'; return c; }));
        satirlar(t).forEach((tr) => tr.removeAttribute('data-col-spans'));
        // Hücrede yazan yüzde genişlik eski sütun sayısına göredir; genişliği artık colgroup belirler.
        izgara(t).forEach((r) => r.forEach((td) => { if (/%$/.test(td.style.width)) td.style.width = ''; }));
    }
    function imlec(td) {
        const r = document.createRange(), s = window.getSelection();
        r.selectNodeContents(td.querySelector('p') || td); r.collapse(true); s.removeAllRanges(); s.addRange(r);
    }
    function tabloda(ad, is) {
        const r = secim(), bas = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer);
        const td = bas && bas.closest('td,th'), t = td && td.closest('table');
        if (!t || !ed().contains(t)) { uyar('Önce imleci tablodaki bir hücreye koyun.'); return; }
        const sonEl = r.endContainer.nodeType === 3 ? r.endContainer.parentElement : r.endContainer;
        let son = sonEl.closest('td,th'); if (!son || son.closest('table') !== t) son = td;
        const g = izgara(t);
        uygula(ad, () => is({ t, td, son, g, a: yer(g, td), b: yer(g, son) }));
    }

    const Tablo = {
        satirEkle: (alt) => tabloda('Satır ekle', ({ t, td, g, a }) => {
            const s = satirlar(t), r = alt ? a.r + td.rowSpan - 1 : a.r, sinir = alt ? r + 1 : r, tr = s[r].cloneNode(false), gor = new Set();
            tr.removeAttribute('data-height'); tr.style.height = '';
            g[r].forEach((h, c) => {
                if (gor.has(h)) return; gor.add(h);
                const y = yer(g, h);
                if (y.r < sinir && y.r + h.rowSpan > sinir) { h.rowSpan += 1; return; }
                const yeni = bosHucre(h); if (h.colSpan > 1) yeni.colSpan = h.colSpan; tr.appendChild(yeni);
            });
            t.removeAttribute('data-row-spans');
            s[r][alt ? 'after' : 'before'](tr); if (tr.cells[0]) imlec(tr.cells[0]);
        }),
        sutunEkle: (sag) => tabloda('Sütun ekle', ({ t, td, g, a }) => {
            const c = sag ? a.c + td.colSpan : a.c, gor = new Set(), s = satirlar(t);
            g.forEach((satir, r) => {
                const sol = satir[c - 1], sagdaki = satir[c];
                if (sol && sol === sagdaki) { if (!gor.has(sol)) { gor.add(sol); sol.colSpan += 1; } return; }
                const ornek = sag ? sol : sagdaki; if (!ornek) return;
                const yeni = bosHucre(ornek); let sonraki = null;
                for (let x = c; x < satir.length; x++) if (satir[x].parentElement === s[r]) { sonraki = satir[x]; break; }
                s[r].insertBefore(yeni, sonraki);
            });
            agirlik(t, (w) => w.splice(c, 0, w[sag ? c - 1 : c] || 100));
        }),
        satirSil: () => tabloda('Satır sil', ({ t, g, a, b }) => {
            const s = satirlar(t), i = a.r, j = Math.max(a.r, b.r);
            if (j - i + 1 >= s.length) { t.remove(); return; }
            const gor = new Set();
            for (let r = i; r <= j; r++) g[r].forEach((h, c) => {
                if (gor.has(h)) return; gor.add(h);
                const y = yer(g, h), son = y.r + h.rowSpan - 1, kalan = h.rowSpan - (Math.min(j, son) - Math.max(i, y.r) + 1);
                if (kalan <= 0) return;
                h.rowSpan = kalan;
                if (y.r >= i) { // hücre silinen satırda başlıyor, aşağıda sürüyor
                    let sonraki = null; for (let x = c + h.colSpan; x < g[j + 1].length; x++) if (g[j + 1][x].parentElement === s[j + 1] && g[j + 1][x] !== h) { sonraki = g[j + 1][x]; break; }
                    s[j + 1].insertBefore(h, sonraki);
                }
            });
            for (let r = i; r <= j; r++) s[r].remove();
            t.removeAttribute('data-row-spans');
            const k = satirlar(t)[Math.min(i, satirlar(t).length - 1)]; if (k && k.cells[0]) imlec(k.cells[0]);
        }),
        sutunSil: () => tabloda('Sütun sil', ({ t, son, g, a, b }) => {
            const i = Math.min(a.c, b.c), j = Math.max(a.c, b.c + son.colSpan - 1), n = g[0].length, gor = new Set();
            if (j - i + 1 >= n) { t.remove(); return; }
            g.forEach((satir) => { for (let c = i; c <= j; c++) { const h = satir[c]; if (!h || gor.has(h)) continue; gor.add(h); const y = yer(g, h), ort = Math.min(j, y.c + h.colSpan - 1) - Math.max(i, y.c) + 1; if (h.colSpan - ort <= 0) h.remove(); else h.colSpan -= ort; } });
            agirlik(t, (w) => w.splice(i, j - i + 1));
            const k = izgara(t)[a.r]; if (k) imlec(k[Math.min(i, k.length - 1)]);
        }),
        birlestir: () => tabloda('Hücreleri birleştir', ({ td, son, g, a, b }) => {
            let r1 = Math.min(a.r, b.r), r2 = Math.max(a.r + td.rowSpan, b.r + son.rowSpan) - 1, c1 = Math.min(a.c, b.c), c2 = Math.max(a.c + td.colSpan, b.c + son.colSpan) - 1;
            if (td === son) { if (!g[a.r][c2 + 1]) { uyar('Birleştirilecek hücreleri seçin.'); return false; } c2 += 1; }
            for (let d = true; d;) { // kısmen giren birleşik hücreler alana katılır
                d = false;
                for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
                    const h = g[r][c]; if (!h) continue; const y = yer(g, h), ys = y.r + h.rowSpan - 1, yc = y.c + h.colSpan - 1;
                    if (y.r < r1 || ys > r2 || y.c < c1 || yc > c2) { r1 = Math.min(r1, y.r); r2 = Math.max(r2, ys); c1 = Math.min(c1, y.c); c2 = Math.max(c2, yc); d = true; }
                }
            }
            const ana = g[r1][c1], gor = new Set([ana]);
            for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
                const h = g[r][c]; if (!h || gor.has(h)) continue; gor.add(h);
                if (h.textContent.trim() || h.querySelector('img,table')) { if (!ana.textContent.trim() && !ana.querySelector('img,table')) ana.replaceChildren(); ana.append(...h.childNodes); }
                h.remove();
            }
            ana.colSpan = c2 - c1 + 1; ana.rowSpan = r2 - r1 + 1; imlec(ana);
        }),
        bol: () => tabloda('Hücreyi böl', ({ t, td, g, a }) => {
            const s = satirlar(t), rs = td.rowSpan, cs = td.colSpan;
            if (rs > 1 || cs > 1) {
                td.rowSpan = 1; td.colSpan = 1;
                for (let r = a.r; r < a.r + rs; r++) {
                    let sonraki = null; for (let x = a.c + cs; x < g[r].length; x++) if (g[r][x].parentElement === s[r]) { sonraki = g[r][x]; break; }
                    for (let c = r === a.r ? 1 : 0; c < cs; c++) s[r].insertBefore(bosHucre(td), sonraki);
                }
                return;
            }
            const gor = new Set(); // tek hücre: sütunu ikiye ayrılır, aynı sütundaki öbür hücreler iki sütunu kaplar
            g.forEach((satir) => { const h = satir[a.c]; if (h && h !== td && !gor.has(h)) { gor.add(h); h.colSpan += 1; } });
            td.after(bosHucre(td));
            agirlik(t, (w) => { const y = (w[a.c] || 100) / 2; w.splice(a.c, 1, y, y); });
        }),
        sil: () => tabloda('Tabloyu sil', ({ t }) => { const p = document.createElement('p'); p.innerHTML = '<br>'; if (!t.nextElementSibling && !t.previousElementSibling) t.after(p); t.remove(); }),
        kenarlik: (var_) => tabloda('Tablo kenarlığı', ({ t, g }) => {
            t.setAttribute('data-border', var_ ? 'borderCell' : 'borderNone');
            new Set(g.flat()).forEach((h) => { h.removeAttribute('data-border'); h.style.border = var_ ? '1px solid #000' : 'none'; });
            satirlar(t).forEach((r) => r.removeAttribute('data-border'));
        }),
        sonrasinaParagraf: () => tabloda('Tablodan sonra paragraf', ({ t }) => { const p = document.createElement('p'); p.innerHTML = '<br>'; t.after(p); imlec(p); })
    };

    /** Satır aralığı 1 = tek; UDF'de LineSpacing bunun bir eksiğidir. */
    function satirAraligi(kat) {
        const r = secim(); if (!r) { uyar('Önce imleci paragrafa koyun.'); return; }
        uygula('Satır aralığı', () => {
            const s = Array.from(ed().querySelectorAll('p')).filter((p) => r.intersectsNode(p));
            s.forEach((p) => { p.setAttribute('data-linespacing', String(Math.round((kat - 1) * 100) / 100)); p.style.lineHeight = String(kat); });
            if (window.UkiCore && window.UkiCore.layoutLines) window.UkiCore.layoutLines(ed());
        });
    }
    async function duzYapistir() {
        let m = '';
        try { m = await navigator.clipboard.readText(); } catch (_) { uyar('Tarayıcı panoyu okumaya izin vermedi. Ctrl+Shift+V ile yalnız metin yapıştırabilirsiniz.'); return; }
        if (!m || !secim()) return;
        ed().focus(); document.execCommand('insertText', false, m);
    }

    // ---------------------------------------------------------------- liste (UDF: paragraf özelliği)
    const MADDE = ['BULLET_TYPE_ELLIPSE', 'BULLET_TYPE_RECTANGLE', 'BULLET_TYPE_RECTANGLE_D', 'BULLET_TYPE_DIAMOND', 'BULLET_TYPE_TRIANGLE', 'BULLET_TYPE_ARROW'];
    const NUMARA = ['NUMBER_TYPE_NUMBER_DOT', 'NUMBER_TYPE_CHAR_SMALL_PARANTHESE', 'NUMBER_TYPE_ROMAN_SMALL_DOT', 'NUMBER_TYPE_NUMBER_PARANTHESE', 'NUMBER_TYPE_CHAR_BIG_DOT', 'NUMBER_TYPE_ROMAN_BIG_DOT'];
    const LISTE = 'p[data-bulleted="true"],p[data-numbered="true"]';
    const listede = (p) => !!p && p.matches && p.matches(LISTE);
    const duzey = (p) => parseInt(p.getAttribute('data-listlevel'), 10) || 1;
    const secilenler = () => { const r = secim(); return r ? Array.from(ed().querySelectorAll('p')).filter((p) => r.intersectsNode(p)) : []; };
    function kaydir(p, pt) {
        const li = Math.max(0, (parseFloat(p.getAttribute('data-li')) || 0) + pt);
        p.setAttribute('data-li', String(li)); p.style.marginLeft = li + 'pt';
    }
    /** Aynı düzeyde, araya üst düzey veya düz paragraf girmeden önce gelen maddenin liste numarası; yoksa yeni numara. */
    function listeNo(p, d, tur) {
        for (let o = p.previousElementSibling; o; o = o.previousElementSibling) {
            if (o.classList.contains('pb-spacer')) continue;
            if (!listede(o) || duzey(o) < d) break;
            if (duzey(o) === d) { if (o.hasAttribute('data-' + tur)) return o.getAttribute('data-listid') || '1'; break; }
        }
        return String(1 + Math.max(0, ...Array.from(ed().querySelectorAll('[data-listid]'), (x) => parseInt(x.getAttribute('data-listid'), 10) || 0)));
    }
    function kaldir(p) {
        if (!listede(p)) return;
        kaydir(p, -25 * duzey(p));
        ['bulleted', 'numbered', 'bullettype', 'numbertype', 'listid', 'listlevel', 'listcolor'].forEach((k) => p.removeAttribute('data-' + k));
        p.querySelectorAll('.udf-list-marker').forEach((m) => m.remove());
        if (!p.childNodes.length) p.innerHTML = '<br>';
    }
    /** Bütün maddelerin imini ve sayısını belge sırasına göre yeniler. */
    function imleriYenile() {
        const say = {}, C = window.UkiCore;
        ed().querySelectorAll(LISTE).forEach((p) => {
            const sayili = p.getAttribute('data-numbered') === 'true' && p.getAttribute('data-bulleted') !== 'true';
            const k = p.getAttribute('data-listid') || 'lvl_' + duzey(p);
            const y = sayili ? C.formatNumberMarker(p.getAttribute('data-numbertype'), (say[k] = (say[k] || 0) + 1)) : C.formatBulletGlyph(p.getAttribute('data-bullettype'));
            const l = p.querySelectorAll('.udf-list-marker'); let m = l[0];
            for (let i = 1; i < l.length; i++) l[i].remove();
            if (!m) {
                m = document.createElement('span'); m.className = 'udf-list-marker'; m.setAttribute('contenteditable', 'false');
                m.style.cssText = 'user-select:none;display:inline-block;width:25pt;margin-left:-25pt;text-indent:0;text-align:center;white-space:nowrap;font-size:12pt;line-height:0;';
            }
            if (p.firstChild !== m) p.prepend(m);
            if (m.textContent !== y) m.textContent = y;
        });
    }
    function liste(tur, tip) {
        const s = secilenler(); if (!s.length) { uyar('Önce imleci paragrafa koyun.'); return; }
        const kaldirilsin = !tip && s.every((p) => p.getAttribute('data-' + tur) === 'true');
        uygula(tur === 'numbered' ? 'Numaralandırma' : 'Madde işareti', () => {
            s.forEach((p) => {
                if (kaldirilsin) { kaldir(p); return; }
                const d = listede(p) ? duzey(p) : 1; if (!listede(p)) kaydir(p, 25);
                ['bulleted', 'numbered', 'bullettype', 'numbertype', 'listid'].forEach((k) => p.removeAttribute('data-' + k));
                p.setAttribute('data-' + tur, 'true'); p.setAttribute('data-listlevel', String(d));
                p.setAttribute(tur === 'numbered' ? 'data-numbertype' : 'data-bullettype', tip || (tur === 'numbered' ? NUMARA : MADDE)[(d - 1) % 6]);
                p.setAttribute('data-listid', listeNo(p, d, tur));
                // UYAP imi asılı girintide çizer; ilk satır girintisi imle çakışır.
                p.setAttribute('data-fli', '0.0'); p.setAttribute('data-hanging', '0.0'); p.style.textIndent = '';
            });
            imleriYenile();
        });
    }
    function listeDuzeyi(yon) {
        const s = secilenler().filter(listede); if (!s.length) { uyar('Önce imleci bir maddeye koyun.'); return; }
        uygula('Liste düzeyi', () => {
            s.forEach((p) => {
                const d = Math.min(6, Math.max(1, duzey(p) + yon)); if (d === duzey(p)) return;
                const tur = p.getAttribute('data-numbered') === 'true' ? 'numbered' : 'bulleted';
                kaydir(p, 25 * yon); p.setAttribute('data-listlevel', String(d)); p.removeAttribute('data-listid');
                p.setAttribute('data-listid', listeNo(p, d, tur));
                p.setAttribute(tur === 'numbered' ? 'data-numbertype' : 'data-bullettype', (tur === 'numbered' ? NUMARA : MADDE)[d - 1]);
            });
            imleriYenile();
        });
    }
    document.addEventListener('DOMContentLoaded', () => {
        const e = ed(); if (!e) return;
        // Boş maddede Enter ve madde başında Geri tuşu listeden çıkarır.
        e.addEventListener('keydown', (o) => {
            if ((o.key !== 'Enter' && o.key !== 'Backspace') || o.shiftKey || o.ctrlKey || o.altKey) return;
            const g = window.getSelection(); if (!g.rangeCount || !g.isCollapsed) return;
            const n = g.anchorNode, p = (n.nodeType === 3 ? n.parentElement : n).closest('p'); if (!listede(p)) return;
            const m = p.querySelector('.udf-list-marker'), r = document.createRange(); r.setStart(p, 0); r.setEnd(g.anchorNode, g.anchorOffset);
            const imsiz = (t) => t.replace(/[\u200B\s]/g, ''), im = m ? imsiz(m.textContent) : '';
            const bos = imsiz(p.textContent) === im && !p.querySelector('img'), basta = ['', im].includes(imsiz(r.toString()));
            if (!(o.key === 'Enter' ? bos : basta)) return;
            o.preventDefault(); o.stopImmediatePropagation();
            uygula('Listeden çık', () => { kaldir(p); if (bos) imlec2(p); imleriYenile(); });
        }, true);
        e.addEventListener('input', () => { if (e.querySelector(LISTE)) setTimeout(imleriYenile, 0); });
    });
    function imlec2(p) { const r = document.createRange(), s = window.getSelection(); r.setStart(p, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r); }

    /** İmlecin olduğu yere bugünün tarihini yazar. */
    function tarih(bicim) {
        const d = new Date();
        const s = bicim === 'uzun' ? d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
            : d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + (bicim === 'saat' ? ' ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '');
        uygula('Tarih', () => { ed().focus(); return document.execCommand('insertText', false, s); });
    }
    /** Belgenin düz metni: her paragraf bir satır, tablo hücreleri sekmeyle ayrılır. */
    function duzMetin() {
        const k = ed().cloneNode(true), yaz = (n) => { n.querySelectorAll('br').forEach((b) => b.replaceWith('\n')); return n.textContent; };
        k.querySelectorAll('[contenteditable="false"], .pb-spacer').forEach((n) => n.remove());
        return Array.from(k.children).map((n) => (n.matches('table') ? Array.from(n.rows).map((r) => Array.from(r.cells).map((h) => Array.from(h.children, yaz).join(' ') || yaz(h)).join('\t')).join('\n') : n.matches('ul, ol') ? Array.from(n.children, yaz).join('\n') : yaz(n)))
            .join('\n').replace(/\u200B/g, '').replace(/\n{3,}/g, '\n\n').trim();
    }
    const MAILTO_SINIRI = 1900; // Windows daha uzun mailto adresini açmaz
    /** Belgenin tamamını e-posta iletisine koyar; metin adrese sığmazsa panoya kopyalanır. İsteğe bağlı olarak UDF dosyası da indirilir. */
    async function eposta() {
        const t = document.getElementById('doc-title'), ad = ((t && t.value.trim()) || 'belge').replace(/\.udf$/i, '');
        const v = await window.UkiDialog.form({ title: 'E-posta ile gönder', okText: 'E-postayı aç', message: 'E-posta programınız bu bilgilerle açılır; göndermeden önce orada düzenleyebilirsiniz.', fields: [
            { id: 'kime', label: 'Alıcı (isteğe bağlı)', type: 'email', placeholder: 'ornek@adres.com' },
            { id: 'konu', label: 'Konu', value: ad },
            { id: 'ileti', label: 'İleti', type: 'textarea', rows: 10, value: duzMetin() },
            { id: 'ek', label: 'Belgeyi UDF olarak indir (e-postaya siz eklersiniz)', type: 'checkbox', value: false }
        ] });
        if (!v) return;
        if (v.ek) {
            const u = URL.createObjectURL(await window.__ukiBuildUdfBlob()), a = document.createElement('a');
            a.href = u; a.download = ad + '.udf'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
        }
        const adres = (ileti) => 'mailto:' + encodeURIComponent(v.kime.trim()).replace(/%40/g, '@').replace(/%2C/gi, ',') + '?subject=' + encodeURIComponent(v.konu) + '&body=' + encodeURIComponent(ileti.replace(/\r?\n/g, '\r\n'));
        let hedef = adres(v.ileti), uzun = hedef.length > MAILTO_SINIRI;
        if (uzun) {
            hedef = adres('');
            try { await navigator.clipboard.writeText(v.ileti); } catch (e) { uyar('Metin panoya kopyalanamadı. Belgeyi UDF olarak indirip e-postaya ekleyin.'); return; }
        }
        uyar((uzun ? 'Metin uzun olduğu için panoya kopyalandı; açılan e-postada Ctrl+V ile yapıştırın.' : 'E-posta programınız açılıyor.') + (v.ek ? ' İndirilen “' + ad + '.udf” dosyasını ekleyin.' : ''));
        const m = document.createElement('a'); m.href = hedef; setTimeout(() => m.click(), v.ek ? 600 : 0);
    }

    window.UkiDuzen = { tarih, eposta, liste, listeDuzeyi, imleriYenile, MADDE, NUMARA, satirAraligi, duzYapistir, puntoAdim, simge, temizle, harf, vurgu: (renk) => stil('Vurgu', { backgroundColor: renk }), Tablo, izgara };
})();
