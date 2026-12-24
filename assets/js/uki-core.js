/**
 * UYAP Kelime İşlemci (UKİ) - Çekirdek UDF Ayrıştırıcı ve Üretici (Core Parser & Generator)
 * Birebir UYAP Doküman Editörü Render Motoru
 */

(function (window) {
    'use strict';

    const UDF_CONSTANTS = {
        DEFAULT_FONT_FAMILY: 'Times New Roman',
        DEFAULT_FONT_SIZE: 12,
        FORMAT_ID: '1.8',
        RESOLVER: 'hvl-default',
        CM_TO_PT: 28.3464567,   // 1 cm = 28.3464567 pt
        PT_TO_CM: 0.035277778,  // 1 pt = 0.035277778 cm
        ALIGNMENTS: {
            '0': 'left',
            '1': 'center',
            '2': 'right',
            '3': 'justify'
        },
        ALIGNMENTS_REV: {
            'left': '0',
            'center': '1',
            'right': '2',
            'justify': '3'
        }
    };

    function ptToCm(pt) {
        return (parseFloat(pt || 0) * UDF_CONSTANTS.PT_TO_CM).toFixed(3).replace(/\.?0+$/, '');
    }

    function cmToPt(cm) {
        return parseFloat(String(cm).replace(',', '.')) * UDF_CONSTANTS.CM_TO_PT;
    }

    // Belge verisi (UDF/DOM) güvensizdir: XML özniteliğine ve HTML'e yazılmadan önce kaçışlanır
    function escAttr(v) {
        return String(v == null ? '' : v).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
    }

    function argbToHex(val) {
        if (val === undefined || val === null || val === '') return null;
        const n = parseInt(val, 10);
        if (isNaN(n)) return null;
        const unsigned = n >>> 0;
        const r = (unsigned >> 16) & 0xff;
        const g = (unsigned >> 8) & 0xff;
        const b = unsigned & 0xff;
        return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
    }

    function hexToArgb(hex) {
        if (!hex) return -16777216;
        hex = hex.replace('#', '').trim();
        if (hex.length === 3) {
            hex = hex.split('').map(c => c + c).join('');
        }
        if (hex.length !== 6) return -16777216;
        const r = parseInt(hex.substring(0, 2), 16) || 0;
        const g = parseInt(hex.substring(2, 4), 16) || 0;
        const b = parseInt(hex.substring(4, 6), 16) || 0;
        const a = 255;
        const unsigned = ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
        return (unsigned | 0);
    }

    // ----------------------------------------------------
    // PAKET AÇMA: eski ve yarım kalmış UDF dosyaları
    // ----------------------------------------------------

    /**
     * Deflate açıcı. Dizini olmayan paketlerde girdinin nerede bittiği ancak açarken anlaşılır;
     * yarım kalan veride o ana kadar açılan bölüm döner (tam=false).
     */
    const PAKET_SINIRI = 268435456, PAKET_GIRDI_SINIRI = 200;
    const PAKET_GEREKLI = /(^|\/)(content\.xml|sign\.sgn|signature\.(xml|p7s)|documentproperties\.xml|editor-settings\.json|mimetype)$|^word\/document\.xml$|\.udf$/i;

    function deflateAc(src, bas, sinir = PAKET_SINIRI) {
        let pos = bas, bit = 0, bitAdet = 0, tam = false, adet = 0;
        let cikti = new Uint8Array(65536);
        const yaz = b => {
            if (adet === cikti.length) {
                if (adet >= sinir) throw new Error('Paket içeriği çok büyük.');
                const y = new Uint8Array(Math.min(adet * 2, Math.max(sinir, adet + 1))); y.set(cikti); cikti = y;
            }
            cikti[adet++] = b;
        };
        const BITTI = {};
        const al = n => {
            while (bitAdet < n) {
                if (pos >= src.length) throw BITTI;
                bit |= src[pos++] << bitAdet; bitAdet += 8;
            }
            const v = bit & ((1 << n) - 1); bit >>>= n; bitAdet -= n; return v;
        };
        const agac = uz => {
            const say = new Uint16Array(16), kay = new Uint16Array(16), sem = new Uint16Array(uz.length);
            uz.forEach(u => { say[u]++; }); say[0] = 0;
            for (let i = 1; i < 16; i++) kay[i] = kay[i - 1] + say[i - 1];
            uz.forEach((u, i) => { if (u) sem[kay[u]++] = i; });
            return { say, sem };
        };
        const coz = a => {
            let kod = 0, ilk = 0, sira = 0;
            for (let u = 1; u < 16; u++) {
                kod |= al(1);
                const n = a.say[u];
                if (kod - n < ilk) return a.sem[sira + (kod - ilk)];
                sira += n; ilk = (ilk + n) << 1; kod <<= 1;
            }
            throw BITTI;
        };
        const UZ = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
        const UZB = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
        const GE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
        const SIRA = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
        try {
            let son = 0;
            while (!son) {
                son = al(1);
                const tip = al(2);
                if (tip === 0) {
                    bit = 0; bitAdet = 0;
                    if (pos + 4 > src.length) throw BITTI;
                    let n = src[pos] | (src[pos + 1] << 8); pos += 4;
                    while (n--) { if (pos >= src.length) throw BITTI; yaz(src[pos++]); }
                    continue;
                }
                if (tip === 3) throw BITTI;
                let harf, uzak;
                if (tip === 1) {
                    const u = [];
                    for (let i = 0; i < 288; i++) u.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
                    harf = agac(u); uzak = agac(new Array(30).fill(5));
                } else {
                    const nh = al(5) + 257, nu = al(5) + 1, nk = al(4) + 4, ku = new Array(19).fill(0), u = [];
                    for (let i = 0; i < nk; i++) ku[SIRA[i]] = al(3);
                    const ka = agac(ku);
                    while (u.length < nh + nu) {
                        const s = coz(ka);
                        if (s < 16) u.push(s);
                        else {
                            const d = s === 16 ? u[u.length - 1] || 0 : 0;
                            let n = s === 16 ? 3 + al(2) : s === 17 ? 3 + al(3) : 11 + al(7);
                            while (n--) u.push(d);
                        }
                    }
                    harf = agac(u.slice(0, nh)); uzak = agac(u.slice(nh, nh + nu));
                }
                for (;;) {
                    const s = coz(harf);
                    if (s === 256) break;
                    if (s < 256) { yaz(s); continue; }
                    if (s > 285) throw BITTI;
                    const n = UZ[s - 257] + al(UZB[s - 257]);
                    const g = coz(uzak);
                    if (g > 29) throw BITTI;
                    const geri = GE[g] + al(g < 4 ? 0 : (g >> 1) - 1);
                    if (geri > adet) throw BITTI;
                    for (let i = 0; i < n; i++) yaz(cikti[adet - geri]);
                }
            }
            tam = true;
        } catch (e) {
            if (e !== BITTI) throw e;
        }
        return { veri: cikti.slice(0, adet), son: pos, tam };
    }

    /** Paketi resmî editör gibi baştan sona okur; sondaki dizin eksik veya bozuk olsa da girdiler çıkar. */
    function paketiSirayaOku(b) {
        const girdiler = {};
        const u16 = i => b[i] | (b[i + 1] << 8);
        const u32 = i => (u16(i) | (u16(i + 2) << 16)) >>> 0;
        let i = 0, yarim = false, kalan = PAKET_SINIRI, sayi = 0;
        const imza = k => b[k] === 0x50 && b[k + 1] === 0x4b && b[k + 2] === 3 && b[k + 3] === 4;
        while (i + 30 <= b.length) {
            if (!imza(i)) { i++; continue; }
            const bayrak = u16(i + 6), yontem = u16(i + 8), boy = u32(i + 18), adUz = u16(i + 26);
            const veriBas = i + 30 + adUz + u16(i + 28);
            const ad = new TextDecoder('utf-8').decode(b.subarray(i + 30, i + 30 + adUz)).replace(/\\/g, '/');
            if (veriBas > b.length) break;
            if (++sayi > PAKET_GIRDI_SINIRI) throw new Error('Paketteki dosya sayısı çok fazla.');
            const gerekli = PAKET_GEREKLI.test(ad) && !girdiler[ad];
            if (yontem === 8) {
                // Atlanan girdinin de nerede bittiği ancak açılarak bulunur; hepsi aynı toplam sınırdan düşer
                const r = deflateAc(b, veriBas, kalan);
                kalan -= r.veri.length;
                if (!r.tam) yarim = true;
                if (gerekli) girdiler[ad] = r.veri;
                i = Math.max(veriBas, r.son);
            } else if (yontem === 0) {
                let son = veriBas + boy;
                if (bayrak & 8 && !boy) { son = veriBas; while (son < b.length && !(b[son] === 0x50 && b[son + 1] === 0x4b && (b[son + 2] === 7 || b[son + 2] === 1 || b[son + 2] === 3))) son++; }
                if (son > b.length) { son = b.length; yarim = true; }
                if (gerekli) girdiler[ad] = b.slice(veriBas, son);
                i = Math.max(veriBas, son);
            } else i = veriBas;
        }
        return { girdiler, yarim };
    }

    /** İmza zarfındaki (CMS/PKCS#7) asıl belgeyi çıkarır; parçalı kodlanmış içeriği birleştirir. */
    function imzaZarfiniAc(b) {
        const oid = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x01];
        let i = -1;
        for (let k = 0; k < Math.min(b.length - 9, 4096); k++) {
            if (oid.every((v, j) => b[k + j] === v)) { i = k + 9; break; }
        }
        if (i < 0) return null;
        const parca = [];
        const oku = (bas, son) => {
            while (bas < son - 1) {
                const etiket = b[bas++];
                if (etiket === 0 && b[bas] === 0) return bas + 1;
                let uz = b[bas++];
                if (uz === 0x80) { bas = oku(bas, son); continue; }
                if (uz > 0x80) { let n = uz & 0x7f; uz = 0; while (n--) uz = uz * 256 + b[bas++]; }
                const bit = Math.min(bas + uz, son);
                if (etiket & 0x20) oku(bas, bit); else if (etiket === 4) parca.push(b.subarray(bas, bit));
                bas = bit;
            }
            return bas;
        };
        if (b[i] !== 0xa0) return null;
        let uz = b[i + 1], bas = i + 2, son = b.length;
        if (uz > 0x80) { let n = uz & 0x7f; uz = 0; while (n--) uz = uz * 256 + b[bas++]; son = Math.min(bas + uz, b.length); }
        else if (uz < 0x80) son = Math.min(bas + uz, b.length);
        oku(bas, son);
        const boy = parca.reduce((t, p) => t + p.length, 0);
        if (!boy) return null;
        const cikti = new Uint8Array(boy); let yer = 0;
        parca.forEach(p => { cikti.set(p, yer); yer += p.length; });
        return cikti;
    }

    /** Dosyanın türünü adından değil içeriğinden anlar. */
    function icerikTuru(b) {
        if (!b || !b.length) return 'bos';
        const bas = (...d) => d.every((v, i) => b[i] === v);
        if (bas(0x50, 0x4b)) return 'zip';
        if (bas(0x25, 0x50, 0x44, 0x46)) return 'pdf';
        if (bas(0x1f, 0x8b)) return 'gzip';
        if (bas(0xd0, 0xcf, 0x11, 0xe0)) return 'doc';
        if (bas(0xff, 0xd8, 0xff) || bas(0x89, 0x50, 0x4e, 0x47) || bas(0x49, 0x49, 0x2a, 0) || bas(0x4d, 0x4d, 0, 0x2a) || bas(0x42, 0x4d) && b.length > 54) return 'resim';
        if (b[0] === 0x30 && imzaZarfiniAc(b)) return 'imzali';
        const metin = metneCevir(b.subarray(0, 4096)).replace(/^[\s\uFEFF\0]+/, '');
        if (/^\{\\rtf/.test(metin)) return 'rtf';
        // Paketin önüne başka veri eklenmişse imza ilk 64 KB içinde aranır.
        // XML denetiminden önce gelir: sıkıştırılmamış pakette belge metni de okunur, imza ise XML içinde bulunamaz
        for (let i = 1; i < Math.min(b.length - 4, 65536); i++) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 3 && b[i + 3] === 4) return 'zip';
        if (/<template[\s>]/.test(metin) || /^<\?xml/.test(metin) && !/<html/i.test(metin)) return 'xml';
        if (/^(<!doctype html|<html|<head|<body|<p[\s>]|<div)/i.test(metin) || /<html[\s>]/i.test(metin)) return 'html';
        if (b.every(v => v === 0)) return 'sifir';
        return metin && !/[\0-\x08\x0e-\x1a]/.test(metin) ? 'metin' : 'bilinmiyor';
    }

    /** İçeriğe göre dosyayı açacak uzantı; uzantısı yanlış verilmiş dosyalar doğru okuyucuya gider. */
    function gercekUzanti(b) {
        const tur = icerikTuru(b);
        if (tur !== 'zip') return { pdf: 'pdf', doc: 'doc', rtf: 'rtf', html: 'html', imzali: 'udf', gzip: 'udf' }[tur]
            || (tur === 'xml' && /<template[\s>]/.test(metneCevir(b.subarray(0, 4096))) ? 'udf' : '');
        let ham = '';
        for (let i = 0; i < b.length; i += 32768) ham += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
        if (/mimetypeapplication\/vnd\.oasis\.opendocument\.text/.test(ham)) return 'odt';
        if (ham.includes('word/document.xml')) return 'docx';
        return /content\.xml|\.udf/i.test(ham) ? 'udf' : '';
    }

    /** XML'i bildirilen kodlamayla, tutmuyorsa Türkçe Windows kodlamasıyla metne çevirir. */
    function metneCevir(b) {
        if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
        if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
        let ad = '';
        for (let i = 0; i < Math.min(b.length, 120); i++) ad += String.fromCharCode(b[i]);
        const bildirilen = (/^[^<]*<\?xml[^>]*encoding\s*=\s*["']([^"']+)/i.exec(ad) || [])[1];
        if (bildirilen && !/^utf-?8$/i.test(bildirilen)) {
            try { return new TextDecoder(bildirilen.toLowerCase()).decode(b); } catch (_) {}
        }
        const utf = new TextDecoder('utf-8').decode(b);
        const bozuk = (utf.match(/\uFFFD/g) || []).length, saglam = (utf.match(/[\u0080-\uFFFC]/g) || []).length;
        return bozuk > saglam ? new TextDecoder('windows-1254').decode(b) : utf;
    }

    async function baytlar(veri) {
        if (typeof veri === 'string') return new TextEncoder().encode(veri);
        if (veri && typeof veri.arrayBuffer === 'function') veri = await veri.arrayBuffer();
        if (ArrayBuffer.isView(veri)) return new Uint8Array(veri.buffer, veri.byteOffset, veri.byteLength);
        return new Uint8Array(veri);
    }

    const TUR_ADI = { pdf: 'PDF belgesi', doc: 'eski Word (.doc) belgesi', rtf: 'RTF belgesi', html: 'web sayfası', resim: 'resim', metin: 'düz metin dosyası' };

    /**
     * UDF paketini açar. Resmî editör zip olmayan dosyayı doğrudan XML sayar, zip'i de dizine bakmadan
     * baştan okur; eski sürümlerle kaydedilen belgeler bu yüzden orada açılır. Aynı davranış burada da var.
     */
    async function udfPaketiAc(veri, derinlik = 0) {
        let b = await baytlar(veri);
        const tur = icerikTuru(b);
        const yeniPaket = girdiler => { const z = new JSZip(); Object.keys(girdiler).forEach(k => z.file(k, girdiler[k])); return z; };
        const hata = (mesaj, t) => { const e = new Error(mesaj); e.tur = t; return e; };
        if (tur === 'bos' || tur === 'sifir') throw hata('Dosyanın içi boş. Belge kaydedilirken veya indirilirken yarım kalmış olabilir; dosyayı yeniden indirin.', tur);
        if (tur === 'xml') return { zip: yeniPaket({ 'content.xml': b }), kaynak: 'xml' };
        if (tur === 'gzip' && derinlik < 3) {
            let i = 10; const f = b[3];
            if (f & 4) i += 2 + (b[i] | (b[i + 1] << 8));
            if (f & 8) { while (b[i++]); }
            if (f & 16) { while (b[i++]); }
            if (f & 2) i += 2;
            return udfPaketiAc(deflateAc(b, i).veri, derinlik + 1);
        }
        if (tur === 'imzali' && derinlik < 3) {
            const ic = await udfPaketiAc(imzaZarfiniAc(b), derinlik + 1);
            if (!ic.zip.file('sign.sgn')) ic.zip.file('sign.sgn', b);
            ic.kaynak = 'imzali';
            return ic;
        }
        if (tur === 'zip') {
            let zip = null;
            try { zip = await JSZip.loadAsync(veri); } catch (_) {}
            if (zip && zip.file('content.xml')) {
                try { await zip.file('content.xml').async('uint8array'); return { zip, kaynak: 'zip' }; } catch (_) {}
            }
            const s = paketiSirayaOku(b), adlar = Object.keys(s.girdiler);
            const icerik = adlar.find(a => /(^|\/)content\.xml$/i.test(a));
            if (icerik) {
                if (icerik !== 'content.xml') s.girdiler['content.xml'] = s.girdiler[icerik];
                return { zip: yeniPaket(s.girdiler), kaynak: 'kurtarma', yarim: s.yarim };
            }
            // İndirilen paketin içinde asıl belge bir UDF olarak duruyor olabilir
            const icUdf = adlar.filter(a => /\.udf$/i.test(a));
            if (icUdf.length === 1 && derinlik < 3) return udfPaketiAc(s.girdiler[icUdf[0]], derinlik + 1);
            if (adlar.some(a => /^word\//.test(a))) throw hata('Bu dosya UDF değil, Word belgesi.', 'docx');
            if (s.girdiler.mimetype) throw hata('Bu dosya UDF değil, OpenDocument belgesi.', 'odt');
            throw hata('Geçersiz UDF dosyası: Arşiv içinde content.xml bulunamadı.', 'zip');
        }
        throw hata(TUR_ADI[tur] ? 'Bu dosyanın uzantısı UDF, içeriği ise ' + TUR_ADI[tur] + '.' : 'Dosya okunamadı: içeriği UDF belgesine benzemiyor. Dosya bozulmuş veya şifrelenmiş olabilir.', tur);
    }

    /** Yarım kalmış content.xml'de metni ve tam kalan paragrafları kurtarır. */
    function yarimXmliTamamla(xml) {
        const m = /<content\s*>\s*(?:<!\[CDATA\[)?/.exec(xml);
        if (!m) return null;
        let metin = xml.slice(m.index + m[0].length);
        const son = metin.search(/\]\]>|<\/content>/);
        if (son >= 0) metin = metin.slice(0, son);
        const kacis = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        let yer = 0, ogeler = '';
        const satirlar = metin.split('\n');
        satirlar.forEach((s, i) => {
            const uz = s.length + (i < satirlar.length - 1 ? 1 : 0);
            if (uz) ogeler += `<paragraph Alignment="0" resolver="hvl-default"><content resolver="hvl-default" startOffset="${yer}" length="${uz}" /></paragraph>`;
            yer += uz;
        });
        return `<?xml version="1.0" encoding="UTF-8" ?><template format_id="1.8"><content>${kacis(metin)}</content><properties><pageFormat mediaSizeName="1" leftMargin="70.86" rightMargin="70.86" topMargin="70.86" bottomMargin="70.86" paperOrientation="1" headerFOffset="20.0" footerFOffset="20.0" /></properties><elements resolver="hvl-default">${ogeler}</elements><styles><style name="default" /><style name="hvl-default" family="Times New Roman" size="12" /></styles></template>`;
    }

    /**
     * UDF Dosyasını (.udf) çözümler.
     */
    async function parseUdf(fileData) {
        if (typeof JSZip === 'undefined') {
            throw new Error('JSZip kütüphanesi yüklenemedi.');
        }

        const paket = await udfPaketiAc(fileData);
        const zip = paket.zip;
        const contentXmlFile = zip.file('content.xml');
        if (!contentXmlFile) {
            throw new Error('Geçersiz UDF dosyası: Arşiv içinde content.xml bulunamadı.');
        }

        // E-İmza ve Belge Özellikleri
        const sgnFile = zip.file('sign.sgn') || zip.file('signature.xml') || zip.file('signature.p7s');
        const docPropsFile = zip.file('documentproperties.xml');

        let signatures = [];
        let sgnRawBytes = null;
        if (sgnFile) {
            sgnRawBytes = await sgnFile.async('uint8array');
            signatures = parsePkcs7Signatures(sgnRawBytes);
        }

        let docProperties = {};
        if (docPropsFile) {
            const propsXml = await docPropsFile.async('string');
            docProperties = parseDocumentPropertiesXml(propsXml);
        }

        let editorSettings = {};
        const settingsFile = zip.file('editor-settings.json');
        if (settingsFile) { try { const v = JSON.parse(await settingsFile.async('string')); if (v && typeof v === 'object') editorSettings = v; } catch (_) {} }
        const icerikBaytlari = await contentXmlFile.async('uint8array');
        if (signatures.length) await imzalariDogrula(signatures, icerikBaytlari);
        let xmlText = metneCevir(icerikBaytlari).replace(/^[\s\uFEFF\0]+/, '');
        const parser = new DOMParser();
        let xmlDoc = parser.parseFromString(xmlText, 'text/xml');

        const parseError = xmlDoc.querySelector('parsererror');
        let kurtarildi = '';
        if (parseError) {
            const tamam = yarimXmliTamamla(xmlText);
            if (!tamam) throw new Error('Belgenin içeriği bozuk olduğu için okunamadı. ' + parseError.textContent.replace(/\s+/g, ' ').trim().slice(0, 160));
            xmlText = tamam;
            xmlDoc = parser.parseFromString(xmlText, 'text/xml');
            kurtarildi = 'Belgenin biçim bilgisi bozuktu; yalnız metni kurtarıldı.';
        } else if (!xmlDoc.querySelector('template')) {
            const e = new Error('Bu dosya bir XML dosyası, fakat UDF belgesi değil.');
            e.tur = 'xml';
            throw e;
        }

        try { yorumlariIsle(xmlDoc, await yorumOku(zip)); } catch (e) { console.warn('Açıklamalar okunamadı:', e); }

        const templateNode = xmlDoc.querySelector('template');
        const formatVersion = (templateNode && templateNode.getAttribute('format_id')) || '';
        const webId = (xmlDoc.querySelector('webID')?.getAttribute('id') || '').replace(/\s+/g, ' ').trim();
        const rawWebId = xmlDoc.querySelector('webID')?.getAttribute('id') || '';

        const stylesNode = xmlDoc.querySelector('template > styles');
        const originalStylesXml = stylesNode ? stylesNode.outerHTML : '';
        const stylesMap = parseStylesMap(stylesNode);

        // CDATA ham metin havuzu
        const contentNode = xmlDoc.querySelector('template > content');
        const rawContent = contentNode ? (contentNode.textContent || '') : '';

        // Sayfa özellikleri ve marjinler
        const pageFormatNode = xmlDoc.querySelector('template > properties > pageFormat');
        const rawLeftMargin = pageFormatNode ? pageFormatNode.getAttribute('leftMargin') : null;
        const rawRightMargin = pageFormatNode ? pageFormatNode.getAttribute('rightMargin') : null;
        const rawTopMargin = pageFormatNode ? pageFormatNode.getAttribute('topMargin') : null;
        const rawBottomMargin = pageFormatNode ? pageFormatNode.getAttribute('bottomMargin') : null;
        const rawHeaderFOffset = pageFormatNode ? pageFormatNode.getAttribute('headerFOffset') : null;
        const rawFooterFOffset = pageFormatNode ? pageFormatNode.getAttribute('footerFOffset') : null;

        const leftMarginPt = pageFormatNode ? parseFloat(pageFormatNode.getAttribute('leftMargin') || '56.69') : 56.69;
        const rightMarginPt = pageFormatNode ? parseFloat(pageFormatNode.getAttribute('rightMargin') || '70.86') : 70.86;
        const topMarginPt = pageFormatNode ? parseFloat(pageFormatNode.getAttribute('topMargin') || '70.86') : 70.86;
        const bottomMarginPt = pageFormatNode ? parseFloat(pageFormatNode.getAttribute('bottomMargin') || '70.86') : 70.86;
        const paperOrientation = pageFormatNode ? parseInt(pageFormatNode.getAttribute('paperOrientation') || '1', 10) : 1;
        const headerFOffsetPt = pageFormatNode ? parseFloat(pageFormatNode.getAttribute('headerFOffset') || '15') : 15;
        const footerFOffsetPt = pageFormatNode ? parseFloat(pageFormatNode.getAttribute('footerFOffset') || '60') : 60;
        const mediaSizeName = pageFormatNode ? pageFormatNode.getAttribute('mediaSizeName') || '1' : '1';

        const bgImageNode = xmlDoc.querySelector('template > properties > bgImage, template > bgImage');
        const bgImage = bgImageNode ? parseBgImageNode(bgImageNode) : null;

        const pageProperties = {
            mediaSizeName,
            paperOrientation,
            bgImage,
            rawLeftMargin,
            rawRightMargin,
            rawTopMargin,
            rawBottomMargin,
            rawHeaderFOffset,
            rawFooterFOffset,
            leftMargin: leftMarginPt,
            rightMargin: rightMarginPt,
            topMargin: topMarginPt,
            bottomMargin: bottomMarginPt,
            headerFOffset: headerFOffsetPt,
            footerFOffset: footerFOffsetPt,
            leftMarginCm: ptToCm(leftMarginPt),
            rightMarginCm: ptToCm(rightMarginPt),
            topMarginCm: ptToCm(topMarginPt),
            bottomMarginCm: ptToCm(bottomMarginPt),
            headerFOffsetCm: ptToCm(headerFOffsetPt),
            footerFOffsetCm: ptToCm(footerFOffsetPt)
        };

        // Şablon veri bağlama (<data>) ve Öğeler (Elements)
        const dataNode = xmlDoc.querySelector('template > data');
        const rootData = parseDataScope(dataNode);
        const elementsNode = xmlDoc.querySelector('template > elements');
        const elements = [];
        let headerElement = null;
        let footerElement = null;

        if (elementsNode) {
            for (let i = 0; i < elementsNode.children.length; i++) {
                const child = elementsNode.children[i];
                const tagName = child.tagName.toLowerCase();

                if (tagName === 'paragraph') {
                    const p = parseParagraphNode(child, rawContent, rootData, rootData, stylesMap);
                    if (p._expandedTables && p._expandedTables.length > 0) {
                        p._expandedTables.forEach(t => elements.push(t));
                    } else if (!p._hiddenByData) {
                        elements.push(p);
                    }
                } else if (tagName === 'table') {
                    elements.push(parseTableNode(child, rawContent, rootData, rootData, stylesMap));
                } else if (tagName === 'page-break') {
                    elements.push({ type: 'page-break' });
                } else if (tagName === 'header') {
                    headerElement = parseHeaderFooterNode(child, rawContent, 'header', stylesMap);
                } else if (tagName === 'footer') {
                    footerElement = parseHeaderFooterNode(child, rawContent, 'footer', stylesMap);
                }
            }
        }

        return {
            rawContent,
            formatVersion,
            pageProperties,
            elements,
            headerElement,
            footerElement,
            headerInfo: headerElement ? extractHeaderInfo(headerElement) : null,
            hasTemplateData: !!rootData,
            isSigned: signatures.length > 0 || !!sgnFile,
            signatures,
            docProperties,
            webId,
            rawWebId,
            originalStylesXml,
            styles: stylesMap,
            originalXmlText: xmlText,
            sgnRawBytes,
            editorSettings,
            zipInstance: zip,
            paketKaynagi: paket.kaynak,
            kurtarildi
        };
    }

    function parseDocumentPropertiesXml(xmlStr) {
        const result = {};
        try {
            const parser = new DOMParser();
            const xml = parser.parseFromString(xmlStr, 'text/xml');
            xml.querySelectorAll('entry').forEach(entry => {
                const key = entry.getAttribute('key');
                if (key) result[key] = entry.textContent.trim();
            });
        } catch (e) {}
        return result;
    }

    // ----------------------------------------------------
    // ELEKTRONİK İMZA: sign.sgn çözümleme ve doğrulama
    // UYAP imzası content.xml üzerine atılan ayrık CMS/CAdES imzasıdır. Gösterilen her bilgi
    // sertifikadan okunur; okunamayan alan boş bırakılır, tahmin yürütülmez.
    // ----------------------------------------------------
    const IMZA_OZET = { '1.3.14.3.2.26': 'SHA-1', '2.16.840.1.101.3.4.2.1': 'SHA-256', '2.16.840.1.101.3.4.2.2': 'SHA-384', '2.16.840.1.101.3.4.2.3': 'SHA-512' };
    const IMZA_YONTEM = {
        '1.2.840.113549.1.1.1': ['RSA'], '1.2.840.113549.1.1.5': ['RSA', 'SHA-1'], '1.2.840.113549.1.1.11': ['RSA', 'SHA-256'],
        '1.2.840.113549.1.1.12': ['RSA', 'SHA-384'], '1.2.840.113549.1.1.13': ['RSA', 'SHA-512'], '1.2.840.10045.4.1': ['ECDSA', 'SHA-1'],
        '1.2.840.10045.4.3.2': ['ECDSA', 'SHA-256'], '1.2.840.10045.4.3.3': ['ECDSA', 'SHA-384'], '1.2.840.10045.4.3.4': ['ECDSA', 'SHA-512']
    };
    const IMZA_EGRI = { '1.2.840.10045.3.1.7': ['P-256', 32], '1.3.132.0.34': ['P-384', 48], '1.3.132.0.35': ['P-521', 66] };

    function asnOku(b, p = 0, son = b.length, derin = 0) {
        const liste = [];
        while (p < son - 1) {
            const bas = p, etiket = b[p++];
            let uz = b[p++];
            if (!etiket && !uz) { liste.son = p; return liste; }
            const o = { etiket, bas, b };
            if (uz === 0x80) {
                if (derin > 40) throw new Error('İmza yapısı okunamadı.');
                o.ic = asnOku(b, p, son, derin + 1); o.govde = p; p = o.ic.son;
            } else {
                if (uz > 0x80) { let n = uz & 0x7f; if (n > 4) throw new Error('İmza yapısı okunamadı.'); uz = 0; while (n--) uz = uz * 256 + b[p++]; }
                if (p + uz > son) throw new Error('İmza yapısı okunamadı.');
                o.govde = p; o.bit = p + uz;
                if (etiket & 0x20) { if (derin > 40) throw new Error('İmza yapısı okunamadı.'); o.ic = asnOku(b, p, o.bit, derin + 1); }
                p = o.bit;
            }
            o.son = p;
            liste.push(o);
        }
        liste.son = p;
        return liste;
    }
    const asnVeri = o => o.b.subarray(o.govde, o.bit);
    const asnHam = o => o.b.slice(o.bas, o.son);
    function asnOid(o) {
        const v = asnVeri(o), s = [Math.min(2, Math.floor(v[0] / 40))]; s.push(v[0] - s[0] * 40);
        let n = 0;
        for (let i = 1; i < v.length; i++) { n = n * 128 + (v[i] & 127); if (!(v[i] & 128)) { s.push(n); n = 0; } }
        return s.join('.');
    }
    const asnOnalti = o => Array.from(asnVeri(o)).map(x => x.toString(16).padStart(2, '0')).join('').replace(/^00(?=.)/, '');
    function asnMetin(o) {
        const v = asnVeri(o);
        if (o.etiket === 0x1e) return new TextDecoder('utf-16be').decode(v);
        return new TextDecoder(o.etiket === 0x0c ? 'utf-8' : 'windows-1254').decode(v);
    }
    function asnTarih(o) {
        const t = asnMetin(o), m = (o.etiket === 0x18 ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?/ : /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?/).exec(t);
        if (!m) return null;
        const yil = m[1].length === 4 ? +m[1] : +m[1] + (+m[1] < 50 ? 2000 : 1900);
        return new Date(Date.UTC(yil, m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)));
    }
    function asnAdlar(o) {
        const r = {}, ad = { '2.5.4.3': 'cn', '2.5.4.5': 'seri', '2.5.4.10': 'kurum' };
        o.ic.forEach(k => k.ic.forEach(c => { const a = ad[asnOid(c.ic[0])]; if (a && !r[a]) r[a] = asnMetin(c.ic[1]).trim(); }));
        return r;
    }
    const esitBayt = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const tarihYaz = d => d ? d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

    function sertifikaCoz(o) {
        const t = o.ic[0].ic, k = t[0].etiket === 0xa0 ? 1 : 0;
        const s = { seriHam: asnOnalti(t[k]), verenHam: asnHam(t[k + 2]), veren: asnAdlar(t[k + 2]), konu: asnAdlar(t[k + 4]), bas: asnTarih(t[k + 3].ic[0]), bit: asnTarih(t[k + 3].ic[1]), anahtar: asnHam(t[k + 5]), kullanim: [], nitelikli: false };
        const alg = t[k + 5].ic[0].ic;
        s.egri = alg[1] && alg[1].etiket === 6 ? IMZA_EGRI[asnOid(alg[1])] : null;
        const uz = t.slice(k + 6).find(x => x.etiket === 0xa3);
        if (uz) uz.ic[0].ic.forEach(e => {
            const ad = asnOid(e.ic[0]), v = asnVeri(e.ic[e.ic.length - 1]);
            if (ad === '2.5.29.15') {
                const bit = v[3] || 0;
                ['Elektronik imza', 'İnkâr edememezlik', 'Anahtar şifreleme', 'Veri şifreleme', 'Anahtar uzlaşması', 'Sertifika imzalama', 'İptal listesi imzalama'].forEach((a, i) => { if (bit & (0x80 >> i)) s.kullanim.push(a); });
            }
            if (ad === '1.3.6.1.5.5.7.1.3') s.nitelikli = true;
        });
        return s;
    }

    /** sign.sgn içindeki imzaları çözer. İmza okunamazsa boş liste döner. */
    function parsePkcs7Signatures(bytes) {
        if (!bytes || bytes.length < 20) return [];
        try {
            const kok = asnOku(bytes)[0], sd = kok.ic[1].ic[0].ic;
            const sertifikalar = (sd.find(o => o.etiket === 0xa0) || { ic: [] }).ic.filter(o => o.etiket === 0x30).map(sertifikaCoz);
            const kume = sd.filter(o => o.etiket === 0x31).pop();
            return kume.ic.map(si => {
                const k = si.ic, sid = k[1];
                const s = sid.ic && sid.etiket === 0x30
                    ? sertifikalar.find(c => c.seriHam === asnOnalti(sid.ic[1]) && esitBayt(c.verenHam, asnHam(sid.ic[0]))) : null;
                const oz = k.find(o => o.etiket === 0xa0);
                const nit = {};
                if (oz) oz.ic.forEach(a => { nit[asnOid(a.ic[0])] = a.ic[1].ic[0]; });
                const yerler = k.filter(o => o.etiket === 0x30);
                const imza = k.find(o => o.etiket === 4);
                const zaman = nit['1.2.840.113549.1.9.5'] ? asnTarih(nit['1.2.840.113549.1.9.5']) : null;
                const damga = k.some(o => o.etiket === 0xa1 && o.ic.some(a => asnOid(a.ic[0]) === '1.2.840.113549.1.9.16.2.14'));
                return {
                    name: s ? s.konu.cn || '' : '', tcKimlik: s ? s.konu.seri || '' : '', issuer: s ? s.veren.cn || s.veren.kurum || '' : '',
                    serialNumber: s ? BigInt('0x' + s.seriHam).toString() : '', date: tarihYaz(zaman), validFrom: tarihYaz(s && s.bas), validTo: tarihYaz(s && s.bit),
                    keyUsage: s ? s.kullanim : [], type: s ? (s.nitelikli ? 'Nitelikli sertifika (sertifikanın kendi beyanı)' : 'Elektronik sertifika') : 'Sertifika okunamadı',
                    timestamped: damga, durum: 'bekliyor', aciklama: '',
                    ham: { sertifika: s, zaman, ozetAlg: IMZA_OZET[asnOid(yerler[1].ic[0])], yontem: IMZA_YONTEM[asnOid(yerler[2].ic[0])],
                        ozet: nit['1.2.840.113549.1.9.4'] ? asnVeri(nit['1.2.840.113549.1.9.4']) : null, nitelik: oz ? asnHam(oz) : null, imza: asnVeri(imza) }
                };
            });
        } catch (e) {
            return [];
        }
    }

    /** Her imzayı belgenin bugünkü içeriğiyle karşılaştırır ve sertifikadaki anahtarla sınar. */
    async function imzalariDogrula(imzalar, icerik) {
        const sub = (window.crypto || globalThis.crypto || {}).subtle;
        for (const s of imzalar) {
            const h = s.ham;
            const yaz = (durum, aciklama) => { s.durum = durum; s.aciklama = aciklama; };
            if (!sub || !h || !h.sertifika || !h.yontem || !h.ozetAlg) { yaz('denetlenemedi', 'İmza bu tarayıcıda denetlenemedi.'); continue; }
            try {
                let veri = icerik;
                if (h.nitelik) {
                    const ozet = new Uint8Array(await sub.digest(h.ozetAlg, icerik));
                    if (!h.ozet || !esitBayt(ozet, h.ozet)) { yaz('degismis', 'Belge imzalandıktan sonra değişmiş.'); continue; }
                    veri = h.nitelik.slice(); veri[0] = 0x31;
                }
                const ozetAlg = h.yontem[1] || h.ozetAlg;
                let anahtar, yontem, imza = h.imza;
                if (h.yontem[0] === 'RSA') {
                    yontem = { name: 'RSASSA-PKCS1-v1_5' };
                    anahtar = await sub.importKey('spki', h.sertifika.anahtar, { name: yontem.name, hash: ozetAlg }, false, ['verify']);
                } else {
                    if (!h.sertifika.egri) { yaz('denetlenemedi', 'İmza bu tarayıcıda denetlenemedi.'); continue; }
                    const [egri, boy] = h.sertifika.egri;
                    yontem = { name: 'ECDSA', hash: ozetAlg };
                    anahtar = await sub.importKey('spki', h.sertifika.anahtar, { name: 'ECDSA', namedCurve: egri }, false, ['verify']);
                    const cift = asnOku(imza)[0].ic; imza = new Uint8Array(boy * 2);
                    cift.forEach((x, i) => { let v = asnVeri(x); while (v.length > boy) v = v.subarray(1); imza.set(v, (i + 1) * boy - v.length); });
                }
                if (!await sub.verify(yontem, anahtar, imza, veri)) { yaz('gecersiz', 'İmza, sertifikadaki anahtarla uyuşmuyor.'); continue; }
                const c = h.sertifika;
                if (h.zaman && (h.zaman < c.bas || h.zaman > c.bit)) yaz('gecersiz', 'İmza, sertifikanın geçerlilik süresi dışında atılmış.');
                // Kök zinciri denetlenmediği için "geçerli" denmez; yalnız kanıtlanan bölüm söylenir
                else yaz('uyusuyor', 'Belge imzalandıktan sonra değişmemiş. ' + (h.zaman ? '' : 'İmza zamanı yazılı değil. ') + 'Sertifikanın güvenilirliği denetlenmedi.');
            } catch (e) {
                yaz('denetlenemedi', 'İmza bu tarayıcıda denetlenemedi.');
            }
        }
        return imzalar;
    }

    function parseDataScope(dataNode) {
        if (!dataNode || !dataNode.children || dataNode.children.length === 0) return null;
        const leaves = new Map();
        const containers = [];
        let hasAnyData = false;

        for (let i = 0; i < dataNode.children.length; i++) {
            const child = dataNode.children[i];
            const tag = child.tagName;
            if (child.children && child.children.length > 0) {
                const rows = [];
                for (let j = 0; j < child.children.length; j++) {
                    const rowScope = parseDataScope(child.children[j]);
                    if (rowScope) {
                        rows.push(rowScope);
                        if (rowScope.hasAnyData) hasAnyData = true;
                    }
                }
                if (rows.length > 0) containers.push({ tag, rows });
            } else {
                const val = (child.textContent || '').replace(/\r\n/g, '\n');
                if (val.trim() !== '') hasAnyData = true;
                if (!leaves.has(tag)) leaves.set(tag, []);
                leaves.get(tag).push(val);
            }
        }
        return hasAnyData || leaves.size > 0 || containers.length > 0 ? { leaves, containers, hasAnyData } : null;
    }

    function getDataLeafValues(scope, fieldName, rootScope) {
        const lookup = (sc) => {
            if (!sc || !sc.leaves) return null;
            if (sc.leaves.has(fieldName)) return sc.leaves.get(fieldName);
            const lower = fieldName.toLowerCase();
            for (const [k, v] of sc.leaves.entries()) {
                if (k.toLowerCase() === lower) return v;
            }
            return null;
        };
        return lookup(scope) || (rootScope && rootScope !== scope ? lookup(rootScope) : null);
    }

    function findMatchingDataContainer(scope, directFieldNames) {
        if (!scope || !scope.containers || !directFieldNames.length) return null;
        const wanted = new Set(directFieldNames);
        let best = null;
        let bestScore = 0;
        for (const cont of scope.containers) {
            let score = 0;
            for (const row of cont.rows) {
                for (const fn of wanted) {
                    if (row.leaves.has(fn)) { score++; break; }
                }
                if (score > 0) {
                    // Daha fazla ortak alan eşleşen kapsayıcıyı yeğle
                    let fullScore = 0;
                    for (const fn of wanted) {
                        if (row.leaves.has(fn)) fullScore++;
                    }
                    if (fullScore > bestScore) { bestScore = fullScore; best = cont; }
                    break;
                }
            }
        }
        return best;
    }

    function parseEmbeddedHtmlTable(rawHtmlList, baseRun) {
        if (!Array.isArray(rawHtmlList) || !rawHtmlList.length) return [];
        const htmlTables = rawHtmlList.filter(s => /<table[\s>]/i.test(s));
        if (!htmlTables.length) return [];
        // İmza gibi çift girişli listelerde masaüstü UYAP (v5.4.20) ilk <imza> tablosunu çizer (sonraki kopya sicilleri kapsıyorsa yalnız ilkini kullan)
        let chosen = htmlTables;
        if (htmlTables.length > 1) {
            const first = htmlTables[0];
            const firstIds = new Set(first.match(/\b\d{4,7}\b/g) || []);
            const restSameIds = htmlTables.slice(1).every(other => {
                const ids = other.match(/\b\d{4,7}\b/g) || [];
                return ids.length > 0 && firstIds.size > 0 && Array.from(firstIds).every(id => ids.includes(id));
            });
            if (restSameIds) chosen = [first];
        }
        const result = [];
        const parser = new DOMParser();
        for (const html of chosen) {
            const doc = parser.parseFromString(html, 'text/html');
            const tblEl = doc.querySelector('table');
            if (!tblEl) continue;
            const rows = [];
            let maxCols = 1;
            tblEl.querySelectorAll('tr').forEach(tr => {
                const cells = [];
                tr.querySelectorAll('td, th').forEach(td => {
                    const alignAttr = (td.getAttribute('align') || td.style.textAlign || 'center').toLowerCase();
                    const alignment = ['left', 'center', 'right', 'justify'].includes(alignAttr) ? alignAttr : 'center';
                    const rawText = (td.textContent || '').replace(/\r\n/g, '\n');
                    const lines = rawText.split('\n').map(l => l.trim()).filter((l, idx, arr) => l !== '' || arr.length === 1);
                    const paragraphs = (lines.length ? lines : ['']).map(line => ({
                        type: 'paragraph',
                        alignment,
                        leftIndent: 0,
                        rightIndent: 0,
                        firstLineIndent: 0,
                        spaceAbove: 0,
                        spaceBelow: 0,
                        lineSpacing: 0,
                        hanging: 0,
                        runs: line ? [{
                            type: 'field',
                            fieldName: baseRun.fieldName || '',
                            fieldType: baseRun.fieldType || '',
                            isList: baseRun.isList || '',
                            resolver: baseRun.resolver || '',
                            text: line,
                            bold: !!baseRun.bold,
                            italic: !!baseRun.italic,
                            underline: !!baseRun.underline,
                            size: baseRun.size || 12,
                            family: baseRun.family || UDF_CONSTANTS.DEFAULT_FONT_FAMILY,
                            foreground: baseRun.foreground || null,
                            background: baseRun.background || null
                        }] : []
                    }));
                    cells.push({ type: 'cell', paragraphs, blocks: paragraphs });
                });
                if (cells.length > maxCols) maxCols = cells.length;
                if (cells.length) rows.push({ type: 'row', cells });
            });
            if (rows.length) {
                result.push({
                    type: 'table',
                    tableName: baseRun.fieldName || 'VeriTablosu',
                    columnCount: maxCols,
                    columnSpans: new Array(maxCols).fill(100),
                    border: 'borderNone',
                    rows
                });
            }
        }
        return result;
    }

    function detectSafeRasterMime(b64) {
        const clean = String(b64 || '').replace(/\s+/g, '');
        if (!clean || clean.length < 16) return null;
        if (clean.startsWith('iVBORw0KGgo')) return 'image/png';
        if (clean.startsWith('/9j/')) return 'image/jpeg';
        if (clean.startsWith('R0lGOD')) return 'image/gif';
        if (clean.startsWith('UklGR')) return 'image/webp';
        return null;
    }

    /** Kâğıt arka plan resmi (kurum anteti) kaydedilirken de korunur, resmin bilgisayardaki klasör yolu yazılmaz; "Rigt" resmî editörün kendi yazımıdır. */
    function arkaResimXml(r) {
        if (!r || !/^[A-Za-z0-9+/=]+$/.test(r.data || '') || !detectSafeRasterMime(r.data)) return '';
        const n = (v) => (Number(v) || 0).toFixed(2);
        return `<bgImage bgImageSource="${escAttr(String(r.source || '').split(/[\\/]/).pop())}" bgImageData="${r.data}" bgImageBottomMargin="${n(r.bottomMargin)}" bgImageUpMargin="${n(r.upMargin)}" bgImageRigtMargin="${n(r.rightMargin)}" bgImageLeftMargin="${n(r.leftMargin)}" />`;
    }

    function parseBgImageNode(node) {
        const rawData = (node.getAttribute('bgImageData') || '').replace(/\s+/g, '');
        const mime = detectSafeRasterMime(rawData);
        if (!mime) return null; // SVG/HTML/XML ve geçersiz veriyi güvenlik gereği reddet
        // UYAP editor.jar PageBGImageConstants gerçek öznitelik yazımı 'bgImageRigtMargin' (h eksik)
        const num = (v) => { const n = parseFloat(v); return isFinite(n) && n >= 0 ? n : 0; };
        return {
            data: rawData,
            mime,
            source: node.getAttribute('bgImageSource') || '',
            leftMargin: num(node.getAttribute('bgImageLeftMargin')),
            rightMargin: num(node.getAttribute('bgImageRigtMargin') || node.getAttribute('bgImageRightMargin')),
            upMargin: num(node.getAttribute('bgImageUpMargin')),
            bottomMargin: num(node.getAttribute('bgImageBottomMargin'))
        };
    }

    function toRomanNumeral(num) {
        let n = Math.max(1, Math.min(3999, parseInt(num, 10) || 1));
        const map = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
        let out = '';
        for (const [v, s] of map) { while (n >= v) { out += s; n -= v; } }
        return out;
    }

    function toAlphaIndex(num, upper) {
        let n = Math.max(1, parseInt(num, 10) || 1);
        let out = '';
        while (n > 0) {
            const rem = (n - 1) % 26;
            out = String.fromCharCode((upper ? 65 : 97) + rem) + out;
            n = Math.floor((n - 1) / 26);
        }
        return out;
    }

    function formatBulletGlyph(bulletType) {
        switch (bulletType) {
            case 'BULLET_TYPE_ARROW': return '➢';
            case 'BULLET_TYPE_DIAMOND': return '◆';
            case 'BULLET_TYPE_DIAMOND_2': return '❖';
            case 'BULLET_TYPE_ELLIPSE': return '●';
            case 'BULLET_TYPE_RECTANGLE':
            case 'BULLET_TYPE_SQUARE': return '■';
            case 'BULLET_TYPE_RECTANGLE_D': return '□';
            case 'BULLET_TYPE_TRIANGLE': return '▸';
            case 'BULLET_TYPE_HYPHEN':
            case 'BULLET_TYPE_DASH': return '-';
            default: return '●';
        }
    }

    function formatNumberMarker(numberType, count) {
        switch (numberType) {
            case 'NUMBER_TYPE_NUMBER_PARANTHESE':
            case 'NUMBER_TYPE_NUMBER_PARANTHESE_2': return count + ')';
            case 'NUMBER_TYPE_NUMBER_D_PARANTHESE':
            case 'NUMBER_TYPE_NUMBER_PARANTHESE_1': return '(' + count + ')';
            case 'NUMBER_TYPE_NUMBER_TRE': return count + '-';
            case 'NUMBER_TYPE_NUMBER_DOT':
            case 'NUMBER_TYPE_NUMBER_DOT_2':
            case 'NUMBER_TYPE_NUMBER_DOT_3': return count + '.';
            case 'NUMBER_TYPE_CHAR_SMALL_DOT':
            case 'NUMBER_TYPE_LETTER_LOWER_DOT': return toAlphaIndex(count, false) + '.';
            case 'NUMBER_TYPE_CHAR_SMALL_PARANTHESE':
            case 'NUMBER_TYPE_LETTER_LOWER_PARANTHESE_2': return toAlphaIndex(count, false) + ')';
            case 'NUMBER_TYPE_CHAR_SMALL_D_PARANTHESE': return '(' + toAlphaIndex(count, false) + ')';
            case 'NUMBER_TYPE_CHAR_SMALL_TRE': return toAlphaIndex(count, false) + '-';
            case 'NUMBER_TYPE_CHAR_BIG_DOT':
            case 'NUMBER_TYPE_CHAR_BIG_2':
            case 'NUMBER_TYPE_LETTER_UPPER_DOT': return toAlphaIndex(count, true) + '.';
            case 'NUMBER_TYPE_CHAR_BIG_PARANTHESE': return toAlphaIndex(count, true) + ')';
            case 'NUMBER_TYPE_CHAR_BIG_D_PARANTHESE': return '(' + toAlphaIndex(count, true) + ')';
            case 'NUMBER_TYPE_CHAR_BIG_TRE': return toAlphaIndex(count, true) + '-';
            case 'NUMBER_TYPE_ROMAN_BIG_DOT': return toRomanNumeral(count) + '.';
            case 'NUMBER_TYPE_ROMAN_BIG_PARANTHESE': return toRomanNumeral(count) + ')';
            case 'NUMBER_TYPE_ROMAN_BIG_D_PARANTHESE': return '(' + toRomanNumeral(count) + ')';
            case 'NUMBER_TYPE_ROMAN_BIG_TRE': return toRomanNumeral(count) + '-';
            case 'NUMBER_TYPE_ROMAN_SMALL_DOT': return toRomanNumeral(count).toLowerCase() + '.';
            case 'NUMBER_TYPE_ROMAN_SMALL_PARANTHESE': return toRomanNumeral(count).toLowerCase() + ')';
            case 'NUMBER_TYPE_ROMAN_SMALL_D_PARANTHESE': return '(' + toRomanNumeral(count).toLowerCase() + ')';
            case 'NUMBER_TYPE_ROMAN_SMALL_TRE': return toRomanNumeral(count).toLowerCase() + '-';
            default: return count + '.';
        }
    }

    function parseStylesMap(stylesNode) {
        const rawMap = Object.create(null);
        if (!stylesNode) return Object.create(null);

        const styleNodes = stylesNode.querySelectorAll('style');
        for (let i = 0; i < styleNodes.length; i++) {
            const st = styleNodes[i];
            const name = st.getAttribute('name');
            if (!name) continue;
            const attrs = Object.create(null);
            if (st.attributes) {
                for (let j = 0; j < st.attributes.length; j++) {
                    const a = st.attributes[j];
                    if (a.name === 'name' || a.name === 'FONT_ATTRIBUTE_KEY') continue;
                    attrs[a.name] = a.value;
                }
            }
            rawMap[name] = attrs;
        }

        const resolvedMap = Object.create(null);
        const visiting = new Set();

        function resolveOne(styleName) {
            if (!styleName || !rawMap[styleName]) return null;
            if (resolvedMap[styleName]) return resolvedMap[styleName];
            if (visiting.has(styleName)) return Object.assign(Object.create(null), rawMap[styleName]);
            visiting.add(styleName);
            const own = rawMap[styleName];
            const parentName = own.resolver;
            const parent = (parentName && parentName !== styleName) ? resolveOne(parentName) : null;
            visiting.delete(styleName);
            const merged = Object.create(null);
            if (parent) Object.assign(merged, parent);
            Object.assign(merged, own);
            delete merged.resolver;
            resolvedMap[styleName] = merged;
            return merged;
        }

        for (const name of Object.keys(rawMap)) {
            resolveOne(name);
        }
        return resolvedMap;
    }

    function getEffectiveAttr(node, attrName, resolvedStyle) {
        if (node.hasAttribute(attrName)) return node.getAttribute(attrName);
        if (resolvedStyle && Object.prototype.hasOwnProperty.call(resolvedStyle, attrName)) {
            return resolvedStyle[attrName];
        }
        return null;
    }

    function sanitizeFontFamily(family) {
        return String(family || '')
            .replace(/["'\\;{}<>\r\n]/g, '')
            .trim();
    }

    function parseParagraphNode(pNode, rawContent, dataScope = null, rootData = null, stylesMap = null) {
        const pResolver = pNode.getAttribute('resolver') || '';
        const pStyle = (stylesMap && pResolver && stylesMap[pResolver]) ? stylesMap[pResolver] : null;

        const alignmentCode = getEffectiveAttr(pNode, 'Alignment', pStyle) || '0';
        const alignment = UDF_CONSTANTS.ALIGNMENTS[alignmentCode] || 'left';
        const rawLeftIndent = getEffectiveAttr(pNode, 'LeftIndent', pStyle);
        const rawRightIndent = getEffectiveAttr(pNode, 'RightIndent', pStyle);
        const rawFirstLineIndent = getEffectiveAttr(pNode, 'FirstLineIndent', pStyle);
        const rawSpaceAbove = getEffectiveAttr(pNode, 'SpaceAbove', pStyle);
        const rawSpaceBelow = getEffectiveAttr(pNode, 'SpaceBelow', pStyle);
        const rawLineSpacing = getEffectiveAttr(pNode, 'LineSpacing', pStyle);
        const rawHanging = getEffectiveAttr(pNode, 'Hanging', pStyle);

        const leftIndent = parseFloat(rawLeftIndent || '0');
        const rightIndent = parseFloat(rawRightIndent || '0');
        const firstLineIndent = parseFloat(rawFirstLineIndent || '0');
        const spaceAbove = parseFloat(rawSpaceAbove || '0');
        const spaceBelow = parseFloat(rawSpaceBelow || '0');
        const lineSpacing = parseFloat(rawLineSpacing || '0');
        const rawTabSet = getEffectiveAttr(pNode, 'TabSet', pStyle);
        const hasTabSet = rawTabSet !== null;
        const tabSet = rawTabSet || '';
        const hanging = parseFloat(rawHanging || '0');
        const repeatingLabel = getEffectiveAttr(pNode, 'RepeatingLabel', pStyle) || '';
        const groupName = getEffectiveAttr(pNode, 'GroupName', pStyle) || '';

        const bulleted = getEffectiveAttr(pNode, 'Bulleted', pStyle) === 'true';
        const bulletType = getEffectiveAttr(pNode, 'BulletType', pStyle) || '';
        const numbered = getEffectiveAttr(pNode, 'Numbered', pStyle) === 'true';
        const listId = getEffectiveAttr(pNode, 'ListId', pStyle) || '';
        const listLevel = parseInt(getEffectiveAttr(pNode, 'ListLevel', pStyle) || '1', 10);
        const secListTypes = [];
        for (let lv = 1; lv <= 6; lv++) secListTypes.push(getEffectiveAttr(pNode, 'SecListTypeLevel' + lv, pStyle) || '');
        const numberType = getEffectiveAttr(pNode, 'NumberType', pStyle) || secListTypes[Math.max(0, Math.min(5, (listLevel || 1) - 1))] || secListTypes[0] || '';
        const listColor = argbToHex(getEffectiveAttr(pNode, 'ListColor', pStyle)) || '';

        let primaryTabStop = null;
        let tabAlign = 0; // 0=left, 1=center, 2=right
        if (tabSet) {
            const firstPart = tabSet.split(',')[0];
            const parts = firstPart.split(':');
            const ptVal = parseFloat(parts[0]);
            if (!isNaN(ptVal) && ptVal > 0) {
                primaryTabStop = ptVal;
            }
            if (parts.length > 1) {
                tabAlign = parseInt(parts[1], 10) || 0;
            }
        }

        const runs = [];
        for (let i = 0; i < pNode.children.length; i++) {
            const child = pNode.children[i];
            const childTag = child.tagName.toLowerCase();

            const startOffsetStr = child.getAttribute('startOffset');
            const lengthStr = child.getAttribute('length');
            let text = '';

            if (childTag === 'barcode') {
                text = '';
            } else if (startOffsetStr !== null && lengthStr !== null) {
                const startOffset = parseInt(startOffsetStr, 10);
                const length = parseInt(lengthStr, 10);
                if (length > 0 && startOffset >= 0 && startOffset + length <= rawContent.length) {
                    text = rawContent.substring(startOffset, startOffset + length);
                }
            } else if (childTag === 'image') {
                text = String.fromCharCode(184); // UYAP içerik akışında görsel bu karakterle yer tutar
            } else if (childTag === 'tab') {
                text = '\t';
            } else if (childTag === 'space') {
                text = ' ';
            }

            const resolver = child.getAttribute('resolver') || '';
            const childStyle = (stylesMap && resolver && stylesMap[resolver])
                ? stylesMap[resolver]
                : pStyle;

            const bold = getEffectiveAttr(child, 'bold', childStyle) === 'true';
            const italic = getEffectiveAttr(child, 'italic', childStyle) === 'true';
            const underline = getEffectiveAttr(child, 'underline', childStyle) === 'true';
            const strikethrough = getEffectiveAttr(child, 'strikethrough', childStyle) === 'true';
            const subscript = getEffectiveAttr(child, 'subscript', childStyle) === 'true';
            const superscript = getEffectiveAttr(child, 'superscript', childStyle) === 'true';
            const barcodeData = childTag === 'barcode' ? (child.getAttribute('barcodeData') || '') : '';
            const size = parseInt(getEffectiveAttr(child, 'size', childStyle) || '12', 10);
            const family = getEffectiveAttr(child, 'family', childStyle) || UDF_CONSTANTS.DEFAULT_FONT_FAMILY;
            const foreground = argbToHex(getEffectiveAttr(child, 'foreground', childStyle));
            const background = argbToHex(getEffectiveAttr(child, 'background', childStyle));

            const fieldName = child.getAttribute('fieldName') || '';
            const fieldType = child.getAttribute('fieldType') || '';
            const isList = child.getAttribute('isList') || '';

            const imageData = childTag === 'image' ? (child.getAttribute('imageData') || '').split(/\s/).join('') : '';
            const imgWidth = childTag === 'image' ? (child.getAttribute('width') || '') : '';
            const imgHeight = childTag === 'image' ? (child.getAttribute('height') || '') : '';
            let boundEmpty = false;
            let imzaTableValues = null;
            if (childTag === 'field' && fieldName && dataScope && rootData && rootData.hasAnyData) {
                const values = getDataLeafValues(dataScope, fieldName, rootData);
                const nonEmpty = values ? values.filter(v => v.trim() !== '') : [];
                if (nonEmpty.length > 0) {
                    if (isList === 'true' && nonEmpty.some(v => /<table[\s>]/i.test(v))) {
                        imzaTableValues = nonEmpty;
                        text = '';
                    } else {
                        text = nonEmpty.join(', ');
                    }
                } else {
                    text = '';
                    boundEmpty = true;
                }
            }
            runs.push({
                type: childTag,
                yorum: child.getAttribute('data-yorum') || '',
                fieldName,
                fieldType,
                isList,
                resolver,
                boundEmpty,
                imzaTableValues,
                imageData,
                imgWidth,
                imgHeight,
                barcodeData,
                text,
                bold,
                italic,
                underline,
                strikethrough,
                subscript,
                superscript,
                size,
                family,
                foreground,
                background
            });
        }

        const fieldRuns = runs.filter(r => r.type === 'field');
        const allFieldsEmpty = fieldRuns.length > 0 && fieldRuns.every(r => r.boundEmpty);
        const hasVisibleStaticText = runs.some(r => r.type !== 'field' && r.type !== 'tab' && r.type !== 'space' && (r.text || '').replace(/[\t\r\n ]+/g, '') !== '');
        const hasTabWhitespace = runs.some(r => r.type === 'tab' || (r.type !== 'field' && (r.text || '').includes('\t')));
        const hasMedia = runs.some(r => r.imageData || r.barcodeData || r.type === 'barcode');
        // UYAP v5.4.20: RepeatingLabel="true" satırlar ve yalnız boş alandan oluşan satırlar gizlenir;
        // sekme içeren boş şablon satırları (örn. 406.udf P[3] ekKarar) dikey boş satır olarak korunur.
        const _hiddenByData = !!(dataScope && rootData && rootData.hasAnyData && allFieldsEmpty && !hasMedia && (repeatingLabel === 'true' || (!hasVisibleStaticText && !hasTabWhitespace)));
        const _expandedTables = [];
        if (dataScope && rootData && rootData.hasAnyData && !hasVisibleStaticText && !hasMedia) {
            runs.forEach(r => {
                if (r.imzaTableValues) {
                    parseEmbeddedHtmlTable(r.imzaTableValues, r).forEach(t => _expandedTables.push(t));
                }
            });
        }

        return {
            type: 'paragraph',
            alignment,
            leftIndent,
            rightIndent,
            firstLineIndent,
            spaceAbove,
            spaceBelow,
            lineSpacing,
            hanging,
            rawLeftIndent,
            rawRightIndent,
            rawFirstLineIndent,
            rawSpaceAbove,
            rawSpaceBelow,
            rawLineSpacing,
            rawHanging,
            repeatingLabel,
            groupName,
            tabSet,
            hasTabSet,
            primaryTabStop,
            tabAlign,
            bulleted,
            bulletType,
            numbered,
            numberType,
            secListTypes,
            listColor,
            listId,
            listLevel,
            runs,
            _hiddenByData,
            _expandedTables: _expandedTables.length ? _expandedTables : undefined
        };
    }

    function collectDirectRowFields(rNode) {
        const names = [];
        const cellNodes = rNode.querySelectorAll(':scope > cell');
        for (let c = 0; c < cellNodes.length; c++) {
            const pNodes = cellNodes[c].querySelectorAll(':scope > paragraph');
            for (let p = 0; p < pNodes.length; p++) {
                const fNodes = pNodes[p].querySelectorAll(':scope > field');
                for (let f = 0; f < fNodes.length; f++) {
                    const fn = fNodes[f].getAttribute('fieldName');
                    if (fn) names.push(fn);
                }
            }
        }
        return names;
    }

    function parseTableNode(tNode, rawContent, dataScope = null, rootData = null, stylesMap = null) {
        const tableName = tNode.getAttribute('tableName') || 'Tablo';
        const columnCount = parseInt(tNode.getAttribute('columnCount') || '1', 10);
        const columnSpans = (tNode.getAttribute('columnSpans') || '').split(',').map(s => parseFloat(s) || 100);
        const border = tNode.getAttribute('border') || 'borderCell';
        const borderColor = argbToHex(tNode.getAttribute('borderColor')) || '';
        const borderSpec = tNode.getAttribute('borderSpec') || '';
        const borderStyle = tNode.getAttribute('borderStyle') || '';
        const borderWidth = parseFloat(tNode.getAttribute('borderWidth') || '0') || 0;
        const rowSpans = (tNode.getAttribute('rowSpans') || '').split(',').map(s => parseFloat(s)).filter(n => isFinite(n) && n > 0);

        const rows = [];
        const rowNodes = tNode.querySelectorAll(':scope > row');

        for (let r = 0; r < rowNodes.length; r++) {
            const rNode = rowNodes[r];
            const rowType = rNode.getAttribute('rowType') || '';
            const rowHeight = parseFloat(rNode.getAttribute('height') || '0') || 0;
            const rowBorder = rNode.getAttribute('border') || '';
            const rowBorderWidth = parseFloat(rNode.getAttribute('borderWidth') || '0') || 0;
            const rowColumnSpans = (rNode.getAttribute('columnSpans') || '').split(',').map(s => parseFloat(s)).filter(n => isFinite(n) && n > 0);
            let rowScopes = [dataScope];
            if (dataScope && rootData && rootData.hasAnyData && rowType === 'dataRow') {
                const matched = findMatchingDataContainer(dataScope, collectDirectRowFields(rNode));
                if (matched && matched.rows.length > 0) rowScopes = matched.rows;
            }
            const cellNodes = rNode.querySelectorAll(':scope > cell');

            for (const rowScope of rowScopes) {
                const cells = [];
                for (let c = 0; c < cellNodes.length; c++) {
                    const cellNode = cellNodes[c];
                    const blocks = [];
                    const paragraphs = [];
                    for (let k = 0; k < cellNode.children.length; k++) {
                        const child = cellNode.children[k];
                        const tag = child.tagName.toLowerCase();
                        if (tag === 'paragraph') {
                            const p = parseParagraphNode(child, rawContent, rowScope, rootData, stylesMap);
                            if (p._expandedTables && p._expandedTables.length > 0) {
                                p._expandedTables.forEach(t => blocks.push(t));
                            } else if (!p._hiddenByData) {
                                blocks.push(p);
                                paragraphs.push(p);
                            }
                        } else if (tag === 'table') {
                            blocks.push(parseTableNode(child, rawContent, rowScope, rootData, stylesMap));
                        }
                    }

                    const colSpan = Math.max(1, parseInt(cellNode.getAttribute('colSpan') || '1', 10) || 1);
                    const rowSpan = Math.max(1, parseInt(cellNode.getAttribute('rowSpan') || '1', 10) || 1);
                    cells.push({
                        type: 'cell',
                        colSpan,
                        rowSpan,
                        border: cellNode.getAttribute('border') || '',
                        borderWidth: parseFloat(cellNode.getAttribute('borderWidth') || '0') || 0,
                        borderColor: argbToHex(cellNode.getAttribute('borderColor')) || '',
                        borderStyle: cellNode.getAttribute('borderStyle') || '',
                        borderSpec: cellNode.getAttribute('borderSpec') || '',
                        paragraphs,
                        blocks
                    });
                }

                rows.push({
                    type: 'row',
                    rowType,
                    height: rowHeight,
                    border: rowBorder,
                    borderWidth: rowBorderWidth,
                    columnSpans: rowColumnSpans,
                    cells
                });
            }
        }

        return {
            type: 'table',
            tableName,
            columnCount,
            columnSpans,
            rowSpans,
            border,
            borderColor,
            borderSpec,
            borderStyle,
            borderWidth,
            rows
        };
    }

    function parseHeaderFooterNode(node, rawContent, type, stylesMap = null) {
        const startPage = parseInt(node.getAttribute('startPage') || '1', 10);
        const rawStopPage = node.getAttribute('stopPage');
        const stopPage = rawStopPage ? (parseInt(rawStopPage, 10) || 0) : 0;
        const paragraphs = [];
        const pNodes = node.querySelectorAll(':scope > paragraph');
        for (let p = 0; p < pNodes.length; p++) {
            paragraphs.push(parseParagraphNode(pNodes[p], rawContent, null, null, stylesMap));
        }

        const attrs = {};
        if (node.attributes) {
            for (let i = 0; i < node.attributes.length; i++) {
                const a = node.attributes[i];
                attrs[a.name] = a.value;
            }
        }

        return {
            type,
            startPage,
            stopPage,
            hasPageNumber: node.hasAttribute('pageNumber-spec') || node.hasAttribute('pageNumber-seperator') || node.hasAttribute('pageNumber-fontSize') || node.hasAttribute('pageNumber-pageStartNumStr'),
            pageNumberSep: node.hasAttribute('pageNumber-seperator') ? (node.getAttribute('pageNumber-seperator') || '') : '',
            pageNumberForeStr: node.getAttribute('pageNumber-foreStr') || '',
            pageNumberAfterStr: node.getAttribute('pageNumber-afterStr') || '',
            pageNumberStartNum: parseInt(node.getAttribute('pageNumber-pageStartNumStr') || '1', 10),
            pageNumberFontFace: node.getAttribute('pageNumber-fontFace') || 'Arial',
            pageNumberFontSize: parseFloat(node.getAttribute('pageNumber-fontSize') || '11'),
            pageNumberFontBold: node.getAttribute('pageNumber-fontBold') === 'true',
            pageNumberFontItalic: node.getAttribute('pageNumber-fontItalic') === 'true',
            pageNumberFontUnderline: node.getAttribute('pageNumber-fontUnderline') === 'true',
            pageNumberColor: argbToHex(node.getAttribute('pageNumber-color')),
            attrs,
            paragraphs
        };
    }

    function extractHeaderInfo(he) {
        if (!he || !he.paragraphs || !he.paragraphs.length) return null;
        const full = he.paragraphs.map(p => (p.runs || []).map(r => r.text || '').join('')).join(' ').trim();
        let left = full, right = '';
        if (full.indexOf('\t') >= 0) {
            const parts = full.split('\t');
            left = parts[0].trim();
            right = parts.slice(1).join(' ').trim();
        } else if (full.indexOf('Dosya-Karar') >= 0) {
            const i = full.indexOf('Dosya-Karar');
            left = full.substring(0, i).trim();
            right = full.substring(i).trim();
        }
        const p0 = he.paragraphs[0] || {};
        const tabSet = p0.tabSet || '';
        const tabParts = tabSet ? tabSet.split(',')[0].split(':') : [];
        const tabPosPt = tabParts[0] ? parseFloat(tabParts[0]) : (right ? 255 : 0);
        const startPg = (he.startPage !== undefined && he.startPage !== null) ? he.startPage : (he.attrs && he.attrs.startPage ? parseInt(he.attrs.startPage, 10) : 1);
        // Başlık yazı stili: dosyadaki ilk metin parçasından (masaüstü UYAP bunu aynen çizer)
        const firstTextRun = ((he.paragraphs.map(p => (p.runs || []).find(r => r.text && String(r.text).trim())).find(Boolean)) || {});
        const hAttrFg = he.attrs && he.attrs.foreground !== undefined ? argbToHex(he.attrs.foreground) : null;
        const style = {
            size: parseFloat(firstTextRun.size) || 12,
            bold: !!firstTextRun.bold,
            color: firstTextRun.foreground || hAttrFg || '#000000'
        };
        return { left, right, startPage: startPg, tabSet, tabPosPt, attrs: he.attrs || {}, paragraphs: he.paragraphs, style };
    }

    /**
     * Ayrıştırılmış UDF veri modelini DOM/HTML formatına dönüştürür.
     * UYAP'taki E-İmza Mührü, Filigran, Üst Bilgi ve Sayfa 1 düzenini birebir uygular.
     */
    function udfModelToHtml(udfModel) {
        const container = document.createElement('div');
        container.className = 'udf-document-content';

        // 1. E-imza rozeti: yüzen UkiSeal bileşeni gösterir (belge içine gömülmez).

        // 2. Üst bilgi / alt bilgi: sayfalama motoru (UkiPages) her sayfada çizer.

        // 3. Gövde Elemanları
        const listCounters = {};
        udfModel.elements.forEach((elem, idx) => {
            if (elem.type === 'paragraph') {
                container.appendChild(paragraphToDom(elem, idx, listCounters));
            } else if (elem.type === 'table') {
                container.appendChild(tableToDom(elem, listCounters));
            } else if (elem.type === 'page-break') {
                container.appendChild(sayfaKesmesi());
            }
        });

        return container.innerHTML;
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // UYAP Doküman Editörü barkodu Code 39 basar: sağlama karakteri çizgilerde var, yazıda yok (motor çıktısı çözülerek doğrulandı).
    const C39_HARF = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*';
    const C39_KALIP = ('000110100 100100001 001100001 101100000 000110001 100110000 001110000 000100101 100100100 001100100 100001001 '
        + '001001001 101001000 000011001 100011000 001011000 000001101 100001100 001001100 000011100 100000011 001000011 101000010 '
        + '000010011 100010010 001010010 000000111 100000110 001000110 000010110 110000001 011000001 111000000 010010001 110010000 '
        + '011010000 010000101 110000100 011000100 010101000 010100010 010001010 000101010 010010100').split(' ');
    function generateBarcodeSvg(data, heightPt = 43) {
        const yazi = String(data || '').trim();
        const kod = Array.from(yazi.toUpperCase()).filter(ch => ch !== '*' && C39_HARF.includes(ch));
        if (!kod.length) return '';
        const saglama = C39_HARF[kod.reduce((t, ch) => t + C39_HARF.indexOf(ch), 0) % 43];
        const modules = ['*', ...kod, saglama, '*'].map(ch => Array.from(C39_KALIP[C39_HARF.indexOf(ch)])
            .map((w, i) => (i % 2 ? '0' : '1').repeat(w === '1' ? 2 : 1)).join('')).join('0');
        const modW = 0.7;
        const totalW = +(modules.length * modW).toFixed(1);
        const barH = heightPt - 13;
        let rects = '';
        let runStart = -1;
        for (let i = 0; i < modules.length; i++) {
            if (modules[i] === '1') {
                if (runStart < 0) runStart = i;
            } else {
                if (runStart >= 0) {
                    const w = (i - runStart) * modW;
                    rects += `<rect x="${(runStart * modW).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${barH}" fill="#000" />`;
                    runStart = -1;
                }
            }
        }
        if (runStart >= 0) {
            const w = (modules.length - runStart) * modW;
            rects += `<rect x="${(runStart * modW).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${barH}" fill="#000" />`;
        }
        return `<svg class="udf-barcode-svg" width="${totalW}pt" height="${heightPt}pt" viewBox="0 0 ${totalW} ${heightPt}" xmlns="http://www.w3.org/2000/svg" style="display:block;">` +
            rects +
            `<text x="${(totalW / 2).toFixed(1)}" y="${heightPt - 2}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9pt" textLength="${Math.round(totalW * 0.5)}" lengthAdjust="spacingAndGlyphs" fill="#000">${escAttr(data)}</text>` +
            `</svg>`;
    }

    /**
     * Paragrafı DOM öğesine çevirir (genel amaçlı, belgeye özel hile içermez).
     * UYAP paragraf özellikleri: Alignment, LeftIndent, RightIndent, FirstLineIndent, Hanging,
     * SpaceAbove/SpaceBelow, LineSpacing ve TabSet (pozisyon:hizalama:dolgu) birebir uygulanır.
     * Sekme (tab) genişlikleri layoutTabs() ile gerçek yazı genişliğine göre hesaplanır.
     */
    function paragraphToDom(p, pIndex = 0, listCounters = {}) {
        const pEl = document.createElement('p');
        const runs = p.runs || [];
        const fullText = runs.map(r => r.text || '').join('');

        // Paragraf niteliklerini kayıpsız okuma ve kaydetme için data-* alanlarına yaz
        pEl.setAttribute('data-fli', p.rawFirstLineIndent !== null && p.rawFirstLineIndent !== undefined ? p.rawFirstLineIndent : String(p.firstLineIndent || 0));
        pEl.setAttribute('data-li', p.rawLeftIndent !== null && p.rawLeftIndent !== undefined ? p.rawLeftIndent : String(p.leftIndent || 0));
        pEl.setAttribute('data-ri', p.rawRightIndent !== null && p.rawRightIndent !== undefined ? p.rawRightIndent : String(p.rightIndent || 0));
        pEl.setAttribute('data-hanging', p.rawHanging !== null && p.rawHanging !== undefined ? p.rawHanging : String(p.hanging || 0));
        pEl.setAttribute('data-spaceabove', p.rawSpaceAbove !== null && p.rawSpaceAbove !== undefined ? p.rawSpaceAbove : String(p.spaceAbove !== undefined ? p.spaceAbove : 1.0));
        pEl.setAttribute('data-spacebelow', p.rawSpaceBelow !== null && p.rawSpaceBelow !== undefined ? p.rawSpaceBelow : String(p.spaceBelow !== undefined ? p.spaceBelow : 1.0));
        pEl.setAttribute('data-linespacing', p.rawLineSpacing !== null && p.rawLineSpacing !== undefined ? p.rawLineSpacing : String(p.lineSpacing || 0.0));
        if (p.hasTabSet || p.tabSet) pEl.setAttribute('data-tabset', p.tabSet || '');
        if (p.repeatingLabel) pEl.setAttribute('data-repeatinglabel', p.repeatingLabel);
        if (p.groupName) pEl.setAttribute('data-groupname', p.groupName);
        if (p.bulleted) {
            pEl.setAttribute('data-bulleted', 'true');
            if (p.bulletType) pEl.setAttribute('data-bullettype', p.bulletType);
        }
        if (p.numbered) {
            pEl.setAttribute('data-numbered', 'true');
            if (p.numberType) pEl.setAttribute('data-numbertype', p.numberType);
        }
        if (p.listId) pEl.setAttribute('data-listid', p.listId);
        if (p.listLevel) pEl.setAttribute('data-listlevel', String(p.listLevel));
        if (p.listColor) pEl.setAttribute('data-listcolor', p.listColor);

        const firstSize = (runs.find(r => r.size) || {}).size || 12;
        const effFirstSize = +Number(firstSize).toFixed(2);
        const hasUnderline = runs.some(r => r.underline);
        if (hasUnderline) pEl.setAttribute('data-underline', 'true');

        const effFli = +(p.firstLineIndent || 0).toFixed(2);
        const effLi = +(p.leftIndent || 0).toFixed(2);
        const effRi = +(p.rightIndent || 0).toFixed(2);

        pEl.style.textAlign = p.alignment || 'left';
        // UYAP girinti ve paragraf boşluklarını tam puntoya indirir (ölçüldü: 2.83 → 2, 35.4 → 35).
        const tam = v => Math.trunc(Number(v) || 0);
        pEl.style.margin = `0 ${tam(effRi)}pt 0 ${tam(effLi)}pt`;
        pEl.style.padding = `${tam(p.spaceAbove !== undefined ? p.spaceAbove : 1)}pt 0 ${tam(p.spaceBelow !== undefined ? p.spaceBelow : 1)}pt 0`;
        pEl.style.fontSize = `${effFirstSize}pt`;

        const hanging = p.hanging || 0;
        if (hanging > 0) {
            // Devam satırları belgede yazılı asılı girintiyi izler.
            pEl.style.paddingLeft = tam(hanging) + 'pt';
            pEl.style.textIndent = (-tam(hanging) + tam(effFli)) + 'pt';
        } else if (p.firstLineIndent) {
            pEl.style.textIndent = tam(effFli) + 'pt';
        }

        // Masaüstü UYAP: madde işareti/numara, ilk metin parçasının kalınlığını taşır (düz metinde normal)
        const markerBold = !!((runs.find(r => r.text && String(r.text).trim()) || {}).bold);
        // Madde işareti veya numaralandırma ön eki (editor.jar gerçek BULLET_TYPE_* / NUMBER_TYPE_* + SecListTypeLevel1..6)
        // UYAP imi metnin 12,5 punto soluna ortalar; im 12 puntodur, satır yüksekliğini ve metnin yerini değiştirmez (motorda ölçüldü).
        let imMetni = '';
        if (p.bulleted) {
            imMetni = formatBulletGlyph(p.bulletType);
        } else if (p.numbered) {
            const lId = p.listId || ('lvl_' + (p.listLevel || 1));
            const count = (listCounters[lId] = (listCounters[lId] || 0) + 1);
            imMetni = formatNumberMarker(p.numberType, count);
        }
        if (imMetni) {
            const marker = document.createElement('span');
            marker.className = 'udf-list-marker';
            marker.setAttribute('contenteditable', 'false');
            marker.style.cssText = 'user-select:none;display:inline-block;width:25pt;margin-left:-25pt;text-indent:0;text-align:center;white-space:nowrap;'
                + 'font-size:12pt;line-height:0;font-weight:' + (markerBold ? 'bold' : 'normal') + ';' + (p.listColor ? 'color:' + p.listColor + ';' : '');
            marker.textContent = imMetni;
            pEl.appendChild(marker);
        }

        if (fullText.replace(/[\r\n]+/g, '') === '' && !runs.some(r => r.imageData || r.barcodeData || r.type === 'barcode')) {
            const bgRun = runs.find(r => r.background);
            if (bgRun && bgRun.background) pEl.setAttribute('data-bg', bgRun.background);
            const fgRun = runs.find(r => r.foreground);
            if (fgRun && fgRun.foreground) {
                pEl.setAttribute('data-fg', fgRun.foreground);
            }
            if (hasUnderline && p.alignment === 'center') {
                // UYAP Java Swing / BasicTextUI: Ortalanmış boş paragraf altı çizili ise (P#10, P#13),
                // sayfa ortasında (x=296.28pt) yuvarlak uçlu alt çizgi noktası (seqno 21 & seqno 98) çizer.
                pEl.appendChild(document.createRange().createContextualFragment(
                    '<span class="udf-underline-dot" data-udf-dot="true" style="display:inline-block;cursor:text;user-select:text;">.</span>'
                ));
            } else {
                const specialRun = runs.find(r => (r.strikethrough && r.foreground) || (r.underline && r.foreground) || r.superscript);
                if (specialRun && specialRun.foreground) {
                    const mark = document.createElement('span');
                    mark.className = 'udf-empty-mark';
                    mark.style.cssText = `display:inline-block;width:4pt;height:12pt;border-left:2px solid ${specialRun.foreground};vertical-align:${specialRun.superscript ? 'super' : 'baseline'};`;
                    pEl.appendChild(mark);
                } else if (!p.bulleted && !p.numbered) {
                    pEl.innerHTML = '<br>';
                }
            }
            // Masaüstü UYAP boş satır sonunun arka planını tüm satıra değil, satır boyunca ince dikey bir çizgi olarak çizer;
            // ardışık boş paragraflarda çizgiler birleşip aşağı doğru uzar
            if (bgRun && bgRun.background) {
                const bgMark = document.createElement('span');
                bgMark.className = 'udf-empty-mark';
                bgMark.setAttribute('contenteditable', 'false');
                bgMark.style.cssText = 'display:inline-block;width:2px;height:1.15em;vertical-align:top;background-color:' + bgRun.background + ';';
                pEl.insertBefore(bgMark, pEl.firstChild);
            }
            pEl.style.fontSize = effFirstSize + 'pt';
            const bosAile = sanitizeFontFamily((runs.find(r => r.family) || {}).family || '');
            if (bosAile) pEl.style.fontFamily = `"${bosAile}", Times New Roman, serif`;
            pEl.style.lineHeight = rowHeightPt(bosAile, effFirstSize, p.lineSpacing) + 'pt';
            return pEl;
        }

        const lastRunIdx = runs.length - 1;
        runs.forEach((run, rIdx) => {
            if (run.type === 'barcode' || run.barcodeData) {
                const bcodeSpan = document.createElement('span');
                bcodeSpan.className = 'udf-barcode';
                bcodeSpan.setAttribute('data-barcode', run.barcodeData);
                bcodeSpan.setAttribute('contenteditable', 'false');
                // Satırda yalnız çizgiler yer tutar; altındaki yazı UYAP'taki gibi sonraki satıra taşar.
                bcodeSpan.style.cssText = 'display:inline-block;height:30pt;line-height:1;vertical-align:bottom;user-select:none;';
                bcodeSpan.innerHTML = generateBarcodeSvg(run.barcodeData);
                pEl.appendChild(bcodeSpan);
                return;
            }
            if (run.imageData) {
                const img = document.createElement('img');
                img.className = 'udf-img';
                img.src = run.imageData.startsWith('data:') ? run.imageData : ('data:image/png;base64,' + run.imageData);
                img.alt = 'Resim';
                img.setAttribute('contenteditable', 'false');
                img.style.maxWidth = '100%';
                img.style.maxHeight = '750px';
                img.style.objectFit = 'contain';
                // UDF'deki boyut pt'dir: ekranda px = pt * 4/3
                let wPx = run.imgWidth ? Math.round(parseFloat(run.imgWidth) * 4 / 3) : 0;
                let hPx = run.imgHeight ? Math.round(parseFloat(run.imgHeight) * 4 / 3) : 0;
                if (wPx > 700) { if (hPx) hPx = Math.round(hPx * 700 / wPx); wPx = 700; }
                if (hPx > 1000) { if (wPx) wPx = Math.round(wPx * 1000 / hPx); hPx = 1000; }
                if (wPx > 0) {
                    img.style.width = wPx + 'px';
                    img.setAttribute('width', String(wPx));
                }
                if (hPx > 0) {
                    img.style.height = hPx + 'px';
                    img.setAttribute('height', String(hPx));
                }
                // Boyutsuz resimde masaüstü UYAP 1 resim pikselini ~1pt (0.98pt) çizer: 16px simge 15.7pt = ~20.9 CSS px
                if (!(wPx > 0) && !(hPx > 0)) {
                    const applyNaturalSize = () => {
                        if (!img.naturalWidth || img.hasAttribute('width') || img.style.width) return;
                        const k = 96 / 72;
                        img.style.width = Math.round(img.naturalWidth * k * 100) / 100 + 'px';
                        img.style.height = Math.round(img.naturalHeight * k * 100) / 100 + 'px';
                    };
                    img.addEventListener('load', applyNaturalSize);
                    if (img.complete) applyNaturalSize();
                }
                pEl.appendChild(img);
                return;
            }
            let txt = run.text || '';
            // UYAP/Java Swing ParagraphView'da her satır ayrı <paragraph> öğesidir;
            // paragraf içi veya sonu gömülü \r/\n karakterleri görsel boş satır oluşturmaz.
            txt = txt.replace(/[\r\n]+/g, '');
            if (txt === '' && run.type !== 'tab') return;
            const parts = txt.split('\t');
            parts.forEach((part, i) => {
                if (i > 0) {
                    pEl.appendChild(createTabSpan(run));
                }
                if (part !== '') pEl.appendChild(createRunSpan(Object.assign({}, run, { text: part })));
            });
        });
        pEl.style.lineHeight = rowHeightPt('', effFirstSize, p.lineSpacing) + 'pt';
        return pEl;
    }

    // Yazı tipinin yükseklik katsayısı (hhea: çıkış + iniş + satır payı); UYAP satırı bununla kurar.
    const FONT_HEIGHTS = {
        'times new roman': 1.1499, 'arial': 1.1499, 'calibri': 1.2207, 'courier new': 1.1328, 'tahoma': 1.207,
        'verdana': 1.2153, 'cambria': 1.1724, 'georgia': 1.1362, 'trebuchet ms': 1.1611, 'comic sans ms': 1.3936,
        'segoe ui': 1.3301, 'consolas': 1.1709, 'palatino linotype': 1.3491, 'lucida console': 1, 'impact': 1.2197,
        'microsoft sans serif': 1.1318, 'arial narrow': 1.1475, 'book antiqua': 1.2056, 'bookman old style': 1.1738,
        'century': 1.2021, 'century gothic': 1.2261, 'garamond': 1.125, 'candara': 1.2207, 'corbel': 1.2075,
        'constantia': 1.2207, 'sylfaen': 1.3169
    };

    /**
     * UYAP Doküman Editörü'nün satır yüksekliği (pt). Kurulu 5.4.x motorunun PDF çıktısında altı yazı tipi,
     * on bir boy ve dokuz satır aralığıyla ölçüldü: yükseklik yukarı yuvarlanır, aralık payı iki yana eşit ve tam eklenir.
     */
    function rowHeightPt(family, size, lineSpacing) {
        const h = Math.ceil((FONT_HEIGHTS[String(family || '').toLowerCase()] || 1.1499) * (Number(size) || 12) - 0.001);
        return h + 2 * Math.floor(h * Math.max(0, Number(lineSpacing) || 0) / 2 + 1e-6);
    }

    /** Paragrafların satır yüksekliğini yazı tipi, boy ve satır aralığına göre kurar; düzenleme sonrası da çağrılır. */
    function layoutLines(root) {
        if (!root) return;
        const olcu = (el, ls) => {
            const cs = getComputedStyle(el);
            return rowHeightPt(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), Math.round(parseFloat(cs.fontSize) * 75) / 100, ls);
        };
        const isler = [];
        root.querySelectorAll('p').forEach(p => {
            const ls = p.getAttribute('data-linespacing');
            // UDF dışından gelen ve kendi oranını taşıyan paragrafa dokunma.
            if (ls === null && p.style.lineHeight && !/pt$/.test(p.style.lineHeight)) return;
            const spans = Array.from(p.querySelectorAll('span')).filter(s => !s.closest('.udf-barcode') && !s.classList.contains('pb-spacer') && !s.classList.contains('udf-list-marker'));
            const boylar = spans.map(s => [s, olcu(s, ls)]);
            // Satırı içindeki en büyük parça belirler; paragrafın kendi payı en küçük parçayı aşmamalı.
            const dolu = boylar.filter(([s]) => (s.textContent || '').trim()).map(x => x[1]);
            const cipla = Array.from(p.childNodes).some(n => n.nodeType === 3 && n.nodeValue.trim());
            isler.push([p, dolu.length && !cipla ? Math.min(...dolu) : olcu(p, ls)], ...boylar);
        });
        isler.forEach(([el, h]) => { const v = h + 'pt'; if (el.style.lineHeight !== v) el.style.lineHeight = v; });
    }

    function createTabSpan(run) {
        const t = document.createElement('span');
        t.className = 'udf-tab';
        t.setAttribute('data-tab', '1');
        t.setAttribute('contenteditable', 'false');
        t.style.display = 'inline-block';
        if (run && run.size) {
            t.setAttribute('data-size', String(run.size));
            const effPt = +Number(run.size).toFixed(2);
            t.style.fontSize = effPt + 'pt';
        }
        if (run && run.bold) t.style.fontWeight = 'bold';
        return t;
    }

    function parseTabStops(tabSet) {
        const stops = [];
        (tabSet || '').split(',').forEach(part => {
            const f = part.split(':');
            const rawPos = parseFloat(f[0]);
            if (!isNaN(rawPos) && rawPos > 0) {
                stops.push({ pos: +rawPos.toFixed(2), rawPos, align: parseInt(f[1], 10) || 0 });
            }
        });
        stops.sort((a, b) => a.pos - b.pos);
        return stops;
    }

    /**
     * Kök altındaki tüm sekme (tab) boşluklarını, paragrafın TabSet değerine ve yazı genişliğine
     * göre hesaplar. Hizalama: 0=sol, 1=sağ, 2=ortalı (Swing TabStop sabitleri).
     */
    function layoutTabs(root) {
        if (!root) return;
        const PX = 96 / 72;
        const allTabs = root.querySelectorAll('.udf-tab');
        if (!allTabs.length) return;

        // Sekme içeren tüm blokları tespit et (p, td, th, div.udf-p)
        const paras = new Set();
        allTabs.forEach(t => {
            const p = t.closest('p, td, th, div.udf-p') || t.parentElement;
            if (p) paras.add(p);
        });

        paras.forEach(p => {
            const tabs = Array.from(p.querySelectorAll('.udf-tab'));
            if (!tabs.length) return;
            const hasTabSetAttr = p.hasAttribute && p.hasAttribute('data-tabset');
            const stops = parseTabStops(p.getAttribute('data-tabset'));
            const rootRect = p.getBoundingClientRect();
            const scale = p.offsetWidth ? rootRect.width / p.offsetWidth : 1;
            const li = parseFloat(p.getAttribute('data-li') || '0') * PX;
            const base = rootRect.left - li * scale; // sol kenar boşluğu (sayfa metin alanı sol)

            // Önce sekme genişliklerini sıfırlayıp inline-block hazırla.
            // Ortalı veya sağa yaslı paragraflarda sekme konumları sol kenardan ölçülmelidir;
            // aksi halde her sekme genişletildikçe hizalama kayar ve sonraki duraklar bozulur.
            const prevInlineAlign = p.style.textAlign;
            const computedAlign = (window.getComputedStyle && window.getComputedStyle(p).textAlign) || prevInlineAlign;
            const needsLeftMeasure = computedAlign === 'center' || computedAlign === 'right';
            if (needsLeftMeasure) p.style.textAlign = 'left';

            tabs.forEach(t => {
                t.style.display = 'inline-block';
                t.style.width = '0px';
                t.style.minWidth = '0px';
                t.style.paddingLeft = '0px';
            });

            tabs.forEach((t, idx) => {
                const tRect = t.getBoundingClientRect();
                const x = (tRect.left - base) / (scale || 1) / PX; // pt
                let stop = stops.find(s => s.pos > x + 0.5);
                let width = 0;
                if (!stop) {
                    // Java Swing ParagraphView.nextTabStop paritesi:
                    // TabSet tanımlıysa (boş TabSet="" dahil!) son duraktan sonraki her sekme yalnız +5pt ilerler;
                    // TabSet özniteliği hiç yoksa varsayılan sekme aralığı 72pt (1 inç) olarak kullanılır.
                    const next = (stops.length > 0 || hasTabSetAttr)
                        ? (x + 5.0)
                        : ((Math.floor((x + 0.5) / 72) + 1) * 72);
                    stop = { pos: next, align: 0 };
                }
                let segW = 0;
                const nextNode = t.nextSibling;
                const nextText = nextNode ? (nextNode.textContent || '') : '';
                const isColonHeader = nextText.trim().startsWith(':');
                // UYAP standardı: Sekme durağı iki nokta üst üste işaretinin bittiği dikey ekseni tanımlar.
                // Ancak "Dosya No" -> 51pt gibi dar boşluklarda (< 8pt) iki nokta genişliği düşülürse ':' etikete yapışır.
                const colonWidth = (isColonHeader && ((stop.rawPos || stop.pos) - x) > 8) ? 3.70 : 0;

                if (stop.align !== 0) {
                    if (stop.align === 2 && isColonHeader) {
                        segW = 0;
                    } else {
                        const r = document.createRange();
                        r.setStartAfter(t);
                        const nextTab = tabs[idx + 1];
                        if (nextTab) r.setEndBefore(nextTab); else r.setEndAfter(p.lastChild);
                        segW = r.getBoundingClientRect().width / (scale || 1) / PX;
                    }
                }
                // Masaüstü UYAP (PDF çıktısıyla ölçüldü): iki nokta başlıklı satırlarda durak HAM değerdir (183pt → iki nokta
                // x=247.2pt'de başlar, 250.9pt'de biter); 0.98 yazı ölçeği yalnızca diğer sekmelerde uygulanır.
                const stopPos = (isColonHeader && stop.rawPos) ? stop.rawPos : stop.pos;
                if (stop.align === 2) {
                    width = isColonHeader ? Math.max(0, stopPos - x - colonWidth) : Math.max(0, stop.pos - x - segW / 2);
                } else if (stop.align === 1) {
                    width = Math.max(0, stop.pos - x - segW);
                } else {
                    width = Math.max(0, stopPos - x - colonWidth);
                }
                const wPx = Math.max(0, width * PX);
                t.style.display = 'inline-block';
                t.style.width = wPx + 'px';
                t.style.minWidth = wPx + 'px';
            });
            if (needsLeftMeasure) p.style.textAlign = prevInlineAlign;
        });
    }

    function hexRgbParcala(hex) {
        if (typeof hex !== 'string') return null;
        const temiz = hex.trim().replace(/^#/, '');
        if (/^[0-9a-f]{3}$/i.test(temiz)) {
            return [
                parseInt(temiz[0] + temiz[0], 16),
                parseInt(temiz[1] + temiz[1], 16),
                parseInt(temiz[2] + temiz[2], 16),
            ];
        }
        if (/^[0-9a-f]{6}$/i.test(temiz)) {
            return [
                parseInt(temiz.slice(0, 2), 16),
                parseInt(temiz.slice(2, 4), 16),
                parseInt(temiz.slice(4, 6), 16),
            ];
        }
        return null;
    }

    function isDarkColorHex(hex) {
        const rgb = hexRgbParcala(hex);
        if (!rgb) return false;
        return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 110;
    }

    function isNearWhiteHex(hex) {
        const rgb = hexRgbParcala(hex);
        if (!rgb) return false;
        return rgb[0] > 235 && rgb[1] > 235 && rgb[2] > 235;
    }

    // ------------------------------------------------------------------ açıklamalar
    // UYAP açıklamaları pakette comments.xml içinde tutar: <comment usr time type strtOffs endOffs indx> ve altında
    // açıklama metninin paragrafları. Konumlar gövde metnindeki karakter sırasıdır, bitiş dahil değildir.
    const yorumlar = new Map();
    let yorumSayac = 0;
    function yorumEkle(veri) {
        const id = 'y' + Date.now().toString(36) + (++yorumSayac);
        yorumlar.set(id, veri);
        return id;
    }
    /** Kökte bağlı duran açıklamaların numaraları. */
    function bagliYorumlar(kok) {
        const s = new Set();
        kok.querySelectorAll('[data-yorum]').forEach((e) => e.getAttribute('data-yorum').split(' ').forEach((i) => { if (yorumlar.has(i)) s.add(i); }));
        return [...s];
    }
    async function yorumOku(zip) {
        const oku = async (ad) => { const f = zip.file(ad); if (!f) return null; const d = new DOMParser().parseFromString(await f.async('string'), 'text/xml'); return d.querySelector('parsererror') ? null : d; };
        const sayi = (e, ad) => parseInt(e.getAttribute(ad), 10);
        const y = await oku('comments.xml');
        if (y) {
            const c = y.querySelector('template > content'), ham = c ? c.textContent : '';
            return Array.from(y.querySelectorAll('comment')).map((e) => ({
                bas: sayi(e, 'strtOffs'), son: sayi(e, 'endOffs'), kullanici: e.getAttribute('usr') || '', zaman: Number(e.getAttribute('time')) || 0, tur: e.getAttribute('type') || '1',
                metin: Array.from(e.querySelectorAll('content')).map((x) => ham.substr(sayi(x, 'startOffset') || 0, sayi(x, 'length') || 0)).join('').replace(/\s+$/, '')
            })).filter((v) => v.son > v.bas && v.bas >= 0);
        }
        const a = await oku('annotation.xml'); // eski sürümlerin biçimi
        return a && a.documentElement ? Array.from(a.documentElement.children).map((e) => ({ bas: sayi(e, 'startOffset'), son: sayi(e, 'endOffset'), kullanici: '', zaman: 0, tur: '2', metin: e.getAttribute('body') || '' })).filter((v) => v.son > v.bas && v.bas >= 0) : [];
    }
    /** Açıklamalı aralıkları içerik öğelerine işler; sınırı ortadan geçen öğe ikiye ayrılır. */
    function yorumlariIsle(xmlDoc, liste) {
        const kok = xmlDoc.querySelector('template > elements');
        if (!kok || !liste.length) return;
        const kayit = liste.map((v) => ({ bas: v.bas, son: v.son, id: yorumEkle({ kullanici: v.kullanici, zaman: v.zaman, tur: v.tur, metin: v.metin }) }));
        let yer = 0;
        Array.from(kok.querySelectorAll('content, image, barcode, tab, space, field')).forEach((e) => {
            if (e.closest('header, footer')) return;
            const boy = parseInt(e.getAttribute('length'), 10) || 1, bas = yer; yer += boy;
            const icinde = kayit.filter((k) => k.bas < bas + boy && k.son > bas); if (!icinde.length) return;
            const sinir = [...new Set([0, boy, ...icinde.flatMap((k) => [k.bas - bas, k.son - bas])])].filter((x) => x >= 0 && x <= boy).sort((a, b) => a - b);
            const isaretle = (d, a, b) => { const l = icinde.filter((k) => k.bas - bas < b && k.son - bas > a).map((k) => k.id); if (l.length) d.setAttribute('data-yorum', l.join(' ')); };
            if (sinir.length === 2 || e.tagName !== 'content') { isaretle(e, 0, boy); return; }
            const ilk = parseInt(e.getAttribute('startOffset'), 10) || 0;
            for (let i = 0; i + 1 < sinir.length; i++) {
                const d = e.cloneNode(true); d.setAttribute('startOffset', String(ilk + sinir[i])); d.setAttribute('length', String(sinir[i + 1] - sinir[i]));
                isaretle(d, sinir[i], sinir[i + 1]); e.parentNode.insertBefore(d, e);
            }
            e.remove();
        });
    }
    function yorumXml(araliklar) {
        let metin = '', oge = '', sira = 0;
        [...araliklar].filter(([id, a]) => yorumlar.has(id) && a.son > a.bas).sort((x, y) => x[1].bas - y[1].bas).forEach(([id, a]) => {
            const v = yorumlar.get(id);
            oge += `<comment usr="${escAttr(v.kullanici || '')}" time="${Number(v.zaman) || 0}" type="${escAttr(v.tur || '1')}" strtOffs="${a.bas}" endOffs="${a.son}" indx="${++sira}">`;
            String(v.metin || '').replace(/\r/g, '').split('\n').forEach((s) => { oge += `<paragraph resolver="hvl-default"><content resolver="hvl-default" startOffset="${metin.length}" length="${s.length + 1}" /></paragraph>`; metin += s + '\n'; });
            oge += '</comment>';
        });
        if (!oge) return '';
        return '<?xml version="1.0" encoding="UTF-8" ?> \n<template format_id="1.8" >\n<content><![CDATA[' + metin.replace(/\]\]>/g, ']] ') + ']]></content>'
            + '<properties><pageFormat mediaSizeName="1" leftMargin="42.51968479156494" rightMargin="42.51968479156494" topMargin="42.51968479156494" bottomMargin="42.51968479156494" paperOrientation="1" headerFOffset="20.0" footerFOffset="20.0" /></properties>\n'
            + `<elements resolver="hvl-default" >\n${oge}</elements>\n`
            + '<styles><style name="default" description="Geçerli" family="Dialog" size="12" bold="false" italic="false" foreground="-13421773" FONT_ATTRIBUTE_KEY="javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]" /><style name="hvl-default" family="Times New Roman" size="12" description="Gövde" /></styles>\n</template>';
    }

    function createRunSpan(run, isLast = false) {
        const span = document.createElement('span');
        if (run.yorum) span.setAttribute('data-yorum', run.yorum);
        let txt = run.text || '';
        if (isLast) {
            txt = txt.replace(/[\r\n]+$/, '');
        }
        span.textContent = txt;

        if (run.type && run.type !== 'content') span.setAttribute('data-tag', run.type);
        if (run.fieldName) span.setAttribute('data-field-name', run.fieldName);
        if (run.fieldType) span.setAttribute('data-field-type', run.fieldType);
        if (run.isList) span.setAttribute('data-is-list', run.isList);
        if (run.resolver) span.setAttribute('data-resolver', run.resolver);

        if (run.bold) span.style.fontWeight = 'bold';
        if (run.italic) span.style.fontStyle = 'italic';
        if (run.underline) span.style.textDecoration = 'underline';
        if (run.strikethrough) span.style.textDecoration = (span.style.textDecoration ? span.style.textDecoration + ' ' : '') + 'line-through';
        if (run.size) {
            span.setAttribute('data-size', String(run.size));
            const effPt = +Number(run.size).toFixed(2);
            span.style.fontSize = `${effPt}pt`;
        }
        if (run.subscript || run.superscript) {
            // UYAP üst/alt simgeyi iki punto küçük basar; özgün boy kaydederken geri okunur.
            span.style.verticalAlign = run.superscript ? 'super' : 'sub';
            const boy = parseFloat(run.size) || 12;
            span.setAttribute('data-simge-boy', String(boy));
            span.style.fontSize = Math.max(1, boy - 2) + 'pt';
        }
        if (run.family) {
            const safeFamily = sanitizeFontFamily(run.family);
            if (safeFamily) span.style.fontFamily = `"${safeFamily}", Times New Roman, serif`;
        }
        if (run.foreground) {
            span.style.color = run.foreground;
            if (isDarkColorHex(run.foreground)) {
                span.setAttribute('data-udf-dark-text', '1');
            }
        }
        if (run.background) {
            span.style.backgroundColor = run.background;
            if (isNearWhiteHex(run.background)) {
                span.setAttribute('data-udf-light-bg', '1');
            }
        }

        return span;
    }

    /** Elle konan sayfa kesmesi; UDF'de <page-break> öğesidir. */
    function sayfaKesmesi() {
        const pb = document.createElement('div');
        pb.className = 'udf-page-break';
        pb.setAttribute('data-page-break', '1');
        pb.setAttribute('contenteditable', 'false');
        pb.innerHTML = '<span class="page-break-badge">─── Sayfa Kesmesi (Ctrl+Enter) ───</span>';
        return pb;
    }

    /** Kenarlık nitelikleri ekranda görünmeseler de kaydederken kaybolmasın diye öğede saklanır. */
    const KENAR = [['borderColor', 'data-border-color'], ['borderStyle', 'data-border-line'], ['borderSpec', 'data-border-spec'], ['borderWidth', 'data-border-width']];
    function kenarNitelikleri(el, o, kendisi) {
        if (kendisi && o.border) el.setAttribute('data-border', o.border);
        for (const [ad, veri] of KENAR) if (o[ad]) el.setAttribute(veri, String(o[ad]));
    }
    function kenarXml(el, kendisi) {
        let x = kendisi && el.getAttribute('data-border') ? ` border="${escAttr(el.getAttribute('data-border'))}"` : '';
        for (const [ad, veri] of KENAR) {
            const v = el.getAttribute(veri);
            if (v) x += ` ${ad}="${escAttr(ad === 'borderColor' ? hexToArgb(v) : v)}"`;
        }
        return x;
    }

    function tableToDom(tbl, listCounters = {}) {
        const tableEl = document.createElement('table');
        tableEl.className = 'udf-table';
        if (tbl.tableName) tableEl.setAttribute('data-table-name', tbl.tableName);
        tableEl.style.width = '100%';
        tableEl.style.borderCollapse = 'collapse';
        tableEl.style.margin = '0';

        const isBorderNone = tbl.border === 'borderNone';
        tableEl.setAttribute('data-border', tbl.border || 'borderCell');
        kenarNitelikleri(tableEl, tbl, false);
        if (tbl.rowSpans && tbl.rowSpans.length) tableEl.setAttribute('data-row-spans', tbl.rowSpans.join(','));

        // Sütun genişlikleri: columnSpans oransal ağırlıktır; yoksa eşit bölünür (sabit yerleşim)
        const nCols = Math.max(1, tbl.columnCount || 0, ...tbl.rows.map(r => r.cells.reduce((acc, c) => acc + (c.colSpan || 1), 0)));
        let spans = (tbl.columnSpans || []).slice(0, nCols);
        if (spans.length !== nCols || spans.some(v => !(v > 0))) spans = new Array(nCols).fill(100);
        tableEl.setAttribute('data-col-spans', spans.join(','));
        tableEl.setAttribute('data-col-count', String(nCols));
        const spanSum = spans.reduce((a, b) => a + b, 0);
        tableEl.style.tableLayout = 'fixed';
        // Sabit yerleşimde genişliği ilk satır belirler; ilk satır birleşik hücreyse sütunlar eşit bölünmesin.
        const colgroup = document.createElement('colgroup');
        spans.forEach(v => { const col = document.createElement('col'); col.style.width = (v / spanSum * 100) + '%'; colgroup.appendChild(col); });
        tableEl.appendChild(colgroup);
        const tableHasNested = tbl.rows.some(r => r.cells.some(c => {
            const bs = (c.blocks && c.blocks.length > 0) ? c.blocks : (c.paragraphs || []);
            return bs.some(b => b.type === 'table');
        }));
        if (tableHasNested) tableEl.style.height = '1px';

        tbl.rows.forEach((r, rIdx) => {
            const tr = document.createElement('tr');
            if (r.rowType) tr.setAttribute('data-row-type', r.rowType);
            if (r.height > 0) tr.setAttribute('data-height', String(r.height));
            kenarNitelikleri(tr, r, true);
            if (r.columnSpans && r.columnSpans.length) tr.setAttribute('data-col-spans', r.columnSpans.join(','));
            const effRowH = r.height > 0 ? r.height : ((tbl.rowSpans && tbl.rowSpans[rIdx]) || 0);
            if (effRowH > 0) tr.style.height = effRowH + 'pt';
            const rowSpansArr = (r.columnSpans && r.columnSpans.length > 0) ? r.columnSpans : spans;
            const rowSpanSum = rowSpansArr.reduce((a, b) => a + b, 0) || 1;
            const rowHasNested = r.cells.some(c => {
                const bs = (c.blocks && c.blocks.length > 0) ? c.blocks : (c.paragraphs || []);
                return bs.some(b => b.type === 'table');
            });
            if (tableHasNested) tr.style.height = rowHasNested ? '100%' : 'auto';
            let colCursor = 0;
            r.cells.forEach((c) => {
                const td = document.createElement('td');
                const colSpan = c.colSpan || 1;
                const rowSpan = c.rowSpan || 1;
                if (colSpan > 1) td.colSpan = colSpan;
                if (rowSpan > 1) td.rowSpan = rowSpan;
                kenarNitelikleri(td, c, true);

                const blocks = (c.blocks && c.blocks.length > 0) ? c.blocks : (c.paragraphs || []);
                const hasNestedTable = blocks.some(b => b.type === 'table');
                const hasOnlyBorderedNested = hasNestedTable && blocks.every(b => b.type === 'table' && b.border !== 'borderNone');

                const effBorder = c.border || r.border || tbl.border;
                const cellNoBorder = effBorder === 'borderNone';
                const borderCol = c.borderColor || tbl.borderColor || '#000';
                const rawBw = c.borderWidth > 0 ? c.borderWidth : (r.borderWidth > 0 ? r.borderWidth : tbl.borderWidth);
                const borderW = rawBw > 0 ? Math.max(0.5, Math.min(3, rawBw)) + 'pt' : '1px';
                const effStyle = c.borderStyle || tbl.borderStyle;
                const borderSt = effStyle === 'borderStyle-dashed' ? 'dashed'
                    : effStyle === 'borderStyle-dotted' ? 'dotted'
                    : effStyle === 'borderStyle-dottedDashed' ? 'dashed'
                    : 'solid';
                if (effStyle === 'borderStyle-dottedDashed') td.setAttribute('data-border-style', 'dottedDashed');
                td.style.border = cellNoBorder ? 'none' : `${borderW} ${borderSt} ${borderCol}`;
                if (effBorder === 'borderTable' || effBorder === 'borderOuter' || effBorder === 'borderRow') {
                    // borderTable yalnız dış çerçeveyi, borderRow ayrıca satır çizgilerini çizer
                    if (effBorder !== 'borderRow') {
                        if (rIdx > 0) td.style.borderTop = 'none';
                        if (rIdx + rowSpan < tbl.rows.length) td.style.borderBottom = 'none';
                    }
                    if (colCursor > 0) td.style.borderLeft = 'none';
                    if (colCursor + colSpan < nCols) td.style.borderRight = 'none';
                }
                // UYAP'ta hücre iç boşluğu yoktur ve kenarlık çizgisi satırı yükseltmez.
                td.style.padding = '0';
                if (!cellNoBorder && !hasNestedTable) td.classList.add('udf-cerceve');
                td.style.verticalAlign = 'top';
                td.style.boxSizing = 'border-box';
                td.style.overflowWrap = 'break-word';
                td.style.wordBreak = 'normal';
                if (hasNestedTable) td.style.height = '100%';

                let cellSpan = 0;
                for (let s = 0; s < colSpan && colCursor + s < rowSpansArr.length; s++) cellSpan += rowSpansArr[colCursor + s];
                td.style.width = ((cellSpan || rowSpansArr[colCursor] || 100) / rowSpanSum * 100) + '%';
                colCursor += colSpan;

                if (blocks.length > 0) {
                    const host = hasOnlyBorderedNested ? document.createElement('div') : td;
                    if (hasOnlyBorderedNested) {
                        host.className = 'udf-nested-wrap';
                        host.style.cssText = 'display:flex;flex-direction:column;height:100%;width:100%;';
                        td.appendChild(host);
                    }
                    blocks.forEach(b => {
                        if (b.type === 'table') {
                            const nestedEl = tableToDom(b, listCounters);
                            nestedEl.style.height = '100%';
                            nestedEl.style.width = '100%';
                            nestedEl.style.flex = '1 1 auto';
                            nestedEl.setAttribute('data-nested-table', '1');
                            if (hasOnlyBorderedNested) nestedEl.style.borderStyle = 'hidden';
                            host.appendChild(nestedEl);
                        } else {
                            host.appendChild(paragraphToDom(b, 0, listCounters));
                        }
                    });
                } else {
                    td.innerHTML = '<p><br></p>';
                }
                tr.appendChild(td);
            });
            tableEl.appendChild(tr);
        });

        return tableEl;
    }

    /**
     * Web editöründeki içeriği tekrar UDF paketine dönüştürür.
     */
    /**
     * Belge metnini XML'e güvenle koyar. Okunan uzunluk değişmez: öğe konumları (startOffset) buna göre hesaplanır.
     * "]]>" geçiyorsa CDATA bölünmez, metin kaçışla yazılır: UYAP Doküman Editörü bölünmüş CDATA'yı açamıyor (ölçüldü).
     */
    function icerikXml(metin) {
        const temiz = metin.replace(/[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]/g, ' ');
        if (!temiz.includes(']]>')) return `<![CDATA[${temiz}]]>`;
        return temiz.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    async function exportUdfBlob(editorEl, pageProps = {}, originalZip = null) {
        if (typeof JSZip === 'undefined') {
            throw new Error('JSZip kütüphanesi bulunamadı.');
        }

        const zip = new JSZip();
        let fullText = '';
        let currentOffset = 0;

        const xmlElements = [];
        
        // Eğer editör içinde sayfalar (.udf-page) varsa, blokları sayfaların içinden topla
        const pages = editorEl.querySelectorAll('.udf-page');
        let blocks = [];
        if (pages.length > 0) {
            pages.forEach(pg => {
                blocks.push(...Array.from(pg.children));
            });
        } else {
            blocks = Array.from(editorEl.childNodes);
        }

        // Üst bilgi (metin akışının başında yer alır - UYAP Tam Uyumlu)
        let hi = pageProps.headerInfo;
        const rawHeaderEl = pageProps.headerElement || (hi && hi.paragraphs ? hi : null);
        if (hi === undefined && rawHeaderEl && rawHeaderEl.paragraphs && rawHeaderEl.paragraphs.length > 0) {
            hi = extractHeaderInfo(rawHeaderEl);
        }

        // Üst bilgi ekranda değiştirilmediyse bütün paragrafları ve biçimiyle olduğu gibi yazılır
        const ozgunHi = rawHeaderEl && rawHeaderEl.paragraphs ? extractHeaderInfo(rawHeaderEl) : null;
        // Yalnız resim taşıyan üst bilginin metni zaten boştur; metni olan üst bilgi ekranda yoksa kullanıcı kaldırmıştır, geri yazılmaz.
        const degismedi = ozgunHi && ['left', 'right'].every(k => ((hi && hi[k]) || '').trim() === (ozgunHi[k] || '').trim()) && (!hi || (hi.startPage || 1) === (ozgunHi.startPage || 1));
        if (degismedi && rawHeaderEl.paragraphs.some(p => (p.runs || []).some(r => (r.text || '').trim() || r.imageData || r.barcodeData))) {
            const nit = Object.assign({ foreground: '-8355712', background: '-1' }, rawHeaderEl.attrs);
            if ((rawHeaderEl.startPage || 1) > 1) nit.startPage = String(rawHeaderEl.startPage);
            xmlElements.push(`<header ${Object.keys(nit).map(k => `${k}="${escAttr(nit[k])}"`).join(' ')}>${rawHeaderEl.paragraphs.map(serializeParagraphNodeModel).join('')}</header>`);
        } else if (hi && (hi.left || hi.right)) {
            const leftText = (hi.left || '').trim();
            const rightText = (hi.right || '').trim();
            const startPg = (hi.startPage !== undefined && hi.startPage !== null) ? hi.startPage : (hi.attrs && hi.attrs.startPage ? parseInt(hi.attrs.startPage, 10) : 1);

            const hRunsXml = [];
            let hFullText = '';
            const hs = hi.style || null;
            const hsSize = hs ? Math.round(hs.size) : 10;
            const hsBold = hs ? (hs.bold ? 'true' : 'false') : 'true';
            const hsFg = hs ? hexToArgb(hs.color || '#000000') : '-8355712';

            if (leftText) {
                const lStart = currentOffset + hFullText.length;
                hFullText += leftText;
                hRunsXml.push(`<content resolver="hvl-default" size="${hsSize}" bold="${hsBold}" foreground="${hsFg}" family="Times New Roman" startOffset="${lStart}" length="${leftText.length}" />`);
            }

            if (rightText) {
                const tabStart = currentOffset + hFullText.length;
                hFullText += '\t';
                const labelMatch = rightText.match(/^(Dosya-Karar(?:\s*No)?:\s*)(.*)$/i);
                if (labelMatch) {
                    const label = '\t' + labelMatch[1];
                    const val = labelMatch[2];
                    hRunsXml.push(`<content resolver="hvl-default" size="${hsSize}" bold="${hsBold}" foreground="${hsFg}" family="Times New Roman" startOffset="${tabStart}" length="${label.length}" />`);
                    hFullText += labelMatch[1];
                    if (val) {
                        const valStart = currentOffset + hFullText.length;
                        hFullText += val;
                        hRunsXml.push(`<content resolver="hvl-default" size="${hsSize}" bold="false" foreground="${hsFg}" family="Times New Roman" startOffset="${valStart}" length="${val.length}" />`);
                    }
                } else {
                    const rTextWithTab = '\t' + rightText;
                    hRunsXml.push(`<content resolver="hvl-default" size="${hsSize}" bold="${hsBold}" foreground="${hsFg}" family="Times New Roman" startOffset="${tabStart}" length="${rTextWithTab.length}" />`);
                    hFullText += rightText;
                }
            }

            const nlStart = currentOffset + hFullText.length;
            hFullText += '\n';
            hRunsXml.push(`<content resolver="default" size="12" family="Times New Roman" startOffset="${nlStart}" length="1" />`);

            fullText += hFullText;
            currentOffset += hFullText.length;

            const tabSetAttr = (hi.tabSet !== undefined && hi.tabSet !== null && hi.tabSet !== '') ? hi.tabSet : (rightText ? '255.0:0:0' : '');
            const tabSetXml = tabSetAttr ? ` TabSet="${tabSetAttr}"` : '';
            const headerParaXml = `<paragraph LineSpacing="0.0" LeftIndent="0.0" SpaceAbove="1.0"${tabSetXml} RightIndent="0.0" Alignment="0" resolver="hvl-default" Hanging="0.0" SpaceBelow="1.0">${hRunsXml.join('')}</paragraph>`;
            const startPageAttr = startPg > 1 ? ` startPage="${startPg}"` : (hi.attrs && hi.attrs.startPage ? ` startPage="${hi.attrs.startPage}"` : '');
            xmlElements.push(`<header${startPageAttr} foreground="-8355712" background="-1">${headerParaXml}</header>`);
        }

        const govdeBasi = currentOffset, yorumYeri = new Map(); // açıklama konumu gövdenin başından sayılır
        for (const block of blocks) {
            if (block.nodeType === Node.ELEMENT_NODE) {
                const tag = block.tagName.toLowerCase();

                // E-İmza Mührü, Filigran, Sayfa 1 Alt Çubuğu dışa aktarılırken atlanır
                if (tag === 'img') {
                    const pInfo = serializeParagraph(block);
                    xmlElements.push(pInfo.xml);
                    continue;
                }
                if (block.classList.contains('udf-page-break') || block.getAttribute('data-page-break') === '1') {
                    fullText += '\n';
                    xmlElements.push(`<page-break><paragraph Alignment="0" resolver="hvl-default"><content resolver="hvl-default" startOffset="${currentOffset}" length="1" /></paragraph></page-break>`);
                    currentOffset += 1;
                    continue;
                }
                if (block.getAttribute('contenteditable') === 'false' || block.classList.contains('pb-spacer')) continue;
                if (block.classList && (
                    block.classList.contains('udf-seal-stamp') ||
                    block.classList.contains('ude-page-seal-ribbon') ||
                    block.classList.contains('udf-watermark') ||
                    block.classList.contains('udf-footer-bar') ||
                    block.classList.contains('udf-page1-footer')
                )) {
                    continue;
                }

                if (tag === 'table' || (block.classList && block.classList.contains('udf-table-wrapper'))) {
                    const tableEl = tag === 'table' ? block : block.querySelector('table');
                    if (tableEl) {
                        const tblInfo = serializeTable(tableEl);
                        xmlElements.push(tblInfo.xml);
                    }
                } else if (tag === 'div' && block.classList.contains('udf-header-box')) {
                    const hParas = Array.from(block.querySelectorAll('p')).map(p => serializeParagraph(p).xml);
                    xmlElements.push(`<header startPage="2" foreground="-8355712" background="-1">${hParas.join('')}</header>`);
                } else {
                    const pInfo = serializeParagraph(block);
                    xmlElements.push(pInfo.xml);
                }
            } else if (block.nodeType === Node.TEXT_NODE && block.textContent.trim()) {
                const pInfo = serializeParagraphText(block.textContent);
                xmlElements.push(pInfo.xml);
            }
        }

        /**
         * Satır sonu (Shift+Enter) UDF'de yoktur; UYAP paragraf içindeki satır sonunu göstermez, metni bitiştirir (motorda ölçüldü).
         * Bu yüzden her satır, görünüşü bozmayacak girinti ve boşluklarla ayrı paragraf yazılır.
         */
        function serializeParagraph(pEl) {
            const parcalar = [];
            let kalan = pEl;
            if (pEl.querySelector && pEl.querySelector('br')) {
                kalan = pEl.cloneNode(true);
                const r = document.createRange();
                const doluMu = f => f.textContent.replace(/\u200B/g, '') !== '' || f.querySelector('img,.udf-tab,.udf-barcode,br');
                for (let br; (br = kalan.querySelector('br'));) {
                    r.setStartAfter(br);
                    r.setEnd(kalan, kalan.childNodes.length);
                    if (!doluMu(r.cloneContents())) { br.remove(); if (kalan.querySelector('br')) continue; break; }
                    r.setStart(kalan, 0);
                    r.setEndBefore(br);
                    const ilk = kalan.cloneNode(false);
                    ilk.appendChild(r.extractContents());
                    br.remove();
                    ilk.setAttribute('data-spacebelow', '0.0');
                    parcalar.push(ilk);
                    const say = k => parseFloat(kalan.getAttribute(k)) || 0;
                    kalan.setAttribute('data-li', String((kalan.hasAttribute('data-li') ? say('data-li') : parseFloat(kalan.style.marginLeft) || 0) + say('data-hanging')));
                    kalan.setAttribute('data-fli', '0.0');
                    kalan.setAttribute('data-hanging', '0.0');
                    kalan.setAttribute('data-spaceabove', '0.0');
                    kalan.style.textIndent = '';
                    ['data-bulleted', 'data-numbered'].forEach(k => kalan.removeAttribute(k));
                }
            }
            return { xml: [...parcalar, kalan].map(serializeTekParagraf).join('\n') };
        }

        function serializeTekParagraf(pEl) {
            const align = pEl.style.textAlign || 'left';
            const alignCode = UDF_CONSTANTS.ALIGNMENTS_REV[align] || '0';

            // İlk satır girintisi (FirstLineIndent)
            let fliAttr = '';
            let rawFli = pEl.getAttribute && pEl.getAttribute('data-fli');
            if (rawFli !== null && rawFli !== '' && rawFli !== undefined) {
                const fliVal = parseFloat(rawFli);
                if (!isNaN(fliVal) && fliVal > 0) fliAttr = ` FirstLineIndent="${fliVal}"`;
            } else if (pEl.style.textIndent) {
                const pt = parseFloat(pEl.style.textIndent);
                if (!isNaN(pt) && pt > 0) {
                    fliAttr = ` FirstLineIndent="${pt}"`;
                }
            }

            const hasTabSetAttr = pEl.hasAttribute && pEl.hasAttribute('data-tabset');
            const tabSetAttr = hasTabSetAttr ? (pEl.getAttribute('data-tabset') || '') : '';
            const tabSetXml = hasTabSetAttr ? ` TabSet="${tabSetAttr}"` : '';
            let hangAttr = (pEl.getAttribute && pEl.getAttribute('data-hanging')) || '0.0';
            if (hangAttr === '0.0' && parseFloat(pEl.style.paddingLeft) > 0 && parseFloat(pEl.style.textIndent) < 0) {
                hangAttr = String(parseFloat(pEl.style.paddingLeft));
                const fl = parseFloat(pEl.style.textIndent) + parseFloat(pEl.style.paddingLeft);
                fliAttr = fl > 0 ? ` FirstLineIndent="${fl}"` : '';
            }

            let leftIndentAttr = pEl.getAttribute && pEl.getAttribute('data-li');
            if (leftIndentAttr === null || leftIndentAttr === '' || leftIndentAttr === undefined) {
                leftIndentAttr = parseFloat(pEl.style.marginLeft) > 0 ? String(parseFloat(pEl.style.marginLeft)) : '0.0';
            }

            let rightIndentAttr = pEl.getAttribute && pEl.getAttribute('data-ri');
            if (rightIndentAttr === null || rightIndentAttr === '' || rightIndentAttr === undefined) {
                rightIndentAttr = parseFloat(pEl.style.marginRight) > 0 ? String(parseFloat(pEl.style.marginRight)) : '0.0';
            }

            let spaceAboveAttr = pEl.getAttribute && pEl.getAttribute('data-spaceabove');
            if (spaceAboveAttr === null || spaceAboveAttr === '' || spaceAboveAttr === undefined) {
                const padT = parseFloat(pEl.style.paddingTop);
                spaceAboveAttr = !isNaN(padT) ? String(padT) : '1.0';
            }

            let spaceBelowAttr = pEl.getAttribute && pEl.getAttribute('data-spacebelow');
            if (spaceBelowAttr === null || spaceBelowAttr === '' || spaceBelowAttr === undefined) {
                const padB = parseFloat(pEl.style.paddingBottom);
                spaceBelowAttr = !isNaN(padB) ? String(padB) : '1.0';
            }

            let lineSpacingAttr = pEl.getAttribute && pEl.getAttribute('data-linespacing');
            if (lineSpacingAttr === null || lineSpacingAttr === '' || lineSpacingAttr === undefined) {
                lineSpacingAttr = '0.0';
            }

            let extraParaAttrs = '';
            const rep = pEl.getAttribute && pEl.getAttribute('data-repeatinglabel');
            if (rep) extraParaAttrs += ` RepeatingLabel="${rep}"`;
            const grp = pEl.getAttribute && pEl.getAttribute('data-groupname');
            if (grp) extraParaAttrs += ` GroupName="${grp}"`;

            if (pEl.getAttribute && pEl.getAttribute('data-bulleted') === 'true') {
                extraParaAttrs += ` Bulleted="true"`;
                const bt = pEl.getAttribute('data-bullettype');
                if (bt) extraParaAttrs += ` BulletType="${bt}"`;
                const lid = pEl.getAttribute('data-listid');
                if (lid) extraParaAttrs += ` ListId="${lid}"`;
                const llvl = pEl.getAttribute('data-listlevel');
                if (llvl) extraParaAttrs += ` ListLevel="${llvl}"`;
            } else if (pEl.getAttribute && pEl.getAttribute('data-numbered') === 'true') {
                extraParaAttrs += ` Numbered="true"`;
                const nt = pEl.getAttribute('data-numbertype');
                if (nt) extraParaAttrs += ` NumberType="${nt}"`;
                const lid = pEl.getAttribute('data-listid');
                if (lid) extraParaAttrs += ` ListId="${lid}"`;
                const llvl = pEl.getAttribute('data-listlevel');
                if (llvl) extraParaAttrs += ` ListLevel="${llvl}"`;
            }
            const lcol = pEl.getAttribute && pEl.getAttribute('data-listcolor');
            if (lcol && /Bulleted|Numbered/.test(extraParaAttrs)) extraParaAttrs += ` ListColor="${hexToArgb(lcol)}"`;

            const contentsXml = [];
            let lastTextRunIdx = -1;
            let lastTextRunLen = 0;
            let lastTextRunAttrs = null;
            const textNodes = getTextLeaves(pEl);

            if (textNodes.length === 0) {
                fullText += '\n';
                const hasDot = !!pEl.querySelector('.udf-underline-dot');
                const isCleared = pEl.getAttribute && pEl.getAttribute('data-udf-dot-cleared') === 'true';
                const hasUnderline = (pEl.getAttribute && pEl.getAttribute('data-underline') === 'true') && (hasDot || !isCleared);
                let uAttr = hasUnderline ? ' underline="true" bold="true"' : '';
                const bgVal = pEl.getAttribute && pEl.getAttribute('data-bg');
                if (bgVal) {
                    uAttr += ` background="${hexToArgb(bgVal)}"`;
                }
                const fgVal = pEl.getAttribute && pEl.getAttribute('data-fg');
                if (fgVal) {
                    uAttr += ` foreground="${hexToArgb(fgVal)}"`;
                }
                contentsXml.push(`<content resolver="hvl-default"${uAttr} startOffset="${currentOffset}" length="1" />`);
                currentOffset += 1;
            } else {
                for (const item of textNodes) {
                    const text = item.text;
                    const len = text.length;
                    const start = currentOffset;
                    fullText += text;
                    currentOffset += len;
                    if (item.yorum) item.yorum.split(' ').forEach((id) => {
                        const a = yorumYeri.get(id) || { bas: start - govdeBasi, son: 0 };
                        a.son = Math.max(a.son, start + len - govdeBasi);
                        yorumYeri.set(id, a);
                    });

                    if (item.tag === 'barcode' || item.barcodeData) {
                        contentsXml.push(`<barcode barcodeData="${escAttr(item.barcodeData)}" startOffset="${start}" length="1" />`);
                        continue;
                    }

                    if (item.image) {
                        const imgResolver = item.resolver || 'hvl-default';
                        // UDF resim boyutu pt cinsindendir (UDE 1 birimi 4/3 piksel çizer); editördeki px değerleri pt'ye çevrilir
                        const toPtAttr = (v) => {
                            const str = String(v == null ? '' : v).trim();
                            if (!str || /%\s*$/.test(str)) return '';
                            const n = parseFloat(str);
                            if (!isFinite(n) || n <= 0) return '';
                            return String(Math.max(1, Math.round(/pt\s*$/i.test(str) ? n : n * 0.75)));
                        };
                        const wPt = toPtAttr(item.imgWidth);
                        const hPt = toPtAttr(item.imgHeight);
                        const wAttr = wPt ? ` width="${wPt}"` : '';
                        const hAttr = hPt ? ` height="${hPt}"` : '';
                        contentsXml.push(`<image resolver="${escAttr(imgResolver)}" imageData="${escAttr(item.image)}"${wAttr}${hAttr} startOffset="${start}" length="${len}" />`);
                        continue;
                    }

                    const attrs = [];
                    attrs.push(`startOffset="${start}"`);
                    attrs.push(`length="${len}"`);

                    if (item.bold) attrs.push('bold="true"');
                    if (item.italic) attrs.push('italic="true"');
                    if (item.underline) attrs.push('underline="true"');
                    if (item.strikethrough) attrs.push('strikethrough="true"');
                    if (item.subscript) attrs.push('subscript="true"');
                    if (item.superscript) attrs.push('superscript="true"');
                    attrs.push(`size="${item.size || 12}"`);
                    attrs.push(`family="${escAttr(item.family || 'Times New Roman')}"`);
                    attrs.push(`foreground="${item.foreground || -16777216}"`);
                    if (item.background) attrs.push(`background="${hexToArgb(item.background)}"`);

                    const nodeTag = /^[a-zA-Z]+$/.test(item.tag || '') ? item.tag : 'content';
                    const nodeResolver = item.resolver ? ` resolver="${escAttr(item.resolver)}"` : ' resolver="hvl-default"';
                    let extraFieldAttrs = '';
                    if (item.fieldName) extraFieldAttrs += ` fieldName="${escAttr(item.fieldName)}"`;
                    if (item.fieldType) extraFieldAttrs += ` fieldType="${escAttr(item.fieldType)}"`;
                    if (item.isList) extraFieldAttrs += ` isList="${escAttr(item.isList)}"`;

                    // Eleman birleştirme anında üretilir (paragraf sonu "\n" son metin parçasına eklenebilsin diye)
                    contentsXml.push(() => `<${nodeTag}${nodeResolver}${extraFieldAttrs} ${attrs.join(' ')} />`);
                    lastTextRunIdx = nodeTag === 'content' ? contentsXml.length - 1 : -1;
                    lastTextRunAttrs = nodeTag === 'content' ? attrs : null;
                    lastTextRunLen = len;
                }
                fullText += '\n';
                if (lastTextRunIdx >= 0 && lastTextRunIdx === contentsXml.length - 1 && lastTextRunAttrs) {
                    // son metin parçasının uzunluğunu 1 artır: "\n" aynı biçimi alır (öznitelik dizisi güncellenir, metin yamanmaz)
                    lastTextRunAttrs[1] = `length="${lastTextRunLen + 1}"`;
                } else {
                    contentsXml.push(`<content resolver="hvl-default" startOffset="${currentOffset}" length="1" />`);
                }
                currentOffset += 1;
            }

            return `<paragraph LineSpacing="${lineSpacingAttr}" LeftIndent="${leftIndentAttr}" SpaceAbove="${spaceAboveAttr}"${tabSetXml} RightIndent="${rightIndentAttr}" Alignment="${alignCode}" resolver="hvl-default" Hanging="${hangAttr}" SpaceBelow="${spaceBelowAttr}"${fliAttr}${extraParaAttrs}>${contentsXml.map(e => (typeof e === 'function' ? e() : e)).join('')}</paragraph>`;
        }

        function serializeParagraphText(text) {
            const start = currentOffset;
            fullText += text + '\n';
            const len = text.length;
            currentOffset += len + 1;

            return {
                xml: `<paragraph Alignment="0" resolver="hvl-default"><content resolver="hvl-default" startOffset="${start}" length="${len}" size="12" family="Times New Roman" foreground="-16777216" /><content resolver="hvl-default" startOffset="${start + len}" length="1" /></paragraph>`
            };
        }

        /** Sütun oranı niteliği olmayan (yapıştırılmış, dışarıdan gelmiş) tabloda genişlikler <col>, hücre stili veya ekrandaki ölçüden okunur. */
        function sutunOranlari(tableEl, rows, n) {
            const deger = el => { const v = el.style.width || el.getAttribute('width') || '', s = parseFloat(v); return s > 0 ? { s, y: /%/.test(v) } : null; };
            const tamam = l => l.length === n && l.every(Boolean) && l.every(x => x.y === l[0].y) ? l.map(x => Math.max(1, Math.round(x.s * (x.y ? 10 : 1)))).join(',') : '';
            const sutun = tamam(Array.from(tableEl.querySelectorAll(':scope > colgroup > col, :scope > col')).map(deger));
            if (sutun) return sutun;
            const satir = rows.map(tr => Array.from(tr.children)).find(h => h.length === n);
            if (!satir) return '';
            return tamam(satir.map(deger)) || (satir.every(h => h.offsetWidth > 0) ? satir.map(h => h.offsetWidth).join(',') : '');
        }

        function serializeTable(tableEl) {
            const rows = Array.from(tableEl.querySelectorAll(':scope > tbody > tr, :scope > tr')).filter(tr => !tr.classList.contains('pb-spacer'));
            const rowXmls = [];
            let maxCols = 0;
            const borderAttr = tableEl.getAttribute('data-border') || (tableEl.style.border === 'none' ? 'borderNone' : 'borderCell');
            const tblName = tableEl.getAttribute('data-table-name') || 'Sabit';
            let colSpansAttr = tableEl.getAttribute('data-col-spans');

            for (let rIdx = 0; rIdx < rows.length; rIdx++) {
                const tr = rows[rIdx];
                const cells = tr.querySelectorAll(':scope > td, :scope > th');
                const genis = Array.from(cells).reduce((t, h) => t + (h.colSpan || 1), 0);
                if (genis > maxCols) maxCols = genis;

                const cellXmls = [];
                for (let cIdx = 0; cIdx < cells.length; cIdx++) {
                    const td = cells[cIdx];
                    const blockXmls = [];
                    const collectCellBlocks = (parent) => {
                        // Blokların arasında çıplak duran metin de ayrı paragraf olur
                        const blokMu = n => n.nodeType === 1 && (/^(TABLE|P|DIV)$/.test(n.tagName) || n.classList.contains('udf-nested-wrap'));
                        const cocuklar = Array.from(parent.childNodes);
                        if (!cocuklar.some(blokMu)) return;
                        let cipla = null;
                        const bosalt = () => { if (cipla && (cipla.textContent.trim() || cipla.querySelector('img,svg'))) blockXmls.push(serializeParagraph(cipla).xml); cipla = null; };
                        cocuklar.forEach(child => {
                            if (!blokMu(child)) {
                                if (child.nodeType === 1 || child.nodeType === 3) { if (!cipla) { cipla = document.createElement('p'); cipla.style.cssText = td.style.textAlign ? 'text-align:' + td.style.textAlign : ''; } cipla.appendChild(child.cloneNode(true)); }
                                return;
                            }
                            bosalt();
                            const tag = child.tagName.toLowerCase();
                            if (tag === 'table') blockXmls.push(serializeTable(child).xml);
                            else if (child.classList && child.classList.contains('udf-nested-wrap')) collectCellBlocks(child);
                            else if (tag === 'p' || tag === 'div') blockXmls.push(serializeParagraph(child).xml);
                        });
                        bosalt();
                    };
                    collectCellBlocks(td);
                    if (blockXmls.length === 0) {
                        blockXmls.push(serializeParagraph(td).xml);
                    }

                    const cSpan = td.colSpan > 1 ? ` colSpan="${td.colSpan}"` : '';
                    const rSpan = td.rowSpan > 1 ? ` rowSpan="${td.rowSpan}"` : '';
                    cellXmls.push(`<cell${cSpan}${rSpan}${kenarXml(td, true)}>${blockXmls.join('')}</cell>`);
                }
                const rowType = tr.getAttribute('data-row-type') || 'dataRow';
                const boy = parseFloat(tr.getAttribute('data-height')) > 0 ? ` height="${parseFloat(tr.getAttribute('data-height'))}"` : '';
                const satirSutun = tr.getAttribute('data-col-spans') ? ` columnSpans="${escAttr(tr.getAttribute('data-col-spans'))}"` : '';
                rowXmls.push(`<row rowName="row${rIdx + 1}" rowType="${rowType}"${boy}${satirSutun}${kenarXml(tr, true)}>${cellXmls.join('')}</row>`);
            }

            let tblTag = '';
            const satirBoylari = tableEl.getAttribute('data-row-spans') ? ` rowSpans="${escAttr(tableEl.getAttribute('data-row-spans'))}"` : '';
            if (!colSpansAttr || colSpansAttr.split(',').length !== maxCols) colSpansAttr = sutunOranlari(tableEl, rows, maxCols) || colSpansAttr;
            if (colSpansAttr) {
                tblTag = `<table tableName="${escAttr(tblName)}" columnCount="${maxCols}" columnSpans="${colSpansAttr}"${satirBoylari} border="${borderAttr}"${kenarXml(tableEl)}>${rowXmls.join('')}</table>`;
            } else {
                tblTag = `<table border="${borderAttr}"${kenarXml(tableEl)}>${rowXmls.join('')}</table>`;
            }
            return {
                xml: tblTag
            };
        }

        function getTextLeaves(node, inherited = {}) {
            const leaves = [];
            let style = { ...inherited };

            if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.classList && (node.classList.contains('uki-img-overlay') || node.classList.contains('page-boundaries-layer') || node.classList.contains('uki-img-toolbar'))) {
                    return leaves;
                }
                const tag = node.tagName.toLowerCase();
                if (tag === 'span' && node.classList) {
                    if (node.classList.contains('udf-underline-dot') || node.classList.contains('udf-list-marker') || node.classList.contains('udf-empty-mark')) {
                        return leaves;
                    }
                    if (node.classList.contains('udf-barcode')) {
                        leaves.push({
                            text: String.fromCharCode(184),
                            tag: 'barcode',
                            barcodeData: node.getAttribute('data-barcode') || '',
                            ...style
                        });
                        return leaves;
                    }
                }
                if (node.getAttribute) {
                    if (node.getAttribute('data-yorum')) style.yorum = [...new Set(((style.yorum || '') + ' ' + node.getAttribute('data-yorum')).trim().split(/\s+/))].join(' ');
                    if (node.getAttribute('data-tag')) style.tag = node.getAttribute('data-tag');
                    if (node.getAttribute('data-field-name')) style.fieldName = node.getAttribute('data-field-name');
                    if (node.getAttribute('data-field-type')) style.fieldType = node.getAttribute('data-field-type');
                    if (node.getAttribute('data-is-list')) style.isList = node.getAttribute('data-is-list');
                    if (node.getAttribute('data-resolver')) style.resolver = node.getAttribute('data-resolver');
                }
                if (tag === 'b' || tag === 'strong' || node.style.fontWeight === 'bold' || Number(node.style.fontWeight) >= 600) style.bold = true;
                if (node.style.fontWeight === 'normal' || (node.style.fontWeight && Number(node.style.fontWeight) < 600)) style.bold = false;
                if (tag === 'i' || tag === 'em' || node.style.fontStyle === 'italic') style.italic = true;
                if (tag === 'u' || (node.style.textDecoration && node.style.textDecoration.includes('underline'))) style.underline = true;
                if (tag === 's' || (node.style.textDecoration && node.style.textDecoration.includes('line-through'))) style.strikethrough = true;
                if (node.style.verticalAlign === 'sub') style.subscript = true;
                if (node.style.verticalAlign === 'super') style.superscript = true;
                if (node.style.backgroundColor) {
                    style.background = rgbToHex(node.style.backgroundColor);
                }

                const dataSize = node.getAttribute && node.getAttribute('data-size');
                if (dataSize) {
                    const pt = parseInt(dataSize, 10);
                    if (!isNaN(pt)) style.size = pt;
                } else if (node.style.fontSize) {
                    const pt = parseFloat(node.style.fontSize);
                    const simgeBoy = parseFloat(node.getAttribute('data-simge-boy'));
                    if (simgeBoy && pt === simgeBoy - 2) style.size = Math.round(simgeBoy);
                    else if (!isNaN(pt)) style.size = Math.round(pt);
                }
                if (node.style.fontFamily) {
                    style.family = node.style.fontFamily.replace(/["']/g, '').split(',')[0].trim();
                }
                if (node.style.color) {
                    style.foreground = hexToArgb(rgbToHex(node.style.color));
                }

                if (tag === 'img' && node.src) {
                    let b64 = '';
                    if (node.src.indexOf('base64,') > 0) {
                        b64 = node.src.split('base64,')[1];
                    }
                    const w = node.style.width || node.getAttribute('width') || '';
                    const h = node.style.height || node.getAttribute('height') || '';
                    leaves.push({
                        text: String.fromCharCode(184),
                        image: b64,
                        imgWidth: w,
                        imgHeight: h,
                        ...style
                    });
                    return leaves;
                }
                if (tag === 'br') {
                    if (!node.nextSibling) return leaves; // satır sonundaki yapay <br>
                    leaves.push({ text: '\n', ...style });
                    return leaves;
                }
                if (node.classList && node.classList.contains('udf-tab')) {
                    leaves.push({ text: '\t', ...style });
                    return leaves;
                }
                if (node.classList && node.classList.contains('pb-spacer')) return leaves;

                for (let i = 0; i < node.childNodes.length; i++) {
                    leaves.push(...getTextLeaves(node.childNodes[i], style));
                }
            } else if (node.nodeType === Node.TEXT_NODE) {
                const cleanText = node.textContent.replace(/\u200B/g, '');
                if (cleanText.length > 0) {
                    leaves.push({
                        text: cleanText,
                        ...style
                    });
                }
            }
            return leaves;
        }

        function rgbToHex(rgbStr) {
            if (!rgbStr) return '#000000';
            if (rgbStr.startsWith('#')) return rgbStr;
            const match = rgbStr.match(/\d+/g);
            if (!match || match.length < 3) return '#000000';
            const r = parseInt(match[0], 10);
            const g = parseInt(match[1], 10);
            const b = parseInt(match[2], 10);
            return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
        }

        const leftM = pageProps.rawLeftMargin !== null && pageProps.rawLeftMargin !== undefined ? pageProps.rawLeftMargin : (pageProps.leftMargin !== undefined ? pageProps.leftMargin : 56.69).toFixed(2);
        const rightM = pageProps.rawRightMargin !== null && pageProps.rawRightMargin !== undefined ? pageProps.rawRightMargin : (pageProps.rightMargin !== undefined ? pageProps.rightMargin : 70.86).toFixed(2);
        const topM = pageProps.rawTopMargin !== null && pageProps.rawTopMargin !== undefined ? pageProps.rawTopMargin : (pageProps.topMargin !== undefined ? pageProps.topMargin : 70.86).toFixed(2);
        const bottomM = pageProps.rawBottomMargin !== null && pageProps.rawBottomMargin !== undefined ? pageProps.rawBottomMargin : (pageProps.bottomMargin !== undefined ? pageProps.bottomMargin : 70.86).toFixed(2);
        const orient = pageProps.paperOrientation || 1;
        const headOffset = pageProps.rawHeaderFOffset !== null && pageProps.rawHeaderFOffset !== undefined ? pageProps.rawHeaderFOffset : (pageProps.headerFOffset !== undefined ? pageProps.headerFOffset : 15.0).toFixed(2);
        const footOffset = pageProps.rawFooterFOffset !== null && pageProps.rawFooterFOffset !== undefined ? pageProps.rawFooterFOffset : (pageProps.footerFOffset !== undefined ? pageProps.footerFOffset : 60.0).toFixed(2);
        const media = pageProps.mediaSizeName || '1';

        const footerInfo = pageProps.footerInfo || (window.UkiPages && window.UkiPages.getConfig ? window.UkiPages.getConfig() : {});
        const webIdVal = pageProps.rawWebId || pageProps.webId || (footerInfo && (footerInfo.rawWebId || footerInfo.webId)) || '';
        const hasFooter = footerInfo.showPageNumber !== false && (
            footerInfo.showPageNumber ||
            footerInfo.showFooter ||
            pageProps.footerElement ||
            footerInfo.footerEl ||
            !!webIdVal
        );

        if (hasFooter) {
            const fe = pageProps.footerElement;
            const sep = (fe && fe.pageNumberSep !== undefined) ? fe.pageNumberSep : ((footerInfo.pageNumberFormat === 'dash') ? '-' : (footerInfo.pageNumberFormat === 'single' ? '' : '/'));
            const foreStr = (fe && fe.pageNumberForeStr !== undefined) ? fe.pageNumberForeStr : (footerInfo.pageNumberForeStr || '');
            const startNumStr = (fe && fe.pageNumberStartNum !== undefined) ? fe.pageNumberStartNum : (footerInfo.pageNumberStartNum || '1');
            const footStart = currentOffset;

            let footParasXml = '';
            if (fe && fe.paragraphs && fe.paragraphs.length > 0) {
                fe.paragraphs.forEach(fp => {
                    const fpInfo = serializeParagraphNodeModel(fp);
                    footParasXml += fpInfo;
                });
            } else {
                fullText += '\n';
                currentOffset += 1;
                footParasXml = `<paragraph size="12" LineSpacing="0.0" description="Gövde" LeftIndent="0.0" SpaceAbove="0.0" RightIndent="0.0" Alignment="0" resolver="default" family="Times New Roman" SpaceBelow="0.0"><content resolver="default" size="12" family="Times New Roman" startOffset="${footStart}" length="1" /></paragraph>`;
            }

            const origAttrs = (fe && fe.attrs) ? Object.assign({}, fe.attrs) : {};
            if (origAttrs['pageNumber-seperator'] === undefined) origAttrs['pageNumber-seperator'] = sep;
            if (origAttrs['pageNumber-foreStr'] === undefined) origAttrs['pageNumber-foreStr'] = foreStr;
            if (origAttrs['pageNumber-pageStartNumStr'] === undefined) origAttrs['pageNumber-pageStartNumStr'] = String(startNumStr);
            if (!origAttrs['pageNumber-fontSize']) origAttrs['pageNumber-fontSize'] = '11';
            if (!origAttrs['pageNumber-fontFace']) origAttrs['pageNumber-fontFace'] = 'Arial';
            if (!origAttrs['pageNumber-color']) origAttrs['pageNumber-color'] = '-16777216';
            if (!origAttrs['pageNumber-spec']) origAttrs['pageNumber-spec'] = 'BSP32_2120';
            if (footerInfo.pageNumberEdited) {
                const eski = parseInt(String(origAttrs['pageNumber-spec']).replace(/^BSP32_/, ''), 10) || 2120;
                const yer = { left: 16, center: 32, right: 64 }[footerInfo.pageNumberAlign] || 64;
                const tek = /^(single|dot|dash|bullet|tilde|roman_single)$/.test(footerInfo.pageNumberFormat || '');
                origAttrs['pageNumber-spec'] = 'BSP32_' + ((eski & ~(16 | 32 | 64 | 2048 | 4096)) | yer | (tek ? 0 : 2048) | (footerInfo.showPageNumberOnFirstPage === false ? 4096 : 0));
            }
            if (!origAttrs['foreground']) origAttrs['foreground'] = '-8355712';
            if (!origAttrs['background']) origAttrs['background'] = '-1';

            const footerAttrStr = Object.keys(origAttrs).map(k => `${k}="${escAttr(origAttrs[k])}"`).join(' ');
            xmlElements.push(`<footer ${footerAttrStr}>${footParasXml}</footer>`);
        }

        /** Ekranda düzenlenmeyen üst ve alt bilgi paragrafını bütün biçimiyle geri yazar. */
        function serializeParagraphNodeModel(p) {
            const runs = (p.runs || []).filter(r => r.text || r.imageData || r.barcodeData);
            const parcalar = [];
            runs.forEach(r => {
                const txt = r.imageData || r.barcodeData ? String.fromCharCode(184) : r.text;
                const yer = ` startOffset="${currentOffset}" length="${txt.length}"`;
                fullText += txt;
                currentOffset += txt.length;
                if (r.barcodeData) { parcalar.push(`<barcode barcodeData="${escAttr(r.barcodeData)}"${yer} />`); return; }
                const res = ` resolver="${escAttr(r.resolver || 'hvl-default')}"`;
                if (r.imageData) {
                    parcalar.push(`<image${res} imageData="${escAttr(r.imageData)}"${r.imgWidth ? ` width="${escAttr(r.imgWidth)}"` : ''}${r.imgHeight ? ` height="${escAttr(r.imgHeight)}"` : ''}${yer} />`);
                    return;
                }
                const bicim = ['bold', 'italic', 'underline', 'strikethrough', 'subscript', 'superscript'].filter(k => r[k]).map(k => ` ${k}="true"`).join('');
                parcalar.push(`<content${res} size="${r.size || 12}" family="${escAttr(r.family || 'Times New Roman')}"${bicim}${r.foreground ? ` foreground="${hexToArgb(r.foreground)}"` : ''}${r.background ? ` background="${hexToArgb(r.background)}"` : ''}${yer} />`);
            });
            if (!/\n$/.test(runs.length ? runs[runs.length - 1].text || '' : '')) {
                fullText += '\n';
                parcalar.push(`<content resolver="default" size="12" family="Times New Roman" startOffset="${currentOffset}" length="1" />`);
                currentOffset += 1;
            }
            const sayi = v => String(Number(v) || 0).replace(/^(-?\d+)$/, '$1.0');
            return `<paragraph LineSpacing="${sayi(p.lineSpacing)}" LeftIndent="${sayi(p.leftIndent)}" SpaceAbove="${sayi(p.spaceAbove)}" RightIndent="${sayi(p.rightIndent)}" Alignment="${UDF_CONSTANTS.ALIGNMENTS_REV[p.alignment] || '0'}" resolver="default" SpaceBelow="${sayi(p.spaceBelow)}"${p.firstLineIndent ? ` FirstLineIndent="${sayi(p.firstLineIndent)}"` : ''}${p.hanging ? ` Hanging="${sayi(p.hanging)}"` : ''}${p.tabSet ? ` TabSet="${escAttr(p.tabSet)}"` : ''}>${parcalar.join('')}</paragraph>`;
        }

        const settings = {};
        for (const key of ['showFooter','showPageNumber','pageNumberFormat','showPageNumberOnFirstPage','webId','qrCode']) {
            if (footerInfo[key] !== undefined) settings[key] = footerInfo[key];
        }
        if (webIdVal) settings.webId = webIdVal;
        zip.file('editor-settings.json', JSON.stringify(settings));

        const defaultStylesXml = `<styles><style name="default" description="Geçerli" family="Dialog" size="12" bold="false" italic="false" FONT_ATTRIBUTE_KEY="javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]" foreground="-13421773" /><style name="hvl-default" family="Times New Roman" size="12" description="Gövde" /></styles>`;
        const stylesBlock = pageProps.originalStylesXml || defaultStylesXml;

        const xml = `<?xml version="1.0" encoding="UTF-8" ?>\n` +
            `<template format_id="${UDF_CONSTANTS.FORMAT_ID}">\n` +
            `<content>${icerikXml(fullText)}</content>\n` +
            `<properties><pageFormat mediaSizeName="${media}" leftMargin="${leftM}" rightMargin="${rightM}" topMargin="${topM}" bottomMargin="${bottomM}" paperOrientation="${orient}" headerFOffset="${headOffset}" footerFOffset="${footOffset}" />${arkaResimXml(pageProps.bgImage)}</properties>\n` +
            `<elements >\n` +
            xmlElements.join('\n') + '\n' +
            `</elements>\n` +
            (stylesBlock ? (stylesBlock.endsWith('\n') ? stylesBlock : stylesBlock + '\n') : '') +
            (webIdVal ? `<webID id="${String(webIdVal).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}" />\n` : '') +
            `</template>`;

        zip.file('content.xml', xml);
        const yorumDosyasi = yorumXml(yorumYeri);
        if (yorumDosyasi) zip.file('comments.xml', yorumDosyasi);

        const nowD = new Date();
        const dateStr = nowD.toLocaleDateString('tr-TR') + ' ' + nowD.toLocaleTimeString('tr-TR');
        const defaultDocProps = ['<?xml version="1.0" encoding="UTF-8"?>','<!DOCTYPE properties SYSTEM "http://java.sun.com/dtd/properties.dtd">','<properties>',`<entry key="uyapdogrulamakodu">${String(webIdVal || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</entry>`,'<entry key="uyapsicil"></entry>','</properties>',''].join('\n');
        zip.file('documentproperties.xml', defaultDocProps);

        if (originalZip) {
            // Not: İçerik değiştiği için özgün e-imza (sign.sgn) artık geçersizdir; pakete eklenmez.
            const docProps = originalZip.file('documentproperties.xml');
            if (docProps) zip.file('documentproperties.xml', await docProps.async('string'));
        }

        return await zip.generateAsync({
            type: 'blob',
            mimeType: 'application/octet-stream',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 }
        });
    }

    window.UkiCore = {
        UDF_CONSTANTS,
        ptToCm,
        cmToPt,
        argbToHex,
        hexToArgb,
        parseUdf,
        icerikTuru,
        gercekUzanti,
        baytlar,
        parsePkcs7Signatures,
        imzalariDogrula,
        udfModelToHtml,
        sayfaKesmesi,
        yorumlar,
        yorumEkle,
        bagliYorumlar,
        parseHeaderFooterNode,
        formatBulletGlyph,
        formatNumberMarker,
        extractHeaderInfo,
        parseTabStops,
        paragraphToDom,
        layoutTabs,
        layoutLines,
        rowHeightPt,
        exportUdfBlob,
        generateBarcodeSvg
    };

})(window);
