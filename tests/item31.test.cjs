const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');

const ROOT = path.resolve(__dirname, '..');

function loadCoreDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="editor"></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only'
  });
  dom.window.JSZip = JSZip;
  dom.window.TextDecoder = TextDecoder;
  dom.window.TextEncoder = TextEncoder;
  const code = fs.readFileSync(path.join(ROOT, 'assets/js/uki-core.js'), 'utf8');
  vm.runInContext(code, dom.getInternalVMContext(), { filename: 'uki-core.js' });
  return dom;
}

async function buildUdf(xml) {
  const zip = new JSZip();
  zip.file('content.xml', xml);
  return zip.generateAsync({ type: 'uint8array' });
}

test('Item 31.1: <template><styles> & chained resolver inheritance preserves explicit inline attrs, originalStylesXml, and sanitizes run.family', async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<template format_id="1.8">
  <content><![CDATA[Merhaba Dünya
Üstbilgi
]]></content>
  <styles>
    <style name="base" family="Arial" size="14" bold="true" foreground="-65536" Alignment="2" LeftIndent="18.0" RightIndent="12.0" FirstLineIndent="6.0" LineSpacing="1.5" SpaceAbove="4.0" SpaceBelow="8.0" />
    <style name="child" resolver="base" italic="true" size="11" SpaceBelow="2.0" />
    <style name="loopA" resolver="loopB" family="Verdana" />
    <style name="loopB" resolver="loopA" underline="true" />
  </styles>
  <elements>
    <header startPage="1"><paragraph resolver="child"><content startOffset="14" length="8" /></paragraph></header>
    <paragraph resolver="child" Alignment="1">
      <content startOffset="0" length="7" />
      <content startOffset="7" length="6" bold="false" size="16" family='Bad"Font;Name{1}' />
    </paragraph>
    <paragraph resolver="loopA"><content startOffset="0" length="7" /></paragraph>
  </elements>
</template>`;

  const dom = loadCoreDom();
  const core = dom.window.UkiCore;
  const doc = await core.parseUdf(await buildUdf(xml));

  assert.ok(doc.originalStylesXml.includes('<style name="base"'));
  assert.ok(doc.originalStylesXml.includes('resolver="base"'));
  assert.equal(doc.styles.child.family, 'Arial');
  assert.equal(doc.styles.child.size, '11');
  assert.equal(doc.styles.child.bold, 'true');
  assert.equal(doc.styles.child.italic, 'true');
  assert.equal(doc.styles.child.SpaceAbove, '4.0');
  assert.equal(doc.styles.child.SpaceBelow, '2.0');

  const p0 = doc.elements[0];
  assert.equal(p0.alignment, 'center', 'Explicit Alignment="1" must override style Alignment="2"');
  assert.equal(p0.leftIndent, 18);
  assert.equal(p0.rightIndent, 12);
  assert.equal(p0.firstLineIndent, 6);
  assert.equal(p0.lineSpacing, 1.5);
  assert.equal(p0.spaceAbove, 4);
  assert.equal(p0.spaceBelow, 2);

  // First run inherits from paragraph resolver="child" -> chained "base"
  const r0 = p0.runs[0];
  assert.equal(r0.family, 'Arial');
  assert.equal(r0.size, 11);
  assert.equal(r0.bold, true);
  assert.equal(r0.italic, true);
  assert.equal(r0.foreground, '#ff0000');

  // Second run explicitly overrides bold="false", size="16", and supplies malformed family
  const r1 = p0.runs[1];
  assert.equal(r1.bold, false, 'Explicit bold="false" must NOT be overwritten by style bold="true"');
  assert.equal(r1.size, 16);
  assert.equal(r1.italic, true, 'Omitted italic must still inherit');

  // Header paragraph inherits from stylesMap
  assert.equal(doc.headerElement.paragraphs[0].runs[0].family, 'Arial');
  assert.equal(doc.headerElement.paragraphs[0].runs[0].italic, true);

  // Circular resolver does not crash or infinite-loop
  assert.equal(doc.elements[1].runs[0].family, 'Verdana');
  assert.equal(doc.elements[1].runs[0].underline, true);

  // Rendered DOM sanitizes malformed font-family quotes/semicolons/braces
  const pEl = core.paragraphToDom(p0);
  dom.window.document.getElementById('editor').appendChild(pEl);
  const spans = dom.window.document.querySelectorAll('#editor p span');
  const badSpan = Array.from(spans).find(s => s.textContent.includes('Dünya'));
  assert.ok(badSpan, 'Second run span should render');
  assert.ok(!badSpan.style.fontFamily.includes(';'), 'Semicolon must be stripped from fontFamily');
  assert.ok(!badSpan.style.fontFamily.includes('{'), 'Brace must be stripped from fontFamily');
  assert.ok(!badSpan.style.fontFamily.includes('Bad"Font'), 'Embedded double quote must be stripped');
  assert.ok(badSpan.style.fontFamily.includes('BadFontName1'), 'Safe part of font name should remain');

  dom.window.close();
});

function loadEsignDom(fetchImpl) {
  const dom = new JSDOM('<!doctype html><html><body><div id="editor"><p>İmzalanacak metin</p></div></body></html>', {
    url: 'https://udf.657.com.tr/',
    runScripts: 'outside-only'
  });
  dom.window.fetch = fetchImpl;
  dom.window.AbortController = AbortController;
  const code = fs.readFileSync(path.join(ROOT, 'assets/js/uki-esign.js'), 'utf8');
  vm.runInContext(code, dom.getInternalVMContext(), { filename: 'uki-esign.js' });
  return dom;
}

const flush = () => new Promise(r => setTimeout(r, 30));

test('Item 31.2: E-İmza skips no-cors HEAD probe, reports actionable CORS/PNA message on Failed to fetch, handles non-JSON HTML and normalized shapes, and has accessible tablist', async () => {
  // 1) Failed to fetch -> direct GET (no HEAD probe) + actionable Turkish message
  const calls1 = [];
  const dom1 = loadEsignDom(async (url, opts) => {
    calls1.push({ url: String(url), method: (opts && opts.method) || 'GET', mode: opts && opts.mode, hasSignal: !!(opts && opts.signal) });
    throw new TypeError('Failed to fetch');
  });
  dom1.window.UkiEsign.open();
  await flush();
  assert.equal(calls1.length, 1, 'Should NOT call HEAD no-cors probe before getCertificates');
  assert.equal(calls1[0].method, 'GET');
  assert.equal(calls1[0].mode, undefined);
  assert.equal(calls1[0].hasSignal, true, 'Request must attach AbortController signal');
  const txt1 = dom1.window.document.body.textContent;
  assert.ok(txt1.includes('Access-Control-Allow-Origin'), 'Should explain CORS header');
  assert.ok(txt1.includes('udf.adalet.gov.tr'), 'Should mention https://udf.adalet.gov.tr');

  // Accessible tablist & Left/Right arrow navigation
  const tablist = dom1.window.document.querySelector('[role="tablist"]');
  assert.ok(tablist, 'E-İmza modal must have role="tablist"');
  const tabs = tablist.querySelectorAll('[role="tab"]');
  assert.equal(tabs.length, 3);
  assert.doesNotMatch(dom1.window.document.querySelector('.ax-modal-backdrop').textContent, /mobil/i);
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[1].getAttribute('aria-selected'), 'false');
  assert.ok(tabs[0].getAttribute('aria-controls'));
  tabs[0].dispatchEvent(new dom1.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[0].getAttribute('aria-selected'), 'false');
  tabs[1].dispatchEvent(new dom1.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  dom1.window.close();

  // 2) Non-JSON HTML response -> reports HTTP status + snippet instead of bare SyntaxError
  const dom2 = loadEsignDom(async () => ({
    ok: false,
    status: 502,
    text: async () => '<html><body>Bad Gateway Proxy</body></html>'
  }));
  dom2.window.UkiEsign.open();
  await flush();
  const txt2 = dom2.window.document.body.textContent;
  assert.ok(txt2.includes('HTTP 502'), 'Should include HTTP status');
  assert.ok(txt2.includes('Bad Gateway'), 'Should include response snippet');
  assert.ok(!txt2.includes('SyntaxError'), 'Must not expose bare SyntaxError');
  dom2.window.close();

  // 3) 200 OK with HTML -> reports HTTP status + JSON dışı yanıt
  const dom3 = loadEsignDom(async () => ({
    ok: true,
    status: 200,
    text: async () => '<!doctype html><html>Login required</html>'
  }));
  dom3.window.UkiEsign.open();
  await flush();
  const txt3 = dom3.window.document.body.textContent;
  assert.ok(txt3.includes('JSON dışı'), 'Should report non-JSON body');
  assert.ok(txt3.includes('HTTP 200'), 'Should include HTTP 200');
  dom3.window.close();

  // 4) Normalized response shape { data: { certificates: [...] } }
  const dom4 = loadEsignDom(async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ data: { certificates: [{ certificateId: 'c1', subject: 'Ali Veli', subjectSerial: '12345678901' }] } })
  }));
  dom4.window.UkiEsign.open();
  await flush();
  const sel = dom4.window.document.querySelector('select.ax-input');
  assert.ok(sel && sel.options.length === 1 && sel.options[0].value === 'c1', 'Should parse j.data.certificates shape');
  dom4.window.close();

  // 5) Batch tab passes ?library=<lib>&apdu=<0|1> consistently
  const batchUrls = [];
  const dom5 = loadEsignDom(async (url) => {
    batchUrls.push(String(url));
    return { ok: true, status: 200, text: async () => JSON.stringify([]) };
  });
  dom5.window.localStorage.setItem('uki_esign_settings_v1', JSON.stringify({ pkcs11Library: 'akisp11', apduActive: true }));
  dom5.window.UkiEsign.openBatch();
  const fileInp = dom5.window.document.querySelector('input[type="file"]');
  const pinInp = dom5.window.document.querySelector('input[type="password"]');
  const goBtn = dom5.window.document.querySelector('button.tool-btn-primary');
  const fakeFile = new dom5.window.File(['dummy'], 'test.udf', { type: 'application/octet-stream' });
  Object.defineProperty(fileInp, 'files', { value: [fakeFile], configurable: true });
  fileInp.dispatchEvent(new dom5.window.Event('change'));
  pinInp.value = '1234';
  goBtn.click();
  await flush();
  assert.ok(batchUrls.some(u => u.includes('api/v1/signature/getCertificates?library=akisp11&apdu=1')), 'Batch tab must send library and apdu query string');
  dom5.window.close();
});

test('Item 31.3: Sidebar & Find/Replace tabs have ARIA tablist/arrow keys, duplicate Ctrl+F/H removed, and modal inputs are guarded', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'assets/js/app.js'), 'utf8');

  // Verify no duplicate Ctrl+F/H listener in app.js
  const ctrlFMatches = appJs.match(/key === 'f'/g) || [];
  assert.equal(ctrlFMatches.length, 1, 'app.js must have only one Ctrl+F listener');
  assert.ok(!/openModal\(modalFindReplace\);\s*\}\s*else if \(key === 'k'\)/.test(appJs), 'Duplicate openModal(modalFindReplace) branch must be removed');
  assert.ok(appJs.includes('inModalFormField'), 'Global editor shortcut handler must guard form inputs inside modals');

  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only' });
  const d = dom.window.document;

  const sidebarList = d.querySelector('.sidebar-tab-buttons');
  assert.equal(sidebarList.getAttribute('role'), 'tablist');
  const pTab = d.getElementById('tab-btn-pages');
  const oTab = d.getElementById('tab-btn-outline');
  assert.equal(pTab.getAttribute('role'), 'tab');
  assert.equal(oTab.getAttribute('role'), 'tab');
  assert.equal(pTab.getAttribute('aria-selected'), 'true');
  assert.equal(oTab.getAttribute('aria-selected'), 'false');
  assert.equal(pTab.getAttribute('aria-controls'), 'thumbnails-list');
  assert.equal(oTab.getAttribute('aria-controls'), 'sidebar-outline-content');

  const findList = d.querySelector('.find-replace-tabs');
  assert.equal(findList.getAttribute('role'), 'tablist');
  const fTab = d.getElementById('tab-btn-find');
  const rTab = d.getElementById('tab-btn-replace');
  assert.equal(fTab.getAttribute('role'), 'tab');
  assert.equal(rTab.getAttribute('role'), 'tab');
  assert.equal(fTab.getAttribute('aria-selected'), 'true');
  assert.equal(rTab.getAttribute('aria-selected'), 'false');
  assert.equal(fTab.getAttribute('aria-controls'), 'find-replace-panel');
  assert.equal(rTab.getAttribute('aria-controls'), 'find-replace-panel');
  assert.equal(d.getElementById('find-replace-panel').getAttribute('role'), 'tabpanel');

  dom.window.close();
});
