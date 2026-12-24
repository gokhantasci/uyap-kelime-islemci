/**
 * UYAP Kelime İşlemci (UKİ) - Paylaşılabilir ve Doldurulabilir Şablon Motoru
 * 
 * 1. Şablondaki değişkenleri (örn: {{MAHKEME}}, {{DAVACI}}, {{TC_NO}}, {{TUTAR}}) otomatik tespit eder.
 * 2. Tek tıkla internet üzerinden paylaşılabilir bağlantı (#template=...) üretir.
 * 3. Bağlantıyı açan kişiye şablon doldurma sihirbazı sunar; doldurulan belgeyi doğrudan UDF olarak açar.
 * 4. Paylaşılan şablonları yerel kütüphaneye "Sisteme Entegre Et" butonuyla kaydeder.
 */
(function (window) {
    'use strict';

    function base64EncodeUnicode(str) {
        return btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, function (match, p1) {
            return String.fromCharCode('0x' + p1);
        }));
    }

    function base64DecodeUnicode(str) {
        return decodeURIComponent(Array.prototype.map.call(atob(str), function (c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
    }

    // Şablon içeriği dışarıdan (bağlantı, yapıştırma, eski kayıt) gelir: yalnız biçim taşıyan öğeler kalır, kod çalıştırabilecek hiçbir şey kalmaz.
    const ETIKET = new Set('P DIV SPAN BR HR B STRONG I EM U S STRIKE DEL INS SUB SUP FONT MARK SMALL BIG CENTER A IMG TABLE THEAD TBODY TFOOT TR TD TH CAPTION COLGROUP COL UL OL LI H1 H2 H3 H4 H5 H6 BLOCKQUOTE PRE CODE'.split(' '));
    const ICERIKLE_AT = new Set('SCRIPT STYLE IFRAME OBJECT EMBED TEMPLATE NOSCRIPT SVG MATH TEXTAREA SELECT TITLE HEAD XMP NOEMBED NOFRAMES AUDIO VIDEO LINK META BASE'.split(' '));
    const OZELLIK = new Set('class style align valign width height colspan rowspan border cellpadding cellspacing bgcolor color face size type start value alt title dir lang contenteditable'.split(' '));
    function temizHtml(html) {
        const belge = new window.DOMParser().parseFromString(String(html == null ? '' : html), 'text/html');
        Array.from(belge.body.querySelectorAll('*')).forEach(el => {
            const ad = el.tagName.toUpperCase();
            if (ICERIKLE_AT.has(ad)) { el.remove(); return; }
            if (!ETIKET.has(ad)) { el.replaceWith(...Array.from(el.childNodes)); return; }
            Array.from(el.attributes).forEach(a => {
                const k = a.name.toLowerCase(), v = a.value;
                const kalir = (OZELLIK.has(k) && !(k === 'style' && /url\s*\(|expression|@import|\\/i.test(v)))
                    || /^data-[a-z0-9-]+$/.test(k)
                    || (k === 'href' && ad === 'A' && /^(https?:|mailto:|tel:|#)/i.test(v.trim()))
                    || (k === 'src' && ad === 'IMG' && /^data:image\/(png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i.test(v.trim()));
                if (!kalir) el.removeAttribute(a.name);
            });
        });
        // Barkodun çizimi gelen koddan değil, taşıdığı sayıdan yeniden üretilir
        const ciz = window.UkiCore && window.UkiCore.generateBarcodeSvg;
        if (ciz) belge.body.querySelectorAll('.udf-barcode[data-barcode]').forEach(el => { el.innerHTML = ciz(el.getAttribute('data-barcode')); });
        return belge.body.innerHTML;
    }

    /** Dışarıdan gelen kaydı bilinen alanlara indirger; içerik yoksa null. */
    function dogrula(t) {
        if (!t || typeof t !== 'object' || typeof t.content !== 'string' || !t.content) return null;
        const title = (typeof t.title === 'string' && t.title.trim().slice(0, 200)) || 'Şablon';
        const adlar = Array.isArray(t.variables) ? t.variables.filter(v => typeof v === 'string' && /^[\p{L}\p{N}_ .,/()'’:-]{1,80}$/u.test(v)) : [];
        const created = Number.isFinite(t.created) ? t.created : Date.now();
        return { title, variables: Array.from(new Set(adlar)), content: temizHtml(t.content), created };
    }

    const kacis = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const UkiTemplates = {
        temizHtml,
        dogrula,

        /**
         * Belgedeki tüm {{DEĞİŞKEN}}, [[DEĞİŞKEN]] ve belirgin [DEĞİŞKEN] kalıplarını bulur
         */
        extractVariables(contentHtml) {
            const regex = /\{\{([^}]+)\}\}|\[\[([^\]]+)\]\]|\[([A-ZÇĞİÖŞÜ0-9_]{3,30})\]/g;
            const vars = new Set();
            let m;
            while ((m = regex.exec(contentHtml)) !== null) {
                const name = (m[1] || m[2] || m[3]).trim();
                if (name && !/^(URL|IMG|REF|DOC|DIV|SPAN|FONT|STYLE|P)$/i.test(name)) {
                    vars.add(name);
                }
            }
            return Array.from(vars);
        },

        cleanLabel(varName) {
            if (!varName) return '';
            // Örn: DAVACI_TC -> Davacı T.C.
            return varName
                .replace(/_/g, ' ')
                .toLowerCase()
                .replace(/(?:^|\s)\S/g, a => a.toLocaleUpperCase('tr-TR'))
                .replace(/\bTc\b/g, 'T.C. No')
                .replace(/\bIban\b/g, 'IBAN')
                .replace(/\bTl\b/g, 'TL');
        },

        /**
         * Mevcut belgeden paylaşılabilir şablon linki üretir
         */
        createShareableLink(title, contentHtml) {
            const variables = UkiTemplates.extractVariables(contentHtml);
            const payload = {
                title: title || 'Doldurulabilir Hukuk Şablonu',
                variables: variables,
                content: contentHtml,
                created: Date.now()
            };
            const jsonStr = JSON.stringify(payload);
            const encoded = base64EncodeUnicode(jsonStr);
            const baseUrl = window.location.origin + window.location.pathname;
            return baseUrl + '#template=' + encoded;
        },

        /**
         * Paylaşılan şablon bağlantısını çözümler (hash veya query param)
         */
        parseHashTemplate() {
            let encoded = '';
            const hash = window.location.hash || '';
            if (hash.startsWith('#template=')) {
                encoded = hash.substring('#template='.length);
            } else {
                try {
                    const search = new URLSearchParams(window.location.search);
                    if (search.get('template')) {
                        encoded = search.get('template');
                    }
                } catch (e) {}
            }
            if (!encoded) return null;
            try {
                const jsonStr = base64DecodeUnicode(encoded);
                return dogrula(JSON.parse(jsonStr));
            } catch (e) {
                console.error('Şablon çözümlenemedi:', e);
                return null;
            }
        },

        /**
         * Şablon değişkenlerini girilen değerlerle doldurur
         */
        fillTemplate(contentHtml, valuesMap) {
            let res = contentHtml;
            for (let [key, val] of Object.entries(valuesMap)) {
                const cleanVal = kacis(String(val !== undefined ? val : '').trim()).replace(/\$/g, '$$$$');
                key = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const re1 = new RegExp('\\{\\{' + key + '\\}\\}', 'g');
                const re2 = new RegExp('\\[\\[' + key + '\\]\\]', 'g');
                const re3 = new RegExp('\\[\\b' + key + '\\b\\]', 'g');
                res = res.replace(re1, cleanVal).replace(re2, cleanVal).replace(re3, cleanVal);
            }
            return res;
        },

        /**
         * Şablonu yerel kütüphaneye entegre eder / kaydeder
         */
        saveToLibrary(gelen) {
            try {
                const templateData = dogrula(gelen);
                if (!templateData) return false;
                const saved = JSON.parse(localStorage.getItem('uki-user-templates') || '[]');
                const idx = saved.findIndex(t => t.title === templateData.title);
                if (idx >= 0) {
                    saved[idx] = templateData;
                } else {
                    saved.unshift(templateData);
                }
                localStorage.setItem('uki-user-templates', JSON.stringify(saved));
                return true;
            } catch (e) {
                return false;
            }
        },

        removeFromLibrary(title) {
            try {
                const saved = JSON.parse(localStorage.getItem('uki-user-templates') || '[]');
                const filtered = saved.filter(t => t.title !== title);
                localStorage.setItem('uki-user-templates', JSON.stringify(filtered));
                return true;
            } catch (e) {
                return false;
            }
        },

        getLibrary() {
            try {
                // Eski sürümlerin doğrulamadan kaydettiği şablonlar da okunurken temizlenir
                return JSON.parse(localStorage.getItem('uki-user-templates') || '[]').map(dogrula).filter(Boolean);
            } catch (e) {
                return [];
            }
        }
    };

    window.UkiTemplates = UkiTemplates;
})(window);

