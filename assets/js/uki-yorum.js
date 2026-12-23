/* Belge açıklamaları: seçili metne açıklama ekler, gösterir, düzenler, siler. Metindeki yer span[data-yorum] ile
   işaretlenir; içerik UkiCore.yorumlar içinde durur ve UDF paketine UYAP'ın comments.xml biçimiyle yazılır. */
(function () {
    'use strict';
    const ed = () => document.getElementById('editor');
    const liste = () => window.UkiCore.yorumlar;
    const uyar = (m) => window.showToast && window.showToast(m, 'info');
    const idler = (e) => (e.getAttribute('data-yorum') || '').split(' ').filter(Boolean);
    let kart = null, siradaki = '';

    function degisti(ad) {
        if (window.UkiHistory && window.UkiHistory.record) window.UkiHistory.record(ad);
        ed().dispatchEvent(new Event('input', { bubbles: true }));
    }
    function kilitli() {
        if (ed().getAttribute('contenteditable') !== 'false') return false;
        uyar('Belge salt okunur açık. Önce “Düzenlemeyi Etkinleştir” düğmesine basın.');
        return true;
    }
    /** Belgedeki açıklama numaraları, metin sırasıyla. */
    function sira() {
        const s = [];
        ed().querySelectorAll('[data-yorum]').forEach((e) => idler(e).forEach((i) => { if (liste().has(i) && !s.includes(i)) s.push(i); }));
        return s;
    }
    const parcalar = (id) => Array.from(ed().querySelectorAll('[data-yorum~="' + id + '"]'));

    function isaretle(range, id) {
        const kok = range.commonAncestorContainer, l = [];
        if (kok.nodeType === 3) l.push(kok);
        else { const w = document.createTreeWalker(kok, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (range.intersectsNode(w.currentNode)) l.push(w.currentNode); }
        const bas = range.startContainer, bo = range.startOffset, son = range.endContainer, so = range.endOffset;
        let n = 0;
        l.forEach((t) => {
            if (!t.parentElement || t.parentElement.closest('[contenteditable="false"]') || !t.parentElement.closest('p, td, th')) return;
            const i = t === bas ? bo : 0, j = t === son ? so : t.length;
            if (j <= i) return;
            if (j < t.length) t.splitText(j);
            const h = i > 0 ? t.splitText(i) : t, s = document.createElement('span');
            s.setAttribute('data-yorum', id);
            h.parentNode.insertBefore(s, h);
            s.appendChild(h);
            n++;
        });
        return n;
    }

    async function ekle() {
        if (kilitli()) return;
        const g = window.getSelection();
        if (!g.rangeCount || g.isCollapsed || !ed().contains(g.anchorNode)) { uyar('Açıklama eklemek için önce metni seçin.'); return; }
        const r = g.getRangeAt(0).cloneRange();
        let ad = '';
        try { ad = localStorage.getItem('uki-yorum-ad') || ''; } catch (_) { /* özel gezinme */ }
        const v = await window.UkiDialog.form({ title: 'Açıklama ekle', okText: 'Ekle', fields: [
            { id: 'metin', label: 'Açıklama', type: 'textarea' },
            { id: 'ad', label: 'Adınız (UYAP’ta açıklamanın yanında görünür, boş bırakabilirsiniz)', value: ad }
        ] });
        if (!v || !String(v.metin || '').trim()) return;
        ad = String(v.ad || '').trim().slice(0, 80);
        try { localStorage.setItem('uki-yorum-ad', ad); } catch (_) { /* özel gezinme */ }
        const id = window.UkiCore.yorumEkle({ kullanici: ad, zaman: Date.now(), tur: '1', metin: String(v.metin).trim().slice(0, 4000) });
        if (!isaretle(r, id)) { liste().delete(id); uyar('Seçilen yerde açıklama eklenecek metin yok.'); return; }
        degisti('Açıklama ekle');
        goster(id);
    }

    function cikar(id) {
        parcalar(id).forEach((e) => {
            const kalan = idler(e).filter((x) => x !== id);
            if (kalan.length) e.setAttribute('data-yorum', kalan.join(' '));
            else if (e.attributes.length === 1) e.replaceWith(...e.childNodes); // yalnız açıklama için eklenmiş kap
            else e.removeAttribute('data-yorum');
        });
    }
    function secili() {
        const n = window.getSelection().anchorNode, e = n && (n.nodeType === 3 ? n.parentElement : n);
        const h = e && ed().contains(e) && e.closest('[data-yorum]');
        return h ? idler(h).pop() : (kart && siradaki) || '';
    }
    function sil(id) {
        if (kilitli()) return;
        const i = typeof id === 'string' ? id : secili();
        if (!i) { uyar('Silinecek açıklamanın üstüne tıklayın.'); return; }
        cikar(i); kapat(); degisti('Açıklama sil');
    }
    async function hepsiniSil() {
        if (kilitli()) return;
        const s = sira();
        if (!s.length) { uyar('Belgede açıklama yok.'); return; }
        if (!await window.UkiDialog.confirm(s.length + ' açıklama silinsin mi?', { okText: 'Sil', danger: true })) return;
        s.forEach(cikar); kapat(); degisti('Açıklamaları sil');
    }
    async function duzenle(id) {
        if (kilitli()) return;
        const y = liste().get(id), v = await window.UkiDialog.form({ title: 'Açıklamayı düzenle', okText: 'Kaydet', fields: [{ id: 'metin', label: 'Açıklama', type: 'textarea', value: y.metin }] });
        if (!v || !String(v.metin || '').trim()) return;
        // Eski kayıt durur: geri alınca eski metin de geri gelir.
        const yeni = window.UkiCore.yorumEkle(Object.assign({}, y, { metin: String(v.metin).trim().slice(0, 4000), zaman: Date.now() }));
        parcalar(id).forEach((e) => e.setAttribute('data-yorum', idler(e).map((x) => (x === id ? yeni : x)).join(' ')));
        degisti('Açıklamayı düzenle');
        goster(yeni);
    }

    function kapat() { if (kart) kart.remove(); kart = null; document.querySelectorAll('.yorum-etkin').forEach((e) => { e.classList.remove('yorum-etkin'); if (!e.className) e.removeAttribute('class'); }); }
    function goster(id) {
        kapat();
        const l = parcalar(id), y = liste().get(id);
        if (!l.length || !y) return;
        siradaki = id;
        gorunur(true);
        l[0].scrollIntoView({ block: 'center', behavior: 'instant' });
        kart = document.createElement('aside');
        kart.className = 'uki-yorum-kart'; kart.setAttribute('role', 'dialog'); kart.setAttribute('aria-label', 'Açıklama');
        const ust = document.createElement('div'), m = document.createElement('p'), alt = document.createElement('div');
        ust.className = 'yorum-ust'; alt.className = 'yorum-alt';
        const s = sira();
        ust.textContent = [y.kullanici || 'Açıklama', y.zaman ? new Date(y.zaman).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }) : '', (s.indexOf(id) + 1) + ' / ' + s.length].filter(Boolean).join(' · ');
        m.textContent = y.metin || '(boş açıklama)';
        [['Önceki', () => gez(-1)], ['Sonraki', () => gez(1)], ['Düzenle', () => duzenle(id)], ['Sil', () => sil(id)], ['Kapat', kapat]].forEach(([ad, is]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = ad; b.addEventListener('click', is); alt.append(b); });
        kart.append(ust, m, alt);
        document.body.append(kart);
        const r = (l.filter((x) => x.getBoundingClientRect().bottom < innerHeight).pop() || l[0]).getBoundingClientRect(), k = kart.getBoundingClientRect();
        kart.style.left = Math.max(8, Math.min(r.left, innerWidth - k.width - 8)) + 'px';
        kart.style.top = (r.bottom + k.height + 12 > innerHeight ? Math.max(8, r.top - k.height - 6) : r.bottom + 6) + 'px';
    }
    function gez(yon) {
        const s = sira();
        if (!s.length) { uyar('Belgede açıklama yok.'); return; }
        const i = s.indexOf(siradaki);
        goster(s[i < 0 ? (yon > 0 ? 0 : s.length - 1) : (i + yon + s.length) % s.length]);
    }
    const acikMi = () => !document.documentElement.hasAttribute('data-yorum-gizli');
    function gorunur(d) { document.documentElement.toggleAttribute('data-yorum-gizli', !(d === undefined ? !acikMi() : d)); if (!acikMi()) kapat(); }

    document.addEventListener('DOMContentLoaded', () => {
        const e = ed(); if (!e) return;
        e.addEventListener('click', (o) => {
            const h = o.target.closest && o.target.closest('[data-yorum]');
            if (h && acikMi() && window.getSelection().isCollapsed) { const i = idler(h).filter((x) => liste().has(x)).pop(); if (i) goster(i); } else kapat();
        });
        document.addEventListener('keydown', (o) => { if (o.key === 'Escape') kapat(); });
        document.addEventListener('scroll', (o) => { if (kart && o.target !== document && !kart.contains(o.target)) kapat(); }, { capture: true, passive: true });
    });

    window.UkiYorum = { ekle, sil, hepsiniSil, gez, goster, gorunur, acikMi, sira };
})();
