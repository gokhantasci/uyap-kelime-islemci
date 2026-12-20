import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.udf': 'application/octet-stream',
  '.md': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let fp = path.join(root, urlPath === '/' ? 'index.html' : urlPath);
  if (!fp.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }));
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

async function auditPages() {
  return page.evaluate(() => {
    const ed = document.getElementById('editor');
    const rect = ed.getBoundingClientRect();
    const sc = ed.offsetWidth ? rect.width / ed.offsetWidth : 1;
    const W = ed.offsetWidth;
    const H = Math.round((W * 297) / 210);
    const S = H + 28;
    const minH = parseFloat(ed.style.minHeight) || H;
    const pageCount = Math.max(1, Math.round((minH + 28) / S));
    const perPage = Array.from({ length: pageCount }, (_, i) => ({ page: i + 1, textLen: 0 }));
    const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const txt = (node.nodeValue || '').trim();
      if (!txt) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest('.page-boundaries-layer, .a4-antet-layer, .a4-watermark-layer, .pb-spacer, .e-sign-seal-badge')) continue;
      const r = document.createRange();
      r.selectNodeContents(node);
      const rects = r.getClientRects();
      for (const cr of rects) {
        if (cr.height <= 0) continue;
        const top = (cr.top - rect.top) / sc;
        const pIdx = Math.max(0, Math.min(pageCount - 1, Math.floor((top + 2) / S)));
        perPage[pIdx].textLen += Math.ceil(txt.length / rects.length);
      }
    }
    return { pageCount, perPage, spacerCount: ed.querySelectorAll('.pb-spacer').length };
  });
}

try {
  // 1. Açılış (Sürüm Duyurusu) — boş ara sayfa olmamalı
  await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const startup = await auditPages();
  console.log('1. Startup pagination:', JSON.stringify(startup));
  assert.ok(startup.pageCount >= 2 && startup.pageCount <= 4, `Beklenen 2-4 sayfa, gelen: ${startup.pageCount}`);
  for (const p of startup.perPage) {
    assert.ok(p.textLen > 50, `Sayfa ${p.page} boş görünüyor (textLen=${p.textLen})`);
  }

  // 2. Çok sayfalı OL + Tablo + Uzun Paragraf sayfalama testi (boş ara sayfa sıfır)
  await page.evaluate(() => {
    const ed = document.getElementById('editor');
    const items = Array.from({ length: 35 }, (_, i) => `<li><strong>Madde ${i + 1}:</strong> Adalet Bakanlığı UYAP Web Editörü çok sayfalı liste bölme testi için örnek hukuki paragraf metni ve detay açıklaması.</li>`).join('');
    const rows = Array.from({ length: 28 }, (_, i) => `<tr><td>${i + 1}</td><td>2026/${100 + i} Esas</td><td>Mahkeme karar satırı örneği ve harç tutarı</td></tr>`).join('');
    const longP = '<p style="text-align:justify;">' + 'Hukuk Muhakemeleri Kanunu ve Tebligat Kanunu uyarınca yapılan yargılama işlemlerinde usul kurallarına tam riayet edilmesi zorunludur. '.repeat(28) + '</p>';
    ed.innerHTML = `<ol>${items}</ol><table border="1" style="width:100%;border-collapse:collapse;"><tbody>${rows}</tbody></table>${longP}`;
    window.UkiPages.repaginate();
  });
  await page.waitForTimeout(400);
  const multi = await auditPages();
  console.log('2. Multi-page OL+Table+P:', JSON.stringify(multi));
  assert.ok(multi.pageCount >= 3 && multi.pageCount <= 10, `Beklenen 3-10 sayfa, gelen: ${multi.pageCount}`);
  for (const p of multi.perPage) {
    assert.ok(p.textLen > 40, `Çok sayfalı testte sayfa ${p.page} boş kaldı!`);
  }

  // 3. Hizalama (left/center/right/justify) ve stillendirme + UDF XML dışa aktarım paritesi
  const styleResult = await page.evaluate(async () => {
    const ed = document.getElementById('editor');
    ed.innerHTML = `
      <p style="text-align:left;"><span style="font-family:'Times New Roman';font-size:12pt;font-weight:700;">SOLA HİZALI KALIN</span></p>
      <p style="text-align:center;"><span style="font-family:'Times New Roman';font-size:14pt;font-style:italic;text-decoration:underline;">ORTALI EĞİK ALTI ÇİZGİLİ</span></p>
      <p style="text-align:right;"><span style="color:#c8102e;">SAĞA YASLI KIRMIZI</span></p>
      <p style="text-align:justify;line-height:1.5;text-indent:36pt;"><span style="background-color:#fef08a;">İKİ YANA YASLI VURGULU PARAGRAF</span></p>
    `;
    window.UkiPages.repaginate();
    const ps = [...ed.querySelectorAll('p')];
    const aligns = ps.map((p) => getComputedStyle(p).textAlign);
    const zip = await window.JSZip.loadAsync(await window.__ukiBuildUdfBlob());
    const xml = await zip.file('content.xml').async('string');
    return { aligns, hasXml: xml.length > 0, hasAlign1: xml.includes('Alignment="1"'), hasAlign2: xml.includes('Alignment="2"'), hasAlign3: xml.includes('Alignment="3"'), hasBold: xml.includes('bold="true"'), hasItalic: xml.includes('italic="true"'), hasUnderline: xml.includes('underline="true"') };
  });
  console.log('3. Alignment & Styling parity:', JSON.stringify(styleResult));
  assert.deepEqual(styleResult.aligns, ['left', 'center', 'right', 'justify']);

  for (const [key, val] of Object.entries(styleResult)) if (key !== 'aligns') assert.equal(val, true, key);

  // 4. Embed SDK sayfası (embed.html?mode=editor) hatasız yüklenir
  const embedErrors = [];
  page.on('pageerror', (e) => embedErrors.push(e.message));
  await page.goto(`${baseUrl}/embed.html?mode=editor&theme=light`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const embedOk = await page.evaluate(() => Boolean(document.querySelector('[contenteditable="true"], #editor, .uki-embed-editor')));
  console.log('4. Embed mode:', { embedOk, embedErrors });
  assert.ok(embedOk);
  assert.equal(embedErrors.length, 0, `Embed sayfasında JS hatası: ${embedErrors.join('; ')}`);

  console.log('ALL BROWSER PARITY TESTS PASSED!');
} finally {
  await browser.close();
  server.close();
}
