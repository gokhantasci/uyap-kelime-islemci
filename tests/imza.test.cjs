// İmza bilgisi ve doğrulaması sertifikadan gelir; uydurma değer gösterilmez. Örnekler openssl ile üretilmiş deneme sertifikalarıdır.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');

const w = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:8080', runScripts: 'outside-only', virtualConsole: new VirtualConsole() }).window;
Object.assign(w, { JSZip, Uint8Array, ArrayBuffer, Blob, TextDecoder, TextEncoder });
Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
w.eval(fs.readFileSync(path.resolve(__dirname, '../assets/js/uki-core.js'), 'utf8'));
const oku = f => fs.readFileSync(path.resolve(__dirname, 'ornek-imza', f));
const belge = async (sgn, xml = oku('content.xml')) => w.UkiCore.parseUdf(await new JSZip().file('content.xml', xml).file('sign.sgn', sgn).generateAsync({ type: 'nodebuffer' }));

for (const ad of ['rsa', 'ec']) test(`${ad}: sertifika bilgisi okunur, imza doğrulanır, değişen belge yakalanır`, async () => {
    const [s] = (await belge(oku(ad + '.sgn'))).signatures;
    assert.equal(s.name, 'ÖRNEK İMZACI <b>');
    assert.equal(s.tcKimlik, '10000000146');
    assert.deepEqual([...s.keyUsage], ['Elektronik imza', 'İnkâr edememezlik']);
    assert.match(s.serialNumber, /^\d{20,}$/);
    assert.match(s.date, /^\d\d\.\d\d\.\d{4} \d\d:\d\d$/);
    assert.equal(s.durum, 'uyusuyor', s.aciklama);
    assert.match(s.aciklama, /güvenilirliği denetlenmedi/);
    const [d] = (await belge(oku(ad + '.sgn'), Buffer.from(oku('content.xml').toString('utf8').replace('Örnek', 'Ornek')))).signatures;
    assert.equal(d.durum, 'degismis');
    const bozuk = Buffer.from(oku(ad + '.sgn')); bozuk[bozuk.length - 5] ^= 1;
    assert.equal((await belge(bozuk)).signatures[0].durum, 'gecersiz');
});

test('Okunamayan imza için bilgi uydurulmaz', async () => {
    const m = await belge(Buffer.alloc(400, 7));
    assert.equal(m.isSigned, true);
    assert.equal(m.signatures.length, 0);
    const uygulama = fs.readFileSync(path.resolve(__dirname, '../assets/js/app.js'), 'utf8') + fs.readFileSync(path.resolve(__dirname, '../assets/js/uki-core.js'), 'utf8');
    for (const s of ['33588297368742608', '34*******22', '20 Temmuz 2025', 'zaman damgası doğrulandı']) assert.ok(!uygulama.includes(s), s);
});

test('Açıldığında aşırı büyüyen paket reddedilir', async () => {
    const z = new JSZip();
    for (let i = 0; i < 230; i++) z.file(`x${i}.bin`, 'a');
    const b = await z.file('content.xml', oku('content.xml')).generateAsync({ type: 'nodebuffer' });
    await assert.rejects(w.UkiCore.parseUdf(b.subarray(0, b.indexOf(Buffer.from('PK\x01\x02', 'latin1')))), /sayısı çok fazla/);
});

test('E-imzala: belge uygulamaya tek kullanımlık anahtarla gider, PIN sayfada istenmez, yabancı kapıya ve uyuşmayan yanıta güvenilmez', async () => {
  const dom = new JSDOM('<div id="document-container">Belge metni</div><div id="editor" contenteditable>Belge metni</div>', { url: 'https://udf.657.com.tr/', runScripts: 'outside-only' }), w = dom.window;
  const paket = async metin => { const z = new JSZip(); z.file('content.xml', metin || ''); if (metin) z.file('sign.sgn', 'x'); return z.generateAsync({ type: 'uint8array' }); };
  const crypto = require('node:crypto'), istekler = []; let durum = 'uyusmuyor', indi = 0, donen = 'BELGE', sonBlob;
  const sonAnahtar = () => /anahtar=([0-9a-f]{32})$/.exec(w.document.querySelector('iframe').src)[1];
  Object.assign(w, {
    JSZip, TextEncoder, __ukiBuildUdfBlob: () => paket('BELGE'), __ukiDocTitle: () => 'Dilekçe.udf', UkiCore: { parseUdf: async () => ({ signatures: [{ durum, name: 'AYŞE ÖRNEK' }] }) },
    fetch: async (url, o = {}) => {
      if (!String(url).startsWith('http://127.0.0.1:5657')) throw new TypeError('Failed to fetch');
      istekler.push({ url: String(url), h: o.headers, govde: o.body });
      if (String(url).endsWith('/durum')) {
        assert.equal(o.headers['X-Imza-Anahtar'], undefined, 'anahtar kanıttan önce gönderilmez');
        // 56570'te anahtarı bilmeyen yabancı bir program, 56571'de uygulama dinliyor
        const k = String(url).includes(':56571/') ? sonAnahtar() : 'baska';
        return { ok: true, text: async () => crypto.createHmac('sha256', k).update('durum:' + new URL(url).port + ':' + o.headers['X-Imza-Soru']).digest('hex') };
      }
      return { ok: true, blob: async () => paket(donen), text: async () => '' };
    }
  });
  Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
  w.Uint8Array = Uint8Array; w.URL.createObjectURL = b => { sonBlob = b; indi++; return 'blob:x'; }; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = () => {};
  w.eval(fs.readFileSync(path.join(__dirname, '../assets/js/uki-esign.js'), 'utf8'));
  w.UkiEsign.open();
  const dugme = [...w.document.querySelectorAll('button')].find(b => b.textContent === 'Uygulamada aç ve imzala');
  assert.ok(dugme, w.document.body.textContent.slice(0, 400)); assert.equal(w.document.querySelectorAll('input[type=password]').length, 0);
  const bas = async bek => { dugme.click(); let s = ''; for (let i = 0; i < 150; i++) { await new Promise(r => setTimeout(r, 20)); s = w.document.querySelector('[role=status]').textContent; if (bek.test(s)) break; } return s; };
  assert.match(await bas(/uyuşmuyor/), /uyuşmuyor/); assert.equal(indi, 0);
  durum = 'uyusuyor';
  donen = null; // imza içermeyen yanıt
  assert.match(await bas(/imza gelmedi/), /imza gelmedi/); assert.equal(indi, 0);
  donen = 'BAŞKA BELGE'; // karşı tarafın gönderdiği metin değil, bizim belgemiz kaydedilir
  assert.match(await bas(/Belge imzalandı.*AYŞE ÖRNEK/), /Belge imzalandı.*AYŞE ÖRNEK/); assert.equal(indi, 1);
  assert.equal(await (await JSZip.loadAsync(await sonBlob.arrayBuffer())).file('content.xml').async('string'), 'BELGE');
  const g = istekler.filter(x => x.url.endsWith('/imzala'));
  assert.equal(g.length, 3); assert.ok(g.every(x => x.url.includes(':56571/')));
  assert.match(g[0].h['X-Imza-Anahtar'], /^[0-9a-f]{32}$/); assert.notEqual(g[0].h['X-Imza-Anahtar'], g[1].h['X-Imza-Anahtar']);
});
