const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

function loadKvkk(html) {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const code = fs.readFileSync(path.resolve(__dirname, '../assets/js/uki-kvkk.js'), 'utf8');
  vm.runInContext(code, dom.getInternalVMContext(), { filename: 'uki-kvkk.js' });
  return { w: dom.window, close: () => dom.window.close() };
}

test('KVKK v2.0: sentetik Değişik İş Kararı (sanık adı, hakim/katip, sicil, dosya no, doğrulama URL, filigran, QR, m.6) eksiksiz yakalanır ve temizlenir', () => {
  const html = `
    <div id="editor">
      <div class="a4-watermark-layer"><span>999111</span></div>
      <p>T.C. ÖRNEK İL 11. ASLİYE CEZA MAHKEMESİ</p>
      <p>DEĞİŞİK İŞ NO : 2024/36 D.İş</p>
      <p>HAKİM : <span data-field-name="hakimAdiSoyadi">Mehmet Hakan ARSLAN</span> <span data-field-name="sicilNoBsk">123456</span></p>
      <p>KATİP : <span data-field-name="katipAdiSoyadi">Elif ÇELİK</span> 234567</p>
      <p>Örnek Yakalama Bürosunun 24/04/2024 tarih ve 2024/2949 yakalama sayılı yazısı ekinde sanık AHMET DEMİR hakkındaki 2024/228 Esas sayılı karar incelendi.</p>
      <p>Tanık Ayşe YILMAZ'nın beyanı alındı. Telefon: 0532 555 44 33, E-posta: test@hs01.kep.tr, Plaka: 34 ABC 1234.</p>
      <p>IBAN: TR33 0006 1005 1978 6457 8413 26 ve TC: 10000000146, Adres: Atatürk Mah. Gül Cad. No:5 Çankaya / ANKARA adresinde oturur.</p>
      <p>Şüpheli hakkında psikiyatri sağlık raporu ve tutuklama kararı mevcuttur.</p>
      <p>Personel: Örnek PERSONEL (334455) - haberci: ab326384</p>
      <div class="pb-footer">UYAP Bilişim Sistemindeki bu dokümana http://vatandas.uyap.gov.tr adresinden ABCDE - 12345 - 67890 - XYZ= ile erişebilirsiniz</div>
      <div class="pb-qr"><svg></svg></div>
    </div>`;
  const env = loadKvkk(html);
  const ed = env.w.document.getElementById('editor');
  const docModel = {
    webId: 'ABCDE - 12345 - 67890 - XYZ=',
    isSigned: true,
    signatures: [{ commonName: 'Mehmet Hakan ARSLAN' }],
    docProperties: { uyapsicil: '999111', uyapdogrulamakodu: 'TESTQR123' }
  };

  const findings = env.w.UkiKvkk.scanDocument(ed, {}, { profileId: 'tam', docModel });
  const originals = findings.map(f => f.original);
  const types = new Set(findings.map(f => f.type));

  // Kritik yakalamalar
  assert.ok(originals.some(o => o.includes('AHMET DEMİR')), 'Satır içi sanık adı yakalanmalı');
  assert.ok(originals.some(o => o.includes('Ayşe YILMAZ')), 'Kesme işaretli ad-soyad yakalanmalı');
  assert.ok(originals.some(o => o.includes('Örnek PERSONEL')), 'Parantez sicilli personel yakalanmalı');
  assert.ok(originals.some(o => o.includes('Mehmet Hakan ARSLAN')), 'UYAP şema alanı hakim yakalanmalı');
  assert.ok(originals.some(o => o.includes('Elif ÇELİK')), 'UYAP şema alanı katip yakalanmalı');
  assert.ok(originals.some(o => o.includes('2024/36')), 'D.İş dosya no yakalanmalı');
  assert.ok(originals.some(o => o.includes('2024/2949')), 'Yakalama no yakalanmalı');
  assert.ok(originals.some(o => o.includes('2024/228')), 'Esas no yakalanmalı');
  assert.ok(originals.some(o => o.includes('10000000146')), 'Geçerli TCKN yakalanmalı');
  assert.ok(originals.some(o => o.includes('test@hs01.kep.tr')), 'KEP adresi yakalanmalı');
  assert.ok(originals.some(o => o.includes('0532 555 44 33')), 'GSM telefon yakalanmalı');
  assert.ok(originals.some(o => o.includes('34 ABC 1234')), 'Araç plakası yakalanmalı');
  assert.ok(originals.some(o => o.includes('ab326384')), 'Haberci kodu yakalanmalı');
  assert.ok(originals.some(o => o.includes('334455')), 'Parantez içi sicil yakalanmalı');
  assert.ok(originals.some(o => o.includes('999111')), 'Meta filigran sicil yakalanmalı');
  assert.ok(originals.some(o => o.includes('vatandas.uyap.gov.tr')), 'Doğrulama URL yakalanmalı');
  assert.ok(types.has('verify_qr'), 'verify_qr türü bulunmalı');

  // KVKK m.6 özel nitelikli veri uyarıları
  const specIds = env.w.UkiKvkk.lastSpecialCategories.map(s => s.id);
  assert.ok(specIds.includes('saglik'), 'm.6 sağlık uyarısı verilmeli');
  assert.ok(specIds.includes('ceza'), 'm.6 ceza/tutuklama uyarısı verilmeli');

  // Maskeleme uygula + meta/filigran/QR temizliği doğrula
  const replaced = env.w.UkiKvkk.applyRedaction(ed, findings, { stripMeta: true });
  assert.ok(replaced > 10);
  const afterTxt = ed.textContent;
  assert.ok(!afterTxt.includes('AHMET DEMİR'), 'Sanık adı metinden kalkmalı');
  assert.ok(!afterTxt.includes('10000000146'), 'TCKN metinden kalkmalı');
  assert.ok(!afterTxt.includes('test@hs01.kep.tr'), 'KEP metinden kalkmalı');
  assert.ok(!afterTxt.includes('vatandas.uyap.gov.tr'), 'Doğrulama bağlantısı alt bilgiden kalkmalı');
  assert.equal(ed.querySelectorAll('.pb-qr').length, 0, 'QR kod kaldırılmalı');
  assert.equal(ed.querySelector('.a4-watermark-layer').innerHTML, '', 'Filigran temizlenmeli');

  // İşlem tutanağı gerçek veri taşımamalı
  const audit = env.w.UkiKvkk.buildAuditReport(findings, replaced);
  const auditJson = JSON.stringify(audit);
  assert.ok(!auditJson.includes('AHMET DEMİR'), 'Tutanakta gerçek isim bulunmamalı');
  assert.ok(!auditJson.includes('10000000146'), 'Tutanakta gerçek TCKN bulunmamalı');
  assert.ok(auditJson.includes('3 yıl'), '3 yıl saklama notu olmalı');

  env.close();
});

test('KVKK v2.0: Takma ad (pseudonym) modu tutarlı çalışır ve hukuk terimlerini yanlışlıkla maskelemez', () => {
  const html = '<div id="editor"><p>Sanık BURAK ÖZDEMİR ile tanık ZEYNEP KAYA dinlendi. TCK ve CMK maddeleri ile Mahkemesi kararı gereğince.</p></div>';
  const env = loadKvkk(html);
  const ed = env.w.document.getElementById('editor');
  const findings = env.w.UkiKvkk.scanDocument(ed, { person: 'pseudonym' }, { profileId: 'yargi' });
  const burak = findings.find(f => f.original === 'BURAK ÖZDEMİR');
  const zeynep = findings.find(f => f.original === 'ZEYNEP KAYA');
  assert.ok(burak && /^Sanık-\d+$/.test(burak.replacement), `Sanık takma adı bekleniyordu: ${burak && burak.replacement}`);
  assert.ok(zeynep && /^Tanık-\d+$/.test(zeynep.replacement), `Tanık takma adı bekleniyordu: ${zeynep && zeynep.replacement}`);
  assert.ok(!findings.some(f => /^(TCK|CMK|Mahkemesi)$/i.test(f.original)), 'Hukuk kısaltmaları/terimleri yanlış pozitif olmamalı');
  env.close();
});

test('KVKK v2.1: Şablon alanı tam adından tekil ad, aksan-katlanmış yazım ve G. SOYAD / G.SOYAD / Ad S. kısaltmaları maskelenir', () => {
  const html = `
    <div id="editor">
      <p data-groupname="SANIKPGrp">TARAF: <span data-field-name="sanikAdiSoyadi">Gökhan TAŞÇI</span></p>
      <p>Nüfus: <span data-field-name="sanikNufusaKayitliOlduguIl">ÖRNEKİL</span> <span data-field-name="degisikIsNo">2026/77</span> <span data-field-name="sicilNoHak">555111</span></p>
      <p>Dosya içinde elle Gökhan yazdım, ayrıca Gokhan da yazıldı. G. TAŞÇI imzalıdır, G.TAŞÇI, Gökhan T. ve G. T. ile TAŞÇI'nın beyanı okundu.</p>
      <p>T.C. ve K.H. ve Z.K. ve TCK ve CMK kısaltmaları korunmalıdır.</p>
    </div>`;
  const env = loadKvkk(html);
  const ed = env.w.document.getElementById('editor');
  const findings = env.w.UkiKvkk.scanDocument(ed, { person: 'initials' }, { profileId: 'tam' });
  const origs = findings.map(f => f.original);
  assert.ok(origs.includes('Gökhan TAŞÇI'), 'Şablon alanı tam adı yakalanmalı');
  assert.ok(origs.includes('Gökhan'), 'Tekil ad yakalanmalı');
  assert.ok(origs.includes('TAŞÇI'), 'Tekil soyad yakalanmalı');
  assert.ok(origs.includes('G. TAŞÇI'), 'G. TAŞÇI kısaltması yakalanmalı');
  assert.ok(origs.includes('G.TAŞÇI'), 'G.TAŞÇI kısaltması yakalanmalı');
  assert.ok(origs.includes('Gökhan T.'), 'Gökhan T. kısaltması yakalanmalı');
  assert.ok(origs.includes('G. T.'), 'G. T. kısaltması yakalanmalı');
  assert.ok(origs.includes('ÖRNEKİL'), 'sanikNufusaKayitliOlduguIl şablon alanı yakalanmalı');
  assert.ok(origs.includes('2026/77'), 'degisikIsNo şablon alanı yakalanmalı');
  assert.ok(origs.includes('555111'), 'sicilNoHak şablon alanı yakalanmalı');

  env.w.UkiKvkk.applyRedaction(ed, findings, { stripMeta: true });
  const out = ed.textContent;
  for (const leaked of ['Gökhan', 'Gokhan', 'TAŞÇI', 'G. TAŞÇI', 'G.TAŞÇI', 'G. T.', 'ÖRNEKİL', '555111']) {
    assert.ok(!out.includes(leaked), `Maskeleme sonrası sızıntı kaldı: "${leaked}" -> ${out}`);
  }
  for (const keep of ['T.C.', 'K.H.', 'Z.K.', 'TCK', 'CMK']) {
    assert.ok(out.includes(keep), `Hukuki kısaltma korunmalıydı: "${keep}"`);
  }
  env.close();
});

test('UkiEsign v2.0: APDU / PKCS#11 kütüphaneleri, Mobil İmza (F8) ve Toplu İmzala APIleri mevcut', () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="editor"><p>Test içerik</p></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only'
  });
  const code = fs.readFileSync(path.resolve(__dirname, '../assets/js/uki-esign.js'), 'utf8');
  vm.runInContext(code, dom.getInternalVMContext(), { filename: 'uki-esign.js' });
  const es = dom.window.UkiEsign;
  assert.ok(es);
  assert.equal(typeof es.open, 'function');
  assert.equal(typeof es.openMobile, 'function');
  assert.equal(typeof es.openBatch, 'function');
  assert.equal(typeof es.openSettings, 'function');
  assert.ok(es.PKCS11_LIBS.some(l => l.id === 'akisp11'));
  assert.equal(es.getSettings().fastSignEnabled, false);
  dom.window.close();
});

test('KVKK v2.2 (mevzuat.adalet.gov.tr): "..." yer tutucu, şirket/banka eki açık, @hesap ve yevmiye/tesisat/tescil/çek seri no', () => {
  const html = `
    <div id="editor">
      <p>DAVACI : Deniz KARTAL</p>
      <p>VEKİLİ : Av. Selin YILDIZ</p>
      <p>Davalı Güneş Enerji Yatırım A.Ş. ile Marmara Merkez Şubesi arasında düzenlenen 12345 yevmiye sayılı ihtarname ve AB987654 seri numaralı çek.</p>
      <p>Elektrik 55443322 nolu tesisat ile 2024/7788 tescil numarası ve Instagram'da "@ornek_hesap" paylaşımı incelendi.</p>
      <p>Başkan Kemal ARSLAN 112233 e-imzalıdır. İletişim: info@ornek.com</p>
    </div>`;
  const env = loadKvkk(html);
  const ed = env.w.document.getElementById('editor');
  const findings = env.w.UkiKvkk.scanDocument(ed, {}, { profileId: 'adalet_mevzuat' });
  const hit = (s) => findings.find(f => f.original.includes(s));
  assert.ok(hit('Güneş Enerji Yatırım A.Ş.'), 'Şirket unvanı yakalanmalı');
  assert.equal(hit('Güneş Enerji Yatırım A.Ş.').replacement, '... A.Ş.');
  assert.ok(hit('Marmara Merkez Şubesi'), 'Banka şubesi yakalanmalı');
  assert.equal(hit('Marmara Merkez Şubesi').replacement, '... Şubesi');
  assert.ok(hit('@ornek_hesap'), '@hesap yakalanmalı');
  assert.equal(hit('@ornek_hesap').replacement, '@...');
  assert.ok(!findings.some(f => f.type === 'social_handle' && f.original.includes('ornek.com')), 'e-posta sosyal medya olarak çift sayılmamalı');
  assert.ok(findings.some(f => f.type === 'email' && f.original === 'info@ornek.com'), 'e-posta ayrı kategori olarak yakalanmalı');
  assert.ok(hit('12345'), 'Yevmiye no yakalanmalı');
  assert.ok(hit('AB987654'), 'Çek seri no yakalanmalı');
  assert.ok(hit('55443322'), 'Tesisat no yakalanmalı');
  assert.ok(hit('2024/7788'), 'Tescil no yakalanmalı');
  assert.ok(hit('Deniz KARTAL') && hit('Deniz KARTAL').replacement === '...');
  assert.ok(hit('112233') && hit('112233').replacement === '...');
  env.close();
});
