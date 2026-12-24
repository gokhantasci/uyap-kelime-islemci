/* Sekmeli şerit: UYAP Doküman Editörü'ndeki sıralama (Giriş, Ekle, Biçim, Tablo, Görünüm, Araçlar, Şablon) ve sitenin ek araçları.
   Durumu olan denetimler kopyalanmaz, taşınır; ötekiler özgün düğmeyi veya menü komutunu çalıştırır.
   Yerleşmeyen bir komut kalırsa UkiRibbon.eksik() onu adıyla bildirir ve test durur. Dar ekranda eski düzen sürer. */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const el = (t, c, y) => { const e = document.createElement(t); if (c) e.className = c; if (y != null) e.textContent = y; return e; };
    const svg = (y) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${y}</svg>`;
    const S = {
        yapistir: svg('<path d="M9 4h6v3H9z"/><path d="M15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3"/>'), kes: svg('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 16 17 4M16 16 7 4"/>'),
        kopya: svg('<rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M5 15H4V4h11v1"/>'), madde: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
        sayi: svg('<path d="M10 6h10M10 12h10M10 18h10M4 4h1v5M3.5 9h3M3.5 14h2.5l-2.5 4h3"/>'), silgi: svg('<path d="m7 21-4-4a2 2 0 0 1 0-3L13 4a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3L10 21H7zM21 21H10M8 9l7 7"/>'),
        satir: svg('<rect x="3" y="3" width="18" height="8" rx="1"/><path d="M12 15v6M9 18h6"/>'), satirAlt: svg('<rect x="3" y="13" width="18" height="8" rx="1"/><path d="M12 3v6M9 6h6"/>'), satirSil: svg('<rect x="3" y="8" width="18" height="8" rx="1"/><path d="m9 10 6 4M15 10l-6 4"/>'),
        sutun: svg('<rect x="13" y="3" width="8" height="18" rx="1"/><path d="M6 9v6M3 12h6"/>'), sutunSag: svg('<rect x="3" y="3" width="8" height="18" rx="1"/><path d="M18 9v6M15 12h6"/>'), sutunSil: svg('<rect x="8" y="3" width="8" height="18" rx="1"/><path d="m10 9 4 6M14 9l-4 6"/>'),
        birles: svg('<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M6 12h4M18 12h-4M8 10l2 2-2 2M16 10l-2 2 2 2"/>'), bol: svg('<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14M9 12H5M15 12h4"/>'), cerceve: svg('<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>'), cercevesiz: svg('<path stroke-dasharray="2 3" d="M4 4h16v16H4zM4 12h16M12 4v16"/>'),
        cop: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'), paragraf: svg('<path d="M4 5h16M4 9h16M12 14v6M9 17h6"/>'), sec: svg('<path stroke-dasharray="3 3" d="M4 4h16v16H4z"/><path d="M8 12h8"/>'), harf: svg('<path d="M3 18 8 6l5 12M5 14h6M16 18v-6M16 14a2.5 2.5 0 0 1 5 0v4M16 16h5"/>'), sekme: svg('<path d="M4 6v12M8 12h11M15 8l4 4-4 4"/>'), pilcrow: svg('<path d="M13 4v16M17 4v16M19 4H9.5a4.5 4.5 0 0 0 0 9H13"/>'), izle: svg('<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4M14 20h6"/>'), onay: svg('<path d="M5 12l5 5L20 7"/>'), posta: svg('<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 7l9 6 9-6"/>'), takvim: svg('<rect x="4" y="5" width="16" height="15" rx="1"/><path d="M4 10h16M8 3v4M16 3v4"/>'), metin: svg('<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>'), yorum: svg('<path d="M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5"/>'), kayit: svg('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'), dur: svg('<rect x="6" y="6" width="12" height="12" rx="1"/>'), calis: svg('<path d="M7 5l12 7-12 7z"/>'), asagi: svg('<path d="m7 10 5 5 5-5"/>'), aralik: svg('<path d="M12 6h8M12 12h8M12 18h8M6 4v16M3.5 6.5 6 4l2.5 2.5M3.5 17.5 6 20l2.5-2.5"/>'), cevir: svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'), diger: svg('<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>'), geri: svg('<path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>'), ileri: svg('<path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6"/>'), topla: svg('<path d="m6 15 6-6 6 6"/>')
    };
    const D = () => window.UkiDuzen;
    const T = (ad, ...a) => () => D().Tablo[ad](...a);
    // '#id': düğüm taşınır · 'id:x': özgün düğmeyi çalıştıran yeni düğme · 'm:Etiket': menü komutu · {ad, simge, is}: yeni komut
    // Sıra ve gruplar resmî editörle aynıdır; ek araçlar ilgili sekmenin sonunda veya "Araçlar"dan sonraki sekmelerdedir.
    // Grup adı iki parçalıysa ikincisi klasik (masaüstü) görünümde yazar.
    const SEKME = [
        ['Dosya', [
            ['Belge', { b: ['id:btn-new|Yeni', 'id:btn-open|Aç'] }],
            ['Kaydet', { b: ['id:btn-save|Kaydet', 'id:ude-pill-docx|Word kaydet', { cevir: 1 }] }],
            ['Çıktı', { b: ['id:btn-print|Yazdır', 'id:ude-btn-pdf|PDF olarak kaydet', { ad: 'E-posta ile gönder', simge: S.posta, is: () => D().eposta() }] }],
            ['Yedekler ve diğerleri', { b: [{ dosya: 1 }] }]
        ]],
        ['Giriş', [
            ['Pano', { b: [{ ref: 'm:Yapıştır', liste: [['Yalnız metni yapıştır', () => D().duzYapistir()]] }], k: ['m:Kes', 'm:Kopyala', 'id:btn-format-painter|Biçim Boyacısı'] }],
            ['Yazı Tipi|Font', { s: [[{ stil: 1 }, '#font-family-select', '#font-size-select', { ad: 'Puntoyu büyüt', yazi: 'A˄', is: () => D().puntoAdim(1) }, { ad: 'Puntoyu küçült', yazi: 'A˅', is: () => D().puntoAdim(-1) }, { harf: 1 }],
                ['c:bold', 'c:italic', 'c:underline', 'c:strikeThrough', { ad: 'Alt simge', yazi: 'a₂', is: () => D().simge('sub') }, { ad: 'Üst simge', yazi: 'a²', is: () => D().simge('super') }, 'r:text-color-picker', { vurgu: 1 }, { ad: 'Biçimi temizle', simge: S.silgi, is: () => D().temizle() }]] }],
            ['Paragraf', { s: [[{ liste: 1, tur: 'bulleted' }, { liste: 1, tur: 'numbered' }, 'c:outdent', 'c:indent', 'm:Görünmez karakterler'], ['c:justifyLeft', 'c:justifyCenter', 'c:justifyRight', 'c:justifyFull', { aralik: 1 }]] }],
            ['Düzenleme|Arama', { b: [{ ref: 'm:Bul ve değiştir|Bul / Değiştir', liste: [['Sayfaya git', () => menuBul('Sayfaya git…').run()], ['Tümünü seç', () => window.UkiEditFix.selectAll()]] }] }]
        ]],
        ['Düzenle', [
            ['Kayıt yönetimi', { b: ['m:Geri al', 'm:İleri al|Yinele'] }],
            ['Seçim', { b: [{ ad: 'Tümünü seç', simge: S.sec, is: () => window.UkiEditFix.selectAll() }, 'm:Sayfaya git…|Sayfaya git'] }],
            ['Sayfa yapısı', { b: ['m:Sayfa yapısı…|Sayfa yapısı'] }]
        ], 'klasik'],
        ['Ekle', [
            ['Sayfalar / Nesneler', { b: ['m:Resim ekle / düzenle…|Resim', 'm:Tablo ekle…|Tablo', 'm:Sayfa kesmesi (sonraki sayfa)|Sayfa sonu', 'm:Sembol ekle…|Simge', { ref: { ad: 'Tarih', simge: S.takvim, is: () => D().tarih('gun') }, liste: [['Bugünün tarihi (gg.aa.yyyy)', () => D().tarih('gun')], ['Tarih yazıyla (1 Ocak 2027)', () => D().tarih('uzun')], ['Tarih ve saat', () => D().tarih('saat')]] }] }],
            ['Üst/Alt Bilgi', { o: ['m:Üst yazı (üst bilgi)…|Üst bilgi', 'm:Alt yazı (alt bilgi)…|Alt bilgi', 'm:Sayfa numarası…|Sayfa no', 'm:Tab (sekme boşluğu)|Tab'], k: ['m:Üst yazıyı kaldır|Üst bilgiyi kaldır', 'm:Alt yazıyı kaldır|Alt bilgiyi kaldır'] }],
            ['Bağlantı', { b: ['m:Köprü ekle…|Köprü', 'm:Barkod ekle…|Barkod'] }],
            ['Antet', { b: ['m:Kurum anteti / arka plan resmi…|Kurum anteti', 'm:Avukat antet hazırlayıcı…|Avukat anteti'] }]
        ]],
        ['Görünüm', [
            ['Göster', { k: ['m:Cetvel', 'm:Görünmez karakterler', 'm:Sayfa önizlemeleri', 'm:Güvenlik filigranı', 'm:Mizanpaj denetçisi'] }],
            ['Sayfa', { b: ['m:Sayfa yapısı…|Sayfa yapısı', 'id:btn-insert-bg-image|Sayfa arka planı'] }],
            ['Yakınlaştır', { d: ['#zoom-select'] }],
            ['Görünüş', { b: ['m:Karanlık tema', 'm:Klasik UYAP tasarımı|Klasik UYAP görünümü'], k: ['m:Sayfa koyu (gece okuma)|Koyu sayfa', 'm:Tam ekran', 'id:ude-pill-zen|Odak modu'] }]
        ]],
        ['Biçim', [
            ['Özellikler', { b: ['m:Yazı tipi…|Yazı tipi özellikleri', 'm:Paragraf…|Paragraf özellikleri', { ad: 'Sekme ayarları', simge: S.sekme, is: () => { menuBul('Paragraf…').run(); setTimeout(() => { const b = $('btn-para-tab-stop'); if (b) b.click(); }, 120); } }] }],
            ['Metin', { b: [{ harfBuyuk: 1 }, 'id:btn-spellcheck-all|Harf denetimi'], onay: ['chk-auto-caps', 'chk-title-caps', 'chk-spellcheck'] }],
            ['Biçimlendirme', { b: ['id:btn-format-painter|Biçim boyacısı', { ad: 'Biçimlendirmeyi temizle', simge: S.silgi, is: () => D().temizle() }] }],
            ['Stiller', { d: ['#quick-styles-group'] }],
            ['Renkler', { k: ['m:Yazı rengi…|Yazı rengi', 'm:Sayfa rengi (kâğıt)…|Sayfa rengi', 'm:Tuval rengi (masaüstü)…|Tuval rengi', 'm:Tasarımı ve renkleri sıfırla|Renkleri sıfırla'] }]
        ]],
        ['Araçlar', [
            ['Araçlar', { b: ['m:Kullanım istatistikleri|Kelime bilgisi', 'm:Harf denetimi (Tümünü denetle)…|Yazım denetimi', 'id:ude-btn-sign|E-imza ile imzala', 'f:Mobil imza ile imzala|Mobil imza ile imzala', 'm:Elektronik imzaları incele|İmzalar', 'f:Toplu imzala (çoklu .udf)|Toplu imzala', 'm:Kısayol tuşları|Klavye kısayolları'] }],
            ['Sözlük ve ses', { b: ['m:Hukuk sözlüğü'], k: ['m:Sözlük ipuçları (üzerine gelince)|Sözlük ipuçları', 'id:btn-language-tools|Dil ve ses'] }],
            ['Makro', { k: [{ ad: 'Makro kaydını başlat', simge: S.kayit, is: () => window.UkiMakro.basla(), check: () => window.UkiMakro.kayitta() }, { ad: 'Makro kaydını durdur', simge: S.dur, is: () => window.UkiMakro.durdur() }, { makro: 1 }] }],
            ['Belge', { b: ['m:Belge tara (OCR)|Belge tara'], k: ['m:Markdown (.md) olarak indir|Markdown indir'] }]
        ]],
        ['İnceleme', [
            ['Açıklamalar', { b: [{ ad: 'Açıklama ekle', simge: S.yorum, is: () => window.UkiYorum.ekle() }], k: [{ ad: 'Açıklama: önceki', simge: S.geri, is: () => window.UkiYorum.gez(-1) }, { ad: 'Açıklama: sonraki', simge: S.ileri, is: () => window.UkiYorum.gez(1) }, { ad: 'Açıklamaları göster', simge: S.yorum, is: () => window.UkiYorum.gorunur(), check: () => window.UkiYorum.acikMi() }, { ad: 'Açıklamayı sil', simge: S.cop, is: () => window.UkiYorum.sil() }, { ad: 'Tüm açıklamaları sil', simge: S.cop, is: () => window.UkiYorum.hepsiniSil() }] }],
            ['Değişiklikler', { b: [{ ad: 'Değişiklikleri izle', simge: S.izle, is: () => window.UkiDegisiklik.izle(), check: () => window.UkiDegisiklik.acikMi() }], k: [{ ad: 'Değişiklik: önceki', simge: S.geri, is: () => window.UkiDegisiklik.geri() }, { ad: 'Değişiklik: sonraki', simge: S.ileri, is: () => window.UkiDegisiklik.ileri() }, { ad: 'Tümünü kabul et', simge: S.onay, is: () => window.UkiDegisiklik.hepsiniKabul() }, { ad: 'Tümünü geri al', simge: S.geri, is: () => window.UkiDegisiklik.hepsiniGeriAl() }] }],
            ['Karşılaştırma', { b: ['id:ude-pill-diff|Belge karşılaştır', 'id:ude-pill-versions|Sürüm geçmişi'] }]
        ]],
        ['Tablo', [
            ['Tablo', { b: ['m:Tablo ekle…|Tablo ekle'], k: [{ ad: 'Çerçeveli', simge: S.cerceve, is: T('kenarlik', true) }, { ad: 'Çerçevesiz', simge: S.cercevesiz, is: T('kenarlik', false) }, { ad: 'Tabloyu sil', simge: S.cop, is: T('sil') }] }],
            ['Satırlar', { k: [{ ad: 'Üste satır ekle', simge: S.satirAlt, is: T('satirEkle', false) }, { ad: 'Alta satır ekle', simge: S.satir, is: T('satirEkle', true) }, { ad: 'Satırı sil', simge: S.satirSil, is: T('satirSil') }] }],
            ['Sütunlar', { k: [{ ad: 'Sola sütun ekle', simge: S.sutun, is: T('sutunEkle', false) }, { ad: 'Sağa sütun ekle', simge: S.sutunSag, is: T('sutunEkle', true) }, { ad: 'Sütunu sil', simge: S.sutunSil, is: T('sutunSil') }] }],
            ['Hücre', { b: [{ ad: 'Birleştir', simge: S.birles, is: T('birlestir') }, { ad: 'Böl', simge: S.bol, is: T('bol') }] }],
            ['Metin', { b: [{ ad: 'Tablodan sonra satır', simge: S.paragraf, is: T('sonrasinaParagraf') }] }]
        ]],
        ['Şablon', [
            ['Dilekçe ve yazı şablonları', { d: ['#template-select'] }],
            ['Otomatik metin', { b: [{ ad: 'Otomatik metinler', ipucu: 'Kayıtlı metinleri görüntüle, belgeye ekle', simge: S.metin, is: () => window.openSnippetsModal() }, { ad: 'Seçimi kaydet', ipucu: 'Seçili metni otomatik metin olarak kaydet', simge: S.yorum, is: () => window.openSnippetsModal(true) }] }],
            ['Şablon kütüphanesi', { b: [{ ad: 'Şablon kütüphanesi', simge: S.metin, is: () => window.openTemplatesManagerModal() }, { ad: 'Belgeyi şablon olarak paylaş', simge: S.yorum, is: () => window.openTemplateShareModal() }] }],
            ['Kişisel veri', { b: ['id:btn-quick-kvkk|KVKK arındır'] }]
        ]],
        ['657 Araçları', [
            ['Yapay zekâ', { b: ['id:ude-pill-ai|AI Asistan'] }],
            ['Paylaşım', { b: ['id:ude-pill-share|UDF paylaş', 'id:ude-pill-access-code|Kodla aç'] }],
            ['Kişisel veri', { b: ['id:ude-pill-kvkk|KVKK merkezi'] }],
            ['Hukuk', { b: [{ ad: 'Hukuki kısaltmalar', simge: S.metin, is: () => window.UkiLegalGlossary.openModal() }] }],
            ['Yardım', { k: ['m:Neler yeni?', 'm:Gizlilik ve güvenlik|Gizlilik', 'm:Hakkında / geliştirici|Hakkında'] }]
        ]],
        ['Kişisel', [['Kişisel menü', { kisisel: 1 }]]]
    ];
    // Şeritte aynı işi yapan başka bir düğmesi olan özgün düğmeler.
    const AYNI = { 'btn-font-dialog': 'Yazı tipi özellikleri',
        'btn-new': 'Dosya menüsü', 'btn-open': 'ude-btn-open', 'btn-save': 'ude-btn-save', 'btn-print': 'ude-btn-print', 'btn-export-docx': 'ude-pill-docx', 'btn-export-md': 'Markdown', 'btn-ai-assistant': 'ude-pill-ai', 'btn-whats-new': 'Neler yeni?',
        'btn-header-stats': 'Kullanım istatistikleri', 'btn-theme-toggle': 'Karanlık tema', 'btn-uyap-classic-toggle': 'Klasik UYAP tasarımı', 'btn-page-setup': 'Sayfa yapısı', 'btn-toggle-thumbnails': 'Sayfa önizlemeleri', 'btn-view-signatures': 'Elektronik imzaları incele',
        'btn-insert-table': 'Tablo ekle', 'btn-find-replace': 'Bul ve değiştir', 'btn-shortcuts': 'Kısayol tuşları', 'btn-insert-image': 'Resim', 'btn-insert-symbol': 'Sembol', 'btn-insert-barcode': 'Barkod', 'btn-insert-link': 'Köprü', 'btn-antet-setup': 'Kurum anteti', 'btn-lawyer-antet': 'Avukat anteti',
        'page-color-picker': 'Sayfa rengi', 'canvas-color-picker': 'Tuval rengi', 'btn-legal-dictionary': 'Hukuk sözlüğü', 'btn-ocr-scan': 'Belge tara', 'btn-toggle-ruler': 'Cetvel', 'btn-toggle-watermark': 'Güvenlik filigranı', 'btn-doc-dark': 'Koyu sayfa', 'zoom-select': 'ude-zoom-select', 'ude-pill-ribbon-toggle': 'Şeridi daralt', 'ude-pill-more': 'Sekmeler'
    };
    const MENU_AYNI = ['Geri al', 'İleri al', 'Yakınlaştırma', 'Otomatik büyük harf (cümle başı)', 'Antet / arka plan resmi…', 'Tüm tasarım ve renkleri sıfırla…'];
    const kullanilan = new Set(), tazeler = [];
    let dosyaMenusu = null, menuler = {};
    const bulunamayan = [];
    let serit = null, renk = 2;

    function menuBul(ad) {
        for (const liste of Object.values(menuler)) for (const m of liste) if (m && m.label === ad) return m;
        return null;
    }
    // Düğmeye basınca belge içindeki seçim kaybolmasın.
    const koru = (b) => { b.addEventListener('mousedown', (e) => e.preventDefault()); return b; };

    function dugme(o, tur) {
        const b = koru(el('button', 'rb-' + tur));
        b.type = 'button'; b.title = o.ipucu || o.ad; b.setAttribute('aria-label', o.ad);
        const i = el('span', 'rb-simge'); if (o.yazi) { i.textContent = o.yazi; i.classList.add('rb-harf'); } else if (o.simge) i.innerHTML = o.simge;
        if (o.yazi || o.simge) b.append(i);
        if (tur !== 'mini') b.append(el('span', 'rb-ad', o.ad));
        b.addEventListener('click', (e) => { o.is(e); tazele(); });
        if (o.check) { b.setAttribute('aria-pressed', 'false'); tazeler.push(() => b.setAttribute('aria-pressed', o.check() ? 'true' : 'false')); }
        return b;
    }
    function coz(x, tur) {
        if (typeof x === 'object') {
            if (x.vurgu) return vurguDugmesi();
            if (x.harf || x.harfBuyuk) return harfMenusu(x.harfBuyuk);
            if (x.aralik) return aralikMenusu();
            if (x.cevir) return cevirMenusu();
            if (x.dosya) { const k = dosyaMenusu; if (!k) return null; k.classList.add('rb-dosya'); const t = $('btn-file-menu'); t.setAttribute('aria-label', 'Tüm dosya işlemleri'); t.innerHTML = '<span class="rb-simge">' + S.diger + '</span><span>Tüm dosya işlemleri</span>'; t.addEventListener('click', () => { const r = t.getBoundingClientRect(), f = k.querySelector('.fm-menu'); f.style.left = r.left + 'px'; f.style.top = r.bottom + 4 + 'px'; }); return k; }
            if (x.tur) return listeMenusu(x.tur);
            if (x.makro) { const b = dugme({ ad: 'Makro çalıştır', simge: S.calis, is: () => {} }, 'kucuk'), k = acilir(b, []); b.addEventListener('mousedown', () => window.UkiMakro.listele(k.querySelector('.rb-liste'))); b.addEventListener('focus', () => window.UkiMakro.listele(k.querySelector('.rb-liste'))); return k; }
            if (x.stil) return stilKutusu();
            if (x.liste) { const k = el('div', 'rb-ikili'), a = dugme({ ad: 'Seçenekler: ' + (x.ref.ad || x.ref.split('|').pop().replace('m:', '')), simge: S.asagi, is: () => {} }, 'mini'); k.append(coz(x.ref, tur), acilir(a, x.liste.map(([ad, is]) => dugme({ ad, is }, 'kucuk')))); return k; }
            return dugme(x, tur);
        }
        if (x[0] === '#') { const d = $(x.slice(1)); if (d) kullanilan.add(d); return d; }
        if (x.startsWith('c:')) { const d = document.querySelector(`.toolbar [data-command="${x.slice(2)}"]`); if (d) { kullanilan.add(d); koru(d); } return d; }
        if (x.startsWith('r:')) { const g = $(x.slice(2)), d = g && g.closest('.color-picker-wrapper'); if (d) kullanilan.add(g); return d; }
        if (x.startsWith('f:')) { // Dosya menüsündeki bir komut
            const [y, a] = x.slice(2).split('|'), d = Array.from(dosyaMenusu ? dosyaMenusu.querySelectorAll('.fm-item') : []).find((b) => b.querySelector('.fm-label') && b.querySelector('.fm-label').textContent === y);
            return d ? dugme({ ad: a || y, simge: DOSYA_SIMGE[y] || d.querySelector('.fm-ico').innerHTML, is: () => d.click() }, tur) : null;
        }
        const [ref, ad, yazi] = x.slice(x.indexOf(':') + 1).split('|');
        if (x.startsWith('id:')) {
            const d = $(ref); if (!d) return null; kullanilan.add(d);
            const s = d.querySelector('svg');
            return dugme({ ad: ad || d.title, ipucu: d.title || ad, yazi, simge: ref === 'ude-btn-sign' ? IMZA : s ? s.outerHTML.replace(/ (width|height|style|class)="[^"]*"/g, '') : (EK[ref] || S.sec), is: () => d.click() }, tur);
        }
        const m = menuBul(ref); if (!m) return null; kullanilan.add(m);
        return dugme({ ad: ad || ref, ipucu: ref.replace('…', '') + (m.kbd ? ' (' + m.kbd + ')' : ''), simge: MENU_SIMGE[ref] || m.icon, is: (e) => m.run(e), check: m.check }, tur);
    }
    const DOSYA_SIMGE = { 'Mobil imza ile imzala': svg('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'), 'Toplu imzala (çoklu .udf)': svg('<path d="M8 3h9l3 3v11H8zM4 7v14h12M11 13l2 2 4-4"/>') };
    const MENU_SIMGE = { 'Sembol ekle…': svg('<path d="M4 20h5v-3a7 7 0 1 1 6 0v3h5"/>'), 'Köprü ekle…': svg('<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17"/>'), 'Barkod ekle…': svg('<path d="M4 5v14M7 5v14M11 5v14M14 5v14M17 5v14M20 5v14"/>'), 'Tab (sekme boşluğu)': S.sekme, 'Sayfaya git…': svg('<path d="M6 3h8l4 4v14H6zM9 14h6M13 12l2 2-2 2"/>'), 'Görünmez karakterler': S.pilcrow, 'Geri al': S.geri, 'İleri al': S.ileri, 'Yapıştır': S.yapistir, 'Kes': S.kes, 'Kopyala': S.kopya };
    const IMZA = svg('<path d="M14 4H5v16h14v-7M9 16l1-3 8-8 2 2-8 8z"/>');
    const EK = {
        'ude-pill-ai': svg('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16v4M17 18h4"/>'), 'ude-pill-share': svg('<path d="M12 15V3M8 7l4-4 4 4M5 13v7h14v-7"/>'), 'ude-pill-access-code': svg('<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>'),
        'ude-pill-kvkk': svg('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), 'btn-quick-kvkk': svg('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), 'btn-language-tools': svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
        'ude-pill-diff': svg('<path d="M4 4h7v16H4zM13 4h7v16h-7zM6 8h3M15 8h3M6 12h3M15 14h3"/>'), 'ude-pill-versions': svg('<path d="M4 12a8 8 0 1 0 3-6L4 8M4 4v4h4M12 8v5l3 2"/>'), 'ude-pill-zen': svg('<circle cx="12" cy="12" r="3"/><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), 'btn-insert-bg-image': svg('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/>')
    };
    function acilir(dug, icerik) {
        const k = el('div', 'rb-acilir'), p = el('div', 'rb-liste'); p.hidden = true; p.append(...icerik); k.append(dug, p);
        dug.setAttribute('aria-haspopup', 'true'); dug.setAttribute('aria-expanded', 'false');
        const kapat = () => { p.hidden = true; dug.setAttribute('aria-expanded', 'false'); };
        dug.addEventListener('click', () => { p.hidden = !p.hidden; dug.setAttribute('aria-expanded', String(!p.hidden)); const r = dug.getBoundingClientRect(); p.style.left = r.left + 'px'; p.style.top = r.bottom + 4 + 'px'; });
        p.addEventListener('click', kapat);
        document.addEventListener('mousedown', (e) => { if (!k.contains(e.target)) kapat(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') kapat(); });
        return k;
    }
    function vurguDugmesi() {
        const b = dugme({ ad: 'Vurgu rengi', yazi: 'ab', is: () => {} }, 'mini'); b.classList.add('rb-vurgu');
        return acilir(b, [['Sarı', '#ffff00'], ['Yeşil', '#a7f3a0'], ['Mavi', '#a5d8ff'], ['Pembe', '#ffc9de'], ['Vurgu yok', '']].map(([ad, r]) => { const x = dugme({ ad, simge: `<i style="background:${r || 'none'}"></i>`, is: () => D().vurgu(r) }, 'kucuk'); return x; }));
    }
    function listeMenusu(tur) {
        const sayi = tur === 'numbered', ad = sayi ? 'Numaralandırma' : 'Madde işaretleri', C = window.UkiCore, k = el('div', 'rb-yan');
        const ornek = (t) => (sayi ? [1, 2, 3].map((n) => C.formatNumberMarker(t, n)).join('  ') : C.formatBulletGlyph(t));
        k.append(dugme({ ad, simge: sayi ? S.sayi : S.madde, is: () => D().liste(tur) }, 'mini'), acilir(dugme({ ad: ad + ' seçenekleri', simge: S.asagi, is: () => {} }, 'mini'), [
            ...(sayi ? D().NUMARA : D().MADDE).map((t) => dugme({ ad: ornek(t), is: () => D().liste(tur, t) }, 'kucuk')),
            dugme({ ad: 'Alt düzeye indir', is: () => D().listeDuzeyi(1) }, 'kucuk'), dugme({ ad: 'Üst düzeye çıkar', is: () => D().listeDuzeyi(-1) }, 'kucuk')
        ]));
        return k;
    }
    /** Klasik görünümde yazı tipinin solundaki stil kutusu. */
    function stilKutusu() {
        const Q = window.UkiQuickStyles, s = el('select', 'rb-stil'); if (!Q || !Q.hazirlar) return null;
        s.title = 'Stil'; s.setAttribute('aria-label', 'Stil'); s.append(new Option('Gövde', ''));
        Q.hazirlar.forEach((h, i) => s.append(new Option(h.name || h.title || h.label, i)));
        s.addEventListener('change', () => { const h = Q.hazirlar[s.value] || Q.hazirlar.find((x) => x.id === 'preset-uyap-standart'); if (h) Q.applyPreset(h); s.value = ''; });
        return s;
    }
    function aralikMenusu() {
        return acilir(dugme({ ad: 'Satır aralığı', simge: S.aralik, is: () => {} }, 'mini'), [...[1, 1.15, 1.5, 2, 2.5, 3].map((n) => dugme({ ad: String(n).replace('.', ','), is: () => D().satirAraligi(n) }, 'kucuk')), coz('id:btn-para-setup|Diğer seçenekler', 'kucuk')]);
    }
    function cevirMenusu(tur) {
        const o = $('ude-btn-convert'), l = Array.from(document.querySelectorAll('#ude-convert-menu button')); if (!o) return null;
        kullanilan.add(o); l.forEach((b) => kullanilan.add(b));
        return acilir(dugme({ ad: 'Dönüştür', ipucu: 'Belgeyi Word, PDF, ODT, RTF, HTML, TXT, Markdown, CSV veya UDF olarak indir', simge: S.cevir, is: () => {} }, tur || 'buyuk'), l.map((b) => dugme({ ad: b.textContent.trim(), is: () => b.click() }, 'kucuk')));
    }
    function harfMenusu(buyuk) {
        return acilir(dugme({ ad: 'Büyük/küçük harf', yazi: 'Aa', is: () => {} }, buyuk ? 'buyuk' : 'mini'), [['BÜYÜK HARF', 'buyuk'], ['küçük harf', 'kucuk'], ['Baş Harfler Büyük', 'ilk'], ['tERSİNE çEVİR', 'cevir']].map(([ad, t]) => dugme({ ad, simge: S.harf, is: () => D().harf(t) }, 'kucuk')));
    }
    function tazele() { setTimeout(() => tazeler.forEach((f) => f()), 60); }

    function grup(ad, o) {
        const g = el('div', 'rb-grup'), i = el('div', 'rb-ic'); g.setAttribute('role', 'group');
        const ekle = (k, x, tur) => { const d = coz(x, tur); if (d) k.append(d); else bulunamayan.push(typeof x === 'string' ? x : JSON.stringify(x)); };
        (o.b || []).forEach((x) => ekle(i, x, 'buyuk'));
        (o.o || []).forEach((x) => ekle(i, x, 'orta'));
        i.querySelectorAll('.rb-buyuk').forEach((b) => { b.dataset.r = renk++ % 4; });
        if (o.k) { const k = el('div', 'rb-kucukler'); o.k.forEach((x) => (x ? ekle(k, x, 'kucuk') : k.append(el('span', 'rb-bos')))); k.style.setProperty('--n', Math.min(3, o.k.length)); i.append(k); }
        if (o.s) { const k = el('div', 'rb-satirlar'); o.s.forEach((l) => { const s = el('div', 'rb-satir'); l.forEach((x) => ekle(s, x, 'mini')); k.append(s); }); i.append(k); }
        if (o.onay) { const k = el('div', 'rb-kucukler'); o.onay.forEach((id) => { const c = $(id); if (!c) return; kullanilan.add(c); const l = c.closest('label'); l.className = 'rb-onay'; k.append(l); }); i.append(k); }
        (o.d || []).forEach((x) => ekle(i, x));
        if (o.kisisel) i.dataset.kisisel = '';
        const [guncel, klasik] = ad.split('|'), t = el('div', 'rb-baslik'); t.append(el('span', klasik ? 'rb-guncel' : '', guncel)); if (klasik) t.append(el('span', 'rb-klasik', klasik)); g.setAttribute('aria-label', guncel);
        g.append(i, t);
        return g;
    }

    function kur() {
        const ust = document.querySelector('.header-bar'), eskiUst = $('ude-top-viewer-toolbar'), arac = document.querySelector('.toolbar');
        if (!ust || !eskiUst || !arac || !window.UkiTopbar || !window.UkiTopbar.menuler || $('uki-serit')) return;
        menuler = window.UkiTopbar.menuler;
        dosyaMenusu = $('btn-file-menu') && $('btn-file-menu').closest('.fm-root');
        serit = el('section', 'uki-serit'); serit.id = 'uki-serit'; serit.setAttribute('aria-label', 'Komutlar');

        const hizli = el('div', 'rb-hizli'); hizli.setAttribute('role', 'toolbar'); hizli.setAttribute('aria-label', 'Hızlı erişim');
        ['btn-tb-undo', 'btn-tb-redo'].forEach((id) => { const d = $(id); if (d) { kullanilan.add(d); koru(d); hizli.append(d); } });
        ['ude-btn-save|Kaydet', 'btn-new|Yeni belge', 'ude-btn-open|Belge aç', 'ude-btn-print|Yazdır', 'ude-btn-sign|E-imza ile imzala'].forEach((x) => { const d = coz('id:' + x, 'mini'); if (d) hizli.append(d); });
        const cevir = cevirMenusu('kucuk'); if (cevir) { cevir.classList.add('rb-cevir'); hizli.append(cevir); }
        const kvkk = coz('id:ude-pill-kvkk|KVKK', 'mini'); if (kvkk) { kvkk.classList.add('rb-kvkk'); kvkk.title = 'Kişisel verileri bul ve maskele'; kvkk.append(Object.assign(el('span', 'rb-ad'), { textContent: 'KVKK' })); hizli.append(kvkk); }
        ust.querySelector('.brand').after(hizli);
        const durum = el('div', 'rb-durum'), st = $('stat-status'), bul = $('ude-btn-search');
        if (st) durum.append(st.closest('.status-item'));
        durum.append(coz('m:Karanlık tema', 'mini')); if (bul) { kullanilan.add(bul); const y = bul.querySelector('.ude-viewer-btn-label'); y.textContent = 'Ara'; y.append(el('kbd', '', 'Ctrl+K')); durum.append(bul); } ust.append(durum);

        const seri = el('div', 'rb-sekmeler'); seri.setAttribute('role', 'tablist'); seri.setAttribute('aria-label', 'Şerit sekmeleri');
        const paneller = el('div', 'rb-paneller'), sekmeler = [];
        SEKME.forEach(([ad, gruplar, yalniz], n) => {
            const b = el('button', 'rb-sekme', ad), p = el('div', 'rb-panel'); b.type = 'button'; b.id = 'rb-s' + n; b.dataset.ad = ad; if (yalniz) b.classList.add('rb-' + yalniz); p.id = 'rb-p' + n;
            b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', p.id); p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', b.id);
            gruplar.forEach(([g, o]) => p.append(grup(g, o)));
            koru(b); b.addEventListener('click', () => { if (serit.classList.contains('dar')) daralt(false); ac(n); }); b.addEventListener('dblclick', () => daralt());
            b.addEventListener('keydown', (e) => { const y = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!y) return; e.preventDefault(); let k = n; do k = (k + y + SEKME.length) % SEKME.length; while (!sekmeler[k].offsetWidth); ac(k); sekmeler[k].focus(); });
            sekmeler.push(b); seri.append(b); paneller.append(p);
        });
        function ac(n) { sekmeler.forEach((s, i) => { s.setAttribute('aria-selected', String(i === n)); s.tabIndex = i === n ? 0 : -1; paneller.children[i].hidden = i !== n; }); tazele(); }
        function daralt(d) { const y = serit.classList.toggle('dar', d); dar.setAttribute('aria-expanded', String(!y)); try { localStorage.setItem('uki-serit-dar', y ? '1' : ''); } catch (_) { /* yoksay */ } window.dispatchEvent(new Event('resize')); }
        const sag = el('div', 'rb-sag');
        const dar = dugme({ ad: 'Şeridi daralt veya aç', simge: S.topla, is: () => daralt() }, 'mini'); dar.id = 'rb-dar'; dar.setAttribute('aria-expanded', 'true'); sag.append(dar); seri.append(sag);
        serit.append(seri, paneller); ust.after(serit);
        document.documentElement.setAttribute('data-ui-duzen', 'serit');
        ac(SEKME.findIndex((x) => x[0] === 'Giriş')); durumCubugu(); window.UkiMakro.kisiselCiz(); let kayit = ''; try { kayit = localStorage.getItem('uki-serit-dar'); } catch (_) { /* yoksay */ } if (kayit) daralt(true);

        // İmleç tabloya girince Tablo sekmesi belirginleşir; sekme kendiliğinden değişmez.
        const tb = sekmeler[SEKME.findIndex((x) => x[0] === 'Tablo')];
        document.addEventListener('selectionchange', () => { const n = window.getSelection().anchorNode, e = n && (n.nodeType === 3 ? n.parentElement : n); tb.classList.toggle('etkin', !!(e && e.closest && e.closest('#editor td, #editor th'))); });
    }

    /** Durum çubuğu: solda sayfa, kâğıt, paragraf, kelime; sağda yakınlaştırma ve sürüm. */
    function durumCubugu() {
        const sol = document.querySelector('.status-left'), sag = document.querySelector('.status-right'), zum = $('ude-zoom-select');
        const nav = document.querySelector('.page-nav-controls'), kagit = el('span', 'status-item rb-kagit'), par = el('span', 'status-item rb-par'), secim = el('span', 'status-item rb-secim');
        if (!sol || !sag) return;
        sol.prepend(...[nav, kagit, par, $('stat-words'), $('stat-chars'), secim].filter(Boolean));
        if (zum) { kullanilan.add(zum); zum.setAttribute('aria-label', 'Yakınlaştırma'); sag.append(zum);
            const surgu = el('input', 'rb-surgu'); Object.assign(surgu, { type: 'range', min: 50, max: 200, step: 5, value: 100, title: 'Yakınlaştır' }); surgu.setAttribute('aria-label', 'Yakınlaştırma sürgüsü');
            const ara = new Option('', ''); ara.hidden = true; zum.append(ara);
            surgu.addEventListener('input', () => { const v = surgu.value; if (!Array.from(zum.options).some((o) => o !== ara && o.value === v)) { ara.value = v; ara.textContent = v + ' %'; } zum.value = v; zum.dispatchEvent(new Event('change')); });
            zum.addEventListener('change', () => { if (!isNaN(zum.value)) surgu.value = zum.value; }); zum.before(surgu); }
        const surum = $('app-version-badge'); if (surum) sag.append(surum);
        const yaz = () => {
            const e = $('editor'), en = Math.round(e.offsetWidth / 96 * 25.4), s = window.getSelection(), n = s.anchorNode, p = n && e.contains(n) && (n.nodeType === 3 ? n.parentElement : n).closest('p');
            const kb = $('stat-margins-info'); if (kb) kagit.title = kb.textContent;
            kagit.textContent = { 210: 'A4 - Dikey', 297: 'A4 - Yatay', 148: 'A5 - Dikey' }[en] || en + ' mm';
            const sm = s.isCollapsed || !e.contains(n) ? '' : s.toString().trim(), sk = sm ? sm.split(/\s+/).length : 0;
            secim.hidden = !sk; secim.textContent = sk ? 'Seçili: ' + sk + ' kelime, ' + sm.length + ' karakter' : '';
            par.textContent = 'Paragraf: ' + (p ? Array.prototype.indexOf.call(e.querySelectorAll('p'), p) + 1 : 1);
        };
        let zaman = 0; document.addEventListener('selectionchange', () => { clearTimeout(zaman); zaman = setTimeout(yaz, 200); }); yaz(); setTimeout(yaz, 1500);
    }

    /** Eski araç çubuklarında ve menülerde olup şeritte karşılığı bulunmayan komutlar. */
    function eksik() {
        const o = bulunamayan.slice();
        document.querySelectorAll('.header-bar button, .header-bar select, .ude-top-viewer-toolbar button, .ude-top-viewer-toolbar select, .toolbar button, .toolbar select, .toolbar input').forEach((d) => {
            if (d.closest('.fm-menu, .tb-menu, .quick-styles-dropdown-panel, .ude-convert-menu, .rb-hizli, .rb-durum') || kullanilan.has(d) || AYNI[d.id] || d.id === 'signature-badge') return;
            o.push(d.id || d.title || d.textContent.trim());
        });
        Object.values(menuler).forEach((l) => l.forEach((m) => { if (m && m.label && !kullanilan.has(m) && !MENU_AYNI.includes(m.label) && ![...kullanilan].some((k) => k.label === m.label)) o.push('menü: ' + m.label); }));
        return o;
    }

    window.UkiRibbon = { kur, eksik };
    function basla() {
        const dar = window.matchMedia && window.matchMedia('(max-width: 900px)');
        if (dar && dar.matches) { dar.addEventListener('change', basla, { once: true }); return; }
        if (document.documentElement.classList.contains('embed') || document.body.classList.contains('embed-mode')) return;
        kur();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(basla, 0)); else setTimeout(basla, 0);
})();
