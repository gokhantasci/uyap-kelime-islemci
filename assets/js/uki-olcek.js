/**
 * Sayfa ölçeği: kâğıt her pencerede aynı ölçüde dizilir, yalnız görüntüsü büyür ya da küçülür.
 * Böylece satır sonları, hizalar ve sayfa sayısı telefonda da masaüstünde de aynıdır.
 */
(function (window, document) {
    'use strict';
    const $ = (id) => document.getElementById(id);
    let secim = 'oto', oran = 1; // 'oto' | 'fit-width' | 'fit-page' | 'metin' | yüzde

    function alan() {
        const ws = $('workspace-container'), c = getComputedStyle(ws), yan = $('thumbnails-sidebar'), y = yan && getComputedStyle(yan);
        const yanEn = y && y.display !== 'none' && y.position !== 'fixed' && y.position !== 'absolute' ? yan.offsetWidth + (parseFloat(y.marginLeft) || 0) + (parseFloat(y.marginRight) || 0) : 0;
        return { en: ws.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - yanEn, boy: ws.clientHeight };
    }

    function uygula() {
        const ws = $('workspace-container'), sahne = $('page-sahne'), kap = $('page-wrapper'), tutucu = $('cetvel-tutucu'), cetvel = $('horizontal-ruler'), ed = $('editor');
        if (!ws || !sahne || !kap || !ed || !ed.offsetWidth) return;
        const W = ed.offsetWidth, a = alan(), c = getComputedStyle(ed), eski = oran;
        const sigan = Math.max(0.2, a.en / W);
        if (secim === 'oto') oran = Math.min(1, sigan);
        else if (secim === 'fit-width') oran = Math.min(1.5, sigan);
        else if (secim === 'fit-page') oran = Math.min(1.2, Math.max(0.2, (a.boy - 60) / 1123));
        else if (secim === 'metin') oran = Math.min(1.5, a.en / Math.max(200, W - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)));
        else oran = secim / 100;
        oran = Math.round(oran * 1000) / 1000;
        const t = oran === 1 ? 'none' : 'scale(' + oran + ')', H = kap.offsetHeight, r = cetvel && cetvel.offsetHeight ? cetvel.offsetHeight + (parseFloat(getComputedStyle(cetvel).marginBottom) || 0) : 0;
        kap.style.transform = t; if (cetvel) cetvel.style.transform = t;
        // transform yerleşimde yer kaplamaz: kaydırma alanı, ölçeklenmiş boya eşitlenir
        kap.style.width = W + 'px'; kap.style.marginBottom = Math.round(H * (oran - 1)) + 'px';
        sahne.style.width = Math.round(W * oran) + 'px'; tutucu.style.height = Math.round(r * oran) + 'px';
        if (secim === 'metin') ws.scrollLeft = parseFloat(c.paddingLeft) * oran;
        goster();
        if (eski !== oran) window.dispatchEvent(new CustomEvent('uki-olcek', { detail: oran }));
    }

    /** Seçim kutusu gerçek ölçeği gösterir. */
    function goster() {
        const y = String(Math.round(oran * 100));
        document.querySelectorAll('#ude-zoom-select, #zoom-select').forEach((s) => {
            let o = Array.from(s.options).find((x) => x.value === y && !x.dataset.ara);
            if (!o) { o = s.querySelector('[data-ara]') || s.appendChild(Object.assign(new Option('', ''), { hidden: true })); o.dataset.ara = '1'; o.value = y; o.textContent = y + ' %'; }
            s.value = y;
        });
        const g = document.querySelector('.rb-surgu'); if (g) g.value = y;
    }

    function ayarla(deger) {
        secim = isNaN(deger) ? deger : Math.min(400, Math.max(20, parseFloat(deger)));
        uygula();
    }

    function basla() {
        if (!$('page-sahne') || !window.ResizeObserver) return;
        document.querySelectorAll('#ude-zoom-select, #zoom-select').forEach((s) => s.addEventListener('change', () => ayarla(s.value)));
        let bekle = 0; const g = new ResizeObserver(() => { cancelAnimationFrame(bekle); bekle = requestAnimationFrame(uygula); });
        [$('workspace-container'), $('editor'), $('thumbnails-sidebar'), $('horizontal-ruler')].forEach((x) => x && g.observe(x));
        uygula();
    }

    window.UkiOlcek = { ayarla, uygula, oran: () => oran, secim: () => secim };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', basla); else basla();
})(window, document);
