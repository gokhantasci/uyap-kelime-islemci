/* Değişiklikleri izleme: açıldığı andaki metni saklar, sonradan eklenen, silinen ve değişen paragrafları yan panelde
   gösterir. Her biri ayrı ayrı kabul edilebilir veya geri alınabilir. Belgeye işaret yazılmaz; UDF çıktısı değişmez. */
(function () {
    'use strict';
    const ed = () => document.getElementById('editor');
    const uyar = (m, t) => window.showToast && window.showToast(m, t || 'info');
    const metni = (e) => (e.textContent || '').replace(/\u200B/g, '');
    let esas = null, liste = [], panel = null, sayac = 0, etkin = -1;

    const KATMAN = '#page-boundaries-layer, #antet-layer, #watermark-layer, #page-antet-layer, .pb-spacer, .page-boundaries-layer';
    const bloklar = () => Array.from(ed().children).filter((e) => !e.matches(KATMAN));
    const kopya = () => bloklar().map((e) => ({ html: e.outerHTML, metin: metni(e) }));

    function hesapla() {
        const simdi = bloklar(), farklar = [];
        const d = window.UkiDiff.dizi(esas.map((x) => x.metin), simdi.map(metni));
        let i = 0, j = 0, sil = [], ekle = [];
        const bosalt = () => {
            const ortak = Math.min(sil.length, ekle.length);
            for (let k = 0; k < ortak; k++) farklar.push({ tur: 'degisti', b: sil[k], e: simdi[ekle[k]] });
            // Silinen paragrafın eski yeri: ardından gelen ilk güncel blok
            sil.slice(ortak).forEach((b) => farklar.push({ tur: 'silindi', b, once: simdi[j] || null }));
            ekle.slice(ortak).forEach((c) => farklar.push({ tur: 'eklendi', b: i, e: simdi[c] }));
            sil = []; ekle = [];
        };
        d.forEach((x) => { if (x === 0) { bosalt(); i++; j++; } else if (x < 0) sil.push(i++); else ekle.push(j++); });
        bosalt();
        // Yalnız boş paragraf ekleme ve silme gürültüsü gösterilmez
        return farklar.filter((f) => (f.e && metni(f.e).trim()) || (f.b < esas.length && f.tur !== 'eklendi' && esas[f.b].metin.trim()));
    }

    function vurgula() {
        if (!window.CSS || !CSS.highlights) return;
        const l = [];
        liste.forEach((f) => {
            if (!f.e) return;
            const w = document.createTreeWalker(f.e, NodeFilter.SHOW_TEXT), dugum = [];
            while (w.nextNode()) dugum.push(w.currentNode);
            const isaretle = (bas, son) => {
                let yer = 0;
                dugum.forEach((n) => {
                    const a = Math.max(bas - yer, 0), z = Math.min(son - yer, n.length);
                    if (z > a) { const r = new Range(); r.setStart(n, a); r.setEnd(n, z); l.push(r); }
                    yer += n.length;
                });
            };
            if (f.tur === 'eklendi') { isaretle(0, Infinity); return; }
            let yer = 0;
            kelimeler(f).forEach((x) => { if (x.t > 0) isaretle(yer, yer + x.v.length); if (x.t >= 0) yer += x.v.length; });
        });
        if (l.length) CSS.highlights.set('uki-eklenen', new Highlight(...l)); else CSS.highlights.delete('uki-eklenen');
    }
    const parcala = (s) => s.match(/[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]+/gu) || [];
    function kelimeler(f) {
        const a = parcala(f.tur === 'eklendi' ? '' : esas[f.b].metin), b = parcala(f.e ? f.e.textContent : '');
        let i = 0, j = 0;
        return window.UkiDiff.dizi(a, b).map((t) => ({ t, v: t < 0 ? a[i++] : (t === 0 ? (i++, b[j++]) : b[j++]) }));
    }

    function yenile() {
        if (!esas) return;
        liste = hesapla();
        etkin = Math.min(etkin, liste.length - 1);
        vurgula(); ciz();
    }
    function dugme(ad, is) { const b = document.createElement('button'); b.type = 'button'; b.textContent = ad; b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', is); return b; }
    function ciz() {
        if (!panel) {
            panel = document.createElement('aside');
            panel.className = 'uki-degisiklik'; panel.setAttribute('aria-label', 'Değişiklikler');
            document.body.append(panel);
        }
        const kaydirma = panel.querySelector('ol') ? panel.querySelector('ol').scrollTop : 0;
        panel.replaceChildren();
        const ust = document.createElement('div'), h = document.createElement('strong'), ol = document.createElement('ol');
        ust.className = 'deg-ust'; h.textContent = liste.length ? liste.length + ' değişiklik' : 'Değişiklik yok'; h.setAttribute('role', 'status');
        ust.append(h, dugme('Kapat', kapat));
        liste.forEach((f, n) => {
            const li = document.createElement('li'), t = document.createElement('span'), p = document.createElement('p'), alt = document.createElement('div');
            li.dataset.tur = f.tur; if (n === etkin) li.setAttribute('aria-current', 'true');
            t.className = 'deg-tur'; t.textContent = { degisti: 'Değişti', eklendi: 'Eklendi', silindi: 'Silindi' }[f.tur];
            kelimeler(f).forEach((x) => { const s = document.createElement(x.t < 0 ? 'del' : x.t > 0 ? 'ins' : 'span'); s.textContent = x.v; p.append(s); });
            alt.className = 'yorum-alt';
            alt.append(dugme('Göster', () => git(n)), dugme('Kabul et', () => kabul(f)), dugme('Geri al', () => geriAl(f)));
            li.append(t, p, alt); ol.append(li);
        });
        panel.append(ust, ol);
        ol.scrollTop = kaydirma;
    }

    function git(n) {
        if (!esas) { uyar('Önce “Değişiklikleri izle” düğmesine basın.'); return; }
        if (!liste.length) { uyar('Değişiklik yok.'); return; }
        etkin = (n + liste.length) % liste.length;
        const f = liste[etkin], e = f.e || f.once;
        if (e && e.isConnected) e.scrollIntoView({ block: 'center' });
        ciz();
        const li = panel.querySelector('[aria-current]'); if (li) li.scrollIntoView({ block: 'nearest' });
    }
    function kabul(f) {
        if (f.tur === 'silindi') esas.splice(f.b, 1);
        else esas.splice(f.b, f.tur === 'eklendi' ? 0 : 1, { html: f.e.outerHTML, metin: metni(f.e) });
        yenile();
    }
    const kur = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };
    function uygula(f) {
        if (f.tur === 'eklendi') f.e.remove();
        else if (f.tur === 'degisti') f.e.replaceWith(kur(esas[f.b].html));
        else if (f.once && f.once.isConnected) f.once.before(kur(esas[f.b].html));
        else { const b = bloklar(), y = kur(esas[f.b].html); if (b.length) b[b.length - 1].after(y); else ed().append(y); }
    }
    function kilitli() { if (ed().getAttribute('contenteditable') !== 'false') return false; uyar('Belge salt okunur açık. Önce “Düzenlemeyi Etkinleştir” düğmesine basın.'); return true; }
    function degisti(ad) { if (window.UkiHistory && window.UkiHistory.record) window.UkiHistory.record(ad); ed().dispatchEvent(new Event('input', { bubbles: true })); yenile(); }
    function geriAl(f) { if (kilitli()) return; uygula(f); degisti('Değişikliği geri al'); }
    function hepsiniKabul() { if (!esas || !liste.length) { uyar('Kabul edilecek değişiklik yok.'); return; } esas = kopya(); yenile(); uyar('Tüm değişiklikler kabul edildi.', 'success'); }
    async function hepsiniGeriAl() {
        if (!esas || !liste.length) { uyar('Geri alınacak değişiklik yok.'); return; }
        if (kilitli() || !await window.UkiDialog.confirm(liste.length + ' değişiklik geri alınsın mı?', { okText: 'Geri al', danger: true })) return;
        hesapla().forEach(uygula); degisti('Tüm değişiklikleri geri al');
    }

    function kapat() { esas = null; liste = []; etkin = -1; if (panel) panel.remove(); panel = null; if (window.CSS && CSS.highlights) CSS.highlights.delete('uki-eklenen'); }
    function izle() {
        if (esas) { kapat(); return; }
        esas = kopya(); yenile();
        uyar('Bundan sonraki değişiklikler yan panelde görünecek.');
    }

    document.addEventListener('DOMContentLoaded', () => {
        const e = ed(); if (!e) return;
        e.addEventListener('input', () => { if (!esas) return; clearTimeout(sayac); sayac = setTimeout(yenile, 500); });
        // Başka belge açıldığında geçmiş temizlenir; izleme de yeni belgeyle baştan başlar.
        const H = window.UkiHistory;
        if (H && H.clear) { const eski = H.clear; H.clear = function () { const r = eski.apply(this, arguments); if (esas) setTimeout(() => { if (esas) { esas = kopya(); yenile(); } }, 400); return r; }; }
    });

    window.UkiDegisiklik = { izle, git, ileri: () => git(etkin + 1), geri: () => git(etkin < 0 ? -1 : etkin - 1), hepsiniKabul, hepsiniGeriAl, acikMi: () => !!esas, liste: () => liste };
})();
