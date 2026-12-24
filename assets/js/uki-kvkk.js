/**
 * UYAP Kelime İşlemci (UKİ) - Gelişmiş KVKK Anonimleştirme & Maskeleme Motoru (v3.0)
 *
 * Dayanaklar:
 *  - 6698 sayılı KVKK (m.3/1-ç, m.6 [7499/2024 değişikliği], m.7) ve
 *    Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik
 *  - KVKK Kurumu Anonimleştirme / Maskeleme Rehberleri
 *  - Yargıtay (karararama), UYAP Emsal, AYM ve mevzuat.adalet.gov.tr karar karartma uygulamaları
 *  - UYAP 1.7 / 1.8 şema alanları (<field fieldName="...">) — 2.752 gerçek adli UDF şema/kalıp denetimi (v3.0)
 *
 * Tüm tarama, maskeleme ve meta veri temizliği %100 istemci tarafında (offline) yapılır.
 * Hiçbir belge içeriği veya kişisel veri dış sunucuya gönderilmez.
 */
(function (window) {
    'use strict';

    // ---------------- Doğrulama Yardımcıları ----------------

    // TC Kimlik No / Yabancı Kimlik No (99...) Mod10/Mod11 algoritmik doğrulama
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
            if (/^\(?[A-ZÇĞİÖŞÜÂÎÛ]\.\)?$/u.test(p)) return p;
            return p[0].toLocaleUpperCase('tr-TR') + '***';
        }).join(' ');
    }

    const trLower = (s) => String(s || '').toLocaleLowerCase('tr-TR');
    const trUpper = (s) => String(s || '').toLocaleUpperCase('tr-TR');

    // ---------------- Türkçe Adli / İdari Stopword Listeleri (81 İl + Büyük İlçeler + Aylar/Günler/Hukuk Terimleri) ----------------
    const INSTITUTION_STOP_RX = /(?<![A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû])(?:MAHKEME(?:S[İI])?|SAVCILI[ĞG]I?|BA[ŞS]SAVCILI[ĞG]I?|BA[ŞS]KANLI[ĞG]I?|M[ÜU]D[ÜU]RL[ÜU][ĞG][ÜU]?|BAKANLI[ĞG]I?|DA[İI]RE(?:S[İI])?|KURUL(?:U)?|KOM[İI]SYON(?:U)?|B[ÜU]RO(?:SU)?|M[İI]LLET[İI]|BARO(?:SU)?|HUKUKU|KANUN(?:U)?|Y[ÖO]NETMEL[İI][ĞG][İI]|GENELGE(?:S[İI])?|TEBL[İI][ĞG]|T\.C\.|T[ÜU]RK[İI]YE|K\.H\.|UYAP|CMK|TCK|HMK|İYUK|TTK|TBK|İİK|DMK|TMK|KTK|KVKK|TBMM|HSK|AYM|BAM|CBS|DANI[ŞS]TAY|YARGITAY|SEGB[İI]S|BYLOCK|BANK\s+ASYA|ESAS|KARAR|SAYILI|TAR[İI]HL[İI]|D\.?[İI][ŞS]|MUH\.?|D[İI]S[İI]PL[İI]N|İST[İI]NAF|TEMY[İI]Z|TUTUKLU|H[ÜU]K[ÜU]ML[ÜU]|CEZAEV[İI]|İNFAZ|KURUM(?:U)?|HAP[İI]S|PARA\s+CEZASI|MADDEL[İI]|MADDES[İI]|FIKRASI|BEND[İI]|ADL[İI]|S[İI]C[İI]L|G[İI]ZLEND[İI]|GERE[ĞG][İI]|D[ÜU][ŞS][ÜU]N[ÜU]LD[ÜU]|TALEP|İDD[İI]A|MAKAMI|OLUNUR|ED[İI]LD[İI]|ANLA[ŞS]ILDI|G[ÖO]R[ÜU]LD[ÜU]|OKUNDU|KARAR\s+VER[İI]LD[İI]|YARGI|CELSE|DURU[ŞS]MA|ZAPTI|TUTANA[ĞG]I|M[ÜU]ZEKKERE|İLAM|RAPOR(?:U)?|B[İI]LD[İI]R[İI]M|KAYIT|EVRAK|DOSYA|NUMARALI|USER|ID|IMEI|GÖREV|EĞİTİCİ|ÖĞRETMEN|KOMİSYON|BELGE|İSTEM|SAVUNMA|YAZI|ŞUBE|İLÇE|BÖLÜM|BİRİM|İLK\s+DERECE|HASTANE(?:S[İI])?|BELED[İI]YE(?:S[İI])?|EMN[İI]YET|NOTERL[İI][ĞG][İI]|VAL[İI]L[İI][ĞG][İI]|KAYMAKAMLI[ĞG]I|KOMUTANLI[ĞG]I)(?![A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû])/iu;

    const TR_PROVINCES = [
        'adana', 'adıyaman', 'afyon', 'afyonkarahisar', 'ağrı', 'aksaray', 'amasya', 'ankara', 'antalya',
        'ardahan', 'artvin', 'aydın', 'balıkesir', 'bartın', 'batman', 'bayburt', 'bilecik', 'bingöl',
        'bitlis', 'bolu', 'burdur', 'bursa', 'çanakkale', 'çankırı', 'çorum', 'denizli', 'diyarbakır',
        'düzce', 'edirne', 'elazığ', 'erzincan', 'erzurum', 'eskişehir', 'gaziantep', 'giresun', 'gümüşhane',
        'hakkari', 'hakkâri', 'hatay', 'ığdır', 'isparta', 'istanbul', 'izmir', 'kahramanmaraş', 'karabük',
        'karaman', 'kars', 'kastamonu', 'kayseri', 'kırıkkale', 'kırklareli', 'kırşehir', 'kilis', 'kocaeli',
        'konya', 'kütahya', 'malatya', 'manisa', 'mardin', 'mersin', 'muğla', 'muş', 'nevşehir', 'niğde',
        'ordu', 'osmaniye', 'rize', 'sakarya', 'samsun', 'siirt', 'sinop', 'sivas', 'şanlıurfa', 'şırnak',
        'tekirdağ', 'tokat', 'trabzon', 'tunceli', 'uşak', 'van', 'yalova', 'yozgat', 'zonguldak'
    ];

    const TR_DISTRICTS_STOP = [
        'arifiye', 'adapazarı', 'serdivan', 'erenler', 'hendek', 'akyazı', 'sapanca', 'karasu', 'geyve',
        'pamukova', 'ferizli', 'kocaali', 'kaynarca', 'söğütlü', 'karapürçek', 'taraklı',
        'büyükçekmece', 'küçükçekmece', 'bakırköy', 'çağlayan', 'anadolu', 'silivri', 'kandıra',
        'kadıköy', 'beşiktaş', 'üsküdar', 'şişli', 'beyoğlu', 'fatih', 'pendik', 'kartal', 'maltepe',
        'ümraniye', 'esenler', 'bağcılar', 'çankaya', 'keçiören', 'yenimahalle', 'mamak', 'konak',
        'bornova', 'karşıyaka', 'nilüfer', 'osmangazi', 'muratpaşa', 'seyhan', 'selçuklu', 'izmit', 'gebze'
    ];

    const STRICT_ROLE_LEGAL_STOP = new Set([
        've', 'ile', 'veya', 'yahut', 'ama', 'fakat', 'ancak', 'lakin', 'de', 'da', 'ki', 'bu', 'şu', 'o',
        'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on', 'her', 'tüm', 'bazı',
        'kızı', 'oğlu', 'eşi', 'kardeşi', 'evladı', 'çocuğu', 'babası', 'annesi', 'adına', 'hakkında',
        'tarafından', 'yönünden', 'nedeniyle', 'sebebiyle', 'gereğince', 'uyarınca', 'üzere', 'karşı',
        'için', 'gibi', 'kadar', 'göre', 'sonra', 'önce', 'olarak', 'olan', 'olduğu', 'olduğunu', 'olmadığı',
        'olmayan', 'edilen', 'edildiği', 'alınan', 'verilen', 'yapılan', 'yapılması', 'istenilen',
        'istenildi', 'sunulan', 'gönderilen', 'belirtilen', 'bulunan', 'bulunduğu', 'açıklanan',
        'kararlaştırılan', 'değerlendirildi', 'görüldü', 'anlaşıldı', 'okundu', 'soruldu', 'kabul', 'red',
        'reddi', 'reddine', 'iptal', 'bozma', 'onama', 'erteleme', 'verilmesine', 'bırakılmasına',
        'avukat', 'av', 'dr', 'prof', 'doç', 'uzm', 'stj', 'sayın', 'sanık', 'sanıklar', 'şüpheli', 'şüpheliler',
        'müşteki', 'müştekiler', 'mağdur', 'mağdure', 'mağdurlar', 'tanık', 'tanıklar', 'davacı', 'davacılar',
        'davalı', 'davalılar', 'katılan', 'katılanlar', 'müdahil', 'müdahiller', 'müdafi', 'müdafii',
        'vekil', 'vekili', 'vekilleri', 'hakim', 'hâkim', 'savcı', 'savcısı', 'katip', 'kâtip', 'başkan',
        'başkanı', 'üye', 'üyesi', 'bilirkişi', 'mübaşir', 'muhakkik', 'memur', 'memuru', 'müdür', 'müdürü',
        'amir', 'amiri', 'aday', 'stajyer', 'borçlu', 'alacaklı', 'vasi', 'vasisi', 'veli', 'velisi',
        'kayyım', 'kayyımı', 'kayyum', 'kefil', 'kefili', 'ilgili', 'kişi', 'şahıs', 'taraflar', 'taraf',
        'polis', 'jandarma', 'komiser', 'bekçi', 'doktor', 'hekim', 'uzman', 'noter', 'tercüman',
        'uzlaştırmacı', 'muhtar', 'imam', 'öğretmen', 'sürücü', 'sürücüsü', 'şoför', 'şoförü', 'müfettiş',
        'yetkili', 'yetkilisi', 'temsilci', 'temsilcisi', 'mirasçı', 'mirasçısı', 'muris', 'maktul', 'ölen',
        'keşideci', 'ciranta', 'lehtar', 'kiracı', 'alıcı', 'satıcı', 'ekip', 'şikayetçi', 'şikâyetçi',
        'başvuran', 'kısıtlı', 'ssç', 'çocuk', 'reşit', 'mahkemesi', 'mahkeme', 'karar', 'esas', 'sayılı',
        'tarihli', 'tarihinde', 'dosya', 'celse', 'duruşma', 'duruşmanın', 'günü', 'saat', 'saati', 'nolu',
        'no', 'türk', 'türkiye', 'devlet', 'cumhuriyet', 'cumhuriyeti', 'milli', 'adalet', 'bakanlığı',
        'tipi', 'kapalı', 'açık', 'ceza', 'ağır', 'asliye', 'sulh', 'icra', 'idare', 'bölge', 'yargıtay',
        'danıştay', 'anayasa', 'disiplin', 'soruşturma', 'kovuşturma', 'hazırlık', 'yakalama', 'tutuklama',
        'tutuklu', 'hükümlü', 'tahliye', 'adli', 'kontrol', 'bylock', 'segbis', 'uyap', 'bank', 'banka',
        'bankası', 'şirket', 'şirketi', 'anonim', 'limited', 'holding', 'asya', 'kom', 'tem', 'şube', 'şubesi',
        'müdürlüğü', 'bölümü', 'bürosu', 'merkezi', 'ilçesi', 'ili', 'köyü', 'mahallesi', 'caddesi', 'sokağı',
        'belediye', 'belediyesi', 'emniyet', 'savcılığı', 'başsavcılığı', 'hakimliği', 'hâkimliği', 'noterliği',
        'barosu', 'kurumu', 'kuruluşu', 'başkanlığı', 'dairesi', 'komutanlığı', 'valiliği', 'kaymakamlığı',
        'hastane', 'hastanesi', 'sağlık', 'eğitim', 'başvuru', 'tutar', 'tek', 'yıl', 'yılı', 'ay', 'ayı', 'gün',
        'dair', 'hükmü', 'maddesi', 'fıkrası', 'bendi', 'kanunu', 'yönetmeliği', 'yazısı', 'raporu', 'tutanağı',
        'ilamı', 'kararı', 'istem', 'talebi', 'talep', 'itiraz', 'istinaf', 'temyiz', 'beraat', 'cezaevi',
        'infaz', 'koruma', 'zabıt', 'yazı', 'işleri', 'olay', 'hüküm', 'sonuç', 'uyarma', 'kınama', 'cezası',
        'görev', 'eğitici', 'komisyon', 'tarih', 'sayı', 'konu', 'ilgi', 'gereği', 'dağıtım', 'yerlerine',
        'olur', 'rica', 'ederim', 'imza', 'imzası', 'imzalıdır', 'imzalanmıştır', 'mühür', 'ek', 'eki',
        'terfi', 'genelge', 'bilgi', 'savunma', 'iddia', 'delil', 'deliller', 'gerekçe', 'zarar', 'gören',
        'suç', 'suçtan', 'suça', 'sürüklenen', 'mahkumiyet', 'mahkûmiyet', 'tutanak', 'rapor', 'evrak',
        'sözleşme', 'daha', 'çok', 'yine', 'hem', 'buna', 'bütün', 'diğer', 'aynı', 'farklı', 'mevcut',
        'şeklinde', 'nedeni', 'husus', 'hususu', 'konusu', 'resmi', 'yasal', 'kesin', 'basit', 'yazılı',
        'sözlü', 'süre', 'içinde', 'içerisinde', 'dışı', 'yasa', 'kanun', 'madde', 'fıkra', 'bent', 'sayfa',
        'sıra', 'kurul', 'heyeti', 'huzurunda', 'önünde', 'yemin', 'yemini', 'adresi', 'adresinde', 'adres',
        'sicil', 'sicili', 'numarası', 'vergi', 'kimlik', 'tc', 'tckn', 'vkn', 'yürürlük', 'kaldırılan',
        'verilmesi', 'olmadığına', 'yer', 'yok', 'var', 'evet', 'hayır', 'tamam', 'hazır', 'geldi',
        'gelmedi', 'dinlendi', 'bitti', 'yazıldı', 'aynen', 'müteşekkil', 'yargılama', 'hukuku', 'usul'
    ]);

    const SINGLE_TOKEN_STOP = new Set([
        ...STRICT_ROLE_LEGAL_STOP,
        // Aylar, günler, renkler, sıfatlar, sıra ekleri, 81 il ve büyük ilçeler:
        // Tekil varyant yayılımında korunur; 2+ kelimeli tam insan adlarını ("Ali KARA", "Aydın YILMAZ") ENGELLEMEZ!
        'ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık',
        'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi', 'pazar',
        'kara', 'beyaz', 'yeşil', 'kırmızı', 'mavi', 'sarı', 'siyah', 'büyük', 'küçük', 'yeni', 'eski', 'ilk', 'son', 'genel', 'özel',
        'birinci', 'ikinci', 'üçüncü', 'dördüncü', 'beşinci', 'inci', 'ıncı', 'uncu', 'üncü',
        ...TR_PROVINCES, ...TR_DISTRICTS_STOP
    ]);

    const LEGAL_ABBREV_SET = new Set([
        'T.C', 'TC', 'UYAP', 'CMK', 'TCK', 'HMK', 'İYUK', 'TTK', 'TBK', 'İİK', 'DMK', 'TMK', 'KTK', 'KVKK',
        'TBMM', 'HSK', 'AYM', 'BAM', 'CBS', 'SGK', 'PTT', 'KEP', 'IBAN', 'TCKN', 'VKN', 'MERSİS',
        'SEGBİS', 'SSÇ', 'KOM', 'TEM', 'BYLOCK', 'HAGB', 'KHK', 'D.İŞ', 'AV', 'İKM', 'İ.K.M', 'Z.K',
        'A.Ş', 'LTD', 'ŞTİ', 'AİHM', 'ECHR', 'OHAL', 'FETÖ', 'PKK', 'PDY', 'CGNAT', 'IMEI', 'GSM',
        'YARGITAY', 'DANIŞTAY', 'SAYIŞTAY', 'TÜİK', 'BTK', 'MİT', 'EGM', 'JGK', 'ADALET', 'BAKANLIĞI',
        'MAHKEMESİ', 'BAŞSAVCILIĞI', 'BAŞKANLIĞI', 'MÜDÜRLÜĞÜ', 'KOMİSYONU', 'BÜROSU', 'DAİRESİ',
        'TÜRKİYE', 'DEVLET', 'MEMURLARI', 'KANUNU', 'CEZA', 'HUKUK', 'İNFAZ', 'ASLİYE', 'AĞIR',
        'BİLİŞİM', 'SİSTEMİ', 'AÇIK', 'KAPALI', 'MÜDAFAİ', 'MÜDAFİ', 'MÜDAFİİ', 'VEKİLİ', 'SANIK', 'TANIK',
        'MÜŞTEKİ', 'MAĞDUR', 'KATILAN', 'DAVACI', 'DAVALI', 'ŞÜPHELİ', 'HAKİM', 'HÂKİM', 'SAVCI',
        'KATİP', 'KÂTİP', 'BAŞKAN', 'ÜYE', 'BİLİRKİŞİ', 'MUHAKKİK', 'İSTİNAF', 'TEMYİZ', 'GEREĞİ',
        'DÜŞÜNÜLDÜ', 'SORULDU', 'İDDİA', 'MAKAMI', 'İTİRAZ', 'DAĞITIM', 'YERLERİNE', 'YAZIŞMA',
        'ZARAR', 'GÖREN', 'SAVUNMA', 'GEREKÇE', 'HÜKÜM', 'DELİLLER', 'KARAR', 'ESAS', 'SAYI', 'TARİH',
        'İMZA', 'SAĞLIK', 'BANKASI', 'ŞİRKETİ', 'POLİS', 'JANDARMA', 'MEMURU', 'NOTER',
        ...TR_PROVINCES.map(trUpper), ...TR_DISTRICTS_STOP.map(trUpper)
    ]);

    // UYAP 1.7 / 1.8 şema alanları — G:\udf 2.752 gerçek adli UDF denetimi (306 benzersiz fieldName)
    const FIELD_SCHEMA_MAP = [
        { rx: /^(?:adiSoyadi|tarafAdiSoyadi|sanikAdiSoyadi|saniginAdiSoyadi|supheliAdiSoyadi|mustekiAdiSoyadi|mustekiSanikAdiSoyadi|magdurAdiSoyadi|maktulAdiSoyadi|tanikAdiSoyadi|davaciAdiSoyadi|davaliAdiSoyadi|davaci_KarsiDavaliAdiSoyadi|davali_KarsiDavaciAdiSoyadi|katilanAdiSoyadi|mudahilAdiSoyadi|borcluAdiSoyadi|alacakliAdiSoyadi|tarafVekiliAdSoyad|sanikVekiliAdSoyad|vekilAdiSoyadi|mustekiVekiliAdiSoyadi|mudahilVekiliAdiSoyadi|davaciVekilininAdiSoyadi|davaci_KarsiDavaliVekilinAdiSoyadi|davali_KarsiDavaciVekilinAdiSoyadi|mudafiAdiSoyadi|baskanAdiSoyadi|uyeAdiSoyadi\w*|cSavcisiAdiSoyadi|savciAdiSoyadi|katipAdiSoyadi|hakimAdiSoyadi|nHakimAdiSoyadi|bilirkisiAdiSoyadi|mubasirAdiSoyadi|imzalayanAdiSoyadi|ilgiliKisi|istBasvIlgiliKisi|geldigiYerKisi|imza|SANIK|SANIK\/\(LAR\)|MÜŞTEKİ\/\(LER\)|KATILAN\/\(LAR\)|MÜŞTEKİ-\s*SANIK|MAKTUL|C\.\s*SAVCISI|VEK[İI]L[İI]\/\(LER[İI]\)|taraf|adSoyad\d*|borcluAdSoyad\d*|alacakAdSoyad\d*|esAdSoyad|cocukAdiSoyadi|ad|soyad)$/i, type: 'person', label: 'Kişi (UYAP Şablon Alanı)' },
        { rx: /^(?:tarafBabaAdi|tarafAnneAdi|sanikAnneAdi|sanikBabaAdi|mustekiBabaAdi|mudahilBabaAdi|mustekiSanikBabaAdi|mustekiSanikAnneAdi|maktulBabaAdi|supheliAnaAdi|supheliBabaAdi|babaAdi|anneAdi|anaAdi)$/i, type: 'parent', label: 'Anne / Baba Adı (UYAP Alanı)' },
        { rx: /^(?:tarafTcKimlikNo|tcKimlikNo\w*|tc_Kimlik|tckn|kimlikNo|sanikTcKimlikNo|supheliTcKimlikNo|esTcKimlikNo)$/i, type: 'tc', label: 'TC Kimlik No (UYAP Alanı)' },
        { rx: /^(?:tarafDogumTarihi|tarafDogumYeri|sanikDogumTarihi|sanikDogumYeri|mustekiDogumTarihi|mudahilDogumTarihi|mustekiSanikDogumTarihi|mustekiSanikDogumYeri|maktulDogumTarihi|supheliDogumTarihi|supheliDogumYeri|dogumTarihi\w*|dogumYeri\w*|esDogumYeri|cocukDogumTarihi)$/i, type: 'birth', label: 'Doğum Bilgisi (UYAP Alanı)' },
        { rx: /^(?:tarafNufusaKayitli\w*|sanikNufusaKayitli\w*|mustekiSanikNufusaKayitli\w*|supheliNufusaKayitli\w*|nufKayitliOlduguYer|esNufKayOldYer|nufus\w*)$/i, type: 'nufus', label: 'Nüfus Kayıt (UYAP Alanı)' },
        { rx: /^(?:tarafYazismaAdresi|tarafVekiliAdresi|tarafKurumAdresi|tarafIsAdresi|tarafIkametgahAdresi|tarafAdresi|sanikVekiliAdresi|sanikIkametgahAdresi|sanikIsAdresi|mustekiAdresi|mustekiVekiliAdresi|mustekiSanikIkametgahAdresi|mudahilAdresi|davali_KarsiDavaciVekilinAdresi|davaci_KarsiDavaliAdresi|davaci_KarsiDavaliVekilinAdresi|davaciVekilininAdresi|davaciAdresi|kurumAdresi|ikametgahAdresi|tebligatAdresi|supheliAdresi|adres\d*)$/i, type: 'address', label: 'Adres (UYAP Alanı)' },
        { rx: /^(?:cepTel|telefon|telNo|gsmNo)$/i, type: 'phone', label: 'Telefon (UYAP Alanı)' },
        { rx: /^(?:ePosta|eposta|email|kepAdresi)$/i, type: 'email', label: 'E-posta (UYAP Alanı)' },
        { rx: /^(?:plakaNo\w*|aracPlaka\w*)$/i, type: 'plate', label: 'Plaka (UYAP Alanı)' },
        { rx: /^(?:sicilNo\w*|sicilNoHak)$/i, type: 'sicil', label: 'Sicil No (UYAP Alanı)' },
        { rx: /^(?:esyaDefterNumarasi|emanetNo|seriNo)$/i, type: 'doc_reg_no', label: 'Eşya / Emanet / Seri No (UYAP Alanı)' },
        { rx: /^(?:dosyaNo|muhabereNo|esasNo|esasNumarasi|kararNo|kararNumarasi|mahDosyaNo|mahKararNo|degisikIsNo|hazirlikNumarasi|cSavEsasNo|C\.SAVCILIĞI\s+ESAS\s+NO|sorusturmaNo|talimatNo|icraNo|yEsasNo|yKararNo|yargitayEsasNo|yargitayKararNo|istinafEsasNo|istinafKararNo|bozulanEsasNo|bozulmaIlamSayisi|iddianameNo|iddianameNumarasi|iddianameDegNo|kapatilanMahkemeEsasNo|kapatilanMahkemeKararNo|ilgiliCbsYaziSayisi|kod|giyabiTutuklamaMuzekVerenMahkemeninEsas_Degisik_SorguNo)$/i, type: 'case_no', label: 'Dosya / Esas No (UYAP Alanı)' },
        { rx: /^(?:mahkemeAdi|cezaevi|il_Ilce|il_IlceG|ili_Ilcesi|birimAdi|mahBirimAdi|yBirimAdi|gidecegiBirimAdi|gidecegiBirimAdiUstBaslik|ilgiliCbsAdi|ilgiliYargitayDairesiAdi|ilgiliIstinafDairesiAdi|kapatilanMahkemeAdi|evrakinGittigiMahkeme|sucYeri|gorevYeri|kurumu|tarafKurumAdi|kurumAdi|giyabiTutuklamaMuzekVerenMahkemeAdi)$/i, type: 'court_city', label: 'Mahkeme / Kurum / İl (UYAP Alanı)' },
        { rx: /^(?:tarafCinsiyet|sanCinsiyet|musCinsiyet|mudCinsiyet|musSanCinsiyet|cinsiyet|tarafRolu|supheliTarafRolu|yakinligi\d*|esGorevi|cocukMesguliyeti|gorevi|unvani)$/i, type: 'indirect', label: 'Dolaylı Tanımlayıcı (UYAP Alanı)' },
        { rx: /^(?:sucAdi|sucAlanAdi|sucTuru|sucKararTur|cezaTuruAdiSuresi)$/i, type: 'sensitive_text', label: 'Ceza / Suç Bilgisi (m.6)' }
    ];

    const DOTTED_ABBREV_STOP = new Set(['T.C.', 'K.H.', 'Z.K.', 'A.Ş.', 'D.İ.', 'D.İŞ', 'İ.K.', 'M.K.', 'A.V.', 'S.S.', 'B.K.']);

    const COLON_ROLE_KEYS = new Set([
        'müşteki sanıklar', 'müşteki sanık', 'müşteki-sanık', 'müşteki- sanık', 'müşteki/sanık',
        'katılan sanık', 'katılanlar vekili', 'suça sürüklenen çocuklar', 'suça sürüklenen çocuk',
        'suçtan zarar gören', 'cumhuriyet savcısı', 'yazı işleri müdürü', 'disiplin amiri',
        'bulunan hakim', 'bulunan hâkim', 'teknik bilirkişi', 'zabıta', 'zabıt kâtibi', 'zabıt katibi',
        'c. savcısı', 'c savcısı', 'adı ve soyadı', 'adı soyadı', 'adı', 'soyadı',
        'itiraz eden', 'talep eden', 'istinaf eden', 'temyiz eden', 'ihbar eden', 'bilgi için',
        'karşı taraf', 'sanıklar', 'sanık', 'müştekiler', 'müşteki', 'şüpheliler', 'şüpheli',
        'mağdurlar', 'mağdur', 'tanıklar', 'tanık', 'davacılar', 'davacı', 'davalılar', 'davalı',
        'katılanlar', 'katılan', 'müdahiller', 'müdahil', 'vekilleri', 'vekili', 'vekil',
        'müdafiler', 'müdafii', 'müdafi', 'başkan', 'üye', 'hâkim', 'hakim', 'kâtip', 'katip', 'savcı',
        'bilirkişi', 'mübaşir', 'muhakkik', 'borçlular', 'borçlu', 'alacaklılar', 'alacaklı',
        'ssç', 'şikayetçi', 'şikâyetçi', 'başvuran', 'kısıtlı', 'mirasçı', 'kefil', 'vasi', 'kayyım',
        'imzalayan', 'hazırlayan', 'tutuklu', 'hükümlü'
    ]);

    const INLINE_ROLES = [
        'infaz ve koruma memuru', 'yazı işleri müdürü', 'cumhuriyet savcısı', 'disiplin amiri',
        'müşteki sanıklar', 'müşteki sanık', 'suça sürüklenen çocuk', 'suçtan zarar gören',
        'teknik bilirkişi', 'katılan sanık', 'itiraz eden', 'talep eden', 'istinaf eden', 'temyiz eden',
        'sanıklar', 'sanık', 'şüpheliler', 'şüpheli', 'müştekiler', 'müşteki', 'mağdurlar', 'mağdure',
        'mağdur', 'katılanlar', 'katılan', 'müdahiller', 'müdahil', 'tanıklar', 'tanık',
        'davacılar', 'davacı', 'davalılar', 'davalı', 'müdafii', 'müdafi', 'vekili', 'vekil',
        'borçlu', 'alacaklı', 'kısıtlı', 'tutuklu', 'hükümlü', 'ssç', 'çocuk', 'küçük',
        'bilirkişi', 'tercüman', 'uzlaştırmacı', 'stajyer', 'aday', 'muhakkik', 'müfettiş',
        'avukat', 'av.', 'dr.', 'prof.', 'doç.', 'uzm.', 'doktor', 'hekim', 'uzman', 'noter',
        'komiser', 'polis memuru', 'polis', 'jandarma', 'bekçi', 'memuru', 'sayın',
        'i.k.m.', 'z.k.', 'hâkim', 'hakim', 'savcı', 'kâtip', 'katip', 'başkanı', 'başkan', 'üyesi',
        'müdürü', 'yetkilisi', 'temsilcisi', 'şikayetçi', 'şikâyetçi', 'başvuran',
        'sürücüsü', 'sürücü', 'şoförü', 'şoför', 'işleteni', 'maliki', 'kiracı', 'alıcı', 'satıcı',
        'muris', 'mirasçısı', 'mirasçı', 'keşideci', 'ciranta', 'lehtar', 'maktul', 'ölen',
        'muhtar', 'imam', 'vasisi', 'velisi', 'kayyımı', 'kayyumu', 'kefili', 'kefil',
        'eşi', 'kardeşi', 'babası', 'annesi'
    ].sort((a, b) => b.length - a.length);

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
        const cleaned = String(fullName || '').trim().replace(/^(?:Av|Dr|Prof|Doç|Uzm|Stj)\.?\s+/iu, '').trim();
        const parts = cleaned.split(/\s+/).filter(Boolean).map(p => p.replace(/[,.;:]+$/, '')).filter(Boolean);
        const variants = [];
        if (parts.length < 2) return variants;
        const first = parts[0];
        const last = parts[parts.length - 1];
        const fInit = trUpper(first[0]);
        const lInit = trUpper(last[0]);

        // Tekil kelimeler (en az 3 harf ve stopword/il/ay/renk/hukuk terimi olmayan — tekil FP koruması!)
        parts.forEach(pt => {
            if (pt.length < 3 || /\./.test(pt) || /\d/.test(pt)) return;
            const low = trLower(pt);
            if (SINGLE_TOKEN_STOP.has(low) || LEGAL_ABBREV_SET.has(trUpper(pt))) return;
            variants.push({ text: pt, kind: 'token' });
        });

        // Baş harf + soyad (G. TAŞÇI, A. KARA, A.KARA) ve ad + soyad baş harfi (Gökhan T., Ali K.)
        // Soyadı renk/il/ay olsa bile baş harf ile birlikte güvenli şekilde maskelenir!
        if (last.length >= 2 && !/\./.test(last) && !/\d/.test(last) && !STRICT_ROLE_LEGAL_STOP.has(trLower(last))) {
            variants.push({ text: `${fInit}. ${last}`, kind: 'abbr_surname' });
            variants.push({ text: `${fInit}.${last}`, kind: 'abbr_surname' });
        }
        if (first.length >= 3 && !/\./.test(first) && !/\d/.test(first) && !STRICT_ROLE_LEGAL_STOP.has(trLower(first))) {
            variants.push({ text: `${first} ${lInit}.`, kind: 'first_abbr' });
        }
        // 3 kelimeli isimler için A. B. SOYAD, A.B. SOYAD, A.B.SOYAD, İkinciAd SOYAD
        if (parts.length >= 3) {
            const mid = parts[1];
            const mInit = trUpper(mid[0]);
            if (!/\d/.test(mid) && !/\d/.test(last)) {
                variants.push({ text: `${fInit}. ${mInit}. ${last}`, kind: 'abbr_surname' });
                variants.push({ text: `${fInit}.${mInit}. ${last}`, kind: 'abbr_surname' });
                variants.push({ text: `${fInit}.${mInit}.${last}`, kind: 'abbr_surname' });
                if (!STRICT_ROLE_LEGAL_STOP.has(trLower(mid)) && !STRICT_ROLE_LEGAL_STOP.has(trLower(last))) {
                    variants.push({ text: `${mid} ${last}`, kind: 'partial' });
                }
            }
        }
        // Çift baş harf (G. T.) — hukuki kısaltma değilse
        const fl = `${fInit}. ${lInit}.`;
        if (!DOTTED_ABBREV_STOP.has(trUpper(fl))) {
            variants.push({ text: fl, kind: 'initials_pair' });
        }
        return variants;
    }

    // KVKK m.6 Özel Nitelikli Kişisel Veri göstergeleri (7499/2024 değişikliği dahil — Web & CAS birebir 8 kategori)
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

    // Hazır KVKK Profilleri (Web & CAS v3.0 birebir eşit!)
    const PROFILES = {
        adalet_mevzuat: {
            id: 'adalet_mevzuat',
            name: 'Adalet Bakanlığı / Mevzuat İçtihat Standardı (...)',
            desc: 'mevzuat.adalet.gov.tr yayımlanan kararlarla birebir: şahıs, vekil, hâkim/kâtip, sicil, şirket/banka unvanı (A.Ş./Şubesi açık), @hesap/sosyal URL, yevmiye/tesisat/tescil/tapu/şasi/çek seri no, adres, QR ve e-imza "..." ile maskelenir.',
            includeCategories: ['tc', 'vkn', 'passport', 'nufus', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'tech_id', 'verify_qr', 'social_handle', 'doc_reg_no', 'property_id', 'company_bank'],
            placeholderMode: 'ellipsis',
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: false
        },
        yargi: {
            id: 'yargi',
            name: 'Yargıtay / Emsal / AYM Standardı',
            desc: 'Tüm şahıslar, taraflar, hâkim/savcı/kâtip, sicil, iletişim, IBAN, plaka, adres, doğum, soybağı, tapu/şasi/ehliyet, @hesap, yevmiye/tesisat no, doğrulama kodu/QR, filigran ve e-imza temizlenir.',
            includeCategories: ['tc', 'vkn', 'passport', 'nufus', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'tech_id', 'verify_qr', 'case_no', 'social_handle', 'doc_reg_no', 'property_id'],
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: false
        },
        tam: {
            id: 'tam',
            name: 'Tam Anonimleştirme (KVKK m.3/1-ç)',
            desc: 'Yargıtay standardı + Mahkeme/kurum/şehir adları, tüm dosya/esas/karar numaraları, sosyal medya, tapu/araç/belge numaraları, teknik kimlikler ve meta veriler gizlenir.',
            includeCategories: ['tc', 'vkn', 'passport', 'nufus', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'case_no', 'tech_id', 'court_city', 'verify_qr', 'social_handle', 'doc_reg_no', 'property_id'],
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: true
        },
        disiplin: {
            id: 'disiplin',
            name: 'İdari / Disiplin / Personel Yazısı',
            desc: 'Muhakkik, İ.K.M., Z.K., Yazı İşleri Müdürü, Disiplin Amiri, Sayın hitaplı personel adları, parantez içi sicil, haberci kodu ve disiplin dosya no.',
            includeCategories: ['tc', 'vkn', 'passport', 'phone', 'email', 'iban', 'plate', 'person', 'parent', 'birth', 'address', 'sicil', 'case_no', 'tech_id', 'court_city', 'verify_qr', 'doc_reg_no'],
            stripWatermark: true,
            stripVerifyAndQr: true,
            stripSignatures: true,
            stripCourtCity: true
        },
        yayin_hizli: {
            id: 'yayin_hizli',
            name: 'Hızlı Temizlik (Doğrudan Tanımlayıcılar)',
            desc: 'TCKN, VKN, IBAN, telefon, e-posta/KEP, plaka, tapu/araç no, adres, sicil, doğrulama kodu/QR ve filigran gizlenir; mahkeme ve esas no korunur.',
            includeCategories: ['tc', 'vkn', 'passport', 'phone', 'email', 'iban', 'plate', 'address', 'sicil', 'verify_qr', 'property_id'],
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
        return /[a-zA-Z0-9çğıöşüÇĞİÖŞÜâîûÂÎÛ]/.test(ch);
    }

    function isUpperTr(ch) {
        if (!ch) return false;
        return /[A-ZÇĞİÖŞÜÂÎÛ]/.test(ch);
    }

    function isAllCapsTurkish(s) {
        const letters = String(s || '').replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜâîûÂÎÛ]/g, '');
        return letters.length >= 2 && letters === trUpper(letters);
    }

    function isPlausiblePersonName(name) {
        let clean = String(name || '').trim().replace(/^[,.;:()\[\]"'“”‘’\-–]+|[,.;:()\[\]"'“”‘’\-–]+$/g, '');
        clean = clean.replace(/^(?:Av|Dr|Prof|Doç|Uzm|Stj)\.?\s+/iu, '').trim();
        if (!clean || clean.length < 3 || clean.length > 72) return false;
        if (/\d/.test(clean)) return false;
        if (INSTITUTION_STOP_RX.test(clean)) return false;
        const parts = clean.split(/\s+/).filter(Boolean);
        if (parts.length < 1 || parts.length > 4) return false;
        if (parts.length === 1) {
            if (clean.length < 3) return false;
            if (SINGLE_TOKEN_STOP.has(trLower(clean))) return false;
            if (LEGAL_ABBREV_SET.has(trUpper(clean))) return false;
            return /^[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüA-ZÇĞİÖŞÜâîûÂÎÛ\-]{2,}$/u.test(clean);
        }
        if (parts.every(p => STRICT_ROLE_LEGAL_STOP.has(trLower(p.replace(/[.,]/g, ''))))) return false;
        if (!isUpperTr(parts[0][0])) return false;
        if (parts.every(p => LEGAL_ABBREV_SET.has(trUpper(p.replace(/\./g, ''))))) return false;
        // 2+ kelimeli tam adlarda ("Ali KARA", "Aydın YILMAZ", "Av. Elif AYDIN") en az 1 gerçek ad/soyad kelimesi yeterli!
        const realWords = parts.filter(p => !STRICT_ROLE_LEGAL_STOP.has(trLower(p.replace(/[.,]/g, ''))) && !LEGAL_ABBREV_SET.has(trUpper(p.replace(/\./g, '')))).length;
        return realWords >= 1;
    }

    function trimTrailingStopwords(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        while (parts.length > 1 && (STRICT_ROLE_LEGAL_STOP.has(trLower(parts[parts.length - 1].replace(/[.,;:!?]+$/, ''))) || /^[.,;:!?\-–]+$/.test(parts[parts.length - 1]))) {
            parts.pop();
        }
        while (parts.length > 1 && STRICT_ROLE_LEGAL_STOP.has(trLower(parts[0].replace(/[.,;:!?]+$/, '')))) {
            parts.shift();
        }
        return parts.join(' ').replace(/[,.;:]+$/, '').trim();
    }

    function smartJoinFieldParts(parts) {
        let acc = '';
        for (const raw of parts) {
            const s = String(raw || '');
            if (!s) continue;
            if (acc && !/\s$/.test(acc) && !/^[\s,.;:)\]/]/.test(s) && !/[/\-]$/.test(acc)) acc += ' ';
            acc += s;
        }
        return acc;
    }

    function isInsideExistingMask(fullText, start, end) {
        const prevOpen = fullText.lastIndexOf('[', start);
        if (prevOpen < 0) return false;
        const prevClose = fullText.lastIndexOf(']', start);
        if (prevClose > prevOpen) return false;
        const nextClose = fullText.indexOf(']', end - 1);
        if (nextClose < 0) return false;
        const span = fullText.slice(prevOpen, nextClose + 1);
        return /^\[[A-ZÇĞİÖŞÜ0-9/.\s\-]+GİZLENDİ\]$/.test(span);
    }

    function isNumericIdToken(orig) {
        return /^(?:\+90|0|\d|TR\s*\d)/i.test(orig) && /^\+?[\d\s.\-]+$/.test(orig.replace(/^TR/i, '').trim());
    }

    function findMatchRange(fullText, orig, searchStart, opts, cached) {
        if (!fullText || !orig || searchStart >= fullText.length) return null;
        const requireUpperStart = Boolean(opts && opts.requireUpperStart);
        const skipInsideMask = !opts || opts.skipInsideMask !== false;
        const numericId = isNumericIdToken(orig);

        const lowFull = cached && cached.low !== undefined ? cached.low : trLower(fullText);
        const lowOrig = trLower(orig);
        const haystacks = [[lowFull, lowOrig]];

        const useFold = /[a-zA-ZçğıöşüÇĞİÖŞÜâîûÂÎÛ]/.test(orig) && !/^[A-ZÇĞİÖŞÜÂÎÛ]\.\s*[A-ZÇĞİÖŞÜÂÎÛ]\.$/.test(orig.trim());
        if (useFold) {
            const ff = cached && cached.fold !== undefined ? cached.fold : foldTurkish(fullText);
            const fo = foldTurkish(orig);
            if (ff.length === fullText.length && fo.length === orig.length && fo !== lowOrig) {
                haystacks.push([ff, fo]);
            }
        }

        for (const [lowerFull, lowerOrig] of haystacks) {
            if (lowerFull.length !== fullText.length && haystacks.length > 0 && lowerFull === lowFull) {
                // Türkçe İ küçültme bazı ortamlarda 2 char üretirse doğrudan orijinal-uzunluk eşlemesini koru
            }
            let pos = searchStart;
            while (pos < lowerFull.length) {
                const idx = lowerFull.indexOf(lowerOrig, pos);
                if (idx === -1) break;
                const start = idx;
                const end = idx + orig.length;
                if (end > fullText.length) break;
                const prevChar = start > 0 ? fullText[start - 1] : null;
                const nextChar = end < fullText.length ? fullText[end] : null;
                const validBefore = numericId ? (!prevChar || !/\d/.test(prevChar)) : (!prevChar || !isWordChar(prevChar));
                const validAfter = numericId ? (!nextChar || !/\d/.test(nextChar)) : (!nextChar || !isWordChar(nextChar));
                // 25'inci / 1'inci gibi sıra eklerini asla kişi adı varyantı sanma!
                const isOrdinal = start >= 2 && (fullText[start - 1] === '\'' || fullText[start - 1] === '’') && /\d/.test(fullText[start - 2]);
                const okCase = !requireUpperStart || isUpperTr(fullText[start]);
                const inMask = skipInsideMask && isInsideExistingMask(fullText, start, end);
                if (validBefore && validAfter && !isOrdinal && okCase && !inMask) return { start, end };
                pos = idx + 1;
            }
        }
        return null;
    }

    const belgeYorumlari = (kok) => { const C = window.UkiCore; return C && C.bagliYorumlar ? C.bagliYorumlar(kok).map((i) => C.yorumlar.get(i)) : []; };
    /** Meta veri temizliğinde açıklamaları kaldırır; aksi hâlde metnini karartır. Yazan kişinin adı her durumda silinir. */
    function yorumlariKarart(kok, liste, kaldir) {
        const C = window.UkiCore;
        if (!C || !C.bagliYorumlar) return 0;
        let adet = 0;
        C.bagliYorumlar(kok).forEach((id) => {
            if (kaldir) { C.yorumlar.delete(id); adet++; return; }
            const y = C.yorumlar.get(id);
            if (y.kullanici) { y.kullanici = ''; adet++; }
            liste.forEach((it) => {
                const yeni = it.replacement;
                if (!it.original || yeni === undefined || yeni === null || it.original === yeni) return;
                const p = document.createElement('p');
                p.textContent = y.metin || '';
                adet += replaceTextInElement(p, it.original, yeni, true, Boolean(it.requireUpperStart)) || 0;
                y.metin = p.textContent;
            });
        });
        if (kaldir) kok.querySelectorAll('[data-yorum]').forEach((e) => { if (e.attributes.length === 1) e.replaceWith(...e.childNodes); else e.removeAttribute('data-yorum'); });
        return adet;
    }
    function replaceTextInElement(element, orig, rep, includeChrome = true, requireUpperStart = false) {
        if (!element || !orig || rep === undefined || rep === null || orig === rep) return 0;
        let replaceCount = 0;
        const matchOpts = { requireUpperStart, skipInsideMask: true };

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
        while (guard++ < 300) {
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
            const match = findMatchRange(fullText, orig, searchStart, matchOpts);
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
            person: 'initials',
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
            property_id: '[TAPU/ARAÇ/BELGE NO GİZLENDİ]',
            company_bank: '...'
        },

        lastScanResults: [],
        lastSpecialCategories: [],
        lastMetaFindings: [],
        lastProfileId: 'yargi',

        detectSpecialCategories(text) {
            const warnings = [];
            if (!text) return warnings;
            SPECIAL_CATEGORIES.forEach(cat => {
                cat.rx.lastIndex = 0;
                const matches = text.match(cat.rx);
                if (matches && matches.length) {
                    const uniq = Array.from(new Set(matches.map(x => trLower(x)))).slice(0, 6);
                    warnings.push({ id: cat.id, label: cat.label, count: matches.length, samples: uniq });
                }
            });
            return warnings;
        },

        scanDocument(editorEl, customMasks, options) {
            if (!editorEl) return [];
            const opts = options || {};
            const profileId = opts.profileId && PROFILES[opts.profileId] ? opts.profileId : (opts.profileId || 'yargi');
            const profile = PROFILES[profileId] || PROFILES.yargi;
            const enabledSet = opts.includeCategories
                ? new Set(opts.includeCategories)
                : new Set(profile.includeCategories);
            const masks = Object.assign({}, UkiKvkk.defaultMasks, customMasks || {});
            if (profile.placeholderMode === 'ellipsis' && !(customMasks && customMasks._keepCustomLabels)) {
                Object.keys(masks).forEach(k => {
                    masks[k] = k === 'social_handle' ? '@...' : '...';
                });
            }
            // Açıklamalar da UDF paketine yazıldığından belge metniyle birlikte taranır
            const aciklamalar = belgeYorumlari(editorEl);
            const text = [getEditorText(editorEl, true)].concat(aciklamalar.map((y) => (y.kullanici ? y.kullanici + '\n' : '') + (y.metin || ''))).join('\n');
            const textCache = { low: trLower(text), fold: foldTurkish(text) };
            const findings = [];
            const seen = new Set();
            const pseudoMap = new Map();
            const roleCounters = {};

            function nextPseudo(roleHint, fullName) {
                const key = trLower(fullName);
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

            function countOccurrences(needle, requireUpperStart = false) {
                if (!needle) return 0;
                let c = 0, pos = 0, mRange;
                const mOpts = { requireUpperStart, skipInsideMask: false };
                while ((mRange = findMatchRange(text, needle, pos, mOpts, textCache)) !== null && c < 500) {
                    c++;
                    pos = mRange.end;
                }
                return c;
            }

            function addFinding(type, label, original, replacement, source = 'rule', roleHint = '', requirePresent = false, requireUpperStart = false, fieldNodes = null) {
                if (!enabledSet.has(type) && !opts.includeAll) return;
                const cleanOrig = String(original || '').replace(/\s+/g, ' ').trim();
                if (!cleanOrig || cleanOrig.length < 2) return;
                const key = type + ':' + foldTurkish(cleanOrig);
                if (seen.has(key)) {
                    if (fieldNodes && fieldNodes.length) {
                        const ex = findings.find(f => f.type === type && foldTurkish(f.original) === foldTurkish(cleanOrig));
                        if (ex) {
                            ex._fieldNodes = (ex._fieldNodes || []).concat(fieldNodes);
                        }
                    }
                    return;
                }
                const cnt = countOccurrences(cleanOrig, requireUpperStart);
                if (requirePresent && cnt === 0) return;
                seen.add(key);
                const item = {
                    type,
                    label,
                    original: cleanOrig,
                    replacement: replacement || '***',
                    count: Math.max(cnt, 1),
                    source,
                    roleHint: roleHint || '',
                    requireUpperStart: Boolean(requireUpperStart)
                };
                if (fieldNodes && fieldNodes.length) {
                    Object.defineProperty(item, '_fieldNodes', { value: fieldNodes.slice(), writable: true, enumerable: false, configurable: true });
                }
                findings.push(item);
            }

            // ---- 0. UYAP <field fieldName="..."> şema alanlarını doğrudan oku (split-run birleştirme + doğrudan DOM referansı!) ----
            if (editorEl.querySelectorAll) {
                const fieldNodes = Array.from(editorEl.querySelectorAll('[data-field-name]'));
                const groupedFields = new Map();
                fieldNodes.forEach(el => {
                    const fn = el.getAttribute('data-field-name') || '';
                    if (!fn) return;
                    const txt = el.textContent || '';
                    if (!txt.trim()) return;
                    const p = el.closest ? (el.closest('p, td, th, li') || editorEl) : editorEl;
                    const pIdx = p.parentElement && p.parentElement.children ? Array.prototype.indexOf.call(p.parentElement.children, p) : -1;
                    const gKey = fn + '::' + (p.getAttribute ? (p.getAttribute('data-fli') || '') : '') + '::' + pIdx;
                    if (!groupedFields.has(gKey)) groupedFields.set(gKey, { fn, parts: [], els: [] });
                    groupedFields.get(gKey).parts.push(txt);
                    groupedFields.get(gKey).els.push(el);
                });
                groupedFields.forEach(({ fn, parts, els }) => {
                    // Bölünmüş-run parçalarını akıllı boşlukla birleştir ("Av."+"Ali"+"YILMAZ" -> "Av. Ali YILMAZ")
                    const rawJoined = smartJoinFieldParts(parts);
                    const val = rawJoined.replace(/\s+/g, ' ').trim();
                    if (val.length < 2) return;
                    const mapHit = FIELD_SCHEMA_MAP.find(m => m.rx.test(fn));
                    if (!mapHit) return;
                    if (mapHit.type === 'person') {
                        const cleanName = trimTrailingStopwords(val.replace(/\s+\d{4,7}$/, ''));
                        if (cleanName.length >= 3 && isPlausiblePersonName(cleanName)) {
                            const roleHint = /sanik/i.test(fn) ? 'Sanık' : /supheli/i.test(fn) ? 'Şüpheli' : /vekil/i.test(fn) ? 'Vekil' : /hakim|baskan|uye/i.test(fn) ? 'Hâkim' : /savci/i.test(fn) ? 'Savcı' : /katip/i.test(fn) ? 'Kâtip' : 'Taraf';
                            addFinding('person', mapHit.label, cleanName, personReplacement(cleanName, roleHint), 'schema', roleHint, false, false, els);
                        }
                    } else if (mapHit.type === 'parent') {
                        addFinding('parent', mapHit.label, val, masks.parent === 'initials' ? maskNameInitials(val) : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]'), 'schema', '', false, false, els);
                    } else if (mapHit.type === 'tc') {
                        addFinding('tc', mapHit.label, val, masks.tc, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'birth') {
                        addFinding('birth', mapHit.label, val, masks.birth, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'nufus') {
                        addFinding('nufus', mapHit.label, val, masks.nufus, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'address') {
                        if (/[A-Za-zÇĞİÖŞÜçğıöşü0-9]{2,}/.test(val)) {
                            addFinding('address', mapHit.label, val, masks.address, 'schema', '', false, false, els);
                        }
                    } else if (mapHit.type === 'phone') {
                        addFinding('phone', mapHit.label, val, masks.phone, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'email') {
                        addFinding('email', mapHit.label, val, masks.email, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'plate') {
                        addFinding('plate', mapHit.label, val, masks.plate, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'sicil') {
                        addFinding('sicil', mapHit.label, val, masks.sicil, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'doc_reg_no') {
                        addFinding('doc_reg_no', mapHit.label, val, masks.doc_reg_no, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'case_no') {
                        addFinding('case_no', mapHit.label, val, masks.case_no, 'schema', '', false, false, els);
                    } else if (mapHit.type === 'court_city' && enabledSet.has('court_city')) {
                        addFinding('court_city', mapHit.label, val, masks.court_city, 'schema', '', false, false, els);
                    }
                });
            }

            let m;

            // ---- 1. TC / Yabancı Kimlik Numaraları (Mod10/Mod11 + etiketli + formatlı) ----
            const tcRx = /(?:(?:T\.?C\.?\s*(?:K[İI]ML[İI]K)?|TCKN|YABANCI\s+K[İI]ML[İI]K)\s*(?:NO|NUMARASI)?\s*[:.\s-]*)?([1-9]\d{10})(?!\d)/gi;
            while ((m = tcRx.exec(text)) !== null) {
                const digits = m[1];
                if (isValidTcKimlik(digits) || /TC|TCKN|K[İI]ML[İI]K/i.test(m[0])) {
                    addFinding('tc', digits.startsWith('99') ? 'Yabancı Kimlik No' : 'TC Kimlik No', digits, masks.tc);
                }
            }
            const formattedTc = text.match(/\b[1-9]\d{2}[\s.-]\d{3}[\s.-]\d{2}[\s.-]\d{2}\b/g) || [];
            formattedTc.forEach(raw => {
                const d = raw.replace(/\D/g, '');
                if (d.length === 11 && isValidTcKimlik(d)) addFinding('tc', 'TC Kimlik No', raw, masks.tc);
            });

            // ---- 2. VKN / SGK / MERSİS / Pasaport / Ehliyet / Nüfus Kayıt (Cilt, Hane, BSN, Aile Sıra) ----
            const vknRx = /\b(?:VKN|VERG[İI]\s*(?:K[İI]ML[İI]K)?\s*(?:NO|NUMARASI)?|SGK\s*(?:S[İI]C[İI]L)?\s*(?:NO)?|MERS[İI]S\s*(?:NO)?)\s*[:.\s-]*([0-9]{10,16})\b/gi;
            while ((m = vknRx.exec(text)) !== null) {
                addFinding('vkn', 'Vergi / SGK / MERSİS No', m[1], masks.vkn);
            }
            const passRx = /\b(?:PASAPORT\s*(?:NO|NUMARASI)?|(?:K[İI]ML[İI]K|C[ÜU]ZDAN)\s*SER[İI]\s*(?:NO|NUMARASI)?|(?:S[ÜU]R[ÜU]C[ÜU]\s+BELGES[İI]|EHL[İI]YET)\s*(?:SER[İI]|NO|NUMARASI))\s*[:.\s-]*([A-Z0-9-]{5,14})\b/giu;
            while ((m = passRx.exec(text)) !== null) {
                addFinding('passport', 'Pasaport / Kimlik / Ehliyet Seri No', m[1], masks.passport);
            }
            const nufusRx = /\b((?:C[İI]LT|HANE|BSN|A[İI]LE\s+SIRA|B[İI]REY\s+SIRA|SIRA)\s*(?:NO)?\s*[:.]\s*\d+(?:\s*[-,;/|]?\s*(?:C[İI]LT|HANE|BSN|A[İI]LE\s+SIRA|B[İI]REY\s+SIRA|SIRA)\s*(?:NO)?\s*[:.]\s*\d+)*)/giu;
            while ((m = nufusRx.exec(text)) !== null) {
                addFinding('nufus', 'Nüfus Kayıt Bilgisi', m[1], masks.nufus);
            }
            const nufusInlineRx = /\b((?:C[İI]LT|HANE|BSN)\s*(?:NO)?\s*[:.\s-]\s*\d{1,5}(?:\s*[-,;/|]?\s*(?:A[İI]LE\s+SIRA|B[İI]REY\s+SIRA|SIRA|HANE|BSN|C[İI]LT)\s*(?:NO)?\s*[:.\s-]\s*\d{1,5})*)/giu;
            while ((m = nufusInlineRx.exec(text)) !== null) {
                if (/(?:HANE|C[İI]LT|BSN)/i.test(m[1]) && (m[1].includes(':') || /\s(?:HANE|A[İI]LE|B[İI]REY|SIRA|BSN)/i.test(m[1])))
                    addFinding('nufus', 'Nüfus Kayıt Bilgisi', m[1], masks.nufus);
            }
            const nufusKayitliRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]+(?:\s*\/\s*[A-ZÇĞİÖŞÜ][a-zçğıöşü]+)?\s+nüfus(?:una|a)\s+kayıtlı)/giu;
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
            const acctRx = /\b(?:HESAP\s*(?:NO|NUMARASI)|MÜŞTERİ\s*(?:NO|NUMARASI)|KART\s*(?:NO|NUMARASI))\s*[:.\s-]*([A-Z0-9-]{6,22})\b/giu;
            while ((m = acctRx.exec(text)) !== null) {
                addFinding('iban', 'Banka Hesap / Kart No', m[1], masks.iban);
            }
            const cardRx = /\b(?:\d{4}[\s-]){3}\d{4}\b/g;
            (text.match(cardRx) || []).forEach(cc => {
                if (isValidLuhn(cc)) addFinding('iban', 'Kredi / Banka Kartı No', cc, masks.iban);
            });

            // ---- 6. Araç Plakaları (Türkçe \b uyumlu bağlam penceresi + kanun/birim FP korumalı) ----
            const plateKwRx = /(?<![A-Za-zÇĞİÖŞÜçğıöşü])(?:plak(?:a|alı|ası|aya|adan|ada|alar|aları)|araç|arac[ıi]|dorse|çekici|römork|otomobil|kamyon|motosiklet|minibüs|tır)(?![A-Za-zÇĞİÖŞÜçğıöşü])/iu;
            const plateRx = /\b(?:0[1-9]|[1-7]\d|8[01])[\s-]?[A-ZÇĞİÖŞÜa-zçğıöşü]{1,3}[\s-]?\d{2,4}\b/g;
            while ((m = plateRx.exec(text)) !== null) {
                const pl = m[0].trim();
                const hasSep = /[\s-]/.test(pl);
                const isUpper = pl === trUpper(pl);
                const before = text.slice(Math.max(0, m.index - 45), m.index);
                const after = text.slice(m.index + pl.length, m.index + pl.length + 45);
                const nearPlateKw = plateKwRx.test(before) || plateKwRx.test(after);
                const mid = (pl.match(/[A-ZÇĞİÖŞÜa-zçğıöşü]+/) || [''])[0];
                const midUp = trUpper(mid);

                if (/^(?:TL|KM|CM|MM|GR|KG|NO|VD|MD|EN|AY|IS|VE|DE|DA|SS|BS|TCK|CMK|HMK|İYUK|TMK|TBK|İİK|KTK|DMK|TTK|AYM|BAM|CBS|RG|SSÇ|UYAP|SGK|PTT|VKN|TCKN|IBAN|KHK|CGK|HD|CD|CG)$/.test(midUp)) continue;
                if (/^\s*(?:TL|EUR|USD|GÜN|AY|YIL|SAAT|DAKİKA|SAYILI|MADDE|FIKRA|BENT|KİŞİ|ADET|GRAM|KG|METRE|CM|MM|KM|PROMİL)/i.test(after)) continue;
                if (!nearPlateKw) {
                    if (!hasSep || !isUpper) continue;
                    if (/^(?:E|K|D|H|İ|I|S|B|A)$/.test(midUp) && !/^\s*(?:NOLU|NUMARALI)/i.test(after)) continue;
                }
                addFinding('plate', 'Araç Plakası', pl, masks.plate);
            }

            // ---- 7. Dosya / Esas / Karar / Yakalama / Disiplin Numaraları ----
            const caseNoRx = /\b(?:19|20)\d{2}\s*\/\s*\d{1,6}(?:\s+(?:Esas|ESAS|E\.|Karar|KARAR|K\.|D\.?\s*[İI][şŞ]|Sor\.?|Soruşturma|Muh\.?|Disiplin|DİSİPLİN|Talimat|TALİMAT|İcra|İCRA|Yakalama|Değ\.?\s*[İI][şŞ]|İnfaz|Hazırlık|Bakanlık\s+Muh\.?|sayılı))?\b/g;
            while ((m = caseNoRx.exec(text)) !== null) {
                const val = m[0].trim();
                const prevChar = m.index > 0 ? text[m.index - 1] : '';
                if (prevChar === '/' || prevChar === '.') continue;
                addFinding('case_no', 'Dosya / Esas / Karar No', val, masks.case_no);
            }
            const refNoRx = /\bE\.\s*\d{6,10}-\d{3}\.\d{2}\.\d{2}-\d{3}\/\d{3,6}\b/g;
            (text.match(refNoRx) || []).forEach(r => addFinding('case_no', 'Resmî Yazı Sayısı (EBYS)', r, masks.case_no));

            // ---- 8. Teknik Kimlikler (USER ID, IMEI, IMSI, ICCID, IP, MAC, GPS, PTT/Barkod) ----
            const techRx = /\b(?:USER\s*ID|IMEI|IMSI|ICCID|MAC\s*ADRES[İI]|IP\s*ADRES[İI]|PTT\s*(?:BARKOD|GÖNDERİ)\s*(?:NO|KODU)?|BARKOD\s*(?:NO|KODU)|SER[İI]\s*(?:NO|NUMARASI))\s*[:.\s-]*([A-Z0-9.:_-]{4,24})/giu;
            while ((m = techRx.exec(text)) !== null) {
                addFinding('tech_id', 'Teknik Kimlik / ID', m[1], masks.tech_id);
            }
            const userIdPreRx = /\b(\d{4,10})\s+USER\s+ID\b/gi;
            while ((m = userIdPreRx.exec(text)) !== null) {
                addFinding('tech_id', 'ByLock / Sistem USER ID', m[1], masks.tech_id);
            }
            const ipRx = /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g;
            (text.match(ipRx) || []).forEach(ip => addFinding('tech_id', 'IP Adresi', ip, masks.tech_id));
            const macRx = /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g;
            (text.match(macRx) || []).forEach(mac => addFinding('tech_id', 'MAC Adresi', mac, masks.tech_id));
            const gpsRx = /\b[34]\d\.\d{4,7}\s*[,;]\s*[234]\d\.\d{4,7}\b/g;
            (text.match(gpsRx) || []).forEach(g => addFinding('tech_id', 'GPS Koordinatı', g, masks.tech_id));

            // ---- 8b. Tapu / Araç Şasi / Motor / Ruhsat / Silah Seri (property_id) ----
            if (enabledSet.has('property_id')) {
                const adaParselRx = /\b(\d{1,5}\s*ada(?:'?[a-zçğıöşü]+)?\s*[,;/\s]\s*\d{1,5}\s*parsel(?:li|de|i|in|e|ler|lerde)?(?:\s*[,;/\s]\s*\d{1,5}\s*pafta)?|ada\s*[:.\s-]*\d{1,5}\s*[,/;]\s*parsel\s*[:.\s-]*\d{1,5}(?:\s*[,/;]\s*pafta\s*[:.\s-]*[A-Z0-9-]+)?)\b/giu;
                while ((m = adaParselRx.exec(text)) !== null) addFinding('property_id', 'Tapu (Ada / Parsel / Pafta)', m[1].trim(), masks.property_id);
                const paftaRx = /\bpafta\s*(?:no|numarası)?\s*[:.\s-]*([A-Z0-9-]{2,15})\b/giu;
                while ((m = paftaRx.exec(text)) !== null) addFinding('property_id', 'Tapu Pafta No', m[1], masks.property_id);
                const vinRx = /(?<![A-Za-zÇĞİÖŞÜçğıöşü])(?:ŞAS[İI]|SASI|VIN)\s*(?:NO|NUMARASI)?\s*[:.\s-]*([A-HJ-NPR-Z0-9]{11,17})\b/giu;
                while ((m = vinRx.exec(text)) !== null) addFinding('property_id', 'Araç Şasi / VIN No', m[1], masks.property_id);
                const motorRx = /(?<![A-Za-zÇĞİÖŞÜçğıöşü])(?:MOTOR|RUHSAT|S[İI]LAH)\s*(?:SER[İI]\s*)?(?:NO|NUMARASI)\s*[:.\s-]*([A-Z0-9-]{5,20})\b/giu;
                while ((m = motorRx.exec(text)) !== null) addFinding('property_id', 'Motor / Ruhsat / Silah Seri No', m[1], masks.property_id);
            }

            function detectRoleHint(snippet) {
                const low = trLower(snippet);
                if (/h[aâ]kim|başkan|üye/.test(low)) return 'Hâkim';
                if (/savc[ıi]/.test(low)) return 'Savcı';
                if (/k[aâ]tip|mübaşir/.test(low)) return 'Kâtip';
                if (/müşteki|mağdur|katılan|şikayetçi|şikâyetçi|zarar\s+gören/.test(low)) return 'Mağdur';
                if (/san[ıi]k|şüpheli|tutuklu|hükümlü|ssç/.test(low)) return 'Sanık';
                if (/tan[ıi]k/.test(low)) return 'Tanık';
                if (/vekil|müdafi|av\./.test(low)) return 'Vekil';
                if (/davac[ıi]/.test(low)) return 'Davacı';
                if (/daval[ıi]/.test(low)) return 'Davalı';
                return 'Kişi';
            }

            // ---- 9. Şahıs İsimleri (6 Katmanlı Türkçe Adli NER — Türkçe İ/I/ı/i/â/î/û + tireli soyad duyarlı!) ----
            // 9.1 İki noktalı form satırları
            const colonLineRx = /^(\s*)([^:\t\n]{2,34}?)\s*[:\t]\s*([A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ.\-]+(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ.\-]+){1,3})(?:\s*\(?\s*([1-9]\d{3,6})\s*\)?)?/gm;
            while ((m = colonLineRx.exec(text)) !== null) {
                const labelNorm = trLower(m[2]).replace(/\s+/g, ' ').trim();
                if (!COLON_ROLE_KEYS.has(labelNorm)) continue;
                const rawName = trimTrailingStopwords(m[3].replace(/\s+\d{4,7}$/, ''));
                if (rawName.length >= 3 && isPlausiblePersonName(rawName)) {
                    const roleHint = detectRoleHint(labelNorm);
                    addFinding('person', 'Taraf / Heyet / Görevli', rawName, personReplacement(rawName, roleHint), 'rule', roleHint);
                }
                if (m[4]) addFinding('sicil', 'Sicil Numarası', m[4], masks.sicil);
            }

            // 9.2 Metin içi rol + BÜYÜK-HARF duyarlı isim
            const namePartRx = /^\s+(?:[Aa][Vv]\.?\s+)?([A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ\-]{1,22}(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ\-]{1,22}){1,2})(?=\s|\(|[’'.,;:!?]|$)/u;
            const lowTextChars = [];
            const origIdxMap = [];
            for (let ci = 0; ci < text.length; ci++) {
                const lc = trLower(text[ci]);
                for (let li = 0; li < lc.length; li++) {
                    lowTextChars.push(lc[li]);
                    origIdxMap.push(ci);
                }
            }
            const safeLowText = lowTextChars.join('');
            const roleEscaped = INLINE_ROLES.map(r => r.replace(/\./g, '\\.')).join('|');
            const roleFindRx = new RegExp('(?:^|[^a-zçğıöşüâîû])(' + roleEscaped + ')(?=\\s)', 'g');
            let rm;
            while ((rm = roleFindRx.exec(safeLowText)) !== null) {
                const roleWord = rm[1];
                const lowEnd = rm.index + rm[0].length;
                const origEnd = lowEnd < origIdxMap.length ? origIdxMap[lowEnd] : text.length;
                const tail = text.slice(origEnd, origEnd + 95);
                const nm = namePartRx.exec(tail);
                if (!nm) continue;
                const candidate = trimTrailingStopwords(nm[1]);
                const words = candidate.split(/\s+/);
                if (words.length >= 2 && isPlausiblePersonName(candidate)) {
                    const lastW = words[words.length - 1];
                    if (isAllCapsTurkish(lastW) || /^[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû\-]{2,}$/.test(lastW)) {
                        const rHint = detectRoleHint(roleWord);
                        addFinding('person', 'Metin İçi Şahıs Adı', candidate, personReplacement(candidate, rHint), 'rule', rHint);
                    }
                }
            }

            // 9.3 Kesme işaretli Türk Ad SOYAD'ı (veya Title Case + apostrof)
            const aposNameRx = /(?:^|[^a-zA-ZçğıöşüÇĞİÖŞÜâîûÂÎÛ])([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18}(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18})?\s+[A-ZÇĞİÖŞÜÂÎÛ\-]{2,22})(?=\s*['’](?:n[ıiuü]n|y[ae]|d[ae]n?|t[ae]n?|l[ae]|yl[ae]|[ıiuü]n|[ae]|[ıiuü])(?:[^a-zA-ZçğıöşüÇĞİÖŞÜâîûÂÎÛ]|$))/gu;
            while ((m = aposNameRx.exec(text)) !== null) {
                const candidate = trimTrailingStopwords(m[1]);
                if (candidate.split(/\s+/).length >= 2 && isPlausiblePersonName(candidate)) {
                    addFinding('person', 'Şahıs Adı (Ekli Kullanım)', candidate, personReplacement(candidate, 'Kişi'));
                }
            }

            // 9.4 Parantez içi sicil numaralı şahıs adı: "Ahmet YILMAZ (123456)"
            const parenSicilRx = /(?:^|[^a-zA-ZçğıöşüÇĞİÖŞÜâîûÂÎÛ])([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18}(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18})?\s+[A-ZÇĞİÖŞÜÂÎÛ\-]{2,22})\s*(?:[-–]\s*[A-ZÇĞİÖŞÜ.\s]{2,14})?\(\s*(?:[^0-9)]{0,12}[-–]?\s*)?([1-9]\d{3,6})\s*\)/gu;
            while ((m = parenSicilRx.exec(text)) !== null) {
                const candidate = trimTrailingStopwords(m[1]);
                if (candidate.split(/\s+/).length >= 2 && isPlausiblePersonName(candidate)) {
                    addFinding('person', 'Personel / Şahıs Adı', candidate, personReplacement(candidate, 'Personel'));
                }
                addFinding('sicil', 'Sicil Numarası', m[2], masks.sicil);
            }

            // 9.5 Çoğul bağlaçlı isimler ("sanıklar Ahmet ve Mehmet")
            const dualRx = /(?:Müşteki\s+sanıklar?|Sanıklar?|Davacılar?|Davalılar?|Müştekiler?|Katılanlar?|Tanıklar?|Taraflar)\s+([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{2,})\s+ve\s+([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{2,})/giu;
            while ((m = dualRx.exec(text)) !== null) {
                [m[1], m[2]].forEach(p => {
                    if (isUpperTr(p[0]) && isPlausiblePersonName(p)) addFinding('person', 'Taraf Adı', p, personReplacement(p, 'Taraf'));
                });
            }

            // 9.6 İmza bloğu: "Ad SOYAD" satırı hemen üstünde/altında unvan veya e-imzalıdır
            const signLineRx = /\n\s*([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18}(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18})?\s+[A-ZÇĞİÖŞÜÂÎÛ\-]{2,22})\s*\n\s*(?:Adl[îi]\s+Yargı|Cumhuriyet\s+Savcısı|H[âa]kim|Başkan|Üye|K[âa]tip|Yazı\s+İşleri|Disiplin\s+Amiri|e-imzalıdır)/gu;
            while ((m = signLineRx.exec(text)) !== null) {
                const candidate = trimTrailingStopwords(m[1]);
                if (isPlausiblePersonName(candidate)) {
                    addFinding('person', 'İmzalayan Kişi', candidate, personReplacement(candidate, 'Görevli'));
                }
            }

            // 0.1 UYAP Şablon Editörü GroupName paragraf grupları
            if (editorEl.querySelectorAll) {
                editorEl.querySelectorAll('[data-groupname]').forEach(gp => {
                    const gn = gp.getAttribute('data-groupname') || '';
                    if (!/(?:SANIK|TARAF|SAVCI|VEKIL|MUD|TANIK|MUSTEKI|MAGDUR|KATILAN|DAVACI|DAVALI)/i.test(gn)) return;
                    const line = (gp.textContent || '').replace(/\s+/g, ' ').trim();
                    const gm = /^[^:]{1,34}:\s*([A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ.\-]+(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ.\-]+){1,3})(?:\s*\(?([1-9]\d{3,6})\)?)?/.exec(line);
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

            // 9.7 Tespit edilen tam adların TÜM tekil ad, soyad ve kısaltma varyantlarının yayılımı
            // Tekil kelimeler (kind === 'token') BÜYÜK HARF BAŞLANGICI ŞARTIYLA eşleştirilir ("İNCİ" vs "25'inci", "KARA" vs "kara" koruması!)
            const fullPeople = findings.filter(f => f.type === 'person' && f.original.includes(' ')).map(f => ({ name: f.original, role: f.roleHint, rep: f.replacement }));
            fullPeople.forEach(({ name, role, rep: fullRep }) => {
                buildNameVariants(name).forEach(v => {
                    let vRep;
                    if (masks.person === 'initials') {
                        vRep = v.kind === 'token' ? (trUpper(v.text[0]) + '***') : maskNameInitials(name);
                    } else if (masks.person === 'pseudonym') {
                        vRep = fullRep || nextPseudo(role || 'Kişi', name);
                    } else {
                        vRep = masks.person || '[KİŞİ ADI GİZLENDİ]';
                    }
                    const lbl = v.kind === 'token' ? 'Şahıs Adı / Soyadı (Varyant)' : 'Kısaltılmış İsim (G. SOYAD / Ad S.)';
                    addFinding('person', lbl, v.text, vRep, 'variant', role, true, v.kind === 'token');
                });
            });

            // ---- 10. Anne / Baba Adı (Soybağı — babası/annesi + inline dahil) ----
            const parentLabelRx = /\b(?:BABA\s+ADI|ANNE\s+ADI|ANA\s+ADI)\s*(?:[:\t]|\s+)\s*([A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ]+(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]+){0,1})/gu;
            while ((m = parentLabelRx.exec(text)) !== null) {
                const val = trimTrailingStopwords(m[1]);
                if (val.length >= 2 && !SINGLE_TOKEN_STOP.has(trLower(val))) {
                    addFinding('parent', 'Anne / Baba Adı', val, masks.parent === 'initials' ? maskNameInitials(val) : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]'));
                }
            }
            const parentRoleRx = /\b(?:babası|annesi)\s+(?:olan\s+)?([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{2,}(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜa-zçğıöşüâîûÂÎÛ]{2,})?)/gu;
            while ((m = parentRoleRx.exec(text)) !== null) {
                const val = trimTrailingStopwords(m[1]);
                if (val.length >= 3 && isPlausiblePersonName(val)) {
                    addFinding('parent', 'Anne / Baba Adı', val, masks.parent === 'initials' ? maskNameInitials(val) : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]'));
                }
            }
            const parentRx = /\b([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüA-ZÇĞİÖŞÜâîûÂÎÛ]+(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüA-ZÇĞİÖŞÜâîûÂÎÛ]+)?)\s+(?:ve|ile)\s+([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüA-ZÇĞİÖŞÜâîûÂÎÛ]+(?:\s+[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüA-ZÇĞİÖŞÜâîûÂÎÛ]+)?)\s+(kızı|oğlu|çocuğu|evladı)\b/giu;
            while ((m = parentRx.exec(text)) !== null) {
                if (SINGLE_TOKEN_STOP.has(trLower(m[1])) || SINGLE_TOKEN_STOP.has(trLower(m[2]))) continue;
                const rep = masks.parent === 'initials'
                    ? (maskNameInitials(m[1]) + ' ve ' + maskNameInitials(m[2]) + ' ' + m[3])
                    : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]');
                addFinding('parent', 'Anne / Baba Adı (Soybağı)', m[0], rep);
            }
            const fatherOnlyRx = /\b([A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{2,})\s+(kızı|oğlu)\s*,/gu;
            while ((m = fatherOnlyRx.exec(text)) !== null) {
                if (!SINGLE_TOKEN_STOP.has(trLower(m[1]))) {
                    const rep = masks.parent === 'initials' ? (maskNameInitials(m[1]) + ' ' + m[2]) : (masks.parent || '[ANNE/BABA BİLGİSİ GİZLENDİ]');
                    addFinding('parent', 'Baba Adı (Soybağı)', m[1] + ' ' + m[2], rep);
                }
            }

            // ---- 11. Doğum Tarihi / Yeri (yıl bazlı "1985 doğumlu" + D.T. / D.Y. dahil!) ----
            const birthRx = /\b((?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|(?:19|20)\d{2})(?:\s+[A-ZÇĞİÖŞÜa-zçğıöşü]+)?\s+doğumlu)\b/giu;
            while ((m = birthRx.exec(text)) !== null) addFinding('birth', 'Doğum Tarihi / Yeri', m[1], masks.birth);
            const birthLblRx = /\b(?:DOĞUM\s+TAR[İI]H[İI]|DOĞUM\s+YER[İI]|D\.?\s*T\.?|D\.?\s*Y\.?)\s*(?:[:\t]|\s+)\s*([^\n\r,;]{2,40})/giu;
            while ((m = birthLblRx.exec(text)) !== null) {
                const v = m[1].trim();
                if (/^(?:yeri|tarihi|doğumlu)/i.test(v)) continue;
                if (/\d/.test(v) || /DOĞUM\s+YER[İI]|D\.?\s*Y\.?/i.test(m[0])) addFinding('birth', 'Doğum Bilgisi', v, masks.birth);
            }

            // ---- 12. Adresler (etiketli + tüm gerçek TR adli bitişleri, hukuki atıf korumalı!) ----
            const addrLabelRx = /(?:^|\n)\s*(?:TEBL[İI]GAT\s+ADRES[İI]|İKAMETGAH\s+ADRES[İI]|YAZIŞMA\s+ADRES[İI]|ADRES[İI]?)\s*[:\t]\s*([^\n\r]{8,180})/giu;
            while ((m = addrLabelRx.exec(text)) !== null) addFinding('address', 'Açık Adres', m[1].trim(), masks.address);
            const addrRx = /([A-ZÇĞİÖŞÜ][a-zA-ZçğıöşüÇĞİÖŞÜ0-9\s().,/-]{1,40}?(?:Mah\.|Mahallesi|Cad\.|Caddesi|Sok\.|Sokağı|Sk\.|Bulvarı|Blv\.|Bulv\.|Köyü|Mevkii)[^\n\r;]{3,140}?(?:adresinde\s+(?:oturur|ikamet\s+eder|bulunur|mukim)|[A-ZÇĞİÖŞÜa-zçğıöşü]+\s*\/\s*[A-ZÇĞİÖŞÜÇĞİÖŞÜ]{3,}|(?:İç|Dış)\s+Kapı\s+No\s*[:.]?\s*[0-9A-Za-z/-]+|(?:Daire|Kat|D\.|K\.|Blok)\s*[:.]?\s*[0-9A-Za-z/-]+|PK\s*\d{5}|\b\d{5}\s+[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜa-zçğıöşü]+|No\s*[:.]?\s*\d+(?:\s*[/\-]\s*[0-9A-Za-z]+)?))/giu;
            while ((m = addrRx.exec(text)) !== null) {
                let a = m[1].trim();
                // Rol etiketi veya kanun/madde cümlesi sızmasın
                a = a.replace(/^(?:(?:Sanık|Müşteki|Katılan|Mağdur|Davacı|Davalı|Vekili|Tebligat|İkametgah|Yazışma|Adres[iı]?|Başsavcılığı|Mahkemesi)\s*[:\-]?\s*)+/iu, '').trim();
                const cutLegal = a.search(/\.\s+(?:TCK|CMK|HMK|İYUK|TMK|TBK|İİK|KTK|5237|5271|6100|2918|sayılı|Gereği|HÜKÜM|GEREKÇE)/u);
                if (cutLegal > 8) a = a.slice(0, cutLegal).trim();
                if (a.length >= 10 && !/\b(?:TCK|CMK|HMK|İYUK|5237|5271|6100)\b/.test(a)) {
                    addFinding('address', 'Yerleşim Yeri / Adres', a, masks.address);
                }
            }

            // ---- 13. Sicil & Haberci & Baro Sicil Kodları (4-haneli kanun no FP korumalı!) ----
            const sicilLblRx = /(?:S[İI]C[İI]L\s*(?:NO)?|BARO(?:SU)?\s*S[İI]C[İI]L\s*(?:NO)?|HABERC[İI]|HAK[İI]M|H[ÂA]K[İI]M|K[ÂA]T[İI]P|SAVCI|BAŞKAN|ÜYE|MÜDÜR[ÜU]?)(?:\s*[:\t]|\s+)[^\n\r\d]{0,55}?([a-z]{1,3}\d{5,8}|[1-9]\d{4,6})\b/giu;
            while ((m = sicilLblRx.exec(text)) !== null) {
                const sv = m[1];
                const after = text.slice(m.index + m[0].length, m.index + m[0].length + 18);
                if (/^\s*(?:sayılı|s\.k\.|kanun|tl|lira|adet|gün|ay|yıl)/i.test(after)) continue;
                addFinding('sicil', 'Sicil / Haberci Kodu', sv, masks.sicil);
            }
            // 4-haneli sicil: YALNIZ başlık/sicil etiketi hemen bitişiğinde (5237/6100/5271 kanun numaralarına dokunmaz!)
            const sicil4Rx = /(?:S[İI]C[İI]L\s*(?:NO)?\s*[:\t]\s*|BARO(?:SU)?\s*S[İI]C[İI]L\s*(?:NO)?\s*[:\t]\s*|(?:HAK[İI]M|H[ÂA]K[İI]M|K[ÂA]T[İI]P|SAVCI|BAŞKAN|ÜYE|MÜDÜR[ÜU]?)\s+)([1-9]\d{3})(?!\d)/giu;
            while ((m = sicil4Rx.exec(text)) !== null) {
                const sv = m[1];
                const after = text.slice(m.index + m[0].length, m.index + m[0].length + 18);
                if (/^(?:19|20)\d{2}$/.test(sv) || /^\s*(?:sayılı|s\.k\.|kanun|tarih|yıl|tl|lira|\/)/i.test(after)) continue;
                addFinding('sicil', 'Sicil Numarası', sv, masks.sicil);
            }
            // Unvan ya da ad ile yan yana duran sicil: "Kurul Başkanı 123456 Ayşe YILMAZ", "Zabıt Kâtibi 123456", "Ayşe YILMAZ 123456", "123456 Ayşe YILMAZ"
            const AD = "[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18}(?:[ \\u00a0]+[A-ZÇĞİÖŞÜÂÎÛ][a-zçğıöşüâîû]{1,18}){0,2}[ \\u00a0]+[A-ZÇĞİÖŞÜÂÎÛ]{2,22}(?:-[A-ZÇĞİÖŞÜÂÎÛ]{2,22})?(?![a-zçğıöşüâîûA-ZÇĞİÖŞÜÂÎÛ])";
            const SAYI = "([1-9]\\d{4,6})(?!\\d|[.,/]\\d|\\s*(?:sayılı|TL|₺|lira|adet|gün|ay|yıl|esas|karar|numaralı|m²|km|kişi)(?![a-zçğıöşü]))";
            const adEkle = (ad) => { const a = trimTrailingStopwords(ad || ''); if (a.split(/\s+/).length >= 2 && isPlausiblePersonName(a)) { addFinding('person', 'Personel / Şahıs Adı', a, personReplacement(a, 'Personel')); return true; } return false; };
            const unvanSicilRx = new RegExp("(?<![a-zçğıöşüâîû])(?:başkan|üye|h[aâ]kim|savcı|k[aâ]ti[pb]|müdür|memur|mübaşir|bilirkişi|uzman|şef|teknisyen|tekniker|mühendis|müfettiş|muhakkik|psikolog|pedagog|sosyolog|çalışan|veznedar|avukat)[a-zçğıöşü]{0,5}[\\s:,(–-]{1,4}" + SAYI, 'g');
            const kucukMetin = Array.from(text, (h) => { const k = trLower(h); return k.length === h.length ? k : h; }).join('');
            while ((m = unvanSicilRx.exec(kucukMetin)) !== null) addFinding('sicil', 'Sicil Numarası', m[1], masks.sicil);
            const adSicilRx = new RegExp('(' + AD + ")[\\s:,(–-]{1,4}" + SAYI, 'g');
            while ((m = adSicilRx.exec(text)) !== null) if (adEkle(m[1])) addFinding('sicil', 'Sicil Numarası', m[2], masks.sicil);
            const sicilAdRx = new RegExp("(?<![\\d/.,-])" + SAYI + "[\\s:,)–-]{1,4}(" + AD + ')', 'g');
            while ((m = sicilAdRx.exec(text)) !== null) if (adEkle(m[2])) addFinding('sicil', 'Sicil Numarası', m[1], masks.sicil);
            const haberciRx = /\b(?:haberci\s*:\s*)?([a-z]{2}\d{6})\b/gi;
            while ((m = haberciRx.exec(text)) !== null) addFinding('sicil', 'UYAP Haberci Kodu', m[1], masks.sicil);
            const parenBareSicilRx = /\(\s*([1-9]\d{4,6})\s*\)/g;
            while ((m = parenBareSicilRx.exec(text)) !== null) {
                const before = text.slice(Math.max(0, m.index - 20), m.index);
                if (/madde|sayılı|tl|lira|adet|dahili|kanun|karar|yılı/i.test(before)) continue;
                addFinding('sicil', 'Sicil Numarası', m[1], masks.sicil);
            }

            // ---- 14. Mahkeme / Kurum / Cezaevi / İl (opsiyonel profil) ----
            if (enabledSet.has('court_city')) {
                const courtRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşüA-ZÇĞİÖŞÜ]+\s+(?:\d+\.\s*)?(?:Ağır\s+Ceza|Asliye\s+Ceza|Asliye\s+Hukuk|Sulh\s+Ceza|Sulh\s+Hukuk|İdare|Vergi|İcra|Aile|İş|Ticaret)\s+(?:Mahkemesi|Hâkimliği|Hakimliği)(?:'?[a-zçğıöşü]+)?)\b/giu;
                while ((m = courtRx.exec(text)) !== null) addFinding('court_city', 'Mahkeme Adı', m[1], masks.court_city);
                const prisonRx = /\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]+\s+\d+\s*Nolu\s+[A-ZÇĞİÖŞÜ]\s+Tipi\s+(?:Kapalı|Açık)\s+Ceza\s+İnfaz\s+Kurumu(?:\s+Müdürlüğü)?)\b/giu;
                while ((m = prisonRx.exec(text)) !== null) addFinding('court_city', 'Cezaevi / Kurum', m[1], masks.court_city);
            }

            // ---- 14b. Sosyal Medya (@hesap + URL), Belge/Tesisat/Yevmiye/Çek No, Şirket/Banka ----
            if (enabledSet.has('social_handle')) {
                const socialRx = /(?:^|[\s("'@“])@([a-zA-Z0-9._]{3,30})(?=$|[\s)"',.:;!?])/g;
                while ((m = socialRx.exec(text)) !== null) {
                    const beforeAt = text.slice(Math.max(0, m.index - 15), m.index + 1);
                    if (/[a-zA-Z0-9._%+-]$/.test(beforeAt.replace(/@$/, ''))) continue;
                    addFinding('social_handle', 'Sosyal Medya Hesabı', '@' + m[1], masks.social_handle || '@...');
                }
                const socialUrlRx = /https?:\/\/(?:www\.)?(?:(?:instagram|facebook|twitter|tiktok|youtube|linkedin)(?:\.com|\.net|\.org|\.com\.tr)?|x\.com|t\.me|youtu\.be|fb\.com|ig\.me)\/[^\s)"',;]+/gi;
                while ((m = socialUrlRx.exec(text)) !== null) {
                    addFinding('social_handle', 'Sosyal Medya Profil Bağlantısı', m[0].trim(), masks.social_handle || '@...');
                }
            }
            if (enabledSet.has('doc_reg_no')) {
                const docRegRx = /(?:^|[^\d])(\d{3,16}(?:\/\d{1,10})?)\s+(?:yevmiye\s+sayılı|tescil\s+numar(?:alı|ası)|nolu\s+(?:tesisat|abone|sayaç|poliçe)|sayılı\s+kaçak\s+elektrik|seri\s+numaralı\s+çek)/giu;
                while ((m = docRegRx.exec(text)) !== null) addFinding('doc_reg_no', 'Yevmiye / Tesisat / Tescil / Çek No', m[1], masks.doc_reg_no);
                const docRegLabelRx = /(?:yevmiye|tesisat|abone|sayaç|sayac|poliçe|police|tescil|marka\s+tescil|eşya\s+defter|emanet|çek|senet|hasar\s+dosya)\s*(?:no|numarası|numarasi|sayılı|sayili|seri)\s*[:\-]\s*([A-ZÇĞİÖŞÜ0-9][A-ZÇĞİÖŞÜ0-9\-/]{2,20})/giu;
                while ((m = docRegLabelRx.exec(text)) !== null) addFinding('doc_reg_no', 'Yevmiye / Tesisat / Tescil / Emanet No', m[1], masks.doc_reg_no);
                const cekSeriRx = /\b([A-Z]{1,3}\d{5,10})\s+seri\s+numaralı/giu;
                while ((m = cekSeriRx.exec(text)) !== null) addFinding('doc_reg_no', 'Çek / Belge Seri No', m[1], masks.doc_reg_no);
            }
            if (enabledSet.has('company_bank')) {
                const corpRx = /(?:^|[^A-Za-zÇĞİÖŞÜçğıöşü])([A-ZÇĞİÖŞÜ][A-Za-zÇĞİÖŞÜçğıöşü0-9.&'-]*(?:\s+[A-ZÇĞİÖŞÜ][A-Za-zÇĞİÖŞÜçğıöşü0-9.&'-]*){0,4})\s+(A\.Ş\.|Anonim\s+Şirketi|Ltd\.\s*Şti\.|Limited\s+Şirketi|T\.A\.Ş\.|Şubesi)(?=$|[\s,.;:)"'])/gu;
                while ((m = corpRx.exec(text)) !== null) {
                    const namePart = m[1].trim().replace(/^(?:Davalı|Davacı|Keşideci|Müşteki|Sanık|Şüpheli|Borçlu|Alacaklı|Banka|Şirket)\s+/iu, '').trim();
                    const suffixPart = m[2].trim();
                    if (/^(?:Türkiye|T\.C\.|Adalet|Türk|Merkez|Yatırım|Ticaret|Sanayi|Asliye|Bölge)$/i.test(namePart)) continue;
                    if (namePart.length < 3 || /^\.+$/.test(namePart)) continue;
                    addFinding('company_bank', 'Şirket / Banka Unvanı (Ek Açık)', `${namePart} ${suffixPart}`, `${masks.company_bank || '...'} ${suffixPart}`);
                }
            }

            // ---- 15. Doğrulama Kodu / URL / Filigran / Meta Veri ----
            const verifyUrlRx = /(?:https?:\/\/)?(?:vatandas|evrakdogrula)\.uyap\.gov\.tr[^\n\r]{0,120}/gi;
            while ((m = verifyUrlRx.exec(text)) !== null) {
                addFinding('verify_qr', 'UYAP Doğrulama Bağlantısı / Kodu', m[0].trim(), masks.verify_qr);
            }
            const metaFindings = [];
            if (aciklamalar.length) metaFindings.push({ key: 'yorum', label: `Açıklamalar (${aciklamalar.length} adet, yazan kişi ve saatle)`, value: 'Kaldırılacak' });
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
                if (docModel.pageProperties && docModel.pageProperties.bgImage) {
                    metaFindings.push({ key: 'bgImage', label: 'Sayfa arka plan resmi (antet)', value: 'Kaldırılacak' });
                }
                if (docModel.isSigned || (docModel.signatures && docModel.signatures.length)) {
                    metaFindings.push({ key: 'sign.sgn', label: `Elektronik İmza Paketi (${(docModel.signatures || []).length} imza)`, value: 'Kaldırılacak' });
                    if (Array.isArray(docModel.signatures)) {
                        docModel.signatures.forEach(sig => {
                            const cn = sig && (sig.commonName || sig.name);
                            if (cn && cn.trim().length >= 3 && enabledSet.has('person')) {
                                addFinding('person', 'E-İmza Sahibi', cn.trim(), personReplacement(cn.trim(), 'İmzacı'), 'meta');
                            }
                            const tc = sig && (sig.tcKimlik || sig.serialNumber);
                            if (tc && isValidTcKimlik(String(tc).trim()) && enabledSet.has('tc')) {
                                addFinding('tc', 'E-İmza TCKN', String(tc).trim(), masks.tc, 'meta');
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
                        const seen = new Set(ruleFindings.map(f => (f.type + ':' + trLower(f.original))));
                        aiList.forEach(aiItem => {
                            if (!aiItem || !aiItem.original) return;
                            const orig = String(aiItem.original).trim();
                            const key = (aiItem.type || 'person') + ':' + trLower(orig);
                            const existing = ruleFindings.find(f => (f.type + ':' + trLower(f.original)) === key);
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

        applyRedaction(editorEl, selectedReplacements, options) {
            if (!editorEl) return 0;
            const opts = options || {};
            const list = Array.isArray(selectedReplacements) ? selectedReplacements : [];
            const sorted = [...list].sort((a, b) => (b.original || '').length - (a.original || '').length);

            let totalReplaced = 0;

            // 1. Önce doğrudan bağlı <span data-field-name> şema alanlarını bölünmüş-run sızıntısı olmadan temizle!
            sorted.forEach(item => {
                if (item._fieldNodes && item._fieldNodes.length && item.replacement !== undefined && item.replacement !== null) {
                    const liveNodes = item._fieldNodes.filter(el => el && el.hasAttribute && el.hasAttribute('data-field-name'));
                    if (!liveNodes.length) return;
                    // Aynı paragraf içindeki ardışık alan parçalarını tek bir yer tutucuya indirge
                    const byParent = new Map();
                    liveNodes.forEach(el => {
                        const parent = el.parentElement || editorEl;
                        if (!byParent.has(parent)) byParent.set(parent, []);
                        byParent.get(parent).push(el);
                    });
                    byParent.forEach(group => {
                        group.forEach((el, idx) => {
                            const rep = idx === 0 ? item.replacement : '';
                            if (el.childNodes && el.childNodes.length) {
                                el.childNodes[0].nodeValue = rep;
                                for (let k = 1; k < el.childNodes.length; k++) {
                                    if (el.childNodes[k].nodeType === 3) el.childNodes[k].nodeValue = '';
                                }
                            } else {
                                el.textContent = rep;
                            }
                            if (el.removeAttribute) el.removeAttribute('data-field-name');
                        });
                        totalReplaced++;
                    });
                }
            });

            // 2. Bloklar ve tüm editör üzerinde güvenli eşleme (requireUpperStart + isOrdinal + mask koruması!)
            const blocks = Array.from(editorEl.querySelectorAll('p, div, td, th, li, h1, h2, h3, h4, h5, h6'));
            if (!blocks.length) blocks.push(editorEl);

            sorted.forEach(item => {
                const orig = item.original;
                const rep = item.replacement;
                if (!orig || rep === undefined || rep === null || orig === rep) return;
                const reqUp = Boolean(item.requireUpperStart);
                blocks.forEach(block => {
                    if (block.classList && (block.classList.contains('a4-watermark-layer') || block.classList.contains('pb-spacer'))) return;
                    totalReplaced += replaceTextInElement(block, orig, rep, true, reqUp);
                });
            });
            sorted.forEach(item => {
                totalReplaced += replaceTextInElement(editorEl, item.original, item.replacement, true, Boolean(item.requireUpperStart));
            });

            // 3. QR / barkod / filigran / headerElement / footerElement / imza / meta veri temizliği
            const stripMeta = opts.stripMeta !== false;
            totalReplaced += yorumlariKarart(editorEl, sorted, stripMeta);
            // Asıl paketin özellik dosyası (sicil, doğrulama kodu, hazırlayan) kaydederken geri kopyalanmasın
            const asil = opts.docModel || (window.__ukiGetCurrentDocModel ? window.__ukiGetCurrentDocModel() : null);
            if (asil && asil.zipInstance) { asil.zipInstance = null; totalReplaced++; }
            if (window.UkiDegisiklik && window.UkiDegisiklik.acikMi()) window.UkiDegisiklik.izle(); // eski metin panelden geri dönemesin
            totalReplaced += UkiKvkk.redactHeaderFooter(opts.docModel || (window.__ukiGetCurrentDocModel ? window.__ukiGetCurrentDocModel() : null), sorted, stripMeta);
            if (stripMeta) {
                editorEl.querySelectorAll('.udf-barcode, .pb-qr').forEach(el => {
                    el.remove();
                    totalReplaced++;
                });
                const wm = editorEl.querySelector('.a4-watermark-layer');
                if (wm) { wm.innerHTML = ''; wm.style.display = 'none'; totalReplaced++; }
                // Kodun belgede durduğu her yer: sayfa düzeni yeniden kurulurken kayıtlı ayardan geri yüklenmesin
                // Arka plan resmindeki ad ve imza yazıyla maskelenemez; resim bütünüyle kaldırılır
                const sayfadaResim = !!(window.UkiPages && window.UkiPages.clearBgImage && window.UkiPages.clearBgImage());
                const belgedeResim = !!(asil && asil.pageProperties && asil.pageProperties.bgImage);
                if (belgedeResim) asil.pageProperties.bgImage = null;
                if (sayfadaResim || belgedeResim) totalReplaced++;
                if (asil) {
                    Object.assign(asil, { webId: '', rawWebId: '', isSigned: false, signatures: [] });
                    if (asil.docProperties) { delete asil.docProperties.uyapsicil; delete asil.docProperties.uyapdogrulamakodu; }
                    if (asil.editorSettings) { delete asil.editorSettings.webId; delete asil.editorSettings.qrCode; }
                }
                if (typeof opts.onPurgeMeta === 'function') {
                    opts.onPurgeMeta();
                } else {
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

        /** Üst ve alt bilgiyi maskeler. Metin birkaç parçaya bölünmüş olabileceği için paragrafın bütününde aranır; dönüş: değişiklik sayısı. */
        redactHeaderFooter(docModel, items, stripMeta) {
            let adet = 0;
            const uygula = (oku, degistir) => (items || []).forEach(it => {
                if (!it.original || it.replacement === undefined || it.replacement === null || it.original === it.replacement) return;
                let pos = 0, hit, guard = 0;
                while (guard++ < 200 && (hit = findMatchRange(oku(), it.original, pos, { requireUpperStart: Boolean(it.requireUpperStart), skipInsideMask: true })) !== null) {
                    degistir(hit.start, hit.end, String(it.replacement));
                    pos = hit.start + String(it.replacement).length;
                    adet++;
                }
            });
            // Bölümün bütün paragrafları tek metin gibi aranır: ad iki parçaya da iki paragrafa da bölünmüş olabilir.
            const bolum = sec => {
                const paragraflar = (sec && sec.paragraphs) || [];
                if (stripMeta) paragraflar.forEach(p => {
                    const kalan = (p.runs || []).filter(r => !(r.barcodeData || r.type === 'barcode'));
                    adet += (p.runs || []).length - kalan.length;
                    p.runs = kalan;
                });
                uygula(() => paragraflar.map(p => (p.runs || []).map(r => r.text || '').join('')).join(' '), (bas, son, yeni) => {
                    let o = 0, yazildi = false;
                    paragraflar.forEach((p, i) => {
                        if (i) o++;
                        (p.runs || []).forEach(r => {
                            const t = r.text || '', b = o, e = o + t.length;
                            o = e;
                            if (e <= bas || b >= son) return;
                            r.text = t.slice(0, Math.max(0, bas - b)) + (yazildi ? '' : yeni) + t.slice(Math.min(t.length, son - b));
                            yazildi = true;
                        });
                    });
                });
            };
            // Aynı metin birkaç yerde durur (ekran, belge modeli, sayfa özellikleri, sayfa numarası yazıları); hepsi ayrı ayrı maskelenir.
            const metin = t => { t = String(t || ''); uygula(() => t, (b, e, r) => { t = t.slice(0, b) + r + t.slice(e); }); return t; };
            const alanlar = (o, adlar) => {
                let degisti = false;
                if (o) adlar.forEach(k => { if (typeof o[k] === 'string' && o[k]) { const y = metin(o[k]); if (y !== o[k]) { o[k] = y; degisti = true; } } });
                return degisti;
            };
            const YAN = ['left', 'right'], NUMARA = ['pageNumberForeStr', 'pageNumberAfterStr'];
            const P = window.UkiPages, canli = P && P.getHeader ? P.getHeader() : null;
            if (docModel) {
                [docModel.headerElement, docModel.footerElement].forEach(sec => {
                    bolum(sec);
                    alanlar(sec, NUMARA);
                    alanlar(sec && sec.attrs, ['pageNumber-foreStr', 'pageNumber-afterStr']);
                });
                alanlar(docModel.editorSettings, NUMARA);
                alanlar(docModel.headerInfo, YAN);
                alanlar(docModel.pageProperties && docModel.pageProperties.headerInfo, YAN);
            }
            if (canli) {
                const degisti = alanlar(canli, YAN);
                if (docModel) {
                    // Ekrandaki metin esastır. Özgün paragraflar (biçimiyle) yalnız ekrandaki metinle birebir aynıysa kalır; ad iki paragrafa bölünmüş olabilir.
                    const oz = docModel.headerElement && window.UkiCore && window.UkiCore.extractHeaderInfo ? window.UkiCore.extractHeaderInfo(docModel.headerElement) : null;
                    const ayni = oz && YAN.every(k => (oz[k] || '').trim() === (canli[k] || '').trim());
                    docModel.headerInfo = ayni ? Object.assign({}, oz, canli) : Object.assign({}, canli);
                    if (!ayni) docModel.headerElement = null;
                }
                if (degisti && P.setHeader) P.setHeader(canli);
            }
            const ayar = P && P.getConfig ? P.getConfig() : null;
            if (ayar && Array.isArray(ayar.footerParas) && !(docModel && docModel.footerElement && docModel.footerElement.paragraphs === ayar.footerParas)) bolum({ paragraphs: ayar.footerParas });
            if (ayar && alanlar(ayar, NUMARA) && P.setPageNumber) P.setPageNumber({ showPageNumber: ayar.showPageNumber, pageNumberForeStr: ayar.pageNumberForeStr, pageNumberAfterStr: ayar.pageNumberAfterStr });
            return adet;
        },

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

        isValidTcKimlik,
        isValidLuhn,
        maskNameInitials,
        foldTurkish,
        buildNameVariants
    };

    window.UkiKvkk = UkiKvkk;
})(typeof window !== 'undefined' ? window : globalThis);
