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

test('KVKK v3.0: Bölünmüş şema alanları (adres/vekil), soyadı renk/il olan gerçek isimler, requireUpperStart ve ordinal koruması', () => {
  const html = `
    <div id="editor">
      <p>VEKİLİ : <span data-field-name="tarafVekiliAdSoyad">Av.</span> <span data-field-name="tarafVekiliAdSoyad">Ali</span> <span data-field-name="tarafVekiliAdSoyad">KARA</span></p>
      <p>SANIK : <span data-field-name="sanikAdiSoyadi">Aydın YILMAZ</span></p>
      <p>ADRES : <span data-field-name="tarafYazismaAdresi">Atatürk Mah.</span> <span data-field-name="tarafYazismaAdresi">Gül Cad.</span> <span data-field-name="tarafYazismaAdresi">No:5</span> <span data-field-name="tarafYazismaAdresi">İç Kapı No:2</span></p>
      <p>Sanık ayrıca 25'inci maddeden ve kara yolu güvenliğinden söz etmiş, cuma günü Gaziantep şehrinden ayrılmıştır.</p>
      <p>Taraf olarak İNCİ DEMİR dinlenmiş, 1'inci celse sonunda karar verilmiştir.</p>
      <p>Duruşmada A. KARA ve Aydın Y. beyanda bulundu.</p>
    </div>`;
  const env = loadKvkk(html);
  const ed = env.w.document.getElementById('editor');
  const findings = env.w.UkiKvkk.scanDocument(ed, {}, { profileId: 'adalet_mevzuat' });
  env.w.UkiKvkk.applyRedaction(ed, findings, { stripMeta: true });
  const out = ed.textContent;

  // Maskelenmesi gerekenler
  assert.ok(!out.includes('Ali KARA'), 'Vekil tam adı (soyadı renk) maskelenmeli');
  assert.ok(!out.includes('A. KARA'), 'A. KARA kısaltması maskelenmeli');
  assert.ok(!out.includes('Aydın YILMAZ'), 'Sanık tam adı (ön adı il) maskelenmeli');
  assert.ok(!out.includes('Atatürk Mah.'), 'Bölünmüş şema adresi maskelenmeli');
  assert.ok(!out.includes('İç Kapı No:2'), 'Bölünmüş şema adresi son parçası maskelenmeli');
  assert.ok(!out.includes('Gül Cad.'), 'Bölünmüş şema adresi orta parçası maskelenmeli');
  assert.ok(!out.includes('No:5'), 'Bölünmüş şema adresi kapı no parçası maskelenmeli');

  // Korunması gerekenler (yanlış pozitif olmamalı!)
  assert.ok(out.includes("25'inci"), "Sıra eki 25'inci korunmalı");
  assert.ok(out.includes("1'inci"), "Sıra eki 1'inci korunmalı");
  assert.ok(out.includes('kara yolu'), 'Küçük harf "kara yolu" korunmalı');
  assert.ok(out.includes('cuma günü'), 'Küçük harf "cuma günü" korunmalı');
  assert.ok(out.includes('Gaziantep'), 'İl adı tekil varyant FP olmamalı');
  assert.ok(!/\[[A-ZÇĞİÖŞÜ/ ]+GİZLENDİ\]/.test(out), 'adalet_mevzuat profilinde köşeli parantez kalmamalı');
  env.close();
});

test('KVKK v3.0: Kanun numaraları (5237/6100/CMK), hukuk atıfları ve birim ifadeleri korunur', () => {
  const html = `
    <div id="editor">
      <p>Hakim tarafından yapılan incelemede 5237 sayılı TCK ve 6100 sayılı HMK ile 5271 sayılı CMK hükümleri uygulandı.</p>
      <p>10 CMK 231 kapsamında 15 TL harç ve 24 AY taksit kararlaştırıldı.</p>
      <p>Sanık Merkez Mah. Çiçek Sok. No:12 adresindedir. CMK 231/5 hükmü saklıdır.</p>
      <p>Başkan Kemal ARSLAN 4512 ve Katip Deniz ÖZ 234567 e-imzalıdır.</p>
    </div>`;
  const env = loadKvkk(html);
  const ed = env.w.document.getElementById('editor');
  const findings = env.w.UkiKvkk.scanDocument(ed, {}, { profileId: 'yargi' });
  env.w.UkiKvkk.applyRedaction(ed, findings, { stripMeta: true });
  const out = ed.textContent;

  for (const keep of ['5237', 'TCK', '6100', 'HMK', '5271', 'CMK', '231/5', '15 TL', '24 AY']) {
    assert.ok(out.includes(keep), `Hukuki ifade korunmalıydı: "${keep}" -> ${out}`);
  }
  assert.ok(!out.includes('234567'), '5-7 haneli sicil maskelenmeli');
  assert.ok(!out.includes('Merkez Mah.'), 'Adres maskelenmeli');
  assert.ok(!out.includes('Kemal ARSLAN'), 'Başkan adı maskelenmeli');
  assert.ok(!/\[[^\]]*\[/.test(out), 'İç içe maske bozulması olmamalı');
  env.close();
});

test('KVKK v3.0: Plaka (bitişik/küçük/tek harf), tapu, şasi/motor/ruhsat/silah, nüfus, doğum, soybağı, sosyal URL ve header/footer temizliği', () => {
  const html = `
    <div id="editor">
      <p>77AAZ413 plakalı dorse, 34abc123 plakalı otomobil ve 06 E 1234 plakalı araç trafikten men edildi.</p>
      <p>Taşınmaz: 1234 ada, 56 parsel ve 789 ada 12 parselli yer ile pafta no: G24B01.</p>
      <p>Şasi No: WVWZZZ1JZXW000001, Motor No: ABC123456, Ruhsat Seri No: AB123456, Ehliyet No: TR998877, Silah Seri No: S987654.</p>
      <p>Cilt: 12, Hane: 34, BSN: 5, Hane No: 77, Örnekil nüfusa kayıtlı.</p>
      <p>1985 doğumlu sanık, D.Y.: Denemeil, babası Hasan KAYA ve annesi Fatma KAYA olarak belirlendi.</p>
      <p>Profil: https://instagram.com/ornek_kullanici ve @ornek_hesap, MAC: 00:1A:2B:3C:4D:5E, GPS: 40.7569, 30.3783.</p>
      <p>Tel05321234567 numarası ve 192.168.10.20 IP adresi kayıtlıdır.</p>
      <p>Sağlık verisi: diyabet. Mezhep ve dini inanç beyanı. Parmak izi ve DNA profili alındı. Cinsel taciz iddiası.</p>
    </div>`;
  const env = loadKvkk(html);
  const ed = env.w.document.getElementById('editor');
  const docModel = {
    webId: 'TEST-WEBID-1234',
    isSigned: true,
    signatures: [{ commonName: 'Mehmet ÖZ', tcKimlik: '10000000146' }],
    docProperties: { uyapsicil: '777888', uyapdogrulamakodu: 'QR123' },
    headerElement: { paragraphs: [{ runs: [{ text: 'Başkan Mehmet ÖZ - 777888' }] }] },
    footerElement: { paragraphs: [{ runs: [{ text: 'Doğrulama: TEST-WEBID-1234' }] }] }
  };
  const findings = env.w.UkiKvkk.scanDocument(ed, {}, { profileId: 'tam', docModel });

  // tam profilinde social_handle, doc_reg_no, property_id ve 8 m.6 kategorisi bulunmalı
  const types = new Set(findings.map(f => f.type));
  assert.ok(types.has('property_id'), 'property_id bulunmalı');
  assert.ok(types.has('social_handle'), 'tam profilinde social_handle bulunmalı');
  assert.ok(types.has('plate'), 'plate bulunmalı');
  assert.ok(types.has('nufus'), 'nufus bulunmalı');
  assert.ok(types.has('birth'), 'birth bulunmalı');
  assert.ok(types.has('parent'), 'parent bulunmalı');

  const specIds = new Set(env.w.UkiKvkk.lastSpecialCategories.map(s => s.id));
  for (const id of ['saglik', 'din_irk', 'biyometrik', 'cinsel']) {
    assert.ok(specIds.has(id), `m.6 kategori tespit edilmeli: ${id}`);
  }

  env.w.UkiKvkk.applyRedaction(ed, findings, { stripMeta: true, docModel });
  const out = ed.textContent;
  for (const leaked of [
    '77AAZ413', '34abc123', '06 E 1234',
    '1234 ada, 56 parsel', '789 ada 12 parselli', 'G24B01',
    'WVWZZZ1JZXW000001', 'ABC123456', 'AB123456', 'TR998877', 'S987654',
    'Hane: 34', 'Hane No: 77', '1985 doğumlu',
    'instagram.com/ornek_kullanici', '@ornek_hesap',
    '00:1A:2B:3C:4D:5E', '40.7569, 30.3783', '05321234567', '192.168.10.20'
  ]) {
    assert.ok(!out.includes(leaked), `Maskeleme sonrası sızıntı kaldı: "${leaked}" -> ${out}`);
  }
  assert.ok(!docModel.headerElement.paragraphs[0].runs[0].text.includes('777888'), 'headerElement temizlenmeli');
  assert.ok(!docModel.footerElement.paragraphs[0].runs[0].text.includes('TEST-WEBID-1234'), 'footerElement temizlenmeli');
  assert.equal(docModel.webId, '');
  assert.equal(docModel.isSigned, false);
  env.close();
});

test('KVKK: unvan ile ad arasında, adın önünde ve ardında duran sicil numarası gizlenir', () => {
  const env = loadKvkk(`<div id="editor">
      <p>Deneme Kurulu Başkanı 123456 Ayşe YILMAZ’ın huzurunda toplanıldı.</p>
      <p>Zabıt Katibi 234567</p>
      <p>Mehmet KAYA 345678</p>
      <p>657 sayılı Kanun, 125000 TL, 30. madde, 01.02.2026 günü.</p>
    </div>`);
  const ed = env.w.document.getElementById('editor');
  env.w.UkiKvkk.applyRedaction(ed, env.w.UkiKvkk.scanDocument(ed, {}, { profileId: 'adalet_mevzuat' }), { stripMeta: true });
  const out = ed.textContent;
  for (const x of ['123456', '234567', '345678', 'YILMAZ', 'KAYA']) assert.ok(!out.includes(x), `${x} kaldı: ${out}`);
  for (const x of ['Deneme Kurulu Başkanı', '657 sayılı', '125000 TL', '30. madde', '01.02.2026']) assert.ok(out.includes(x), `${x} silindi: ${out}`);
  env.close();
});
