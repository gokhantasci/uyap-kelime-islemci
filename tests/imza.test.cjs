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
    assert.equal(s.durum, 'gecerli', s.aciklama);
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
