// Eski editörlerle kaydedilen, yarım kalan veya uzantısı yanlış verilen dosyalar (K-1262)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { JSDOM, VirtualConsole } = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');

const dom = new JSDOM('<!doctype html><html><body><div id="editor"></div></body></html>', {
    url: 'http://localhost:8080', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole()
});
const w = dom.window;
w.JSZip = JSZip; w.Uint8Array = Uint8Array; w.Blob = Blob; w.TextDecoder = TextDecoder; w.TextEncoder = TextEncoder;
w.eval(fs.readFileSync(path.resolve(__dirname, '../assets/js/uki-core.js'), 'utf8'));
const C = w.UkiCore;

const METIN = 'Işık ÇÖĞÜŞ ğüşiöç\nİkinci satır\n';
const xml = (kodlama = 'UTF-8', surum = '1.4') => `<?xml version="1.0" encoding="${kodlama}" ?> \n<template format_id="${surum}"><content><![CDATA[${METIN}]]></content>`
    + '<properties><pageFormat mediaSizeName="1" leftMargin="70.86" rightMargin="70.86" topMargin="70.86" bottomMargin="70.86" paperOrientation="1" /></properties>'
    + `<elements resolver="hvl-default"><paragraph Alignment="1" TabSet="72.0,144.0"><content startOffset="0" length="18" bold="true" /></paragraph><paragraph><content startOffset="18" length="${METIN.length - 18}" /></paragraph></elements>`
    + '<styles><style name="default" /><style name="hvl-default" family="Times New Roman" size="12" /></styles></template>';
const metinler = m => m.elements.map(p => p.runs.map(r => r.text || '').join('')).join('').replace(/\n/g, '');
const BEKLENEN = METIN.replace(/\n/g, '');

const paket = (icerik, secenek) => new JSZip().file('content.xml', icerik).generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', ...secenek });
function cp1254(s) {
    const e = { ı: 0xfd, İ: 0xdd, ğ: 0xf0, Ğ: 0xd0, ş: 0xfe, Ş: 0xde };
    return Buffer.from([...s].map(c => e[c] || c.charCodeAt(0)));
}
const der = (etiket, ic) => {
    const n = ic.length;
    const uz = n < 128 ? [n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
    return Buffer.concat([Buffer.from([etiket, ...uz]), ic]);
};

async function bekle(veri, kaynak) {
    const m = await C.parseUdf(veri);
    assert.equal(metinler(m), BEKLENEN);
    if (kaynak) assert.equal(m.paketKaynagi, kaynak);
    return m;
}

test('Zip olmadan kaydedilmiş düz XML UDF açılır', async () => {
    const m = await bekle(Buffer.from(xml()), 'xml');
    assert.equal(m.elements[0].runs[0].bold, true);
    assert.equal(m.formatVersion, '1.4');
    await bekle(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(xml())]), 'xml');
});

test('Türkçe Windows kodlamalı ve UTF-16 eski belgelerde harfler bozulmaz', async () => {
    await bekle(cp1254(xml('ISO-8859-9')), 'xml');
    await bekle(cp1254(xml('windows-1254')), 'xml');
    await bekle(cp1254(xml('UTF-8')), 'xml');
    await bekle(await paket(cp1254(xml('UTF-8'))), 'zip');
    await bekle(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml('UTF-16'), 'utf16le')]), 'xml');
});

test('Dizini eksik, yarım kalmış ve önüne veri eklenmiş paket açılır', async () => {
    const buyuk = xml().replace('</styles>', `</styles><!--${Array.from({ length: 4000 }, (_, i) => (i * 7919) % 9973).join(' ')}-->`);
    for (const ek of [{}, { streamFiles: true }, { compression: 'STORE' }]) {
        const z = await paket(buyuk, ek);
        await bekle(z.subarray(0, z.lastIndexOf(Buffer.from('PK\x01\x02', 'latin1'))), 'kurtarma');
        await bekle(Buffer.concat([Buffer.from('HTTP/1.1 200 OK\r\n\r\n'), z]));
    }
});

test('Önüne veri eklenmiş sıkıştırmasız paket, saat bilgisi ne olursa olsun paket sayılır', async () => {
    for (let saat = 0; saat < 24; saat++) {
        const z = await new JSZip().file('content.xml', xml(), { date: new Date(Date.UTC(2026, 11, 23, saat, saat * 2, saat * 2)) }).generateAsync({ type: 'nodebuffer', compression: 'STORE' });
        const veri = Buffer.concat([Buffer.from('HTTP/1.1 200 OK\r\n\r\n'), z]);
        assert.equal(C.icerikTuru(veri), 'zip', `saat ${saat}`);
        await bekle(veri);
    }
});

test('Paketin ortasından kesilen belgede metin kurtarılır', async () => {
    const z = await paket(xml().replace('</elements>', `<!--${Array.from({ length: 9000 }, (_, i) => (i * 7919) % 9973).join(' ')}--></elements>`));
    const m = await bekle(z.subarray(0, Math.floor(z.length * 0.6)), 'kurtarma');
    assert.match(m.kurtarildi, /metni kurtarıldı/);
});

test('Gzip ve imza zarfı içindeki belge açılır', async () => {
    await bekle(zlib.gzipSync(Buffer.from(xml())));
    const z = await paket(xml());
    const veri = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x01]);
    const tek = der(0x30, Buffer.concat([veri, der(0xa0, der(0x04, z))]));
    const parcali = Buffer.concat([veri, Buffer.from([0xa0, 0x80, 0x24, 0x80]), der(0x04, z.subarray(0, 200)), der(0x04, z.subarray(200)), Buffer.alloc(4)]);
    for (const govde of [tek, Buffer.concat([Buffer.from([0x30, 0x80]), parcali, Buffer.alloc(2)])]) {
        const m = await bekle(der(0x30, govde), 'imzali');
        assert.equal(m.isSigned, true);
    }
});

test('Uzantısı UDF olan başka dosyalarda neden açık yazılır', async () => {
    const durumlar = [
        [Buffer.alloc(0), /içi boş/], [Buffer.alloc(500), /içi boş/], [Buffer.from('%PDF-1.4\n%x'), /PDF belgesi/],
        [Buffer.from('{\\rtf1\\ansi x}'), /RTF belgesi/], [Buffer.from('<!DOCTYPE html><html><body>x</body></html>'), /web sayfası/],
        [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4]), /eski Word/], [Buffer.from([1, 2, 3, 250, 251, 4, 5, 6, 7]), /benzemiyor/],
        [await new JSZip().file('word/document.xml', '<a/>').generateAsync({ type: 'nodebuffer' }), /Word belgesi/]
    ];
    for (const [b, neden] of durumlar) await assert.rejects(C.parseUdf(b), neden);
});

test('Gerçek uzantı içerikten bulunur', async () => {
    const z = async f => new JSZip().file(f, '<a/>').generateAsync({ type: 'nodebuffer' });
    assert.equal(C.gercekUzanti(await z('word/document.xml')), 'docx');
    assert.equal(C.gercekUzanti(await z('content.xml')), 'udf');
    assert.equal(C.gercekUzanti(await new JSZip().file('mimetype', 'application/vnd.oasis.opendocument.text').file('content.xml', '<a/>').generateAsync({ type: 'nodebuffer' })), 'odt');
    assert.equal(C.gercekUzanti(Buffer.from(xml())), 'udf');
    assert.equal(C.gercekUzanti(Buffer.from('{\\rtf1 x}')), 'rtf');
    assert.equal(C.gercekUzanti(Buffer.from('düz yazı')), '');
});

test('Örnek belgelerde dizinsiz okuma, dizinli okumayla aynı sonucu verir', async () => {
    const dosyalar = ['UYAP_Kelime_Islemci_Surum_Duyurusu.udf', ...fs.readdirSync(path.resolve(__dirname, '../examples')).filter(f => f.endsWith('.udf')).map(f => 'examples/' + f)];
    for (const f of dosyalar) {
        const b = fs.readFileSync(path.resolve(__dirname, '..', f));
        const kesik = b.subarray(0, b.lastIndexOf(Buffer.from('PK\x01\x02', 'latin1')));
        const [x, y] = [await C.parseUdf(b), await C.parseUdf(kesik)];
        assert.equal(y.paketKaynagi, 'kurtarma', f);
        assert.equal(y.originalXmlText, x.originalXmlText, f);
    }
});
