/**
 * UYAP Kelime İşlemci (UKİ) - Gelişmiş KVKK Anonimleştirme & Maskeleme Motoru (v2.0)
 *
 * Dayanaklar:
 *  - 6698 sayılı KVKK (m.3/1-ç, m.6 [7499/2024 değişikliği], m.7) ve
 *    Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik
 *  - KVKK Kurumu Anonimleştirme / Maskeleme Rehberleri
 *  - Yargıtay (karararama), UYAP Emsal ve AYM karar karartma uygulamaları
 *  - UYAP 1.7 / 1.8 şema alanları (<field fieldName="...">) ve disiplin/adli yazışma kalıpları
 *
 * Tüm tarama, maskeleme ve meta veri temizliği %100 istemci tarafında (offline) yapılır.
 * Hiçbir belge içeriği veya kişisel veri dış sunucuya gönderilmez.
 */
(function (window) {
    'use strict';

    // ---------------- Doğrulama Yardımcıları ----------------

    // TC Kimlik No Mod10/Mod11 algoritmik doğrulama
    function isValidTcKimlik(tc) {
        if (!/^[1-9]\d{10}$/.test(tc)) return false;
        const d = tc.split('').map(Number);
        const odd = d[0] + d[2] + d[4] + d[6] + d[8];
        const even = d[1] + d[3] + d[5] + d[7];
        const d10 = (((odd * 7 - even) % 10) + 10) % 10;
        const d11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
        return d10 === d[9] && d11 === d[10];
    }

    // Kredi kartı Luhn kontrolü (13-19 hane)
    function isValidLuhn(num) {
        const s = String(num || '').replace(/\D/g, '');
        if (s.length < 13 || s.length > 19) return false;
        let sum = 0, dbl = false;
        for (let i = s.length - 1; i >= 0; i--) {
            let n = s.charCodeAt(i) - 48;
            if (dbl) { n *= 2; if (n > 9) n -= 9; }
            sum += n;
            dbl = !dbl;
        }
        return sum % 10 === 0;
    }

    // Baş harf maskeleme (Ahmet YILMAZ -> A*** Y***)
    function maskNameInitials(fullName) {
        return String(fullName || '').trim().split(/\s+/).filter(Boolean).map(p => {
            if (/^\(?[A-ZÇĞİÖŞÜ]\.\)?$/u.test(p)) return p;
            return p[0].toLocaleUpperCase('tr-TR') + '***';
        }).join(' ');
    }

    // ---------------- Türkçe Adli / İdari Stopword Listeleri ----------------
    const INSTITUTION_STOP_RX = /\b(?:MAHKEME(?:S[İI])?|SAVCILI[ĞG]I?|BA[ŞS]SAVCILI[ĞG]I?|BA[ŞS]KANLI[ĞG]I?|M[ÜU]D[ÜU]RL[ÜU][ĞG][ÜU]?|BAKANLI[ĞG]I?|DA[İI]RE(?:S[İI])?|KURUL(?:U)?|KOM[İI]SYON(?:U)?|B[ÜU]RO(?:SU)?|M[İI]LLET[İI]|BARO(?:SU)?|HUKUKU|KANUN(?:U)?|Y[ÖO]NETMEL[İI][ĞG][İI]|GENELGE(?:S[İI])?|TEBL[İI][ĞG]|T\.C\.|T[ÜU]RK[İI]YE|K\.H\.|UYAP|CMK|TCK|HMK|İYUK|TTK|TBK|İİK|DMK|TBMM|HSK|AYM|BAM|CBS|DANI[ŞS]TAY|YARGITAY|SEGB[İI]S|BYLOCK|BANK\s+ASYA|ESAS|KARAR|SAYILI|TAR[İI]HL[İI]|D\.?[İI][ŞS]|MUH\.?|D[İI]S[İI]PL[İI]N|İST[İI]NAF|TEMY[İI]Z|TUTUKLU|H[ÜU]K[ÜU]ML[ÜU]|CEZAEV[İI]|İNFAZ|KURUM(?:U)?|HAP[İI]S|PARA\s+CEZASI|MADDEL[İI]|MADDES[İI]|FIKRASI|BEND[İI]|ADL[İI]|S[İI]C[İI]L|G[İI]ZLEND[İI]|GERE[ĞG][İI]|D[ÜU][ŞS][ÜU]N[ÜU]LD[ÜU]|TALEP|İDD[İI]A|MAKAMI|OLUNUR|ED[İI]LD[İI]|ANLA[ŞS]ILDI|G[ÖO]R[ÜU]LD[ÜU]|OKUNDU|KARAR\s+VER[İI]LD[İI]|YARGI|CELSE|DURU[ŞS]MA|ZAPTI|TUTANA[ĞG]I|M[ÜU]ZEKKERE|İLAM|RAPOR(?:U)?|B[İI]LD[İI]R[İI]M|KAYIT|EVRAK|DOSYA|NUMARALI|USER|ID|IMEI)\b/iu;

    const SINGLE_TOKEN_STOP = new Set([
        've', 'ile', 'veya', 'yahut', 'ama', 'fakat', 'ancak', 'lakin', 'de', 'da', 'ki', 'bu', 'şu', 'o',
        'bir', 'iki', 'üç', 'dört', 'beş', 'her', 'tüm', 'bazı', 'kızı', 'oğlu', 'eşi', 'kardeşi', 'evladı',
        'çocuğu', 'babası', 'annesi', 'adına', 'hakkında', 'tarafından', 'yönünden', 'nedeniyle', 'gereğince',
        'uyarınca', 'üzere', 'karşı', 'için', 'gibi', 'kadar', 'göre', 'sonra', 'önce', 'olarak', 'olan',
        'olduğu', 'olduğunu', 'olmadığı', 'olmayan', 'edilen', 'edildiği', 'alınan', 'verilen', 'yapılan',
        'avukat', 'av', 'dr', 'prof', 'doç', 'uzm', 'sayın', 'sanık', 'sanıklar', 'şüpheli', 'müşteki',
        'mağdur', 'tanık', 'tanıklar', 'davacı', 'davalı', 'katılan', 'müdahil', 'müdafi', 'müdafii',
        'vekil', 'vekili', 'hakim', 'hâkim', 'savcı', 'savcısı', 'katip', 'kâtip', 'başkan', 'üye',
        'bilirkişi', 'mübaşir', 'muhakkik', 'memur', 'memuru', 'müdür', 'müdürü', 'amir', 'amiri',
        'aday', 'stajyer', 'borçlu', 'alacaklı', 'vasi', 'kayyım', 'ilgili', 'kişi', 'şahıs', 'taraflar',
        'mahkemesi', 'mahkeme', 'karar', 'esas', 'sayılı', 'tarihli', 'dosya', 'celse', 'duruşma', 'günü',
        'saat', 'nolu', 'no', 'türk', 'türkiye', 'devlet', 'cumhuriyet', 'cumhuriyeti', 'milli', 'adalet',
        'bakanlığı', 'sakarya', 'istanbul', 'ankara', 'izmir', 'bursa', 'adana', 'antalya', 'konya',
        'tipi', 'kapalı', 'açık', 'ceza', 'ağır', 'asliye', 'sulh', 'icra', 'idare', 'bölge', 'yargıtay',
        'danıştay', 'anayasa', 'disiplin', 'soruşturma', 'kovuşturma', 'hazırlık', 'yakalama', 'tutuklama',
        'tahliye', 'adli', 'kontrol', 'bylock', 'segbis', 'uyap', 'bank', 'asya', 'kom', 'tem', 'şube',
        'müdürlüğü', 'bölümü', 'bürosu', 'merkezi', 'ilçesi', 'ili', 'mahallesi', 'caddesi', 'sokağı',
        'yıl', 'yılı', 'ay', 'gün', 'dair', 'hükmü', 'maddesi', 'fıkrası', 'bendi', 'kanunu', 'yönetmeliği',
        'yazısı', 'raporu', 'tutanağı', 'ilamı', 'kararı', 'istem', 'talebi', 'itiraz', 'istinaf', 'temyiz',
        'beraat', 'cezaevi', 'infaz', 'koruma', 'zabıt', 'yazı', 'işleri', 'olay', 'hüküm', 'sonuç'
    ]);

    const LEGAL_ABBREV_SET = new Set([
        'T.C', 'TC', 'UYAP', 'CMK', 'TCK', 'HMK', 'İYUK', 'TTK', 'TBK', 'İİK', 'DMK', 'TMK', 'KVKK',
        'TBMM', 'HSK', 'AYM', 'BAM', 'CBS', 'SGK', 'PTT', 'KEP', 'IBAN', 'TCKN', 'VKN', 'MERSİS',
        'SEGBİS', 'SSÇ', 'KOM', 'TEM', 'BYLOCK', 'HAGB', 'KHK', 'D.İŞ', 'AV', 'İKM', 'İ.K.M', 'Z.K',
        'A.Ş', 'LTD', 'ŞTİ', 'AİHM', 'ECHR', 'OHAL', 'FETÖ', 'PKK', 'PDY', 'CGNAT', 'IMEI', 'GSM',
        'YARGITAY', 'DANIŞTAY', 'SAYIŞTAY', 'TÜİK', 'BTK', 'MİT', 'EGM', 'JGK', 'ADALET', 'BAKANLIĞI',
        'MAHKEMESİ', 'BAŞSAVCILIĞI', 'BAŞKANLIĞI', 'MÜDÜRLÜĞÜ', 'KOMİSYONU', 'BÜROSU', 'DAİRESİ',
        'İSTANBUL', 'ANKARA', 'İZMİR', 'SAKARYA', 'BURSA', 'KOCAELİ', 'ADANA', 'ANTALYA', 'KONYA',
        'TÜRKİYE', 'DEVLET', 'MEMURLARI', 'KANUNU', 'CEZA', 'HUKUK', 'İNFAZ', 'ASLİYE', 'AĞIR',
        'BÜYÜKÇEKMECE', 'KÜÇÜKÇEKMECE', 'BAKIRKÖY', 'ÇAĞLAYAN', 'ANADOLU', 'SİLİVRİ', 'KANDIRA',
        'BİLİŞİM', 'SİSTEMİ', 'AÇIK', 'KAPALI', 'MÜDAFAİ', 'MÜDAFİ', 'VEKİLİ', 'SANIK', 'TANIK',
        'MÜŞTEKİ', 'MAĞDUR', 'KATILAN', 'DAVACI', 'DAVALI', 'ŞÜPHELİ', 'HAKİM', 'HÂKİM', 'SAVCI',
        'KATİP', 'KÂTİP', 'BAŞKAN', 'ÜYE', 'BİLİRKİŞİ', 'MUHAKKİK', 'İSTİNAF', 'TEMYİZ', 'GEREĞİ'
    ]);

    // UYAP Şablon Editörü (WPAppManager EDITOR_TYPE_TEMPLATE) + G:\ 118 UDF şema analizi: 102 benzersiz <field fieldName="..."> anahtarı
    const FIELD_SCHEMA_MAP = [
        { rx: /^(?:adiSoyadi|tarafAdiSoyadi|sanikAdiSoyadi|supheliAdiSoyadi|mustekiAdiSoyadi|magdurAdiSoyadi|tanikAdiSoyadi|davaciAdiSoyadi|davaliAdiSoyadi|katilanAdiSoyadi|mudahilAdiSoyadi|borcluAdiSoyadi|alacakliAdiSoyadi|sanikVekiliAdSoyad|vekilAdiSoyadi|mudafiAdiSoyadi|baskanAdiSoyadi|uyeAdiSoyadi\w*|cSavcisiAdiSoyadi|savciAdiSoyadi|katipAdiSoyadi|hakimAdiSoyadi|bilirkisiAdiSoyadi|mubasirAdiSoyadi|imzalayanAdiSoyadi|ilgiliKisi|geldigiYerKisi|imza|SANIK|VEK[İI]L[İI]\/\(LER[İI]\)|taraf)$/i, type: 'person', label: 'Kişi (UYAP Şablon Alanı)' },
        { rx: /^(?:tarafBabaAdi|tarafAnneAdi|sanikAnneAdi|sanikBabaAdi|supheliAnaAdi|supheliBabaAdi|babaAdi|anneAdi|anaAdi)$/i, type: 'parent', label: 'Anne / Baba Adı (UYAP Alanı)' },
        { rx: /^(?:tarafTcKimlikNo|tcKimlikNo|tckn|kimlikNo|sanikTcKimlikNo|supheliTcKimlikNo)$/i, type: 'tc', label: 'TC Kimlik No (UYAP Alanı)' },
        { rx: /^(?:tarafDogumTarihi|tarafDogumYeri|sanikDogumTarihi|sanikDogumYeri|supheliDogumTarihi|supheliDogumYeri|dogumTarihi|dogumYeri)$/i, type: 'birth', label: 'Doğum Bilgisi (UYAP Alanı)' },
        { rx: /^(?:tarafNufusaKayitli\w*|sanikNufusaKayitli\w*|supheliNufusaKayitli\w*|nufus\w*)$/i, type: 'nufus', label: 'Nüfus Kayıt (UYAP Alanı)' },
        { rx: /^(?:tarafYazismaAdresi|sanikVekiliAdresi|sanikIkametgahAdresi|tarafAdresi|adres|ikametgahAdresi|tebligatAdresi|supheliAdresi)$/i, type: 'address', label: 'Adres (UYAP Alanı)' },
        { rx: /^(?:sicilNo\w*|sicilNoHak)$/i, type: 'sicil', label: 'Sicil No (UYAP Alanı)' },
        { rx: /^(?:dosyaNo|muhabereNo|esasNo|esasNumarasi|kararNo|mahDosyaNo|mahKararNo|degisikIsNo|hazirlikNumarasi|cSavEsasNo|sorusturmaNo|talimatNo|icraNo|ilgiliCbsYaziSayisi|kod|giyabiTutuklamaMuzekVerenMahkemeninEsas_Degisik_SorguNo)$/i, type: 'case_no', label: 'Dosya / Esas No (UYAP Alanı)' },
        { rx: /^(?:mahkemeAdi|cezaevi|il_Ilce|ili_Ilcesi|birimAdi|mahBirimAdi|ilgiliCbsAdi|evrakinGittigiMahkeme|gidecegiBirimAdiUstBaslik|sucYeri|giyabiTutuklamaMuzekVerenMahkemeAdi)$/i, type: 'court_city', label: 'Mahkeme / Kurum / İl (UYAP Alanı)' },
        { rx: /^(?:tarafCinsiyet|sanCinsiyet|cinsiyet|tarafRolu|supheliTarafRolu)$/i, type: 'indirect', label: 'Dolaylı Tanımlayıcı (UYAP Alanı)' },
        { rx: /^(?:sucAdi|sucAlanAdi|sucTuru|sucKararTur|cezaTuruAdiSuresi)$/i, type: 'sensitive_text', label: 'Ceza / Suç Bilgisi (m.6)' }
    ];

    const DOTTED_ABBREV_STOP = new Set(['T.C.', 'K.H.', 'Z.K.', 'A.Ş.', 'D.İ.', 'D.İŞ', 'İ.K.', 'M.K.', 'A.V.', 'S.S.', 'B.K.']);

    function foldTurkish(s) {
        return String(s || '')
            .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
            .replace(/[Çç]/g, 'c').replace(/[Ğğ]/g, 'g')
            .replace(/[Öö]/g, 'o').replace(/[Şş]/g, 's').replace(/[Üü]/g, 'u')
            .replace(/[Ââ]/g, 'a').replace(/[Îî]/g, 'i').replace(/[Ûû]/g, 'u')
            .toLowerCase();
    }

    // Tam addan tüm Türkçe ad/soyad/kısaltma varyantlarını üretir (Gökhan TAŞÇI -> Gökhan, TAŞÇI, G. TAŞÇI, G.TAŞÇI, Gökhan T., G. T.)
    function buildNameVariants(fullName) {
        const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean).map(p => p.replace(/[,.;:]+$/, '')).filter(Boolean);
        const variants = [];
        if (parts.length < 2) return variants;
        const first = parts[0];
        const last = parts[parts.length - 1];
        const fInit = first[0].toLocaleUpperCase('tr-TR');
        const lInit = last[0].toLocaleUpperCase('tr-TR');

        // Tekil kelimeler (en az 3 harf ve stopword/hukuk terimi olmayan)
        parts.forEach(pt => {
            if (pt.length < 3 || /\./.test(pt)) return;
            const low = pt.toLocaleLowerCase('tr-TR');
            if (SINGLE_TOKEN_STOP.has(low) || LEGAL_ABBREV_SET.has(pt.toLocaleUpperCase('tr-TR'))) return;
            variants.push({ text: pt, kind: 'token' });
        });

        // Baş harf + soyad (G. TAŞÇI, G.TAŞÇI) ve ad + soyad baş harfi (Gökhan T.)
        if (last.length >= 2 && !/\./.test(last) && !SINGLE_TOKEN_STOP.has(last.toLocaleLowerCase('tr-TR'))) {
            variants.push({ text: `${fInit}. ${last}`, kind: 'abbr_surname' });
            variants.push({ text: `${fInit}.${last}`, kind: 'abbr_surname' });
        }
        if (first.length >= 3 && !/\./.test(first) && !SINGLE_TOKEN_STOP.has(first.toLocaleLowerCase('tr-TR'))) {
            variants.push({ text: `${first} ${lInit}.`, kind: 'first_abbr' });
        }
        // 3 kelimeli isimler için A. B. SOYAD, A.B. SOYAD, A.B.SOYAD, İkinciAd SOYAD
        if (parts.length >= 3) {
            const mid = parts[1];
            const mInit = mid[0].toLocaleUpperCase('tr-TR');
            variants.push({ text: `${fInit}. ${mInit}. ${last}`, kind: 'abbr_surname' });
            variants.push({ text: `${fInit}.${mInit}. ${last}`, kind: 'abbr_surname' });
            variants.push({ text: `${fInit}.${mInit}.${last}`, kind: 'abbr_surname' });
            variants.push({ text: `${mid} ${last}`, kind: 'partial' });
        }
        // Çift baş harf (G. T.) — hukuki kısaltma değilse
        const fl = `${fInit}. ${lInit}.`;
        if (!DOTTED_ABBREV_STOP.has(fl.toLocaleUpperCase('tr-TR'))) {
            variants.push({ text: fl, kind: 'initials_pair' });
        }
        return variants;
    }

    // KVKK m.6 Özel Nitelikli Kişisel Veri göstergeleri (7499/2024 değişikliği dahil)
    const SPECIAL_CATEGORIES = [
        { id: 'saglik', label: 'Sağlık / Rapor / Tedavi Verisi', rx: /\b(?:hastalık|teşhis|tedavi|hastane|psikiyatri|adli\s+tıp|engelli|kan\s+grubu|sağlık\s+raporu|heyet\s+raporu|muayene|alkol|uyuşturucu|bağımlılık|epilepsi|şizofreni|depresyon|kanser|hiv|diyabet|hamilelik)\b/gi },
        { id: 'ceza', label: 'Ceza Mahkûmiyeti / Güvenlik Tedbiri', rx: /\b(?:adli\s+sicil|sabıka|mahkûmiyet|mahkumiyet|hükümlü|tutuklu|tutuklama|adli\s+kontrol|ceza\s+infaz|hagb|tekerrür|müebbet|hapis\s+cezası|cezaevi)\b/gi },
        { id: 'siyasi_sendika', label: 'Siyasi / Sendika / Dernek / Örgüt', rx: /\b(?:sendika|siyasi\s+parti|dernek\s+üyeliği|vakıf\s+üyeliği|bylock|bank\s+asya|fetö|pkk|pdy|silahlı\s+terör\s+örgütü|örgüt\s+üyeliği)\b/gi },
        { id: 'din_irk', label: 'Din / Mezhep / Irk / Etnik Köken', rx: /\b(?:dini\s+inanç|mezhep|etnik\s+köken|ırk[ıi]|felsefi\s+inanç|tarikat|cemaat)\b/gi },
        { id: 'cinsel', label: 'Cinsel Hayat / Cinsel Dokunulmazlık', rx: /\b(?:cinsel\s+saldırı|cinsel\s+istismar|cinsel\s+taciz|cinsel\s+yaşam|fuhuş|tecavüz)\b/gi },
        { id: 'biyometrik', label: 'Biyometrik / Genetik / Kriminal Veri', rx: /\b(?:parmak\s+izi|dna\s+profil|biyometrik|yüz\s+tanıma|iris|retina|ses\s+kaydı\s+inceleme|genetik\s+veri)\b/gi },
        { id: 'disiplin', label: 'Disiplin / Özlük / Personel Değerlendirme', rx: /\b(?:disiplin\s+soruşturma|disiplin\s+cezası|savunma\s+istem|kınama\s+cezası|uyarma\s+cezası|aylıktan\s+kesme|kademe\s+ilerlemesinin|memurluktan\s+çıkarma)\b/gi },
        { id: 'cocuk', label: 'Çocuk / Suça Sürüklenen Çocuk (SSÇ)', rx: /\b(?:suça\s+sürüklenen\s+çocuk|ssç|reşit\s+olmayan|18\s+yaşından\s+küçük|on\s*sekiz\s+yaşından\s+küçük|mağdur\s+çocuk)\b/gi }
    ];

    // Hazır KVKK Profilleri
    const PROFILES = {
        adalet_mevzuat: {
            id: 'adalet_mevzuat',
            name: 'Adalet Bakanlığı / Mevzuat İçtihat Standardı (...)',
            desc: 'mevzuat.adalet.gov.tr yayımlanan kararlarla birebir: şahıs, vekil, hâkim/kâtip, sicil, şirket/banka unvanı (A.Ş./Şubesi açık), @hesap, yevmiye/tesisat/tescil/çek seri no, adres, QR ve e-imza "..." ile maskelenir.',
            includeCategories: ['tc', 'vkn', 'passport', 'nufus', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'tech_id', 'verify_qr', 'social_handle', 'doc_reg_no', 'company_bank'],
            placeholderMode: 'ellipsis',
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: false
        },
        yargi: {
            id: 'yargi',
            name: 'Yargıtay / Emsal / AYM Standardı',
            desc: 'Tüm şahıslar, taraflar, hâkim/savcı/kâtip, sicil, iletişim, IBAN, plaka, adres, doğum, soybağı, @hesap, yevmiye/tesisat no, doğrulama kodu/QR, filigran ve e-imza temizlenir.',
            includeCategories: ['tc', 'vkn', 'passport', 'nufus', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'tech_id', 'verify_qr', 'case_no', 'social_handle', 'doc_reg_no'],
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: false
        },
        tam: {
            id: 'tam',
            name: 'Tam Anonimleştirme (KVKK m.3/1-ç)',
            desc: 'Yargıtay standardı + Mahkeme/kurum/şehir adları, tüm dosya/esas/karar numaraları, teknik kimlikler ve meta veriler de gizlenir.',
            includeCategories: ['tc', 'vkn', 'passport', 'nufus', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'case_no', 'tech_id', 'court_city', 'verify_qr'],
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: true
        },
        disiplin: {
            id: 'disiplin',
            name: 'İdari / Disiplin / Personel Yazısı',
            desc: 'Muhakkik, İ.K.M., Z.K., Yazı İşleri Müdürü, Disiplin Amiri, Sayın hitaplı personel adları, parantez içi sicil, haberci kodu ve disiplin dosya no.',
            includeCategories: ['tc', 'vkn', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'case_no', 'tech_id', 'court_city', 'verify_qr'],
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: true
        },
        yayin_hizli: {
            id: 'yayin_hizli',
            name: 'Hızlı Temizlik (Doğrudan Tanımlayıcılar)',
            desc: 'TCKN, VKN, IBAN, telefon, e-posta/KEP, plaka, adres, sicil, doğrulama kodu/QR ve filigran gizlenir; mahkeme ve esas no korunur.',
            includeCategories: ['tc', 'vkn', 'passport', 'phone', 'email', 'iban', 'plate', 'address', 'sicil', 'verify_qr'],
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: false
        }
    };

    // ---------------- DOM Metin Okuma ve Değiştirme ----------------

    function getEditorText(editorEl, includeChrome = true) {
        if (!editorEl) return '';
        function walk(node) {
            if (!node) return '';
            if (node.nodeType === 3) return node.nodeValue || '';
            if (node.nodeType === 1) {
                const tag = node.tagName.toLowerCase();
                if (node.classList) {
                    if (node.classList.contains('pb-spacer') || node.classList.contains('a4-watermark-layer')) return '';
                    if (!includeChrome && (node.classList.contains('pb-header') || node.classList.contains('pb-footer'))) return '';
                }
                if (tag === 'br') return '\n';
                if (tag === 'svg' || tag === 'img') return '';
                let str = '';
                for (let ch of node.childNodes) str += walk(ch);
                if (['p', 'div', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
                    return '\n' + str + '\n';
                }
                if (tag === 'td' || tag === 'th') return str + ' \t ';
                return str;
            }
            return '';
        }
        return walk(editorEl).replace(/\r\n/g, '\n').replace(/\u00A0/g, ' ').replace(/\n{3,}/g, '\n\n');
    }

    function isWordChar(ch) {
        if (!ch) return false;
        return /[a-zA-Z0-9çğıöşüÇĞİÖŞÜ]/.test(ch);
    }

    function isAllCapsTurkish(s) {
        const letters = String(s || '').replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ]/g, '');
        return letters.length >= 2 && letters === letters.toLocaleUpperCase('tr-TR');
    }

    function isPlausiblePersonName(name) {
        const clean = String(name || '').trim().replace(/^[,.;:()\[\]"'“”‘’]+|[,.;:()\[\]"'“”‘’]+$/g, '');
        if (!clean || clean.length < 3 || clean.length > 72) return false;
        if (/\d/.test(clean)) return false;
        if (INSTITUTION_STOP_RX.test(clean)) return false;
        const parts = clean.split(/\s+/).filter(Boolean);
        if (parts.length < 1 || parts.length > 4) return false;
        if (parts.length === 1) {
            if (clean.length < 3) return false;
            if (SINGLE_TOKEN_STOP.has(clean.toLocaleLowerCase('tr-TR'))) return false;
            if (LEGAL_ABBREV_SET.has(clean.toLocaleUpperCase('tr-TR'))) return false;
            return /^[A-ZÇĞİÖŞÜ][a-zçğıöşüA-ZÇĞİÖŞÜ]{2,}$/u.test(clean);
        }
        const allStop = parts.every(p => SINGLE_TOKEN_STOP.has(p.toLocaleLowerCase('tr-TR')));
        if (allStop) return false;
        // İlk kelime büyük harfle başlamalı, en az biri LEGAL_ABBREV olmamalı
        if (!/^[A-ZÇĞİÖŞÜ]/.test(parts[0])) return false;
        if (parts.every(p => LEGAL_ABBREV_SET.has(p.replace(/\./g, '').toLocaleUpperCase('tr-TR')))) return false;
        // Son kelime stopword olmasın ("Ahmet hakkında" -> "Ahmet")
        return true;
    }

    function trimTrailingStopwords(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        while (parts.length > 1 && (SINGLE_TOKEN_STOP.has(parts[parts.length - 1].toLocaleLowerCase('tr-TR')) || /^[.,;:!?-]+$/.test(parts[parts.length - 1]))) {
            parts.pop();
        }
        while (parts.length > 1 && SINGLE_TOKEN_STOP.has(parts[0].toLocaleLowerCase('tr-TR'))) {
            parts.shift();
        }
        return parts.join(' ').replace(/[,.;:]+$/, '').trim();
    }

    function findMatchRange(fullText, orig, searchStart) {
        if (!fullText || !orig || searchStart >= fullText.length) return null;
        // Önce tam Türkçe büyük/küçük harf duyarsız arama, ardından aksan-katlanmış (Gökhan <-> Gokhan, TAŞÇI <-> TASCI) arama
        const haystacks = [
            [fullText.toLocaleLowerCase('tr-TR'), orig.toLocaleLowerCase('tr-TR')]
        ];
        const useFold = /[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(orig) && !/^[A-ZÇĞİÖŞÜ]\.\s*[A-ZÇĞİÖŞÜ]\.$/.test(orig.trim());
        if (useFold) {
            const ff = foldTurkish(fullText);
            const fo = foldTurkish(orig);
            if (ff.length === fullText.length && fo.length === orig.length && fo !== haystacks[0][1]) {
                haystacks.push([ff, fo]);
            }
        }
        for (const [lowerFull, lowerOrig] of haystacks) {
            let pos = searchStart;
            while (pos < lowerFull.length) {
                const idx = lowerFull.indexOf(lowerOrig, pos);
                if (idx === -1) break;
                const start = idx;
                const end = idx + orig.length;
                const prevChar = start > 0 ? fullText[start - 1] : null;
                const nextChar = end < fullText.length ? fullText[end] : null;
                const validBefore = !prevChar || !isWordChar(prevChar);
                const validAfter = !nextChar || !isWordChar(nextChar);
                if (validBefore && validAfter) return { start, end };
                pos = idx + 1;
            }
        }
        return null;
    }

    function replaceTextInElement(element, orig, rep, includeChrome = true) {
        if (!element || !orig || rep === undefined || rep === null || orig === rep) return 0;
        let replaceCount = 0;

        function getTextNodes(node) {
            const textNodes = [];
            function walk(n) {
                if (n.nodeType === 3) {
                    textNodes.push(n);
                } else if (n.nodeType === 1) {
                    if (n.classList) {
                        if (n.classList.contains('pb-spacer') || n.classList.contains('a4-watermark-layer')) return;
                        if (!includeChrome && (n.classList.contains('pb-header') || n.classList.contains('pb-footer'))) return;
                    }
                    for (let child of n.childNodes) walk(child);
                }
            }
            walk(node);
            return textNodes;
        }

        let searchStart = 0;
        let guard = 0;
        while (guard++ < 200) {
            const textNodes = getTextNodes(element);
            if (!textNodes.length) break;
            let fullText = '';
            const nodeRanges = [];
            for (let tn of textNodes) {
                const val = tn.nodeValue || '';
                const start = fullText.length;
                const end = start + val.length;
                nodeRanges.push({ node: tn, start, end });
                fullText += val;
            }
            const match = findMatchRange(fullText, orig, searchStart);
            if (!match) break;

            const overlapping = nodeRanges.filter(nr => nr.end > match.start && nr.start < match.end);
            if (!overlapping.length) break;
            replaceCount++;

            if (overlapping.length === 1) {
                const nr = overlapping[0];
                const ls = match.start - nr.start;
                const le = match.end - nr.start;
                nr.node.nodeValue = nr.node.nodeValue.slice(0, ls) + rep + nr.node.nodeValue.slice(le);
            } else {
                const first = overlapping[0];
                const last = overlapping[overlapping.length - 1];
                first.node.nodeValue = first.node.nodeValue.slice(0, match.start - first.start) + rep;
                for (let i = 1; i < overlapping.length - 1; i++) overlapping[i].node.nodeValue = '';
                last.node.nodeValue = last.node.nodeValue.slice(match.end - last.start);
            }
            // Gizlenen span'lardaki UYAP fieldName meta sızıntısını temizle
            overlapping.forEach(nr => {
                const parent = nr.node.parentElement;
                if (parent && parent.hasAttribute && parent.hasAttribute('data-field-name')) {
                    parent.removeAttribute('data-field-name');
                }
            });
            searchStart = match.start + rep.length;
        }
        return replaceCount;
    }

    // ---------------- Ana Modül ----------------
    const UkiKvkk = {
        profiles: PROFILES,

        defaultMasks: {
            tc: '[TC NO GİZLENDİ]',
            vkn: '[VERGİ/SGK NO GİZLENDİ]',
            passport: '[PASAPORT/SERİ NO GİZLENDİ]',
            nufus: '[NÜFUS KAYIT BİLGİSİ GİZLENDİ]',
            phone: '[TELEFON GİZLENDİ]',
            iban: '[IBAN/HESAP GİZLENDİ]',
            plate: '[PLAKA GİZLENDİ]',
            email: '[E-POSTA/KEP GİZLENDİ]',
            person: 'initials', // 'initials' | 'pseudonym' | '[KİŞİ ADI GİZLENDİ]' | '***'
            address: '[ADRES GİZLENDİ]',
            parent: 'initials',
            birth: '[DOĞUM BİLGİSİ GİZLENDİ]',
            sicil: '[SİCİL GİZLENDİ]',
            case_no: '[DOSYA NO GİZLENDİ]',
            tech_id: '[TEKNİK KİMLİK GİZLENDİ]',
            court_city: '[KURUM/MAHKEME GİZLENDİ]',
            verify_qr: '[DOĞRULAMA KODU GİZLENDİ]',
            social_handle: '@...',
            doc_reg_no: '[BELGE/TESİSAT NO GİZLENDİ]',
            company_bank: '...'
        },

        lastScanResults: [],
        lastSpecialCategories: [],
        lastMetaFindings: [],
        lastProfileId: 'yargi',

        /**
         * KVKK m.6 özel nitelikli kişisel veri uyarılarını döndürür
         */
        detectSpecialCategories(text) {
            const warnings = [];
            if (!text) return warnings;
            SPECIAL_CATEGORIES.forEach(cat => {
                cat.rx.lastIndex = 0;
                const matches = text.match(cat.rx);
                if (matches && matches.length) {
                    const uniq = Array.from(new Set(matches.map(x => x.toLocaleLowerCase('tr-TR')))).slice(0, 6);
                    warnings.push({
                        id: cat.id,
                        label: cat.label,
                        count: matches.length,
                        samples: uniq
                    });
                }
            });
            return warnings;
        },

        /**
         * Belgedeki metin, UYAP <field> şema etiketleri, üst/alt bilgi ve meta verileri tarar
         */
        scanDocument(editorEl, customMasks, options) {
            if (!editorEl) return [];
            const opts = options || {};
            const profileId = opts.profileId && PROFILES[opts.profileId] ? opts.profileId : (opts.profileId || 'yargi');
            const profile = PROFILES[profileId] || PROFILES.yargi;
            const enabledSet = opts.includeCategories
                ? new Set(opts.includeCategories)
                : new Set(profile.includeCategories);
            const masks = Object.assign({}, UkiKvkk.defaultMasks, customMasks || {});
            // mevzuat.adalet.gov.tr resmî karar standardı: tüm yer tutucular "..." olarak üretilir
            if (profile.placeholderMode === 'ellipsis' && !(customMasks && customMasks._keepCustomLabels)) {
                Object.keys(masks).forEach(k => {
                    if (k === 'social_handle') masks[k] = '@...';
                    else if (k === 'person' || k === 'parent') masks[k] = '...';
                    else masks[k] = '...';
                });
            }
            const text = getEditorText(editorEl, true);
            const findings = [];
            const seen = new Set();
            const pseudoMap = new Map();
            const roleCounters = {};

            function nextPseudo(roleHint, fullName) {
                const key = String(fullName || '').toLocaleLowerCase('tr-TR');
                if (pseudoMap.has(key)) return pseudoMap.get(key);
                const role = roleHint || 'Kişi';
                roleCounters[role] = (roleCounters[role] || 0) + 1;
                const label = `${role}-${roleCounters[role]}`;
                pseudoMap.set(key, label);
                return label;
            }

            function personReplacement(name, roleHint) {
                if (masks.person === 'initials') return maskNameInitials(name);
                if (masks.person === 'pseudonym') return nextPseudo(roleHint, name);
                return masks.person || '[KİŞİ ADI GİZLENDİ]';
            }

            function countOccurrences(needle) {
                if (!needle) return 0;
                let c = 0;
                let pos = 0;
                let mRange;
                while ((mRange = findMatchRange(text, needle, pos)) !== null && c < 500) {
                    c++;
                    pos = mRange.end;
                }
                return c;
            }

            function addFinding(type, label, original, replacement, source = 'rule', roleHint = '', requirePresent = false) {
                if (!enabledSet.has(type) && type !== 'verify_qr' && !opts.includeAll) return;
                if (type === 'verify_qr' && !enabledSet.has('verify_qr')) return;
                const cleanOrig = String(original || '').replace(/\s+/g, ' ').trim();
                if (!cleanOrig || cleanOrig.length < 2) return;
                const key = type + ':' + foldTurkish(cleanOrig);
                if (seen.has(key)) return;
                const cnt = countOccurrences(cleanOrig);
                if (requirePresent && cnt === 0) return;
                seen.add(key);
                findings.push({
                    type,
                    label,
                    original: cleanOrig,
                    replacement: replacement || '***',
                    count: Math.max(cnt, 1),
                    source,
                    roleHint: roleHint || ''
                });
            }

            // ---- 0. UYAP <field fieldName="..."> şema alanlarını doğrudan oku ----
            if (editorEl.querySelectorAll) {
                const fieldNodes = Array.from(editorEl.querySelectorAll('[data-field-name]'));
                const groupedFields = new Map();
                fieldNodes.forEach(el => {
                    const fn = el.getAttribute('data-field-name') || '';
                    if (!fn) return;
                    const txt = (el.textContent || '').trim();
                    if (!txt) return;
                    // Aynı paragraf içindeki ardışık aynı fieldName parçalarını birleştir (ad + boşluk + soyad)
                    const p = el.closest ? (el.closest('p, td, th, li') || editorEl) : editorEl;
                    const gKey = fn + '::' + (p.getAttribute ? (p.getAttribute('data-fli') || '') : '') + '::' + Array.from(p.parentElement ? p.parentElement.children : []).indexOf(p);
                    if (!groupedFields.has(gKey)) groupedFields.set(gKey, { fn, parts: [] });
                    groupedFields.get(gKey).parts.push(txt);
                });
                groupedFields.forEach(({ fn, parts }) => {
                    const val = parts.join(' ').replace(/\s+/g, ' ').trim();
                    if (val.length < 2) return;
                    const mapHit = FIELD_SCHEMA_MAP.find(m => m.rx.test(fn));
                    if (!mapHit) return;
                    if (mapHit.type === 'person') {
                        const cleanName = trimTrailingStopwords(val.replace(/\s+\d{4,7}$/, ''));
                        if (cleanName.length >= 3 && !INSTITUTION_STOP_RX.test(cleanName)) {
                            const roleHint = /sanik/i.test(fn) ? 'Sanık' : /supheli/i.test(fn) ? 'Şüpheli' : /vekil/i.test(fn) ? 'Vekil' : /hakim|baskan|uye/i.test(fn) ? 'Hâkim' : /savci/i.test(fn) ? 'Savcı' : /katip/i.test(fn) ? 'Kâtip' : 'Taraf';
                            addFinding('person', mapHit.label, cleanName, personReplacement(cleanName, roleHint), 'schema', roleHint);
                        }
                    } else if (mapHit.type === 'parent') {
                        addFinding('parent', mapHit.label, val, masks.parent === 'initials' ? maskNameInitials(val) : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]'), 'schema');
                    } else if (mapHit.type === 'tc') {
                        addFinding('tc', mapHit.label, val, masks.tc, 'schema');
                    } else if (mapHit.type === 'birth') {
                        addFinding('birth', mapHit.label, val, masks.birth, 'schema');
                    } else if (mapHit.type === 'nufus') {
                        addFinding('nufus', mapHit.label, val, masks.nufus, 'schema');
                    } else if (mapHit.type === 'address') {
                        addFinding('address', mapHit.label, val, masks.address, 'schema');
                    } else if (mapHit.type === 'sicil') {
                        addFinding('sicil', mapHit.label, val, masks.sicil, 'schema');
                    } else if (mapHit.type === 'case_no') {
                        addFinding('case_no', mapHit.label, val, masks.case_no, 'schema');
                    } else if (mapHit.type === 'court_city' && enabledSet.has('court_city')) {
                        addFinding('court_city', mapHit.label, val, masks.court_city, 'schema');
                    }
                });
            }

            let m;

            // ---- 1. TC Kimlik Numaraları (Mod10/Mod11 + etiketli) ----
            const tcRx = /(?:(?:T\.?C\.?\s*(?:K[İI]ML[İI]K)?|TCKN|YABANCI\s+K[İI]ML[İI]K)\s*(?:NO|NUMARASI)?\s*[:.\s-]*)?([1-9]\d{10})(?!\d)/gi;
            while ((m = tcRx.exec(text)) !== null) {
                const digits = m[1];
                if (isValidTcKimlik(digits) || /TC|TCKN|K[İI]ML[İI]K/i.test(m[0])) {
                    addFinding('tc', 'TC Kimlik No', digits, masks.tc);
                }
            }
            const formattedTc = text.match(/\b[1-9]\d{2}[\s.-]\d{3}[\s.-]\d{2}[\s.-]\d{2}\b/g) || [];
            formattedTc.forEach(raw => {
                const d = raw.replace(/\D/g, '');
                if (d.length === 11 && isValidTcKimlik(d)) addFinding('tc', 'TC Kimlik No', raw, masks.tc);
            });

            // ---- 2. VKN / Vergi / SGK / MERSİS / Pasaport / Nüfus Kayıt ----
            const vknRx = /\b(?:VKN|VERG[İI]\s*(?:K[İI]ML[İI]K)?\s*(?:NO|NUMARASI)?|SGK\s*(?:S[İI]C[İI]L)?\s*(?:NO)?|MERS[İI]S\s*(?:NO)?)\s*[:.\s-]*([0-9]{10,16})\b/gi;
            while ((m = vknRx.exec(text)) !== null) {
                addFinding('vkn', 'Vergi / SGK / MERSİS No', m[1], masks.vkn);
            }
            const passRx = /\b(?:PASAPORT\s*(?:NO)?|(?:KİMLİK|KIMLIK|CÜZDAN|CUZDAN)\s*SER[İI]\s*(?:NO)?)\s*[:.\s-]*([A-Z0-9-]{6,12})\b/gi;
            while ((m = passRx.exec(text)) !== null) {
                addFinding('passport', 'Pasaport / Kimlik Seri No', m[1], masks.passport);
            }
            const nufusRx = /\b((?:C[İI]LT|A[İI]LE\s+SIRA|SIRA)\s*(?:NO)?\s*[:.]\s*\d+(?:\s*,?\s*(?:C[İI]LT|A[İI]LE\s+SIRA|SIRA)\s*(?:NO)?\s*[:.]\s*\d+)*)/gi;
            while ((m = nufusRx.exec(text)) !== null) {
                addFinding('nufus', 'Nüfus Kayıt Bilgisi', m[1], masks.nufus);
            }
            const nufusKayitliRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]+(?:\s*\/\s*[A-ZÇĞİÖŞÜ][a-zçğıöşü]+)?\s+nüfusuna\s+kayıtlı)/gi;
            while ((m = nufusKayitliRx.exec(text)) !== null) {
                addFinding('nufus', 'Nüfus Kayıt Yeri', m[1], masks.nufus);
            }

            // ---- 3. Telefon & Faks ----
            const phoneRx = /(?<!\d)(?:\+90[\s.-]*|0)?5\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/g;
            (text.match(phoneRx) || []).forEach(p => {
                const d = p.replace(/\D/g, '');
                if (d.length >= 10 && d.length <= 12) addFinding('phone', 'Telefon (GSM)', p, masks.phone);
            });
            const fixedPhoneRx = /(?<!\d)(?:\+90[\s.-]*|\(?0[2-4]\d{2}\)?[\s.-]*|0[2-4]\d{2}[\s.-]?)[2-9]\d{2}[\s.-]?\d{2}[\s.-]?\d{2}(?:\s*\(\s*\d{3,5}\s*dahili\s*\))?/gi;
            (text.match(fixedPhoneRx) || []).forEach(p => addFinding('phone', 'Telefon / Faks', p, masks.phone));

            // ---- 4. E-posta & KEP ----
            const emailRx = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
            (text.match(emailRx) || []).forEach(em => {
                const lbl = /\.kep\.tr$/i.test(em) ? 'KEP Adresi' : 'E-posta Adresi';
                addFinding('email', lbl, em, masks.email);
            });

            // ---- 5. IBAN, Hesap No, Kredi Kartı ----
            const ibanRx = /\bTR\s*\d{2}(?:\s*\d{4}){5}\s*\d{2}\b/gi;
            (text.match(ibanRx) || []).forEach(ib => addFinding('iban', 'IBAN Numarası', ib, masks.iban));
            const acctRx = /\b(?:HESAP\s*(?:NO|NUMARASI)|MÜŞTERİ\s*NO)\s*[:.\s-]*([A-Z0-9-]{6,22})\b/gi;
            while ((m = acctRx.exec(text)) !== null) {
                addFinding('iban', 'Banka Hesap No', m[1], masks.iban);
            }
            const cardRx = /\b(?:\d{4}[\s-]){3}\d{4}\b/g;
            (text.match(cardRx) || []).forEach(cc => {
                if (isValidLuhn(cc)) addFinding('iban', 'Kredi / Banka Kartı No', cc, masks.iban);
            });

            // ---- 6. Araç Plakaları (kanun/madde/tarih/esas sahte pozitif korumalı) ----
            const plateRx = /\b(?:0[1-9]|[1-7]\d|8[01])\s*[A-ZÇĞİÖŞÜ]{1,3}\s*\d{2,4}\b/g;
            while ((m = plateRx.exec(text)) !== null) {
                const pl = m[0].trim();
                const after = text.slice(m.index + pl.length, m.index + pl.length + 18);
                // "19.04.2024" / "10 TL" / "12 Kişi" gibi çakışmaları ele
                if (/^\s*(?:TL|EUR|USD|GÜN|AY|YIL|SAAT|DAKİKA|SAYILI|NO)/i.test(after)) continue;
                const mid = (pl.match(/[A-ZÇĞİÖŞÜ]+/) || [''])[0];
                if (/^(?:TL|KM|CM|MM|GR|KG|NO|VD|MD|EN|AY|IS|VE|DE|DA)$/.test(mid)) continue;
                addFinding('plate', 'Araç Plakası', pl, masks.plate);
            }

            // ---- 7. Dosya / Esas / Karar / Yakalama / Disiplin Numaraları ----
            const trLower = (s) => String(s || '').toLocaleLowerCase('tr-TR');
            const caseNoRx = /\b(?:19|20)\d{2}\s*\/\s*\d{1,6}(?:\s+(?:Esas|ESAS|E\.|Karar|KARAR|K\.|D\.?\s*[İI][şŞ]|Sor\.?|Soruşturma|Muh\.?|Disiplin|DİSİPLİN|Talimat|TALİMAT|İcra|İCRA|Yakalama|Değ\.?\s*[İI][şŞ]|İnfaz|Hazırlık|Bakanlık\s+Muh\.?|sayılı))?\b/g;
            while ((m = caseNoRx.exec(text)) !== null) {
                const val = m[0].trim();
                const prevChar = m.index > 0 ? text[m.index - 1] : '';
                if (prevChar === '/' || prevChar === '.') continue;
                addFinding('case_no', 'Dosya / Esas / Karar No', val, masks.case_no);
            }
            const refNoRx = /\bE\.\s*\d{6,10}-\d{3}\.\d{2}\.\d{2}-\d{3}\/\d{3,6}\b/g;
            (text.match(refNoRx) || []).forEach(r => addFinding('case_no', 'Resmî Yazı Sayısı (EBYS)', r, masks.case_no));

            // ---- 8. Teknik Kimlikler (USER ID, IMEI, IP, MAC, PTT Barkod) ----
            const techRx = /\b(?:USER\s*ID|IMEI|MAC\s*ADRES[İI]|IP\s*ADRES[İI]|BARKOD\s*NO|PTT\s*BARKOD|SER[İI]\s*NO)\s*[:.\s-]*([A-Z0-9.:_-]{4,24})/gi;
            while ((m = techRx.exec(text)) !== null) {
                addFinding('tech_id', 'Teknik Kimlik / ID', m[1], masks.tech_id);
            }
            const userIdPreRx = /\b(\d{4,10})\s+USER\s+ID\b/gi;
            while ((m = userIdPreRx.exec(text)) !== null) {
                addFinding('tech_id', 'ByLock / Sistem USER ID', m[1], masks.tech_id);
            }
            const ipRx = /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g;
            (text.match(ipRx) || []).forEach(ip => addFinding('tech_id', 'IP Adresi', ip, masks.tech_id));

            function detectRoleHint(snippet) {
                const low = trLower(snippet);
                if (/h[aâ]kim|başkan|üye/.test(low)) return 'Hâkim';
                if (/savc[ıi]/.test(low)) return 'Savcı';
                if (/k[aâ]tip|mübaşir/.test(low)) return 'Kâtip';
                if (/müşteki|mağdur|katılan|şikayetçi/.test(low)) return 'Mağdur';
                if (/san[ıi]k|şüpheli|tutuklu|hükümlü/.test(low)) return 'Sanık';
                if (/tan[ıi]k/.test(low)) return 'Tanık';
                if (/vekil|müdafi|av\./.test(low)) return 'Vekil';
                if (/davac[ıi]/.test(low)) return 'Davacı';
                if (/daval[ıi]/.test(low)) return 'Davalı';
                return 'Kişi';
            }

            // ---- 9. Şahıs İsimleri (5 Katmanlı Türkçe Adli NER — Türkçe İ/I/ı/i duyarlı!) ----
            // 9.1 İki noktalı form satırları (G:\ 117 UDF etiket listesi) — line-by-line trLower karşılaştırması
            const COLON_ROLE_KEYS = [
                'müşteki sanıklar', 'müşteki sanık', 'müşteki-sanık', 'müşteki/sanık',
                'suça sürüklenen çocuklar', 'suça sürüklenen çocuk', 'cumhuriyet savcısı',
                'yazı işleri müdürü', 'disiplin amiri', 'zabıta', 'zabıt kâtibi', 'zabıt katibi',
                'c. savcısı', 'adı ve soyadı', 'adı soyadı', 'itiraz eden', 'talep eden',
                'istinaf eden', 'temyiz eden', 'ihbar eden', 'bilgi için', 'karşı taraf',
                'sanıklar', 'sanık', 'müştekiler', 'müşteki', 'şüpheliler', 'şüpheli',
                'mağdurlar', 'mağdur', 'tanıklar', 'tanık', 'davacılar', 'davacı',
                'davalılar', 'davalı', 'katılanlar', 'katılan', 'müdahiller', 'müdahil',
                'vekilleri', 'vekili', 'vekil', 'müdafiler', 'müdafii', 'müdafi',
                'başkan', 'üye', 'hâkim', 'hakim', 'kâtip', 'katip', 'savcı',
                'bilirkişi', 'mübaşir', 'muhakkik', 'borçlular', 'borçlu', 'alacaklılar', 'alacaklı',
                'ssç', 'şikayetçi', 'başvuran', 'kısıtlı', 'mirasçı', 'kefil', 'vasi', 'kayyım',
                'imzalayan', 'hazırlayan', 'tutuklu', 'hükümlü'
            ];
            const colonLineRx = /^(\s*)([^:\t\n]{2,32}?)\s*[:\t]\s*([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜa-zçğıöşü.]+(?:\s+[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜa-zçğıöşü.]+){1,3})(?:\s*\(?\s*([1-9]\d{3,6})\s*\)?)?/gm;
            while ((m = colonLineRx.exec(text)) !== null) {
                const labelNorm = trLower(m[2]).replace(/\s+/g, ' ').trim();
                if (!COLON_ROLE_KEYS.includes(labelNorm)) continue;
                const rawName = trimTrailingStopwords(m[3].replace(/\s+\d{4,7}$/, ''));
                if (rawName.length >= 3 && isPlausiblePersonName(rawName)) {
                    const roleHint = detectRoleHint(labelNorm);
                    addFinding('person', 'Taraf / Heyet / Görevli', rawName, personReplacement(rawName, roleHint), 'rule', roleHint);
                }
                if (m[4]) addFinding('sicil', 'Sicil Numarası', m[4], masks.sicil);
            }

            // 9.2 Metin içi rol + isim: rol Türkçe-küçük-harf eşleştirilir, isim BÜYÜK-HARF duyarlı alınır!
            const INLINE_ROLES = [
                'infaz ve koruma memuru', 'yazı işleri müdürü', 'cumhuriyet savcısı',
                'disiplin amiri', 'müşteki sanıklar', 'müşteki sanık', 'suça sürüklenen çocuk',
                'sanıklar', 'sanık', 'şüpheliler', 'şüpheli', 'müştekiler', 'müşteki',
                'mağdurlar', 'mağdur', 'katılanlar', 'katılan', 'müdahiller', 'müdahil',
                'tanıklar', 'tanık', 'davacılar', 'davacı', 'davalılar', 'davalı',
                'müdafii', 'müdafi', 'vekili', 'vekil', 'borçlu', 'alacaklı', 'kısıtlı',
                'tutuklu', 'hükümlü', 'ssç', 'çocuk', 'bilirkişi', 'stajyer', 'aday',
                'muhakkik', 'avukat', 'av.', 'dr.', 'prof.', 'doç.', 'uzm.', 'komiser',
                'polis', 'jandarma', 'sayın', 'i.k.m.', 'z.k.', 'hâkim', 'hakim',
                'savcı', 'kâtip', 'katip', 'başkan'
            ].sort((a, b) => b.length - a.length);
            const namePartRx = /^\s+(?:[Aa][Vv]\.?\s+)?([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜa-zçğıöşü]{1,20}(?:\s+[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜa-zçğıöşü]{1,20}){1,2})(?=\s|\(|[’'.,;:!?]|$)/u;
            // Role arama (case-sensitive olmayan, Türkçe İ/I/ı/i kayıpsız alt-dizi eşleşmesi):
            // text yerine trLower(text) üzerinde eşle ancak indeks kaymaması için karakter-karakter aynı uzunluğu koru
            const lowTextChars = [];
            const origIdxMap = [];
            for (let ci = 0; ci < text.length; ci++) {
                const lc = text[ci].toLocaleLowerCase('tr-TR');
                for (let li = 0; li < lc.length; li++) {
                    lowTextChars.push(lc[li]);
                    origIdxMap.push(ci);
                }
            }
            const safeLowText = lowTextChars.join('');
            const roleEscaped = INLINE_ROLES.map(r => r.replace(/\./g, '\\.')).join('|');
            const roleFindRx = new RegExp('(?:^|[^a-zçğıöşü])(' + roleEscaped + ')(?=\\s)', 'g');
            let rm;
            while ((rm = roleFindRx.exec(safeLowText)) !== null) {
                const roleWord = rm[1];
                const lowEnd = rm.index + rm[0].length;
                const origEnd = lowEnd < origIdxMap.length ? origIdxMap[lowEnd] : text.length;
                const tail = text.slice(origEnd, origEnd + 90);
                const nm = namePartRx.exec(tail);
                if (!nm) continue;
                const candidate = trimTrailingStopwords(nm[1]);
                const words = candidate.split(/\s+/);
                if (words.length >= 2 && isPlausiblePersonName(candidate)) {
                    const lastW = words[words.length - 1];
                    if (isAllCapsTurkish(lastW) || /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,}$/.test(lastW)) {
                        const rHint = detectRoleHint(roleWord);
                        addFinding('person', 'Metin İçi Şahıs Adı', candidate, personReplacement(candidate, rHint), 'rule', rHint);
                    }
                }
            }

            // 9.3 Kesme işaretli Türk Ad SOYAD'ı (G:\ taramasında 51/117 dosya, 160 eşleşme! \b yerine Türkçe uyumlu sınır)
            const aposNameRx = /(?:^|[^a-zA-ZçğıöşüÇĞİÖŞÜ])([A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,18}(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,18})?\s+[A-ZÇĞİÖŞÜ]{2,20})(?=\s*['’](?:n[ıiuü]n|y[ae]|d[ae]n?|t[ae]n?|l[ae]|[ıiuü]n|[ae]|[ıiuü])(?:[^a-zA-ZçğıöşüÇĞİÖŞÜ]|$))/gu;
            while ((m = aposNameRx.exec(text)) !== null) {
                const candidate = trimTrailingStopwords(m[1]);
                if (candidate.split(/\s+/).length >= 2 && isPlausiblePersonName(candidate)) {
                    addFinding('person', 'Şahıs Adı (Ekli Kullanım)', candidate, personReplacement(candidate, 'Kişi'));
                }
            }

            // 9.4 Parantez içi sicil numaralı şahıs adı: "Ahmet YILMAZ (123456)" veya "Mehmet KAYA - İ.K.M. (654321)"
            const parenSicilRx = /(?:^|[^a-zA-ZçğıöşüÇĞİÖŞÜ])([A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,18}(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,18})?\s+[A-ZÇĞİÖŞÜ]{2,20})\s*(?:[-–]\s*[A-ZÇĞİÖŞÜ.\s]{2,14})?\(\s*(?:[^0-9)]{0,12}[-–]?\s*)?([1-9]\d{4,6})\s*\)/gu;
            while ((m = parenSicilRx.exec(text)) !== null) {
                const candidate = trimTrailingStopwords(m[1]);
                if (candidate.split(/\s+/).length >= 2 && isPlausiblePersonName(candidate)) {
                    addFinding('person', 'Personel / Şahıs Adı', candidate, personReplacement(candidate, 'Personel'));
                }
                addFinding('sicil', 'Sicil Numarası', m[2], masks.sicil);
            }

            // 9.5 Çoğul bağlaçlı isimler ("sanıklar Çağatay ve Bilge'nin")
            const dualRx = /(?:Müşteki\s+sanıklar?|Sanıklar?|Davacılar?|Davalılar?|Müştekiler?|Tanıklar?|Taraflar)\s+([A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,})\s+ve\s+([A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,})/giu;
            while ((m = dualRx.exec(text)) !== null) {
                [m[1], m[2]].forEach(p => {
                    if (isPlausiblePersonName(p)) addFinding('person', 'Taraf Adı', p, personReplacement(p, 'Taraf'));
                });
            }

            // 9.6 İmza bloğu: "Ad SOYAD" satırı hemen üstünde/altında "e-imzalıdır" veya unvan
            const signLineRx = /\n\s*([A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,18}(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,18})?\s+[A-ZÇĞİÖŞÜ]{2,20})\s*\n\s*(?:Adl[îi]\s+Yargı|Cumhuriyet\s+Savcısı|H[âa]kim|Başkan|Üye|K[âa]tip|Yazı\s+İşleri|Disiplin\s+Amiri|e-imzalıdır)/gu;
            while ((m = signLineRx.exec(text)) !== null) {
                const candidate = trimTrailingStopwords(m[1]);
                if (isPlausiblePersonName(candidate)) {
                    addFinding('person', 'İmzalayan Kişi', candidate, personReplacement(candidate, 'Görevli'));
                }
            }

            // 0.1 UYAP Şablon Editörü GroupName paragraf grupları (SANIKPGrp, tarafPGrp, CUMHURIYETSAVCISIPGrp)
            if (editorEl.querySelectorAll) {
                editorEl.querySelectorAll('[data-groupname]').forEach(gp => {
                    const gn = gp.getAttribute('data-groupname') || '';
                    if (!/(?:SANIK|TARAF|SAVCI|VEKIL|MUD|TANIK|MUSTEKI|MAGDUR|KATILAN|DAVACI|DAVALI)/i.test(gn)) return;
                    const line = (gp.textContent || '').replace(/\s+/g, ' ').trim();
                    const gm = /^[^:]{1,32}:\s*([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜa-zçğıöşü.]+(?:\s+[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜa-zçğıöşü.]+){1,3})(?:\s*\(?([1-9]\d{3,6})\)?)?/.exec(line);
                    if (gm) {
                        const rawName = trimTrailingStopwords(gm[1]);
                        if (isPlausiblePersonName(rawName)) {
                            const rHint = detectRoleHint(gn);
                            addFinding('person', 'Şablon Grup Kişisi', rawName, personReplacement(rawName, rHint), 'schema', rHint);
                        }
                        if (gm[2]) addFinding('sicil', 'Sicil No (Şablon Grubu)', gm[2], masks.sicil, 'schema');
                    }
                });
            }

            // 9.7 Tespit edilen tam adların TÜM tekil ad, soyad, baş harf & kısaltma varyantlarının yayılımı
            // Örn: Gökhan TAŞÇI -> Gökhan, TAŞÇI, G. TAŞÇI, G.TAŞÇI, Gökhan T., G. T. (ve aksan-katlanmış Gokhan, TASCI!)
            const fullPeople = findings.filter(f => f.type === 'person' && f.original.includes(' ')).map(f => ({ name: f.original, role: f.roleHint, rep: f.replacement }));
            fullPeople.forEach(({ name, role, rep: fullRep }) => {
                const variants = buildNameVariants(name);
                variants.forEach(v => {
                    let vRep;
                    if (masks.person === 'initials') {
                        vRep = v.kind === 'token'
                            ? (v.text[0].toLocaleUpperCase('tr-TR') + '***')
                            : maskNameInitials(name);
                    } else if (masks.person === 'pseudonym') {
                        vRep = fullRep || nextPseudo(role || 'Kişi', name);
                    } else {
                        vRep = masks.person || '[KİŞİ ADI GİZLENDİ]';
                    }
                    const lbl = v.kind === 'token' ? 'Şahıs Adı / Soyadı (Varyant)' : 'Kısaltılmış İsim (G. SOYAD / Ad S.)';
                    addFinding('person', lbl, v.text, vRep, 'variant', role, true);
                });
            });

            // ---- 10. Anne / Baba Adı (Soybağı) ----
            const parentLabelRx = /\b(?:BABA\s+ADI|ANNE\s+ADI|ANA\s+ADI)\s*[:\t]\s*([A-ZÇĞİÖŞÜa-zçğıöşü]+(?:\s+[A-ZÇĞİÖŞÜa-zçğıöşü]+){0,2})/giu;
            while ((m = parentLabelRx.exec(text)) !== null) {
                const val = trimTrailingStopwords(m[1]);
                if (val.length >= 2) {
                    addFinding('parent', 'Anne / Baba Adı', val, masks.parent === 'initials' ? maskNameInitials(val) : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]'));
                }
            }
            const parentRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşüA-ZÇĞİÖŞÜ]+(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşüA-ZÇĞİÖŞÜ]+)?)\s+(?:ve|ile)\s+([A-ZÇĞİÖŞÜ][a-zçğıöşüA-ZÇĞİÖŞÜ]+(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşüA-ZÇĞİÖŞÜ]+)?)\s+(kızı|oğlu|çocuğu|evladı)\b/giu;
            while ((m = parentRx.exec(text)) !== null) {
                const rep = masks.parent === 'initials'
                    ? (maskNameInitials(m[1]) + ' ve ' + maskNameInitials(m[2]) + ' ' + m[3])
                    : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]');
                addFinding('parent', 'Anne / Baba Adı (Soybağı)', m[0], rep);
            }
            const fatherOnlyRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,})\s+(kızı|oğlu)\s*,/gu;
            while ((m = fatherOnlyRx.exec(text)) !== null) {
                if (!SINGLE_TOKEN_STOP.has(m[1].toLocaleLowerCase('tr-TR'))) {
                    const rep = masks.parent === 'initials' ? (maskNameInitials(m[1]) + ' ' + m[2]) : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]');
                    addFinding('parent', 'Baba Adı (Soybağı)', m[1] + ' ' + m[2], rep);
                }
            }

            // ---- 11. Doğum Tarihi / Yeri ----
            const birthRx = /\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}(?:\s+[A-ZÇĞİÖŞÜa-zçğıöşü]+)?\s+doğumlu)\b/giu;
            while ((m = birthRx.exec(text)) !== null) addFinding('birth', 'Doğum Tarihi / Yeri', m[1], masks.birth);
            const birthLblRx = /\b(?:DOĞUM\s+TAR[İI]H[İI]|DOĞUM\s+YER[İI]|D\.?\s*T\.?)\s*[:\t]\s*([^\n\r,;]{2,40})/giu;
            while ((m = birthLblRx.exec(text)) !== null) addFinding('birth', 'Doğum Bilgisi', m[1].trim(), masks.birth);

            // ---- 12. Adresler (etiketli + anlatı içi) ----
            const addrLabelRx = /(?:^|\n)\s*(?:TEBL[İI]GAT\s+ADRES[İI]|İKAMETGAH\s+ADRES[İI]|YAZIŞMA\s+ADRES[İI]|ADRES)\s*[:\t]\s*([^\n\r]{10,180})/giu;
            while ((m = addrLabelRx.exec(text)) !== null) addFinding('address', 'Açık Adres', m[1].trim(), masks.address);
            const addrRx = /([A-ZÇĞİÖŞÜ][a-zA-ZçğıöşüÇĞİÖŞÜ0-9\s().,/-]{1,40}?(?:Mah\.|Mahallesi|Cad\.|Caddesi|Sok\.|Sokağı|Sk\.|Bulvarı|Blv\.)[^\n\r]{5,140}?(?:adresinde\s+(?:oturur|ikamet\s+eder|bulunur)|[A-ZÇĞİÖŞÜa-zçğıöşü]+\s*\/\s*[A-ZÇĞİÖŞÜÇĞİÖŞÜ]+))/giu;
            while ((m = addrRx.exec(text)) !== null) {
                const a = m[1].trim();
                if (a.length >= 10) addFinding('address', 'Yerleşim Yeri / Adres', a, masks.address);
            }

            // ---- 13. Sicil & Haberci Kodları (kolonlu başlıklar + kolonsuz imza bloğu: Başkan 123456, Üye 234567, Katip 345678) ----
            const sicilLblRx = /(?:S[İI]C[İI]L\s*(?:NO)?|HABERC[İI]|HAK[İI]M|H[ÂA]K[İI]M|K[ÂA]T[İI]P|SAVCI|BAŞKAN|ÜYE)(?:\s*[:\t]|\s+)[^\n\r\d]{0,60}?([a-z]{1,3}\d{5,8}|[1-9]\d{4,6})\b/giu;
            while ((m = sicilLblRx.exec(text)) !== null) addFinding('sicil', 'Sicil / Haberci Kodu', m[1], masks.sicil);
            const haberciRx = /\b(?:haberci\s*:\s*)?([a-z]{2}\d{6})\b/gi;
            while ((m = haberciRx.exec(text)) !== null) addFinding('sicil', 'UYAP Haberci Kodu', m[1], masks.sicil);
            const parenBareSicilRx = /\(\s*([1-9]\d{4,6})\s*\)/g;
            while ((m = parenBareSicilRx.exec(text)) !== null) {
                const val = m[1];
                const before = text.slice(Math.max(0, m.index - 20), m.index);
                if (/madde|sayılı|tl|lira|adet|dahili/i.test(before)) continue;
                addFinding('sicil', 'Sicil Numarası', val, masks.sicil);
            }

            // ---- 14. Mahkeme / Kurum / Cezaevi / İl (opsiyonel profil) ----
            if (enabledSet.has('court_city')) {
                const courtRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşüA-ZÇĞİÖŞÜ]+\s+(?:\d+\.\s*)?(?:Ağır\s+Ceza|Asliye\s+Ceza|Asliye\s+Hukuk|Sulh\s+Ceza|Sulh\s+Hukuk|İdare|Vergi|İcra|Aile|İş|Ticaret)\s+(?:Mahkemesi|Hâkimliği|Hakimliği)(?:'?[a-zçğıöşü]+)?)\b/giu;
                while ((m = courtRx.exec(text)) !== null) addFinding('court_city', 'Mahkeme Adı', m[1], masks.court_city);
                const prisonRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]+\s+\d+\s*Nolu\s+[A-ZÇĞİÖŞÜ]\s+Tipi\s+(?:Kapalı|Açık)\s+Ceza\s+İnfaz\s+Kurumu(?:\s+Müdürlüğü)?)\b/giu;
                while ((m = prisonRx.exec(text)) !== null) addFinding('court_city', 'Cezaevi / Kurum', m[1], masks.court_city);
            }

            // ---- 14b. Adalet Bakanlığı (mevzuat.adalet.gov.tr) Kalıpları: @hesap, Yevmiye/Tesisat/Tescil/Çek No, Şirket/Banka ----
            if (enabledSet.has('social_handle')) {
                const socialRx = /(?:^|[\s("'@])@([a-zA-Z0-9._]{3,30})(?=$|[\s)"',.:;!?])/g;
                while ((m = socialRx.exec(text)) !== null) {
                    const beforeAt = text.slice(Math.max(0, m.index - 15), m.index + 1);
                    if (/[a-zA-Z0-9._%+-]$/.test(beforeAt.replace(/@$/, ''))) continue; // e-posta parçasını ele
                    addFinding('social_handle', 'Sosyal Medya Hesabı', '@' + m[1], masks.social_handle || '@...');
                }
            }
            if (enabledSet.has('doc_reg_no')) {
                const docRegRx = /(?:^|[^\d])(\d{3,16}(?:\/\d{1,10})?)\s+(?:yevmiye\s+sayılı|tescil\s+numar(?:alı|ası)|nolu\s+(?:tesisat|abone|sayaç|poliçe)|sayılı\s+kaçak\s+elektrik|seri\s+numaralı\s+çek)/giu;
                while ((m = docRegRx.exec(text)) !== null) {
                    addFinding('doc_reg_no', 'Yevmiye / Tesisat / Tescil / Çek No', m[1], masks.doc_reg_no);
                }
                const docRegLabelRx = /(?:yevmiye|tesisat|abone|sayaç|sayac|poliçe|police|tescil|marka\s+tescil)\s*(?:no|numarası|numarasi|sayılı|sayili)?\s*[:\-]\s*([A-ZÇĞİÖŞÜ0-9][A-ZÇĞİÖŞÜ0-9\-/]{2,20})/giu;
                while ((m = docRegLabelRx.exec(text)) !== null) {
                    addFinding('doc_reg_no', 'Yevmiye / Tesisat / Tescil No', m[1], masks.doc_reg_no);
                }
                const cekSeriRx = /\b([A-Z]{1,3}\d{5,10})\s+seri\s+numaralı/giu;
                while ((m = cekSeriRx.exec(text)) !== null) {
                    addFinding('doc_reg_no', 'Çek / Belge Seri No', m[1], masks.doc_reg_no);
                }
            }
            if (enabledSet.has('company_bank')) {
                // Hukuki statü eki (A.Ş. / Ltd. Şti. / Şubesi) açık bırakılarak unvan "..." yapılır (mevzuat.adalet.gov.tr kuralı)
                const corpRx = /(?:^|[^A-Za-zÇĞİÖŞÜçğıöşü])([A-ZÇĞİÖŞÜ][A-Za-zÇĞİÖŞÜçğıöşü0-9.&'-]*(?:\s+[A-ZÇĞİÖŞÜ][A-Za-zÇĞİÖŞÜçğıöşü0-9.&'-]*){0,4})\s+(A\.Ş\.|Anonim\s+Şirketi|Ltd\.\s*Şti\.|Limited\s+Şirketi|T\.A\.Ş\.|Şubesi)(?=$|[\s,.;:)"'])/gu;
                while ((m = corpRx.exec(text)) !== null) {
                    const namePart = m[1].trim().replace(/^(?:Davalı|Davacı|Keşideci|Müşteki|Sanık|Şüpheli|Borçlu|Alacaklı|Banka|Şirket)\s+/iu, '').trim();
                    const suffixPart = m[2].trim();
                    if (/^(?:Türkiye|T\.C\.|Adalet|Türk|Merkez|Yatırım|Ticaret|Sanayi|Asliye|Bölge)$/i.test(namePart)) continue;
                    if (namePart.length < 3 || /^\.+$/.test(namePart)) continue;
                    addFinding('company_bank', 'Şirket / Banka Unvanı (Ek Açık)', `${namePart} ${suffixPart}`, `${masks.company_bank || '...'} ${suffixPart}`);
                }
            }

            // ---- 15. Doğrulama Kodu / URL / Filigran / Meta Veri (EN KRİTİK SIZINTI!) ----
            const verifyUrlRx = /(?:https?:\/\/)?(?:vatandas|evrakdogrula)\.uyap\.gov\.tr[^\n\r]{0,120}/gi;
            while ((m = verifyUrlRx.exec(text)) !== null) {
                addFinding('verify_qr', 'UYAP Doğrulama Bağlantısı / Kodu', m[0].trim(), masks.verify_qr);
            }
            const metaFindings = [];
            const docModel = opts.docModel || (window.__ukiGetCurrentDocModel ? window.__ukiGetCurrentDocModel() : null);
            if (docModel) {
                if (docModel.webId) {
                    metaFindings.push({ key: 'webId', label: 'UYAP Belge Doğrulama Kodu (webID)', value: String(docModel.webId).slice(0, 60) });
                    if (enabledSet.has('verify_qr')) {
                        addFinding('verify_qr', 'UYAP webID Doğrulama Kodu', String(docModel.webId).trim(), masks.verify_qr, 'meta');
                    }
                }
                if (docModel.docProperties && docModel.docProperties.uyapdogrulamakodu) {
                    metaFindings.push({ key: 'uyapdogrulamakodu', label: 'Karekod Doğrulama Anahtarı', value: '***' });
                }
                if (docModel.docProperties && docModel.docProperties.uyapsicil) {
                    const sc = String(docModel.docProperties.uyapsicil).trim();
                    metaFindings.push({ key: 'uyapsicil', label: 'Filigran Sicil No (Meta Veri)', value: sc });
                    if (enabledSet.has('sicil') || enabledSet.has('verify_qr')) {
                        addFinding('sicil', 'Filigran Sicil No', sc, masks.sicil, 'meta');
                    }
                }
                if (docModel.isSigned || (docModel.signatures && docModel.signatures.length)) {
                    metaFindings.push({ key: 'sign.sgn', label: `Elektronik İmza Paketi (${(docModel.signatures || []).length} imza)`, value: 'Kaldırılacak' });
                    if (Array.isArray(docModel.signatures)) {
                        docModel.signatures.forEach(sig => {
                            const cn = sig && (sig.commonName || sig.name);
                            if (cn && cn.trim().length >= 3 && enabledSet.has('person')) {
                                addFinding('person', 'E-İmza Sahibi', cn.trim(), personReplacement(cn.trim(), 'İmzacı'), 'meta');
                            }
                        });
                    }
                }
            }
            const wmEl = editorEl.querySelector ? editorEl.querySelector('.a4-watermark-layer') : null;
            if (wmEl && wmEl.innerHTML.trim()) {
                metaFindings.push({ key: 'watermark', label: 'Çapraz Sicil Filigranı', value: 'Temizlenecek' });
            }
            const qrEls = editorEl.querySelectorAll ? editorEl.querySelectorAll('.pb-qr, .udf-barcode') : [];
            if (qrEls && qrEls.length) {
                metaFindings.push({ key: 'qr', label: `Karekod / Barkod (${qrEls.length} adet)`, value: 'Kaldırılacak' });
            }

            // Özel nitelikli veri (KVKK m.6) risk taraması
            const specialWarnings = UkiKvkk.detectSpecialCategories(text);

            UkiKvkk.lastScanResults = findings;
            UkiKvkk.lastSpecialCategories = specialWarnings;
            UkiKvkk.lastMetaFindings = metaFindings;
            UkiKvkk.lastProfileId = profileId;
            return findings;
        },

        async scanWithAI(editorEl, customMasks, options) {
            const ruleFindings = UkiKvkk.scanDocument(editorEl, customMasks, options);
            if (window.UkiAI && typeof window.UkiAI.scanKvkkWithAI === 'function') {
                const text = getEditorText(editorEl, true);
                try {
                    const aiList = await window.UkiAI.scanKvkkWithAI(text);
                    if (Array.isArray(aiList) && aiList.length > 0) {
                        const seen = new Set(ruleFindings.map(f => (f.type + ':' + f.original.toLocaleLowerCase('tr-TR'))));
                        aiList.forEach(aiItem => {
                            if (!aiItem || !aiItem.original) return;
                            const orig = String(aiItem.original).trim();
                            const key = (aiItem.type || 'person') + ':' + orig.toLocaleLowerCase('tr-TR');
                            const existing = ruleFindings.find(f => (f.type + ':' + f.original.toLocaleLowerCase('tr-TR')) === key);
                            if (existing) existing.source = 'ai';
                            else if (!seen.has(key)) {
                                seen.add(key);
                                ruleFindings.push({
                                    type: aiItem.type || 'person',
                                    label: aiItem.label || 'Kişisel Veri (AI)',
                                    original: orig,
                                    replacement: aiItem.replacement || '***',
                                    count: (text.split(orig).length - 1) || 1,
                                    source: 'ai'
                                });
                            }
                        });
                    }
                } catch (e) {
                    console.warn('[UkiKvkk] AI tarama hatası:', e);
                }
            }
            UkiKvkk.lastScanResults = ruleFindings;
            return ruleFindings;
        },

        /**
         * Seçilen kişisel verileri + (istenirse) filigran / QR / doğrulama kodu / imza / meta verileri temizler.
         */
        applyRedaction(editorEl, selectedReplacements, options) {
            if (!editorEl) return 0;
            const opts = options || {};
            const list = Array.isArray(selectedReplacements) ? selectedReplacements : [];
            const sorted = [...list].sort((a, b) => (b.original || '').length - (a.original || '').length);

            let totalReplaced = 0;
            const blocks = Array.from(editorEl.querySelectorAll('p, div, td, th, li, h1, h2, h3, h4, h5, h6'));
            if (!blocks.length) blocks.push(editorEl);

            sorted.forEach(item => {
                const orig = item.original;
                const rep = item.replacement;
                if (!orig || rep === undefined || rep === null || orig === rep) return;
                blocks.forEach(block => {
                    if (block.classList && (block.classList.contains('a4-watermark-layer') || block.classList.contains('pb-spacer'))) return;
                    totalReplaced += replaceTextInElement(block, orig, rep, true);
                });
            });
            sorted.forEach(item => {
                totalReplaced += replaceTextInElement(editorEl, item.original, item.replacement, true);
            });

            // QR / barkod temizleme (geri dönülemez anonimleştirme)
            const stripMeta = opts.stripMeta !== false;
            if (stripMeta) {
                editorEl.querySelectorAll('.udf-barcode, .pb-qr').forEach(el => {
                    el.remove();
                    totalReplaced++;
                });
                const wm = editorEl.querySelector('.a4-watermark-layer');
                if (wm) { wm.innerHTML = ''; wm.style.display = 'none'; totalReplaced++; }
                if (typeof opts.onPurgeMeta === 'function') {
                    opts.onPurgeMeta();
                } else {
                    const docModel = window.__ukiGetCurrentDocModel ? window.__ukiGetCurrentDocModel() : null;
                    if (docModel) {
                        docModel.webId = '';
                        docModel.isSigned = false;
                        docModel.signatures = [];
                        if (docModel.docProperties) {
                            delete docModel.docProperties.uyapsicil;
                            delete docModel.docProperties.uyapdogrulamakodu;
                        }
                        if (docModel.footerElement && Array.isArray(docModel.footerElement.paragraphs)) {
                            docModel.footerElement.paragraphs.forEach(p => {
                                (p.runs || []).forEach(r => {
                                    sorted.forEach(it => {
                                        if (r.text && it.original) {
                                            r.text = r.text.split(it.original).join(it.replacement);
                                        }
                                    });
                                });
                            });
                        }
                    }
                    if (window.UkiPages && typeof window.UkiPages.setFooter === 'function') {
                        window.UkiPages.setFooter({ webId: '', qrCode: '', showFooter: true });
                    }
                }
            }

            if (window.recalculatePagesAndThumbnails) window.recalculatePagesAndThumbnails();
            else if (window.UkiPages && window.UkiPages.repaginate) window.UkiPages.repaginate();
            if (window.UkiApp && window.UkiApp.markChanged) window.UkiApp.markChanged();

            return totalReplaced;
        },

        /**
         * KVKK Yönetmeliği uyarınca (3 yıl saklama zorunluluğu hatırlatması) Maskeleme/Anonimleştirme İşlem Kaydı üretir.
         * Gerçek kişisel veri değerleri TUTANAĞA YAZILMAZ; yalnız tür, adet ve profil kaydedilir!
         */
        buildAuditReport(selectedItems, replacedCount) {
            const byType = {};
            (selectedItems || []).forEach(it => {
                const t = it.type || 'diger';
                byType[t] = (byType[t] || 0) + (it.count || 1);
            });
            return {
                olusturmaZamani: new Date().toISOString(),
                dayanak: '6698 sayılı KVKK m.3/1-ç, m.6 (7499/2024), m.7 ve Kişisel Verilerin Silinmesi/Yok Edilmesi/Anonim Hale Getirilmesi Yön.',
                profil: UkiKvkk.lastProfileId,
                toplamDegisiklik: replacedCount || 0,
                kategoriBazliOzet: byType,
                metaVeriTemizligi: (UkiKvkk.lastMetaFindings || []).map(m => m.label),
                ozelNitelikliRiskler: (UkiKvkk.lastSpecialCategories || []).map(c => ({ kategori: c.label, adet: c.count })),
                not: 'Güvenlik gereği bu tutanakta orijinal kişisel veriler tutulmaz. Maskeleme tek başına tam anonimleştirme garantisi vermez; dolaylı tanımlayıcıları gözden geçiriniz. İmha kayıtları en az 3 yıl saklanmalıdır.'
            };
        },

        // Test / dış kullanım için yardımcılar
        isValidTcKimlik,
        isValidLuhn,
        maskNameInitials,
        foldTurkish,
        buildNameVariants
    };

    window.UkiKvkk = UkiKvkk;
})(typeof window !== 'undefined' ? window : globalThis);
