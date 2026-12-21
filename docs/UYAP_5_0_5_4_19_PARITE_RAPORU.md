# UYAP Doküman Editörü 5.0.00 – 5.4.19 Özellik Parite ve Analiz Raporu

Yerel kurulum incelemesi (`C:\Uyap\Uyap Kelime Islemci\editor_lib.jar`, `smartcard-config.xml`, `fopconf.xml`, `H.class`, `B.class`, `da.class`, `lo.class`, `bx.class`, `bn.class`, `SignaturesHolder.class`) ve `D:\Yazılım\uyap-kelime-islemci` kod tabanı karşılaştırmasıdır.

> **Önemli Mimari Not:** Web tarayıcıları güvenlik sandbox'ı nedeniyle USB akıllı karta (PKCS#11) veya GSM SIM karta doğrudan erişemez. Resmî UYAP Web ile aynı mimari uygulanmış; e-imza / toplu imza / APDU / PKCS#11 / mobil imza istekleri yerel `Adalet E-İmza` servisine (`http://localhost:5975/`, ayarlardan değiştirilebilir) veya kurumsal mobil imza uç noktasına yönlendirilmiştir.

| Sürüm | Güncelleme Notu | `udf.657.com.tr` Durumu | Kanıt / Uygulama |
| :--- | :--- | :--- | :--- |
| **5.4.19** | ODT çeviriminde iç tablo problemi giderildi | Web eşdeğeri mevcut | `assets/js/uki-odt.js` + `assets/js/uki-formats.js` |
| **5.4.14** | macOS Sequoia yazdırma sorunu | N/A (tarayıcı print motoru) | `assets/js/uki-print.js` (`window.print()`) |
| **5.4.11** | Toplu kaydetme hatası | N/A (web tek-indirme) | `uki-formats.js` + `uki-esign.js` ZIP çıktısı |
| **5.4.10 / 08 / 04 / 03** | E-imza kütüphane güncellemeleri / sertifika deposu | Yerel istemciye bağlı | `Adalet E-İmza` (`localhost:5975`) üzerinden |
| **5.4.09** | Performans iyileştirmesi | Mevcut | `uki-pages.js` tek-geçişli sayfalama + lazy PDF.js |
| **5.4.07** | Eliptik eğri algoritması değişiklikleri | Yerel istemciye bağlı | `Adalet E-İmza` / PKCS#11 köprüsü |
| **5.4.06** | **E-İmza APDU aç/kapa ve kütüphane seçimi** | **Eklendi** | `uki-esign.js` → *APDU / Kütüphane* sekmesi (`akisp11`, `eTPKCS11`, `aetpkss1`, `siecap11`, `gclib`, `cs2_pkcs11`) |
| **5.4.05** | Sonsuz sayfa görünümü donma hatası | Mevcut | `uki-pages.js` döngü limiti (`guard < 3000`) |
| **5.4.03** | Farklı kaydet TIFF hatası | Web'de PDF/PNG/RTF/ODT/DOCX/HTML/TXT/MD/CSV | `uki-formats.js` |
| **5.4.02** | Tablo kopyala-yapıştır bozulması; hızlı imza kapalı; gölge dosya kapalı | **Eklendi / Mevcut** | `uki-esign.js` `fastSign: false`; gölge dosya yok (IndexedDB yerel yedek) |
| **5.4.01** | Üst/alt bilgi sayfa kesmeleri; çok sayfalı tablo açılış gecikmesi | Mevcut | `uki-pages.js`, `uki-core.js` |
| **5.4.00** | Belge sürümü `1.8` rozeti; hücrelerin sayfa bölünmesi; tablo backspace/satır ekleme | Mevcut | `index.html` (`UDF 1.8`), `uki-table.js`, `uki-pages.js` |
| **5.3.00** | **Toplu İmzala (Dosya → Toplu İmzala)** | **Eklendi** | `uki-esign.js` → *Toplu İmzala* sekmesi (ZIP indir) + `uki-filemenu.js` |
| **5.3.00** | Üst/alt bilgi boşluk taşma; cetvel marjinleri; 2MB arkaplan; negatif girinti; sağ tık Tablo Kenarlıkları | Mevcut | `uki-pages.js`, `app.js`, `uki-table.js` |
| **5.2.00** | **Aynı UDF belgesini ikinci kez açmama kontrolü** | **Eklendi** | `app.js` `loadUdfFile` SHA-256 parmak izi uyarısı |
| **5.2.00** | Menü hızlı arama; kısayol ekranı; tablo hücre sayfa sonu; birleştir/böl geri al | Mevcut | `initCommandPalette`, `UkiHistory`, `uki-editor.js` |
| **5.1.01** | E-imza servis sağlayıcı eklemesi | Yerel istemciye bağlı | `uki-esign.js` özel köprü URL + PKCS#11 listesi |
| **5.1.00** | **Toplu yazdırma kuyruğu**; otomatik yedekleme; tema kalıcılığı | **Eklendi / Mevcut** | `uki-filemenu.js` *Toplu yazdır…* + IndexedDB otomatik yedek |
| **5.0.02** | **Mobil imza `F8` kısayolu**; ODT sayfa/liste no; karşılaştırma (Diff) detayları; resim kayıpsız boyutlama | **Eklendi / Mevcut** | `uki-esign.js` `F8`, `uki-diff.js`, `uki-image.js`, `uki-odt.js` |
| **5.0.02 / 5.0.00** | Erişilebilirlik (`Alt+F1`, ARIA), `Ctrl+Shift+8/9` | Mevcut / Tarayıcı destekli | `app.js` (`Alt+F1` / ARIA etiketleri) |
| **5.0.01** | Mac kopyala-yapıştır ve imza kayması | Mevcut | Saf HTML/CSS 1.00x Swing `pt` ölçeği |
| **5.0.00** | **İmzalı Doküman başlık rozeti; boş belge imzalama koruması; sağda QR; `Shift+F3`; `Ctrl+PgUp/PgDn`; cm girinti; sürükle-bırak UDF/XML** | **Eklendi / Mevcut** | `app.js` (`İmzalı Doküman (N)`), `uki-esign.js` (boş belge uyarısı), `uki-pages.js` (sağda QR), `uki-formats.js` (sürükle-bırak) |
| **5.4.20 Swing Parite** | `TabSet=""` (boş) → `+5pt`, `TabSet` yok → `72pt`, `1.00x` pt ölçeği, `line-height: 1.15`, imza tablosu sonrası boş paragraftan yeni sayfa açmama | **Düzeltildi** | `uki-core.js`, `uki-pages.js`, `app.js`, `style.css` |
