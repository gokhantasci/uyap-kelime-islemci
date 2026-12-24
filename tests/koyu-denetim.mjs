// Koyu ve açık görünümde bütün pencere, menü ve sekmelerdeki yazıların karşıtlığını ölçer; ikinci turda :hover kuralları zorlanır.
// Kullanım: node tests/koyu-denetim.mjs [adres] [dark|light] [ayrıntı] [serit|klasik|telefon]
import { chromium } from 'playwright-core';
const [adres = 'http://127.0.0.1:47990/', tema = 'dark', ayrinti, gorunum = 'serit'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const parcalar = await Promise.all(['sekme', 'pencere', 'komut'].map(async bolum => {
const p = await b.newPage({ viewport: gorunum === 'telefon' ? { width: 390, height: 844 } : { width: 1440, height: 900 } }); p.on('dialog', d => d.dismiss()); p.on('pageerror', e => console.log('SAYFA HATASI', e.message));
await p.addInitScript(t => { for (const k of ['theme', 'uki_theme', 'ax_theme', 'uki-theme']) localStorage.setItem(k, t); }, tema);
await p.goto(adres); await p.waitForFunction(() => window.UkiApp); await p.waitForTimeout(2500);
await p.evaluate(([t, g]) => { document.documentElement.setAttribute('data-theme', t); if (g === 'klasik') document.documentElement.setAttribute('data-ui-theme', 'uyap-classic'); }, [tema, gorunum]);
return p.evaluate(async bolum => {
  const st = document.createElement('style'); st.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.append(st);
  // :hover kurallarının .__h kopyası
  for (const s of [...document.styleSheets]) { let r; try { r = s.cssRules; } catch { continue; } const gez = (liste, sahip) => { for (let i = liste.length - 1; i >= 0; i--) { const k = liste[i]; if (k.cssRules && !k.selectorText) gez(k.cssRules, k); else if (k.selectorText && /:(hover|focus(-visible|-within)?|active)\b/.test(k.selectorText)) { try { sahip.insertRule(k.cssText.replace(/:hover/g, '.__h').replace(/:focus(-visible|-within)?/g, '.__f').replace(/:active/g, '.__f'), i + 1); } catch { /* sözde öğe */ } } } }; gez(r, s); }
  const renk = c => { const sr = /color\(srgb ([^)]+)\)/.exec(c); if (sr) { const v = sr[1].split(/[ /]+/).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] === undefined ? 1 : v[3]]; } const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const v = m[1].split(/[ ,/]+/).map(Number); return [v[0], v[1], v[2], v[3] === undefined ? 1 : v[3]]; };
  const ust = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const L = c => { const f = c.slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const K = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const zeminler = e => { const kat = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n), g = [...s.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(m => renk(m[0])); if (s.backgroundImage.includes('gradient') && g.length) { kat.push(g); if (g.every(x => x[3] === 1)) break; } const z = renk(s.backgroundColor); if (z && z[3]) { kat.push([z]); if (z[3] === 1) break; } }
    let t = [[255, 255, 255, 1]]; for (const k of kat.reverse()) t = k.flatMap(x => t.map(y => ust(x, y))).slice(0, 8); return t; };
  const gorunur = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && +s.opacity > .05; };
  const olc = (kok, yer, hal, cikti) => { for (const e of kok.querySelectorAll('*')) { if (e.closest('#editor,.a4-antet-layer,svg,canvas,script,style,[disabled],[aria-disabled=true],.disabled')) continue; const giris = /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && !/^(checkbox|radio|range|color|file|hidden)$/.test(e.type); const metin = giris ? (e.value || e.placeholder || '') : [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim(); if (!metin || !/[\p{L}\p{N}×✕]/u.test(metin) || !gorunur(e)) continue;
      const s = getComputedStyle(e, giris && !e.value && e.placeholder ? '::placeholder' : null); let f = renk(s.webkitTextFillColor) || renk(s.color); if (!f) continue; let op = +(s.opacity || 1) || 1; for (let n = giris && !e.value ? e : e.parentElement; n; n = n.parentElement) op *= +getComputedStyle(n).opacity; if (op < .1) continue; f = [f[0], f[1], f[2], f[3] * op];
      if (s.webkitTextFillColor && s.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue;
      const k = Math.min(...zeminler(e).map(z => K(ust(f, z), z))); if (k < 4.5) cikti.push({ yer, hal, k: +k.toFixed(2), ne: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' ? e.className.split(/\s+/).filter(c => c && c !== '__h' && c !== '__f').map(c => '.' + c).join('') : ''), metin: metin.replace(/\s+/g, ' ').slice(0, 34), renk: s.color }); } };
  const ikisi = (kok, yer, c) => { olc(kok, yer, 'normal', c); const h = [kok, ...kok.querySelectorAll('*')]; h.forEach(x => x.classList.add('__h')); olc(kok, yer, 'hover', c); h.forEach(x => x.classList.add('__f')); olc(kok, yer, 'odak', c); h.forEach(x => x.classList.remove('__h', '__f')); };
  const c = [], yerler = [];
  if (bolum === 'sekme') for (const s of document.querySelectorAll('.rb-sekme')) { if (!s.offsetWidth) continue; s.click(); await new Promise(r => setTimeout(r, 60)); yerler.push('sekme ' + s.dataset.ad); ikisi(document.body, 'sekme ' + s.dataset.ad, c); }
  const menuler = document.querySelectorAll('.rb-acilir,[class*=dropdown-menu],[class*=dropdown-content],[id$=-menu]');
  if (bolum === 'sekme') menuler.forEach(m => { const o = m.getAttribute('style'), g = m.hidden; m.hidden = false; m.style.setProperty('display', 'block', 'important'); m.style.setProperty('visibility', 'visible', 'important'); m.style.setProperty('opacity', '1', 'important'); if (m.offsetWidth) { const ad = 'menü ' + (m.id || m.className); yerler.push(ad); ikisi(m, ad, c); } m.hidden = g; o === null ? m.removeAttribute('style') : m.setAttribute('style', o); });
  const pencereler = [...document.querySelectorAll('[id^=modal-],[id$=-modal],.ax-modal,dialog')].filter(m => !m.parentElement.closest('[id^=modal-],[id$=-modal],.ax-modal,dialog'));
  if (bolum === 'pencere') for (const m of pencereler) { const o = m.getAttribute('style'), g = m.hidden, s = m.className; m.hidden = false; m.classList.add('show', 'active', 'open'); m.style.setProperty('display', 'flex', 'important'); m.style.setProperty('visibility', 'visible', 'important'); m.style.setProperty('opacity', '1', 'important');
    const paneller = [...m.querySelectorAll('[role=tabpanel],[class*=tab-pane],[class*=tab-content],[id*=panel-],[id*=pane-]')], e = paneller.map(x => x.getAttribute('style')); paneller.forEach(x => x.style.setProperty('display', 'block', 'important'));
    const ad = 'pencere ' + (m.id || s); yerler.push(ad); ikisi(m, ad, c); paneller.forEach((x, i) => e[i] === null ? x.removeAttribute('style') : x.setAttribute('style', e[i])); m.className = s; m.hidden = g; o === null ? m.removeAttribute('style') : m.setAttribute('style', o); }
  // Düğmeye basınca kurulan pencereler: her komut çalıştırılır, yeni açılan katman ölçülür, sonra kapatılır.
  window.print = () => {}; window.open = () => null; navigator.share = async () => {}; HTMLAnchorElement.prototype.click = function () {}; const dosya = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') dosya.call(this); };
  if (bolum !== 'komut') return { yerler: yerler.length, c, komut: 0 };
  const katmanlar = () => [...document.body.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return (s.position === 'fixed' || s.position === 'absolute' || e.tagName === 'DIALOG') && e.offsetWidth > 120 && e.offsetHeight > 40 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('#editor'); });
  const komutlar = [...document.querySelectorAll('.rb-hizli button, .rb-panel button, .rb-acilir button, .rb-kap button, #ude-file-menu button, [class*=uki-seal]')].filter(x => !/temayı|görünüm|tema|Tam ekran|Yenile|Çıkış|Yeni belge/i.test(x.textContent + x.title)), gorulen = new Set();
  const kd = document.documentElement, asil = ['data-theme', 'data-ui-theme', 'data-ui-duzen', 'data-doc-theme'].map(a => [a, kd.getAttribute(a)]), temaSabit = () => asil.forEach(([a, v]) => { if (kd.getAttribute(a) !== v) v === null ? kd.removeAttribute(a) : kd.setAttribute(a, v); });
  for (const k of komutlar) { const eski = new Set(katmanlar()); try { k.click(); } catch { continue; } await new Promise(r => setTimeout(r, 120)); temaSabit();
    const yeni = katmanlar().filter(x => !eski.has(x)), kok = yeni.filter(x => !yeni.some(y => y !== x && y.contains(x)));
    for (const x of kok) { const im = (x.id || x.className) + (x.querySelector('h1,h2,h3,h4,b')?.textContent || ''); if (gorulen.has(im)) continue; gorulen.add(im); const ad = 'komut ' + (k.textContent || k.title).trim().slice(0, 24); yerler.push(ad);
      const sekmeler = [...x.querySelectorAll('[role=tab],[class*=tab-btn],button[data-tab]')]; if (!sekmeler.length) ikisi(x, ad, c); for (const s of sekmeler) { s.click(); await new Promise(r => setTimeout(r, 40)); ikisi(x, ad + '/' + s.textContent.trim(), c); } }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    for (const x of kok) { if (!x.isConnected || !x.offsetWidth) continue; const kap = x.querySelector('.ax-modal-close,[aria-label*=apat],[class*=close]'); if (kap) kap.click(); if (x.isConnected && x.offsetWidth) x.style.setProperty('display', 'none'); }
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' })); }
  return { yerler: yerler.length, c, komut: komutlar.length };
}, bolum);
}));
const sonuc = { yerler: 0, komut: 0, c: [] }; for (const x of parcalar) { sonuc.yerler += x.yerler; sonuc.komut += x.komut; sonuc.c.push(...x.c); }
const tekil = new Map(); for (const x of sonuc.c) { const k = x.ne + '|' + x.renk + '|' + x.hal; const v = tekil.get(k); if (!v) tekil.set(k, { ...x, say: 1 }); else { v.say++; v.k = Math.min(v.k, x.k); } }
const l = [...tekil.values()].sort((a, b) => a.k - b.k);
console.log(`${gorunum} ${tema}: ${sonuc.yerler} yer, ${sonuc.komut} komut, ${l.length} ayrı okunmaz yazı (${sonuc.c.length} toplam)`);
const n = ayrinti === undefined ? 60 : +ayrinti; for (const x of l.slice(0, n)) console.log(`${x.k} ${x.hal[0]} ×${x.say} ${x.ne.slice(0, 74)} "${x.metin}" ${x.renk.replace(/\s/g, '')} @${x.yer.slice(0, 34)}`);
await b.close(); process.exitCode = l.length ? 1 : 0;
