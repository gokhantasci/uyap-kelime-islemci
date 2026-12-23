/** Toplu Belge: açık belgedeki {{Alan}} yerlerini yapıştırılan listeyle doldurur; her satır için bir UDF ya da tek baskı belgesi üretir. */
(function (window, document) {
    'use strict';
    const ALAN = /\{\{\s*([^{}]{1,60}?)\s*\}\}/g;
    const EN_COK = 500;
    const sade = s => String(s).replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');

    function alanlar(kok) {
        const bulunan = new Map();
        metinBloklari(kok).forEach(b => { for (const m of b.textContent.matchAll(ALAN)) if (!bulunan.has(sade(m[1]))) bulunan.set(sade(m[1]), m[1].replace(/\s+/g, ' ')); });
        return [...bulunan.values()];
    }

    const metinBloklari = kok => Array.from(kok.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6'))
        .filter(el => !el.closest('.page-boundaries-layer, [contenteditable="false"]'));

    /** Excel'den kopyalanan (sekme) ya da ; , ile ayrılmış listeyi okur. İlk satır başlıktır. */
    function listeOku(metin) {
        const ham = String(metin || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        const ilk = ham.split('\n').find(s => s.trim()) || '';
        const ayrac = ['\t', ';', ','].find(a => ilk.includes(a)) || '\t';
        const satirlar = [];
        let satir = [], hucre = '', tirnak = false;
        for (let i = 0; i < ham.length; i++) {
            const c = ham[i];
            if (tirnak) {
                if (c === '"' && ham[i + 1] === '"') { hucre += '"'; i++; } else if (c === '"') tirnak = false; else hucre += c;
            } else if (c === '"' && hucre === '') tirnak = true;
            else if (c === ayrac) { satir.push(hucre); hucre = ''; }
            else if (c === '\n') { satir.push(hucre); satirlar.push(satir); satir = []; hucre = ''; }
            else hucre += c;
        }
        satir.push(hucre); satirlar.push(satir);
        const dolu = satirlar.map(s => s.map(h => h.replace(/\s+/g, ' ').trim())).filter(s => s.some(Boolean));
        return { basliklar: dolu[0] || [], satirlar: dolu.slice(1) };
    }

    /** Alan birden çok biçim parçasına bölünmüş olsa da ilk parçanın biçimiyle doldurur. */
    function doldur(kok, deger) {
        metinBloklari(kok).forEach(blok => {
            const eslesme = [...blok.textContent.matchAll(ALAN)].reverse();
            eslesme.forEach(m => {
                const yeni = deger(sade(m[1]));
                if (yeni === undefined) return;
                const gez = document.createTreeWalker(blok, NodeFilter.SHOW_TEXT);
                let konum = 0, n, yazildi = false;
                const bas = m.index, son = m.index + m[0].length;
                while ((n = gez.nextNode())) {
                    const a = konum, b = konum + n.nodeValue.length;
                    konum = b;
                    if (b <= bas || a >= son) continue;
                    const x = Math.max(bas, a) - a, y = Math.min(son, b) - a;
                    n.nodeValue = n.nodeValue.slice(0, x) + (yazildi ? '' : yeni) + n.nodeValue.slice(y);
                    yazildi = true;
                }
            });
        });
        return kok;
    }

    const editor = () => document.getElementById('editor');

    function kopya(basliklar, satir, sira) {
        const sozluk = new Map([['sıra', String(sira)]]);
        basliklar.forEach((b, i) => { if (b) sozluk.set(sade(b), satir[i] || ''); });
        return doldur(editor().cloneNode(true), ad => sozluk.get(ad));
    }

    function dosyaAdi(satir, sira) {
        const ad = (satir.find(Boolean) || 'belge').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
        return String(sira).padStart(3, '0') + ' ' + ad + '.udf';
    }

    async function zipUret(liste, ilerleme = () => {}) {
        const zip = new window.JSZip();
        for (let i = 0; i < liste.satirlar.length; i++) {
            zip.file(dosyaAdi(liste.satirlar[i], i + 1), await (await window.__ukiBuildUdfBlob(kopya(liste.basliklar, liste.satirlar[i], i + 1))).arrayBuffer());
            ilerleme(i + 1);
        }
        return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    }

    function birlestir(liste) {
        const ed = editor();
        const govde = k => Array.from(k.children).filter(c => c.getAttribute('contenteditable') !== 'false' && !c.classList.contains('pb-spacer') && !/-layer/.test(c.className + c.id));
        const yeni = [];
        liste.satirlar.forEach((satir, i) => {
            if (i) {
                const kes = document.createElement('div');
                kes.className = 'udf-page-break';
                kes.setAttribute('data-page-break', '1');
                kes.contentEditable = 'false';
                kes.innerHTML = '<span class="page-break-badge">─── Sayfa Kesmesi ───</span>';
                yeni.push(kes);
            }
            yeni.push(...govde(kopya(liste.basliklar, satir, i + 1)));
        });
        if (window.UkiHistory) window.UkiHistory.record('Toplu Belge Öncesi');
        govde(ed).forEach(c => c.remove());
        ed.append(...yeni);
        if (window.UkiHistory) window.UkiHistory.record('Toplu Belge');
        window.UkiApp.markChanged();
        window.UkiApp.refresh();
    }

    let pencere;
    function kur() {
        pencere = document.createElement('div');
        pencere.id = 'modal-toplu';
        pencere.className = 'ax-modal-backdrop';
        pencere.style.display = 'none';
        pencere.innerHTML = `
        <div class="ax-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="toplu-baslik" style="max-width:640px;">
            <div class="ax-modal-header"><h3 id="toplu-baslik" style="margin:0;">Toplu Belge</h3>
                <button type="button" class="ax-modal-close" data-kapat aria-label="Kapat">&times;</button></div>
            <div class="ax-modal-body toplu-govde">
                <p id="toplu-alanlar"></p>
                <label for="toplu-liste">Liste (ilk satır başlık olmalı)</label>
                <textarea id="toplu-liste" class="ax-input" rows="8" spellcheck="false" placeholder="Excel'de başlıklarıyla birlikte seçip kopyalayın, buraya yapıştırın."></textarea>
                <label class="tool-btn-secondary toplu-dosya">CSV dosyası seç<input type="file" id="toplu-dosya" accept=".csv,.txt,.tsv"></label>
                <p id="toplu-durum" role="status"></p>
            </div>
            <div class="ax-modal-footer toplu-alt">
                <button type="button" class="tool-btn-secondary" id="toplu-birlestir">Tek belgede birleştir</button>
                <button type="button" class="tool-btn-primary" id="toplu-indir">UDF'leri indir</button>
            </div>
        </div>`;
        document.body.appendChild(pencere);
        const $ = id => pencere.querySelector('#' + id);
        pencere.addEventListener('click', e => { if (e.target === pencere || e.target.closest('[data-kapat]')) pencere.style.display = 'none'; });
        pencere.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); pencere.style.display = 'none'; } });
        $('toplu-liste').addEventListener('input', durum);
        $('toplu-dosya').addEventListener('change', async e => {
            const f = e.target.files[0];
            if (!f) return;
            const b = await f.arrayBuffer();
            // Excel'in Türkçe CSV'si çoğu zaman windows-1254 kodludur.
            let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (_) { t = new TextDecoder('windows-1254').decode(b); }
            $('toplu-liste').value = t;
            e.target.value = '';
            durum();
        });
        $('toplu-indir').addEventListener('click', async () => {
            const liste = durum();
            if (!liste) return;
            const dugme = $('toplu-indir');
            dugme.disabled = true;
            try {
                const blob = await zipUret(liste, n => { $('toplu-durum').textContent = `${n} / ${liste.satirlar.length} belge hazırlandı`; });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = window.__ukiDocTitle().replace(/\.udf$/i, '') + ' - toplu.zip';
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 10000);
                pencere.style.display = 'none';
                window.showToast(`${liste.satirlar.length} UDF indirildi.`, 'success');
            } catch (e) {
                $('toplu-durum').textContent = 'Belgeler hazırlanamadı: ' + e.message;
            } finally { dugme.disabled = false; }
        });
        $('toplu-birlestir').addEventListener('click', () => {
            const liste = durum();
            if (!liste) return;
            birlestir(liste);
            pencere.style.display = 'none';
            window.showToast(`${liste.satirlar.length} belge birleştirildi. Şablona dönmek için Geri Al.`, 'success');
        });
    }

    /** Durum yazısını günceller; liste kullanılabilir durumdaysa onu döndürür. */
    function durum() {
        const liste = listeOku(pencere.querySelector('#toplu-liste').value), alan = alanlar(editor());
        const bas = new Set(liste.basliklar.map(sade)), eksik = alan.filter(a => !bas.has(sade(a)) && sade(a) !== 'sıra');
        const n = liste.satirlar.length;
        let yazi = '', hazir = false;
        if (!alan.length) yazi = '';
        else if (!liste.basliklar.length) yazi = '';
        else if (!n) yazi = 'Başlık satırının altında kayıt yok.';
        else if (n > EN_COK) yazi = `Bir seferde en çok ${EN_COK} kayıt işlenir; listede ${n} kayıt var.`;
        else if (eksik.length === alan.filter(a => sade(a) !== 'sıra').length && eksik.length) yazi = 'Listedeki başlıklar belgedeki alanlarla eşleşmiyor.';
        else { hazir = true; yazi = `${n} belge üretilecek.` + (eksik.length ? ` Listede olmayan alanlar aynen kalır: ${eksik.join(', ')}.` : ''); }
        pencere.querySelector('#toplu-durum').textContent = yazi;
        ['toplu-indir', 'toplu-birlestir'].forEach(id => { pencere.querySelector('#' + id).disabled = !hazir; });
        return hazir ? liste : null;
    }

    function openModal() {
        if (window.UkiApp.isSigned()) { window.showToast('İmzalı belgeden toplu belge üretilemez. Önce düzenlemeyi etkinleştirin.', 'info'); return; }
        if (!pencere) kur();
        const alan = alanlar(editor());
        pencere.querySelector('#toplu-alanlar').textContent = alan.length
            ? 'Belgedeki alanlar: ' + alan.join(', ')
            : 'Belgede doldurulacak alan yok. Kişiye göre değişecek yerlere {{Ad Soyad}} gibi çift süslü ayraçla alan adı yazın, sonra bu pencereyi yeniden açın.';
        pencere.style.display = 'flex';
        durum();
        pencere.querySelector('#toplu-liste').focus();
    }

    window.UkiToplu = { openModal, alanlar, listeOku, doldur, dosyaAdi, zipUret, birlestir };
})(window, document);
