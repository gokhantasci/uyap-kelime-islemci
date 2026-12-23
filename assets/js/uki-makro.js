/* Makro ve kişisel sekme. Makro, şeritte basılan komutları ve yazılan metni sırayla saklar, sonra yeniden uygular.
   Kişisel sekmeye şeritteki bir düğme sağ tuşla eklenir veya çıkarılır. İkisi de yalnız bu tarayıcıda durur. */
(function () {
    'use strict';
    const MAKRO = 'uki-makrolar', KISISEL = 'uki-kisisel-sekme';
    const uyar = (m, t) => window.showToast && window.showToast(m, t || 'info');
    const oku = (k, y) => { try { return JSON.parse(localStorage.getItem(k)) || y; } catch (_) { return y; } };
    const yaz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { uyar('Tarayıcı kaydetmeye izin vermedi.'); } };
    const ed = () => document.getElementById('editor');
    let kayit = null, calisiyor = false;
    // Pencere açan veya dosya işlemi yapan komutlar kendiliğinden tekrarlanmaz.
    const DISARIDA = /yazdır|kaydet|imza|aç$|^yeni|paylaş|indir|makro|geri al|yinele|kişisel|açıklama|asistan|seçenek/i;

    const dugmeler = () => Array.from(document.querySelectorAll('.uki-serit .rb-panel button')).filter((b) => !b.closest('.fm-menu') && !b.closest('[data-kisisel]'));
    const adi = (b) => (b.getAttribute('aria-label') || b.dataset.command || b.title || b.textContent || '').trim();
    /** Aynı adlı düğmeler sekme ve grupla ayrılır. */
    function anahtar(b) {
        const p = b.closest('.rb-panel'), s = p && document.getElementById(p.getAttribute('aria-labelledby')), g = b.closest('.rb-grup');
        return [s ? s.dataset.ad : '', g ? g.getAttribute('aria-label') : '', adi(b)].join(' / ');
    }
    const bul = (k) => dugmeler().find((b) => anahtar(b) === k);

    function basla() {
        if (kayit) { uyar('Makro zaten kaydediliyor.'); return; }
        kayit = [];
        document.documentElement.setAttribute('data-makro-kayit', '');
        uyar('Makro kaydı başladı. İşleri yapın, bitince “Kaydı durdur” düğmesine basın.');
    }
    async function durdur() {
        if (!kayit) { uyar('Kaydedilen bir makro yok.'); return; }
        const k = kayit; kayit = null;
        document.documentElement.removeAttribute('data-makro-kayit');
        if (!k.length) { uyar('Kayıtta tekrarlanacak bir iş yok.'); return; }
        const ad = await window.UkiDialog.prompt('Makronun adı', 'Makrom', { title: 'Makroyu kaydet' });
        if (!ad || !ad.trim()) return;
        const l = oku(MAKRO, []).filter((m) => m.ad !== ad.trim());
        l.push({ ad: ad.trim().slice(0, 40), adim: k.slice(0, 300) });
        yaz(MAKRO, l.slice(-20));
        uyar('“' + ad.trim() + '” kaydedildi: ' + k.length + ' adım.', 'success');
    }
    function calistir(m) {
        const e = ed();
        if (!e || e.getAttribute('contenteditable') === 'false') { uyar('Belge düzenlemeye kapalı.'); return; }
        calisiyor = true;
        const H = window.UkiHistory; if (H && H.record) H.record('Makro öncesi');
        let atlanan = 0;
        try {
            m.adim.forEach((a) => {
                if (a.t === 'yazi') { e.focus(); document.execCommand('insertText', false, a.v); } else if (a.t === 'enter') { e.focus(); document.execCommand('insertParagraph'); } else { const b = bul(a.v); if (b) b.click(); else atlanan++; }
            });
        } finally { calisiyor = false; }
        if (H && H.record) H.record('Makro: ' + m.ad);
        uyar(atlanan ? atlanan + ' adım bulunamadığı için atlandı.' : '“' + m.ad + '” uygulandı.', atlanan ? 'info' : 'success');
    }
    /** Açılır listenin içeriği: her makro çalıştırma ve silme satırı. */
    function listele(kutu) {
        kutu.replaceChildren();
        const l = oku(MAKRO, []);
        if (!l.length) { const s = document.createElement('span'); s.className = 'rb-bos-yazi'; s.textContent = 'Kayıtlı makro yok'; kutu.append(s); return; }
        l.forEach((m) => {
            const d = document.createElement('div'), b = document.createElement('button'), x = document.createElement('button');
            d.className = 'rb-makro'; b.type = x.type = 'button'; b.className = x.className = 'rb-kucuk'; b.textContent = m.ad; x.textContent = 'Sil'; x.setAttribute('aria-label', m.ad + ' makrosunu sil');
            [b, x].forEach((q) => q.addEventListener('mousedown', (o) => o.preventDefault()));
            b.addEventListener('click', () => calistir(m));
            x.addEventListener('click', () => yaz(MAKRO, oku(MAKRO, []).filter((q) => q.ad !== m.ad)));
            d.append(b, x); kutu.append(d);
        });
    }

    // ---------------------------------------------------------------- kişisel sekme
    function kisiselCiz() {
        const p = document.querySelector('[data-kisisel]'); if (!p) return;
        const l = oku(KISISEL, []).map((k) => [k, bul(k)]).filter((x) => x[1]);
        p.replaceChildren();
        if (!l.length) { const s = document.createElement('span'); s.className = 'rb-bos-yazi'; s.textContent = 'Sık kullandığınız düğmeyi buraya almak için şeritte üstüne sağ tuşla basın.'; p.append(s); return; }
        l.forEach(([k, o]) => {
            const b = document.createElement('button'); b.type = 'button'; b.className = 'rb-buyuk'; b.title = o.title || adi(o); b.setAttribute('aria-label', adi(o)); b.dataset.anahtar = k;
            const s = o.querySelector('.rb-simge'), i = s ? s.cloneNode(true) : document.createElement('span'); if (!s) { i.className = 'rb-simge rb-harf'; i.innerHTML = o.querySelector('svg') ? o.querySelector('svg').outerHTML : ''; if (!i.innerHTML) i.textContent = o.textContent.trim().slice(0, 2); }
            const a = document.createElement('span'); a.className = 'rb-ad'; a.textContent = adi(o).replace(/ \(.*\)$/, '');
            b.append(i, a); b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', () => o.click()); p.append(b);
        });
    }
    document.addEventListener('contextmenu', (e) => {
        const b = e.target.closest && e.target.closest('.uki-serit .rb-panel button'); if (!b || b.closest('.fm-menu, .rb-liste')) return;
        e.preventDefault();
        const k = b.dataset.anahtar || anahtar(b), l = oku(KISISEL, []), var_ = l.includes(k);
        yaz(KISISEL, var_ ? l.filter((x) => x !== k) : l.concat(k).slice(-16));
        kisiselCiz();
        uyar('“' + adi(b) + '” ' + (var_ ? 'Kişisel sekmesinden çıkarıldı.' : 'Kişisel sekmesine eklendi.'));
    });

    document.addEventListener('click', (e) => {
        if (!kayit || calisiyor || !e.isTrusted) return;
        const b = e.target.closest && e.target.closest('.uki-serit .rb-panel button'); if (!b || b.closest('[data-kisisel], .fm-menu')) return;
        if (b.getAttribute('aria-haspopup')) return;
        if (DISARIDA.test(adi(b))) { uyar('Bu işlem makroya alınmadı: ' + adi(b)); return; }
        kayit.push({ t: 'komut', v: anahtar(b) });
    }, true);
    document.addEventListener('beforeinput', (e) => {
        if (!kayit || calisiyor || !ed() || !ed().contains(e.target)) return;
        const son = kayit[kayit.length - 1];
        if (e.inputType === 'insertText' && e.data) { if (son && son.t === 'yazi') son.v += e.data; else kayit.push({ t: 'yazi', v: e.data }); } else if (e.inputType === 'insertParagraph') kayit.push({ t: 'enter' });
        else if (e.inputType === 'deleteContentBackward' && son && son.t === 'yazi' && son.v) { son.v = son.v.slice(0, -1); if (!son.v) kayit.pop(); }
    }, true);

    window.UkiMakro = { basla, durdur, listele, calistir, kisiselCiz, kayitta: () => !!kayit };
})();
