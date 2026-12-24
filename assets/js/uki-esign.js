/* E-İmza, Mobil İmza (F8), Toplu İmzala (5.3.00) ve APDU / PKCS#11 Ayarları (5.4.06)
 * Tarayıcı USB akıllı karta veya GSM SIM karta doğrudan erişemez; resmî UDE ile aynı mimariyle
 * bilgisayarda kurulu Adalet E-İmza istemcisine (varsayılan http://localhost:5975/) bağlanır.
 * Belge ve PIN yalnızca kullanıcının seçtiği yerel uygulamaya gider; hiçbir harici sunucuya
 * gönderilmez, PIN ve TCKN kesinlikle saklanmaz. */
(function (window, document) {
    'use strict';

    // Operatör başvurusu tamamlanana kadar mobil imza hiçbir yerde gösterilmez; açmak için true yapılır.
    var MOBIL_ACIK = false;
    var LS_KEY = 'uki_esign_settings_v1';
    var DEFAULT_SETTINGS = {
        bridgeUrl: 'http://localhost:5975/',
        mobileGatewayUrl: 'http://localhost:5975/api/v1/mobilesignature/signUdf',
        apduActive: false,
        pkcs11Library: 'auto',
        fastSignEnabled: false // UYAP 5.4.02: imzalama aşamasında hızlı imza varsayılan kapalı
    };

    // C:\Uyap\Uyap Kelime Islemci\editor_lib.jar -> smartcard-config.xml kütüphaneleri
    var PKCS11_LIBS = [
        { id: 'auto', label: 'Otomatik Algıla (Önerilen)' },
        { id: 'akisp11', label: 'akisp11 — AKİS / Kamu SM (TÜBİTAK)' },
        { id: 'eTPKCS11', label: 'eTPKCS11 — SafeNet / Aladdin eToken' },
        { id: 'aetpkss1', label: 'aetpkss1 — SafeSign (e-Güven / Starcos)' },
        { id: 'siecap11', label: 'siecap11 — CardOS / Siemens' },
        { id: 'gclib', label: 'gclib — Gemalto / TÜRKTRUST' },
        { id: 'cs2_pkcs11', label: 'cs2_pkcs11 — Utimaco / e-Tuğra' }
    ];

    var OPERATORS = [
        { id: 'TURKCELL', label: 'Turkcell' },
        { id: 'VODAFONE', label: 'Vodafone' },
        { id: 'TURKTELEKOM', label: 'Türk Telekom' }
    ];

    var DOWNLOAD_URL = 'https://eimza.adalet.gov.tr/';

    function loadSettings() {
        try {
            var raw = localStorage.getItem(LS_KEY);
            var parsed = raw ? JSON.parse(raw) : {};
            return Object.assign({}, DEFAULT_SETTINGS, parsed || {});
        } catch (e) {
            return Object.assign({}, DEFAULT_SETTINGS);
        }
    }

    function saveSettings(s) {
        try {
            localStorage.setItem(LS_KEY, JSON.stringify(s));
        } catch (e) {}
    }

    function normBase(url) {
        var u = String(url || DEFAULT_SETTINGS.bridgeUrl).trim();
        if (!/^https?:\/\//i.test(u)) u = DEFAULT_SETTINGS.bridgeUrl;
        return u.endsWith('/') ? u : (u + '/');
    }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function clientActive(timeout, customBase) {
        var base = normBase(customBase || loadSettings().bridgeUrl);
        var c = new AbortController();
        var t = setTimeout(function () { c.abort(); }, timeout || 2800);
        return fetch(base, { method: 'HEAD', mode: 'no-cors', signal: c.signal })
            .then(function () { clearTimeout(t); return true; }, function () { clearTimeout(t); return false; });
    }

    function buildCertQuery(cfg) {
        var params = [];
        if (cfg && cfg.pkcs11Library && cfg.pkcs11Library !== 'auto') {
            params.push('library=' + encodeURIComponent(cfg.pkcs11Library));
        }
        if (cfg && cfg.apduActive) {
            params.push('apdu=1');
        } else if (params.length) {
            params.push('apdu=0');
        }
        return params.length ? ('?' + params.join('&')) : '';
    }

    function normalizeCertsResponse(data) {
        if (Array.isArray(data)) return data;
        if (!data || typeof data !== 'object') return [];
        if (Array.isArray(data.certificates)) return data.certificates;
        if (Array.isArray(data.data)) return data.data;
        if (data.data && Array.isArray(data.data.certificates)) return data.data.certificates;
        return [];
    }

    function isNetworkFetchError(err) {
        if (!err) return false;
        var msg = String(err.message || '');
        return (err.name === 'TypeError' && /failed to fetch|networkerror|load failed/i.test(msg)) || /failed to fetch/i.test(msg);
    }

    function formatCertError(err, base) {
        if (isNetworkFetchError(err)) {
            return 'Tarayıcı, HTTPS sayfasından yerel Adalet E-İmza servisine (' + base + ') erişemedi. ' +
                'Olası nedenler: servisten Access-Control-Allow-Origin (CORS) başlığı dönmemesi, Chrome Yerel Ağ Erişimi (Private Network Access) izninin engellenmesi veya Adalet E-İmza uygulamasının çalışmaması. ' +
                'Uygulamanın açık olduğunu ve tarayıcı yerel ağ iznini kontrol edin; sorun sürerse resmî https://udf.adalet.gov.tr adresinde test edebilirsiniz.';
        }
        return (err && err.message) || 'Servis hatası';
    }

    async function request(url, opts) {
        var options = Object.assign({}, opts || {});
        var timeoutMs = options.timeoutMs || 8000;
        delete options.timeoutMs;
        var controller = null;
        var timer = null;
        if (!options.signal && typeof AbortController !== 'undefined') {
            controller = new AbortController();
            options.signal = controller.signal;
            timer = setTimeout(function () { controller.abort(); }, timeoutMs);
        }
        var r;
        try {
            r = await fetch(url, options);
        } catch (err) {
            if (err && err.name === 'AbortError') {
                var toErr = new Error('Yerel E-İmza servisi zaman aşımına uğradı (' + Math.round(timeoutMs / 1000) + ' sn): ' + url);
                toErr.code = 'TIMEOUT';
                throw toErr;
            }
            throw err;
        } finally {
            if (timer) clearTimeout(timer);
        }

        var text = await r.text();
        if (!r.ok && r.status !== 400 && r.status !== 422) {
            var httpSnippet = text.replace(/\s+/g, ' ').trim().slice(0, 140);
            throw new Error('Yerel servis HTTP ' + r.status + ' döndürdü.' + (httpSnippet ? ' Yanıt: ' + httpSnippet : ''));
        }
        var j = null;
        if (text) {
            try {
                j = JSON.parse(text);
            } catch (parseErr) {
                var snippet = text.replace(/\s+/g, ' ').trim().slice(0, 140);
                throw new Error('Yerel servisten JSON dışı yanıt alındı (HTTP ' + r.status + ').' + (snippet ? ' Özet: ' + snippet : ''));
            }
        }
        if (j && j.metadata && j.metadata.STATUS === 'ERROR') {
            throw new Error(j.metadata.MESSAGE || 'E-İmza uygulamasında bilinmeyen bir hata oluştu.');
        }
        return j && (j.data !== undefined ? j.data : j);
    }

    function toBase64(blob) {
        return new Promise(function (res, rej) {
            var fr = new FileReader();
            fr.onload = function () { res(String(fr.result).split(',')[1] || ''); };
            fr.onerror = rej;
            fr.readAsDataURL(blob);
        });
    }

    function b64ToBlob(b64) {
        var bin = atob(b64), n = bin.length, u = new Uint8Array(n);
        for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
        return new Blob([u], { type: 'application/octet-stream' });
    }

    function triggerDownload(blob, name) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
    }

    function maskCert(c) {
        var serial = c.subjectSerial || '', subj = c.subject || '';
        if (serial.length >= 11 && subj.length >= 4) {
            return serial.slice(0, 2) + ' ***** ' + serial.slice(9, 11) + ' ' + subj.slice(0, 2) + ' ***** ' + subj.slice(-2);
        }
        return (subj || 'Sertifika') + (serial ? ' (' + serial.slice(0, 2) + '***)' : '');
    }

    function isCurrentDocEmpty() {
        var ed = document.getElementById('editor');
        if (!ed) return true;
        var clone = ed.cloneNode(true);
        clone.querySelectorAll('.page-boundaries-layer, .a4-watermark-layer, .a4-antet-layer, .ude-page-seal-ribbon, .pb-spacer').forEach(function (n) { n.remove(); });
        return (clone.textContent || '').trim().length === 0 && !clone.querySelector('img, svg');
    }

    async function sha256Short(blob) {
        try {
            if (window.crypto && window.crypto.subtle) {
                var buf = await blob.arrayBuffer();
                var hash = await window.crypto.subtle.digest('SHA-256', buf);
                var arr = Array.from(new Uint8Array(hash)).slice(0, 8);
                return arr.map(function (b) { return b.toString(16).padStart(2, '0'); }).join('').toUpperCase();
            }
        } catch (e) {}
        return 'ÖLÇÜLEMEDİ';
    }

    function message(body, kind, title, text) {
        body.textContent = '';
        var box = el('div');
        box.style.cssText = 'text-align:center;padding:10px 6px;';
        var icon = el('div', null, kind === 'error' ? '⚠️' : kind === 'ok' ? '✅' : kind === 'warn' ? 'ℹ️' : '⏳');
        icon.style.fontSize = '28px';
        var h = el('div', null, title);
        h.style.cssText = 'font-weight:700;margin:8px 0 4px;font-size:14px;';
        var p = el('div', null, text);
        p.style.cssText = 'font-size:12.5px;color:var(--ax-color-neutral-600);line-height:1.5;';
        box.appendChild(icon);
        box.appendChild(h);
        box.appendChild(p);
        body.appendChild(box);
        return box;
    }

    function installGuide(body, onRetry) {
        var guide = el('div');
        guide.style.cssText = 'margin-top:12px;padding:10px 12px;background:var(--ax-surface-subtle);border:1px solid var(--ax-border-subtle);border-radius:8px;font-size:12px;line-height:1.55;color:var(--ax-color-neutral-700);text-align:left;';
        var h = el('div', null, 'E-imza nasıl çalışır?');
        h.style.cssText = 'font-weight:700;margin-bottom:4px;';
        guide.appendChild(h);
        var ol = el('ol');
        ol.style.cssText = 'margin:0;padding-left:18px;';
        [
            'Adalet E-İmza istemcisini indirip kurun (resmî UDE / UYAP Web ile aynı yerel servis: localhost:5975).',
            'Akıllı kart / USB token’ınızı takın ve sürücüsünün (AKİS, SafeSign, eToken vb.) kurulu olduğundan emin olun.',
            'Sorun yaşarsanız "Ayarlar" sekmesinden APDU modunu veya PKCS#11 kütüphanesini seçin.',
            'Arka planda çalışır durumdayken "Tekrar Dene" düğmesine tıklayın.'
        ].forEach(function (t) { ol.appendChild(el('li', null, t)); });
        guide.appendChild(ol);
        var row = el('div');
        row.style.cssText = 'display:flex;gap:10px;align-items:center;margin-top:8px;flex-wrap:wrap;';
        var a = el('a', null, '⬇ Adalet E-İmza Uygulamasını İndir');
        a.href = DOWNLOAD_URL;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.style.cssText = 'font-weight:600;color:var(--ax-color-info-text);text-decoration:none;';
        row.appendChild(a);
        if (onRetry) {
            var rb = el('button', 'tool-btn-secondary', '↻ Tekrar Dene');
            rb.type = 'button';
            rb.addEventListener('click', onRetry);
            row.appendChild(rb);
        }
        guide.appendChild(row);
        body.appendChild(guide);
    }

    var backdrop = null;
    function close() { if (backdrop) { backdrop.remove(); backdrop = null; } }

    function open(initialTab) {
        close();
        var activeTab = initialTab && (MOBIL_ACIK || initialTab !== 'mobile') ? initialTab : 'card';

        backdrop = el('div', 'ax-modal-backdrop');
        backdrop.style.display = 'flex';
        var dlg = el('div', 'ax-modal-dialog');
        dlg.setAttribute('role', 'dialog');
        dlg.setAttribute('aria-modal', 'true');
        dlg.style.maxWidth = '580px';
        dlg.style.width = '95%';

        var head = el('div', 'ax-modal-header');
        var hTitle = el('h3', null, 'İmzalama Merkezi (E-İmza • Mobil • Toplu)');
        hTitle.style.fontSize = '15px';
        head.appendChild(hTitle);
        var x = el('button', 'tool-btn-secondary', '✕');
        x.type = 'button';
        x.setAttribute('aria-label', 'Kapat');
        x.addEventListener('click', close);
        head.appendChild(x);

        var tabBar = el('div');
        tabBar.setAttribute('role', 'tablist');
        tabBar.setAttribute('aria-label', 'İmzalama seçenekleri');
        tabBar.style.cssText = 'display:flex;gap:4px;padding:8px 16px 0;border-bottom:1px solid var(--ax-border-subtle);background:var(--ax-surface-subtle);flex-wrap:wrap;';
        var body = el('div', 'ax-modal-body');
        body.id = 'uki-esign-tabpanel';
        body.setAttribute('role', 'tabpanel');
        body.style.minHeight = '220px';
        var foot = el('div', 'ax-modal-footer');
        var closeBtn = el('button', 'tool-btn-secondary', 'Kapat');
        closeBtn.type = 'button';
        closeBtn.addEventListener('click', close);
        foot.appendChild(closeBtn);

        var tabs = [
            { id: 'card', label: '🔑 E-İmza (Kart)' },
            { id: 'mobile', label: '📱 Mobil İmza (F8)' },
            { id: 'batch', label: '📦 Toplu İmzala' },
            { id: 'settings', label: '⚙️ APDU / Kütüphane' }
        ].filter(function (t) { return MOBIL_ACIK || t.id !== 'mobile'; });
        var tabButtons = {};

        function switchTab(id, shouldFocus) {
            activeTab = id;
            tabs.forEach(function (t) {
                var b = tabButtons[t.id];
                var on = t.id === id;
                b.setAttribute('aria-selected', on ? 'true' : 'false');
                b.tabIndex = on ? 0 : -1;
                b.style.background = on ? 'var(--ax-surface-default)' : 'transparent';
                b.style.color = on ? 'var(--ax-color-info-text)' : 'var(--ax-color-neutral-600)';
                b.style.borderBottom = on ? '2px solid var(--ax-color-primary)' : '2px solid transparent';
                b.style.fontWeight = on ? '700' : '500';
            });
            if (tabButtons[id]) {
                body.setAttribute('aria-labelledby', tabButtons[id].id);
                if (shouldFocus) tabButtons[id].focus();
            }
            if (id === 'card') renderCardTab(body);
            else if (id === 'mobile') renderMobileTab(body);
            else if (id === 'batch') renderBatchTab(body);
            else renderSettingsTab(body);
        }

        tabs.forEach(function (t) {
            var b = el('button', null, t.label);
            b.type = 'button';
            b.id = 'uki-esign-tab-' + t.id;
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-controls', body.id);
            b.setAttribute('aria-selected', 'false');
            b.tabIndex = -1;
            b.style.cssText = 'border:0;padding:8px 12px;font-size:12px;cursor:pointer;border-radius:6px 6px 0 0;';
            b.addEventListener('click', function () { switchTab(t.id, false); });
            tabButtons[t.id] = b;
            tabBar.appendChild(b);
        });

        tabBar.addEventListener('keydown', function (e) {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
            var idx = tabs.findIndex(function (t) { return t.id === activeTab; });
            if (idx < 0) idx = 0;
            var nextIdx = idx;
            if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
            else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = tabs.length - 1;
            e.preventDefault();
            switchTab(tabs[nextIdx].id, true);
        });

        dlg.appendChild(head);
        dlg.appendChild(tabBar);
        dlg.appendChild(body);
        dlg.appendChild(foot);
        backdrop.appendChild(dlg);
        backdrop.addEventListener('mousedown', function (e) { if (e.target === backdrop) close(); });
        document.body.appendChild(backdrop);

        switchTab(activeTab);
    }

    function renderCardTab(body) {
        // UYAP 5.0.00: Boş belge imzalanmak istendiğinde önce kaydetme / içerik uyarısı
        if (isCurrentDocEmpty()) {
            message(body, 'warn', 'Boş Belge İmzalanamaz',
                'UYAP kuralı (5.0.00) gereği boş bir belge imzalanmadan önce içerik girilmeli ve kaydedilmelidir.');
            var saveBtn = el('button', 'tool-btn-primary', 'Belgeyi Kaydet (Ctrl+S)');
            saveBtn.type = 'button';
            saveBtn.style.marginTop = '10px';
            saveBtn.addEventListener('click', function () {
                close();
                var b = document.getElementById('btn-save');
                if (b) b.click();
            });
            body.firstChild.appendChild(saveBtn);
            return;
        }

        body.textContent = '';
        studyoBolumu(body);
        var digerleri = el('details');
        digerleri.style.cssText = 'margin-top:14px;border-top:1px solid var(--ax-border-subtle);padding-top:10px;';
        var baslik = el('summary', null, 'Adalet E-İmza istemcisiyle imzala');
        baslik.style.cssText = 'cursor:pointer;font-size:13px;font-weight:600;';
        digerleri.appendChild(baslik);
        body.appendChild(digerleri);
        var kutu = el('div');
        digerleri.appendChild(kutu);
        istemciBolumu(kutu, digerleri);
    }

    // ---- Udf Dönüştürücü ile imzalama ----
    // PIN sayfaya hiç girilmez: belge, bu bilgisayardaki uygulamaya tek kullanımlık anahtarla verilir,
    // kullanıcı orada görüp imzalar, imzalı UDF aynı yoldan geri gelir.
    var STUDYO_KAPILAR = [56570, 56571, 56572, 56573];
    var STUDYO_SAYFA = 'https://657.com.tr/dosyalar/#udf-belge-studyosu';

    function belgeAdi() {
        return (window.__ukiDocTitle ? window.__ukiDocTitle() : 'belge').replace(/\.udf$/i, '');
    }

    async function kanit(anahtar, kapi, soru) {
        var h = crypto.subtle, kod = function (s) { return new TextEncoder().encode(s); };
        var k = await h.importKey('raw', kod(anahtar), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        return onaltilik(await h.sign('HMAC', k, kod('durum:' + kapi + ':' + soru)));
    }
    function onaltilik(b) { return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
    function rastgele() { return onaltilik(crypto.getRandomValues(new Uint8Array(16))); }

    /** Uygulamanın kapısını bulur. Anahtar gönderilmez; uygulama onu bildiğini soruya verdiği yanıtla kanıtlar. */
    async function studyoyuBul(anahtar, sureMs, iptal) {
        var son = Date.now() + sureMs;
        while (Date.now() < son && !iptal()) {
            for (var i = 0; i < STUDYO_KAPILAR.length; i++) {
                try {
                    var soru = rastgele();
                    var r = await fetch('http://127.0.0.1:' + STUDYO_KAPILAR[i] + '/durum', { headers: { 'X-Imza-Soru': soru }, cache: 'no-store' });
                    if (r.ok && (await r.text()) === await kanit(anahtar, STUDYO_KAPILAR[i], soru)) return STUDYO_KAPILAR[i];
                } catch (e) { /* uygulama henüz açılmadı */ }
            }
            await new Promise(function (c) { setTimeout(c, 700); });
        }
        return 0;
    }

    /** Gönderilen paketin kendisine yalnız gelen imzayı ekler; belge metni karşı taraftan alınmaz. */
    async function imzayiEkle(belge, imzali) {
        var imza = (await window.JSZip.loadAsync(imzali)).file('sign.sgn');
        if (!imza) throw new Error('Uygulamadan imza gelmedi; dosya kaydedilmedi.');
        var z = await window.JSZip.loadAsync(belge);
        z.file('sign.sgn', await imza.async('uint8array'));
        return z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    }

    function studyoBolumu(body) {
        var b = el('div');
        var h = el('div', null, 'Kartınızla imzalayın');
        h.style.cssText = 'font-weight:700;font-size:15px;';
        var p = el('p', null, 'Belge, bilgisayarınızdaki Udf Dönüştürücü’de açılır. PIN’inizi bu sayfaya değil, o uygulamaya yazarsınız. İmzalı belge buraya geri gelir.');
        p.style.cssText = 'font-size:13px;line-height:1.5;margin:4px 0 12px;color:var(--ax-color-neutral-700);';
        var go = el('button', 'tool-btn-primary', 'Uygulamada aç ve imzala');
        go.type = 'button';
        var durum = el('p');
        durum.setAttribute('role', 'status');
        durum.style.cssText = 'font-size:13px;line-height:1.5;margin:10px 0 0;';
        var indir = el('p');
        indir.style.cssText = 'font-size:12.5px;margin:10px 0 0;color:var(--ax-color-neutral-600);';
        indir.appendChild(document.createTextNode('Uygulama yüklü değilse '));
        var a = el('a', null, 'Udf Dönüştürücü’yü indirin');
        a.href = STUDYO_SAYFA; a.target = '_blank'; a.rel = 'noopener';
        indir.appendChild(a);
        indir.appendChild(document.createTextNode(' (2.5.0 veya üstü, Windows) ve bir kez açın.'));
        [h, p, go, durum, indir].forEach(function (n) { b.appendChild(n); });
        body.appendChild(b);

        go.addEventListener('click', async function () {
            var anahtar = rastgele();
            var kapandi = function () { return !b.isConnected; };
            go.disabled = true;
            durum.style.color = 'var(--ax-color-neutral-700)';
            durum.textContent = 'Uygulama açılıyor. Tarayıcı izin isterse onaylayın…';
            // Tıklama izni birkaç saniye sürer; uygulama belge hazırlanmadan önce çağrılır
            var cerceve = document.createElement('iframe');
            cerceve.hidden = true;
            cerceve.src = 'udf657:imzala?anahtar=' + anahtar;
            document.body.appendChild(cerceve);
            try {
                var ad = belgeAdi();
                var belge = await window.__ukiBuildUdfBlob();
                var kapi = await studyoyuBul(anahtar, 60000, kapandi);
                if (kapandi()) return;
                if (!kapi) throw new Error('Uygulamaya ulaşılamadı. Udf Dönüştürücü’nün 2.5.0 veya üstü yüklü olduğunu, tarayıcının yerel ağ iznini engellemediğini kontrol edin.');
                durum.textContent = 'Belge uygulamada açıldı. Orada PIN’inizi yazıp imzalayın.';
                var r = await fetch('http://127.0.0.1:' + kapi + '/imzala', {
                    method: 'POST',
                    headers: { 'X-Imza-Anahtar': anahtar, 'X-Belge-Adi': encodeURIComponent(ad + '.udf'), 'Content-Type': 'application/octet-stream' },
                    body: belge
                });
                if (!r.ok) throw new Error(await r.text() || 'İmzalama tamamlanamadı.');
                var imzali = await imzayiEkle(belge, await r.blob());
                var m = await window.UkiCore.parseUdf(imzali);
                if (!m.signatures.length || m.signatures.some(function (s) { return s.durum !== 'uyusuyor'; })) throw new Error('Gelen imza belgeyle uyuşmuyor; dosya kaydedilmedi.');
                triggerDownload(imzali, ad + '-imzali.udf');
                durum.style.color = 'var(--ax-color-success-text)';
                var imzaci = m.signatures[m.signatures.length - 1].name;
                durum.textContent = 'Belge imzalandı, “' + ad + '-imzali.udf” olarak indirildi.' + (imzaci ? ' Sertifikadaki ad: ' + imzaci + '. Sertifikanın güvenilirliği denetlenmedi.' : '');
            } catch (err) {
                durum.style.color = 'var(--ax-color-danger-text)';
                durum.textContent = (err && err.message) || 'İmzalama tamamlanamadı.';
            } finally {
                cerceve.remove();
                go.disabled = false;
            }
        });
    }

    function istemciBolumu(body, digerleri) {
        var cfg = loadSettings();
        var base = normBase(cfg.bridgeUrl);
        message(body, 'wait', 'Yerel E-İmza servisi aranıyor…', 'Adres: ' + base + ' • APDU: ' + (cfg.apduActive ? 'Etkin' : 'Kapalı') + ' • Kütüphane: ' + cfg.pkcs11Library);

        var qs = buildCertQuery(cfg);
        request(base + 'api/v1/signature/getCertificates' + qs, { method: 'GET' }).then(function (data) {
            var certs = normalizeCertsResponse(data);
            if (!certs.length) {
                message(body, 'error', 'Takılı Akıllı Kart Bulunamadı', 'E-imza kartınızı/token’ınızı takıp tekrar deneyin.');
                installGuide(body, function () { istemciBolumu(body, digerleri); });
                return;
            }
            digerleri.open = true;
            renderCardForm(body, certs, cfg);
        }, function (err) {
            var title = (isNetworkFetchError(err) || (err && err.code === 'TIMEOUT'))
                ? 'Adalet E-İmza Servisine Ulaşılamadı'
                : 'Sertifikalar Okunamadı';
            message(body, 'error', title, formatCertError(err, base));
            installGuide(body, function () { istemciBolumu(body, digerleri); });
        });
    }

    function renderCardForm(body, certs, cfg) {
        body.textContent = '';
        var wrap = el('div');
        wrap.style.cssText = 'display:flex;flex-direction:column;gap:9px;';
        var l1 = el('label', null, 'Sertifika');
        l1.style.cssText = 'font-size:12px;font-weight:600;';
        var sel = el('select', 'ax-input');
        certs.forEach(function (c) {
            var o = el('option', null, maskCert(c));
            o.value = c.certificateId;
            sel.appendChild(o);
        });
        var l2 = el('label', null, 'Kart PIN');
        l2.style.cssText = 'font-size:12px;font-weight:600;';
        var pin = el('input', 'ax-input');
        pin.type = 'password';
        pin.autocomplete = 'off';
        pin.placeholder = 'Kart PIN kodunuz (saklanmaz)';

        var meta = el('div', null, 'APDU: ' + (cfg.apduActive ? 'Etkin' : 'Kapalı') + ' • PKCS#11: ' + cfg.pkcs11Library + ' • Hızlı imza: Kapalı (5.4.02 güvenliği)');
        meta.style.cssText = 'font-size:11px;color:var(--ax-color-neutral-600);background:var(--ax-surface-hover);padding:6px 8px;border-radius:6px;';

        var go = el('button', 'tool-btn-primary', 'Belgeyi E-İmza ile İmzala');
        go.type = 'button';
        [l1, sel, l2, pin, meta, go].forEach(function (n) { wrap.appendChild(n); });
        body.appendChild(wrap);

        go.addEventListener('click', function () {
            if (!pin.value) { pin.focus(); return; }
            go.disabled = true;
            go.textContent = 'İmzalanıyor…';
            var certId = sel.value, pinVal = pin.value;
            pin.value = '';
            var base = normBase(cfg.bridgeUrl);
            Promise.resolve(window.__ukiBuildUdfBlob()).then(toBase64).then(function (content) {
                return request(base + 'api/v1/docsignature/signUdf', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        certificateId: certId,
                        pin: pinVal,
                        content: content,
                        apduActive: !!cfg.apduActive,
                        pkcs11Library: cfg.pkcs11Library === 'auto' ? undefined : cfg.pkcs11Library,
                        fastSign: false
                    })
                });
            }).then(function (data) {
                var signed = data && (data.signedData || data.signedUdf || data.content);
                if (!signed) throw new Error('E-imza uygulamasından geçersiz yanıt alındı.');
                var name = (window.__ukiDocTitle ? window.__ukiDocTitle() : 'belge').replace(/\.udf$/i, '') + '-imzali.udf';
                triggerDownload(b64ToBlob(signed), name);
                message(body, 'ok', 'Belge E-İmza ile İmzalandı', '"' + name + '" indirildi.');
                if (window.showToast) window.showToast('Belge e-imza ile imzalandı.', 'success');
            }).catch(function (err) {
                message(body, 'error', 'İmzalama Başarısız', (err && err.message) || 'Bilinmeyen hata');
                installGuide(body, function () { istemciBolumu(body, body.parentNode); });
            });
        });
    }

    function renderMobileTab(body) {
        body.textContent = '';
        var cfg = loadSettings();
        var wrap = el('div');
        wrap.style.cssText = 'display:flex;flex-direction:column;gap:9px;';

        var info = el('div', null, 'Mobil imza (F8), GSM operatörü SIM kartı üzerinden doğrulama kodu (parmak izi) ile çalışır. Telefon/TCKN hiçbir yere kaydedilmez; istek yalnız yukarıdaki "APDU / Kütüphane" sekmesinde ayarlanan yerel/kurumsal servise gönderilir.');
        info.style.cssText = 'font-size:11.5px;color:var(--ax-color-neutral-700);background:var(--ax-color-info-bg);border:1px solid var(--ax-color-info-border);padding:8px 10px;border-radius:6px;line-height:1.45;';
        wrap.appendChild(info);

        var rowOp = el('div');
        rowOp.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;';

        var opWrap = el('div');
        var opLbl = el('label', null, 'GSM Operatörü');
        opLbl.style.cssText = 'font-size:12px;font-weight:600;display:block;margin-bottom:3px;';
        var opSel = el('select', 'ax-input');
        opSel.style.width = '100%';
        OPERATORS.forEach(function (op) {
            var o = el('option', null, op.label);
            o.value = op.id;
            opSel.appendChild(o);
        });
        opWrap.appendChild(opLbl);
        opWrap.appendChild(opSel);

        var telWrap = el('div');
        var telLbl = el('label', null, 'Cep Telefonu (5XXXXXXXXX)');
        telLbl.style.cssText = 'font-size:12px;font-weight:600;display:block;margin-bottom:3px;';
        var tel = el('input', 'ax-input');
        tel.type = 'tel';
        tel.autocomplete = 'off';
        tel.placeholder = '5XX XXX XX XX';
        tel.style.width = '100%';
        telWrap.appendChild(telLbl);
        telWrap.appendChild(tel);

        rowOp.appendChild(opWrap);
        rowOp.appendChild(telWrap);
        wrap.appendChild(rowOp);

        var tcLbl = el('label', null, 'T.C. Kimlik No (İsteğe bağlı — operatör gerektirirse)');
        tcLbl.style.cssText = 'font-size:12px;font-weight:600;';
        var tc = el('input', 'ax-input');
        tc.type = 'text';
        tc.inputMode = 'numeric';
        tc.maxLength = 11;
        tc.autocomplete = 'off';
        tc.placeholder = '11 haneli TCKN (saklanmaz)';
        tc.style.cssText = 'width:100%;box-sizing:border-box;';
        wrap.appendChild(tcLbl);
        wrap.appendChild(tc);

        var fpBox = el('div');
        fpBox.style.cssText = 'font-size:11.5px;color:var(--ax-color-neutral-600);font-family:monospace;background:var(--ax-surface-subtle);border:1px solid var(--ax-border-subtle);padding:6px 8px;border-radius:6px;';
        fpBox.textContent = 'Parmak izi hesaplanıyor…';
        wrap.appendChild(fpBox);

        var statusBox = el('div');
        statusBox.style.cssText = 'font-size:12px;color:var(--ax-color-neutral-600);min-height:16px;';
        wrap.appendChild(statusBox);

        var go = el('button', 'tool-btn-primary', '📱 Mobil İmza İsteği Gönder');
        go.type = 'button';
        wrap.appendChild(go);
        body.appendChild(wrap);

        if (window.__ukiBuildUdfBlob) {
            Promise.resolve(window.__ukiBuildUdfBlob()).then(sha256Short).then(function (fp) {
                fpBox.textContent = 'Belge SHA-256 parmak izi: ' + fp + '  •  Uç: ' + cfg.mobileGatewayUrl;
            }).catch(function () {
                fpBox.textContent = 'Uç: ' + cfg.mobileGatewayUrl;
            });
        } else {
            fpBox.textContent = 'Uç: ' + cfg.mobileGatewayUrl;
        }

        go.addEventListener('click', function () {
            if (isCurrentDocEmpty()) {
                statusBox.style.color = 'var(--ax-color-warning-text)';
                statusBox.textContent = 'Boş belge imzalanamaz (UYAP 5.0.00). Önce içerik ekleyin.';
                return;
            }
            var digits = tel.value.replace(/\D/g, '').replace(/^90/, '').replace(/^0/, '');
            if (!/^5\d{9}$/.test(digits)) {
                statusBox.style.color = 'var(--ax-color-danger-text)';
                statusBox.textContent = 'Geçerli bir cep telefonu numarası girin (5XXXXXXXXX).';
                tel.focus();
                return;
            }
            go.disabled = true;
            go.textContent = 'Telefonunuza onay bildirimi gönderiliyor…';
            statusBox.style.color = 'var(--ax-color-info-text)';
            statusBox.textContent = 'Mobil imza servisi bekleniyor: ' + cfg.mobileGatewayUrl;
            var tcVal = tc.value.replace(/\D/g, '');
            tc.value = '';
            Promise.resolve(window.__ukiBuildUdfBlob()).then(toBase64).then(function (content) {
                return request(cfg.mobileGatewayUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        operator: opSel.value,
                        phoneNumber: digits,
                        identityNumber: tcVal || undefined,
                        content: content
                    })
                });
            }).then(function (data) {
                var signed = data && (data.signedData || data.signedUdf || data.content);
                if (!signed) throw new Error('Mobil imza servisinden geçerli imzalı UDF dönmedi.');
                var name = (window.__ukiDocTitle ? window.__ukiDocTitle() : 'belge').replace(/\.udf$/i, '') + '-mobil-imzali.udf';
                triggerDownload(b64ToBlob(signed), name);
                message(body, 'ok', 'Belge Mobil İmza ile İmzalandı', '"' + name + '" indirildi.');
            }).catch(function (err) {
                go.disabled = false;
                go.textContent = '📱 Mobil İmza İsteği Gönder';
                statusBox.style.color = 'var(--ax-color-danger-text)';
                statusBox.textContent = 'Mobil imza servisine ulaşılamadı: ' + ((err && err.message) || 'Bağlantı hatası') + ' (Tarayıcı GSM SIM’e doğrudan erişemez; yerel Adalet E-İmza mobil uç noktası veya kurum MSSP ağ geçidi gereklidir.)';
            });
        });
    }

    function renderBatchTab(body) {
        body.textContent = '';
        var cfg = loadSettings();
        var wrap = el('div');
        wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;';

        var desc = el('div', null, 'UYAP 5.3.00 Toplu İmzalama: Birden fazla .udf belgesi seçin; yerel Adalet E-İmza servisiyle sırayla imzalanıp tek ZIP arşivi olarak indirilir.');
        desc.style.cssText = 'font-size:12px;color:var(--ax-color-neutral-600);line-height:1.45;';
        wrap.appendChild(desc);

        var fileInp = el('input');
        fileInp.type = 'file';
        fileInp.accept = '.udf';
        fileInp.multiple = true;
        wrap.appendChild(fileInp);

        var listBox = el('div');
        listBox.style.cssText = 'max-height:140px;overflow-y:auto;border:1px solid var(--ax-border-subtle);border-radius:6px;padding:8px;font-size:11.5px;color:var(--ax-color-neutral-700);';
        listBox.textContent = 'Henüz dosya seçilmedi.';
        wrap.appendChild(listBox);

        var pinInp = el('input', 'ax-input');
        pinInp.type = 'password';
        pinInp.autocomplete = 'off';
        pinInp.placeholder = 'Kart PIN kodu (yalnız bu işlem için yerel servise gönderilir)';
        wrap.appendChild(pinInp);

        var go = el('button', 'tool-btn-primary', 'Seçili Belgeleri Toplu İmzala');
        go.type = 'button';
        wrap.appendChild(go);
        body.appendChild(wrap);

        var selectedFiles = [];
        fileInp.addEventListener('change', function () {
            selectedFiles = Array.from(fileInp.files || []).filter(function (f) { return /\.udf$/i.test(f.name); });
            if (!selectedFiles.length) {
                listBox.textContent = 'Lütfen en az bir .udf dosyası seçin.';
                return;
            }
            listBox.textContent = '';
            selectedFiles.forEach(function (f, i) {
                var row = el('div', null, (i + 1) + '. ' + f.name + ' (' + Math.max(1, Math.round(f.size / 1024)) + ' KB)');
                row.dataset.idx = String(i);
                row.style.padding = '2px 0';
                listBox.appendChild(row);
            });
        });

        go.addEventListener('click', async function () {
            if (!selectedFiles.length) { listBox.textContent = 'Önce .udf dosyalarını seçin.'; return; }
            if (!pinInp.value) { pinInp.focus(); return; }
            var base = normBase(cfg.bridgeUrl);
            var pinVal = pinInp.value;
            pinInp.value = '';
            go.disabled = true;
            go.textContent = 'Sertifika okunuyor…';

            try {
                var certData = await request(base + 'api/v1/signature/getCertificates' + buildCertQuery(cfg), { method: 'GET' });
                var certs = normalizeCertsResponse(certData);
                if (!certs.length) throw new Error('Takılı akıllı kart bulunamadı.');
                var certId = certs[0].certificateId;
                var zip = window.JSZip ? new window.JSZip() : null;
                var successCount = 0;

                for (var i = 0; i < selectedFiles.length; i++) {
                    var f = selectedFiles[i];
                    var row = listBox.querySelector('[data-idx="' + i + '"]');
                    if (row) row.textContent = '⏳ ' + f.name + ' imzalanıyor…';
                    try {
                        var b64 = await toBase64(f);
                        var res = await request(base + 'api/v1/docsignature/signUdf', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                certificateId: certId,
                                pin: pinVal,
                                content: b64,
                                apduActive: !!cfg.apduActive,
                                pkcs11Library: cfg.pkcs11Library === 'auto' ? undefined : cfg.pkcs11Library,
                                fastSign: false
                            })
                        });
                        var signed = res && (res.signedData || res.signedUdf || res.content);
                        if (!signed) throw new Error('Boş yanıt');
                        var outName = f.name.replace(/\.udf$/i, '') + '-imzali.udf';
                        if (zip) zip.file(outName, b64ToBlob(signed));
                        else triggerDownload(b64ToBlob(signed), outName);
                        successCount++;
                        if (row) { row.style.color = 'var(--ax-color-success-text)'; row.textContent = '✅ ' + outName; }
                    } catch (fe) {
                        if (row) { row.style.color = 'var(--ax-color-danger-text)'; row.textContent = '❌ ' + f.name + ': ' + (fe.message || 'Hata'); }
                    }
                }
                if (zip && successCount > 0) {
                    var zBlob = await zip.generateAsync({ type: 'blob' });
                    triggerDownload(zBlob, 'imzali-belgeler.zip');
                }
                go.disabled = false;
                go.textContent = 'Tamamlandı (' + successCount + '/' + selectedFiles.length + ')';
            } catch (err) {
                go.disabled = false;
                go.textContent = 'Seçili Belgeleri Toplu İmzala';
                var errDiv = el('div', null, '⚠️ ' + formatCertError(err, base));
                errDiv.style.cssText = 'color:var(--ax-color-danger-text);font-size:12px;margin-top:6px;';
                wrap.appendChild(errDiv);
            }
        });
    }

    function renderSettingsTab(body) {
        body.textContent = '';
        var cfg = loadSettings();
        var wrap = el('div');
        wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;';

        var lLib = el('label', null, 'PKCS#11 E-İmza Kütüphanesi (UYAP 5.4.06)');
        lLib.style.cssText = 'font-size:12px;font-weight:600;';
        var selLib = el('select', 'ax-input');
        PKCS11_LIBS.forEach(function (lib) {
            var o = el('option', null, lib.label);
            o.value = lib.id;
            if (lib.id === cfg.pkcs11Library) o.selected = true;
            selLib.appendChild(o);
        });

        var apduRow = el('label');
        apduRow.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;';
        var apduChk = el('input');
        apduChk.type = 'checkbox';
        apduChk.checked = !!cfg.apduActive;
        apduRow.appendChild(apduChk);
        apduRow.appendChild(el('span', null, 'APDU Modu Etkin (UYAP 5.4.06 — akıllı kart iletişim sorunlarında açın)'));

        var lBridge = el('label', null, 'Yerel E-İmza Servis Adresi');
        lBridge.style.cssText = 'font-size:12px;font-weight:600;';
        var inpBridge = el('input', 'ax-input');
        inpBridge.type = 'url';
        inpBridge.value = cfg.bridgeUrl;

        var lMob = el('label', null, 'Mobil İmza Servis / Ağ Geçidi URL');
        lMob.style.cssText = 'font-size:12px;font-weight:600;';
        var inpMob = el('input', 'ax-input');
        inpMob.type = 'url';
        inpMob.value = cfg.mobileGatewayUrl;

        var btnRow = el('div');
        btnRow.style.cssText = 'display:flex;gap:8px;margin-top:4px;';
        var btnSave = el('button', 'tool-btn-primary', 'Ayarları Kaydet');
        btnSave.type = 'button';
        var btnTest = el('button', 'tool-btn-secondary', 'Bağlantıyı Sına');
        btnTest.type = 'button';
        btnRow.appendChild(btnSave);
        btnRow.appendChild(btnTest);

        var st = el('div');
        st.style.cssText = 'font-size:12px;color:var(--ax-color-neutral-600);';

        [lLib, selLib, apduRow, lBridge, inpBridge].concat(MOBIL_ACIK ? [lMob, inpMob] : [], [btnRow, st]).forEach(function (n) { wrap.appendChild(n); });
        body.appendChild(wrap);

        btnSave.addEventListener('click', function () {
            saveSettings({
                bridgeUrl: normBase(inpBridge.value),
                mobileGatewayUrl: String(inpMob.value || DEFAULT_SETTINGS.mobileGatewayUrl).trim(),
                apduActive: apduChk.checked,
                pkcs11Library: selLib.value,
                fastSignEnabled: false
            });
            st.style.color = 'var(--ax-color-success-text)';
            st.textContent = '✓ Ayarlar tarayıcıya kaydedildi.';
        });
        btnTest.addEventListener('click', function () {
            st.style.color = 'var(--ax-color-info-text)';
            st.textContent = 'Sınanıyor…';
            clientActive(2500, normBase(inpBridge.value)).then(function (ok) {
                st.style.color = ok ? 'var(--ax-color-success-text)' : 'var(--ax-color-danger-text)';
                st.textContent = ok
                    ? '✓ Yerel E-İmza servisi erişilebilir.'
                    : '✗ Servise ulaşılamadı. Adalet E-İmza uygulamasının açık olduğundan emin olun.';
            });
        });
    }

    // UYAP 5.0.02: F8 kısayolu ile Mobil İmza ekranını aç
    if (document && document.addEventListener) {
        document.addEventListener('keydown', function (e) {
            if (MOBIL_ACIK && e.key === 'F8' && !e.ctrlKey && !e.altKey && !e.metaKey) {
                e.preventDefault();
                open('mobile');
            }
        });
    }

    window.UkiEsign = {
        open: function () { open('card'); },
        openMobile: function () { open('mobile'); },
        openBatch: function () { open('batch'); },
        openSettings: function () { open('settings'); },
        isClientActive: clientActive,
        getSettings: loadSettings,
        MOBIL_ACIK: MOBIL_ACIK,
        PKCS11_LIBS: PKCS11_LIBS
    };
})(window, document);
