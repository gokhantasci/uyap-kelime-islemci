/**
 * UkiOcrMotor — Taranmış sayfayı ya da telefon fotoğrafını düzenlenebilir belgeye çevirir; her şey bu bilgisayarda çalışır.
 * Akış: gölge ve soluk zemin giderilir → sayfa yönü ve eğikliği düzeltilir → tablo çizgileri bulunup silinir → Tesseract okur →
 * kelimelerin yerinden paragraf, girinti, hizalama, kalın yazı, tablo ve yan yana imza blokları kurulur.
 */
(function (window, document) {
    'use strict';
    const UZUN_KENAR = 3300;              // A4 için yaklaşık 280 nokta/inç
    const kacis = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const orta = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
    const tuval = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
    const cizer = (c) => c.getContext('2d', { willReadFrequently: true });

    // ------------------------------------------------------------ görüntü
    function olcekle(kaynak, uzun) {
        const w = kaynak.naturalWidth || kaynak.width, h = kaynak.naturalHeight || kaynak.height;
        if (!w || !h) throw new Error('Görsel henüz çözümlenmedi.');
        const o = Math.min(3, uzun / Math.max(w, h)), c = tuval(w * o, h * o), x = cizer(c);
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.imageSmoothingQuality = 'high'; x.drawImage(kaynak, 0, 0, c.width, c.height);
        return c;
    }
    function griye(c) {
        const d = cizer(c).getImageData(0, 0, c.width, c.height).data, g = new Uint8ClampedArray(c.width * c.height);
        for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        return g;
    }
    function gridenTuvale(g, w, h) {
        const c = tuval(w, h), x = cizer(c), im = x.createImageData(w, h), d = im.data;
        for (let i = 0, j = 0; j < g.length; i += 4, j++) { d[i] = d[i + 1] = d[i + 2] = g[j]; d[i + 3] = 255; }
        x.putImageData(im, 0, 0);
        return c;
    }
    /** Her bölgenin kâğıt rengini kestirip ona böler: gölge, sararma ve soluk baskı ortadan kalkar. */
    function zeminiDuzelt(g, w, h) {
        const B = 16, bw = Math.ceil(w / B), bh = Math.ceil(h / B);
        let z = new Float32Array(bw * bh);
        for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
            const t = new Uint16Array(32); let n = 0;
            for (let y = by * B; y < Math.min(h, by * B + B); y += 2) for (let x = bx * B; x < Math.min(w, bx * B + B); x += 2) { t[g[y * w + x] >> 3]++; n++; }
            let k = 31, s = 0; for (; k > 0; k--) { s += t[k]; if (s > n * 0.2) break; }
            z[by * bw + bx] = k * 8 + 4;
        }
        const gec = (f) => { const y = new Float32Array(z.length); for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) y[j * bw + i] = f(i, j); z = y; };
        const al = (i, j) => z[Math.max(0, Math.min(bh - 1, j)) * bw + Math.max(0, Math.min(bw - 1, i))];
        gec((i, j) => { let m = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) m = Math.max(m, al(i + a, j + b)); return m; });
        for (let t = 0; t < 2; t++) gec((i, j) => { let m = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) m += al(i + a, j + b); return m / 9; });
        const y = new Uint8ClampedArray(g.length), dag = new Uint32Array(256);
        for (let j = 0; j < h; j++) {
            const fy = j / B - 0.5, y0 = Math.floor(fy), ay = fy - y0;
            for (let i = 0; i < w; i++) {
                const fx = i / B - 0.5, x0 = Math.floor(fx), ax = fx - x0;
                const k = (al(x0, y0) * (1 - ax) + al(x0 + 1, y0) * ax) * (1 - ay) + (al(x0, y0 + 1) * (1 - ax) + al(x0 + 1, y0 + 1) * ax) * ay;
                const v = Math.min(255, g[j * w + i] * 255 / Math.max(24, k)); y[j * w + i] = v; dag[v | 0]++;
            }
        }
        // En koyu binde beş mürekkep, %90 üstü kâğıt sayılır
        let s = 0, koyu = 0; const esik = g.length * 0.005; for (; koyu < 160; koyu++) { s += dag[koyu]; if (s > esik) break; }
        const ust = 232, tablo = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) tablo[v] = (v - koyu) * 255 / Math.max(30, ust - koyu);
        for (let i = 0; i < y.length; i++) y[i] = tablo[y[i]];
        return y;
    }
    /** Mürekkep noktalarının satırlara en keskin oturduğu açı (derece); yan duran sayfada dik yön de denenir. */
    function yonBul(g, w, h) {
        const ad = Math.max(1, Math.round(Math.max(w, h) / 1100)), xs = [], ys = [];
        for (let y = 0; y < h; y += ad) for (let x = 0; x < w; x += ad) if (g[y * w + x] < 110) { xs.push(x / ad); ys.push(y / ad); }
        if (xs.length < 200) return { yan: false, aci: 0 };
        const atla = Math.max(1, Math.floor(xs.length / 45000));
        const puan = (aci, yan) => {
            const c = Math.cos(aci * Math.PI / 180), s = Math.sin(aci * Math.PI / 180); let p = 0;
            const dizi = new Float64Array(4000);
            for (let i = 0; i < xs.length; i += atla) { const a = yan ? ys[i] : xs[i], b = yan ? xs[i] : ys[i]; dizi[1000 + Math.round(b * c - a * s)]++; }
            for (let i = 1; i < dizi.length; i++) p += (dizi[i] - dizi[i - 1]) ** 2;
            return p;
        };
        const ara = (yan) => {
            let en = { p: -1, aci: 0 };
            for (let a = -9; a <= 9; a += 0.5) { const p = puan(a, yan); if (p > en.p) en = { p, aci: a }; }
            for (let a = en.aci - 0.4, son = en.aci + 0.4; a <= son; a += 0.1) { const p = puan(a, yan); if (p > en.p) en = { p, aci: a }; }
            return en;
        };
        const d = ara(false), y = ara(true), yan = y.p > d.p * 1.15;
        return { yan, aci: yan ? -y.aci : d.aci };
    }
    /** Sayfayı çevirir: `ceyrek` 90 derecelik adım, `aci` küçük eğiklik. */
    function cevir(c, ceyrek, aci) {
        const yan = ceyrek % 2, w = yan ? c.height : c.width, h = yan ? c.width : c.height, y = tuval(w, h), x = cizer(y);
        x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high';
        x.translate(w / 2, h / 2); x.rotate(ceyrek * Math.PI / 2 - aci * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2);
        return y;
    }

    // ------------------------------------------------------------ tablo çizgileri
    /** Uzun yatay ve dikey koyu çizgileri bulur, görüntüden siler; ızgara oluşturanları tablo olarak verir. */
    function tablolariAyikla(g, w, h) {
        const enazY = Math.round(w * 0.12), enazD = Math.max(36, Math.round(h * 0.0115)), yatay = [], dikey = [];
        const koyu = (x, y) => g[y * w + x] < 150;
        const topla = (liste, bas, son, k, ku) => { const e = liste.find((l) => Math.abs(l.k1 - k) <= 3 && Math.min(l.son, son) - Math.max(l.bas, bas) > -12); if (e) { e.k1 = k; e.bas = Math.min(e.bas, bas); e.son = Math.max(e.son, son); } else liste.push({ k0: k, k1: k, bas, son, ku }); };
        for (let y = 1; y < h - 1; y++) { let b = -1, bos = 0; for (let x = 0; x <= w; x++) { const d = x < w && (koyu(x, y) || koyu(x, y - 1) || koyu(x, y + 1)); if (d) { if (b < 0) b = x; bos = 0; } else if (b >= 0 && (++bos > 4 || x === w)) { if (x - bos - b >= enazY) topla(yatay, b, x - bos, y); b = -1; bos = 0; } } }
        if (yatay.length < 2) return [];
        const ust = Math.min(...yatay.map((l) => l.k0)), alt = Math.max(...yatay.map((l) => l.k1));
        for (let x = 1; x < w - 1; x++) { let b = -1, bos = 0; for (let y = ust; y <= alt + 1; y++) { const d = y <= alt && (koyu(x, y) || koyu(x - 1, y) || koyu(x + 1, y)); if (d) { if (b < 0) b = y; bos = 0; } else if (b >= 0 && (++bos > 4 || y > alt)) { if (y - bos - b >= enazD) topla(dikey, b, y - bos, x); b = -1; bos = 0; } } }
        const ince = (l) => l.k1 - l.k0 <= Math.max(10, w * 0.005), Y = yatay.filter(ince), tablolar = [], kullan = new Set();
        // Harf gövdesi çizgi sayılmaz: gerçek dikey çizginin iki ucu da bir yatay çizgiye değer
        const degen = (y, d) => Y.some((l) => Math.abs((l.k0 + l.k1) / 2 - y) <= 14 && l.bas - 14 <= d.k0 && l.son + 14 >= d.k1), D = dikey.filter((d) => ince(d) && degen(d.bas, d) && degen(d.son, d));
        // Yatay çizgi, aynı dikeylerle bağlı olduğu sürece aynı tablodadır
        Y.sort((a, b) => a.k0 - b.k0).forEach((ilk) => {
            if (kullan.has(ilk)) return;
            const grup = [ilk]; let degisti = true;
            const bagli = (a, b) => D.filter((d) => d.k0 >= Math.max(a.bas, b.bas) - 12 && d.k1 <= Math.min(a.son, b.son) + 12 && d.bas <= Math.min(a.k0, b.k0) + 14 && d.son >= Math.max(a.k1, b.k1) - 14).length >= 2;
            while (degisti) { degisti = false; Y.forEach((y) => { if (!grup.includes(y) && !kullan.has(y) && grup.some((q) => bagli(q, y))) { grup.push(y); degisti = true; } }); }
            if (grup.length < 2) return;
            grup.forEach((y) => kullan.add(y));
            const birlestir = (l) => l.sort((a, b) => a - b).reduce((o, v) => { if (!o.length || v - o[o.length - 1] > 14) o.push(v); return o; }, []);
            const ys = birlestir(grup.map((l) => (l.k0 + l.k1) / 2)), y0 = ys[0], y1 = ys[ys.length - 1], ic = D.filter((d) => d.son > y0 + 10 && d.bas < y1 - 10 && d.k0 >= ilk.bas - 14 && d.k1 <= ilk.son + 14), xs = birlestir(ic.map((d) => (d.k0 + d.k1) / 2));
            if (xs.length < 2 || (xs.length === 2 && ys.length === 2)) return;
            const var_ = (x, a, b) => ic.some((d) => Math.abs((d.k0 + d.k1) / 2 - x) <= 14 && Math.min(d.son, b) - Math.max(d.bas, a) > (b - a) * 0.6);
            tablolar.push({ xs, ys, x0: xs[0], x1: xs[xs.length - 1], y0, y1, dikeyVar: var_, hucre: ys.slice(1).map(() => xs.slice(1).map(() => [])) });
        });
        // Çizgiler harf sanılmasın: tablo çizgileri ve bağımsız ince çizgiler beyaza boyanır
        const sil = (x0, y0, x1, y1) => { for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) g[y * w + x] = 255; };
        Y.forEach((l) => sil(l.bas - 2, l.k0 - 2, l.son + 2, l.k1 + 2));
        D.filter((d) => tablolar.some((t) => d.k0 >= t.x0 - 14 && d.k1 <= t.x1 + 14 && d.bas < t.y1 && d.son > t.y0)).forEach((l) => sil(l.k0 - 2, l.bas - 2, l.k1 + 2, l.son + 2));
        return tablolar;
    }

    // ------------------------------------------------------------ yerleşim
    /** Kelimenin ortalama yatay çizgi kalınlığı: kalın yazıda belirgin artar. */
    function kalinlik(g, w, b) {
        let koyu = 0, parca = 0;
        for (let y = b.y0; y < b.y1; y += 2) { let ic = false; for (let x = b.x0; x < b.x1; x++) { const k = g[y * w + x] < 128; if (k) { koyu++; if (!ic) parca++; } ic = k; } }
        return parca ? koyu / parca : 0;
    }
    const LISTE = /^(?:\d{1,2}\s?[-.)]|[a-zçğıöşü]\s?[-)]|[-•*▪])\s*\S/i;
    function yerlestir(veri, g, w, h, tablolar) {
        const satirlar = [];
        let kelimeler = [];
        (veri.blocks || []).forEach((b) => (b.paragraphs || []).forEach((p) => (p.lines || []).forEach((l) => {
            const k = (l.words || []).filter((x, i) => x.text.trim() && (x.confidence > 35 || (!i && /^[\dIl|]{1,2}[-.)]/.test(x.text)) || (/[\p{L}\p{N}]{2}/u.test(x.text) && x.confidence > 12))).map((x, i) => ({ metin: i ? x.text.trim() : x.text.trim().replace(/^[Il|](?=[-.)]$)/, '1'), g: x.confidence, ...x.bbox }));
            kelimeler = kelimeler.concat(k);
            const dis = k.filter((x) => { const mx = (x.x0 + x.x1) / 2, my = (x.y0 + x.y1) / 2, t = tablolar.find((q) => mx > q.x0 && mx < q.x1 && my > q.y0 && my < q.y1); if (!t) return true; let r = t.ys.findIndex((y) => y > my) - 1, c = t.xs.findIndex((z) => z > mx) - 1; while (c > 0 && !t.dikeyVar(t.xs[c], t.ys[r], t.ys[r + 1])) c--; t.hucre[r][c].push(x); return false; });
            if (dis.length) satirlar.push(dis);
        })));
        if (!kelimeler.length) return { html: '', metin: '', kuskulu: [] };
        // Yalnız satır üstüne uzayan, altına inmeyen ve noktalı/işaretli büyük harf taşımayan sözcükler boy ölçer
        const buyuk = (k) => /[A-Z0-9bdfhkl]/.test(k.metin) && !/[gğjpqyçşQJÇĞİÖŞÜÂÎÛ,;()\/'"]/.test(k.metin), boy = orta(kelimeler.filter(buyuk).map((k) => k.y1 - k.y0)) || 24;
        const kal = orta(kelimeler.filter((k) => k.metin.length > 2).map((k) => (k.kal = kalinlik(g, w, k)))) || 1;
        const pt = Math.abs(h / w - 1.414) < 0.12 ? 595 / w : 8.4 / boy;
        // Yan yana düşen satır parçaları tek satır olur; büyük boşluk yeni sütundur
        satirlar.forEach((l) => l.sort((a, b) => a.x0 - b.x0));
        const kutu = (l) => ({ x0: Math.min(...l.map((k) => k.x0)), x1: Math.max(...l.map((k) => k.x1)), y0: Math.min(...l.map((k) => k.y0)), y1: Math.max(...l.map((k) => k.y1)) });
        const sira = satirlar.map((l) => ({ l, ...kutu(l) })).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1), rows = [];
        sira.forEach((s) => { const o = rows[rows.length - 1]; if (o && Math.min(o.y1, s.y1) - Math.max(o.y0, s.y0) > Math.min(o.y1 - o.y0, s.y1 - s.y0) * 0.5) { o.l.push(...s.l); Object.assign(o, kutu(o.l)); } else rows.push({ ...s, l: [...s.l] }); });
        rows.forEach((r) => { r.l.sort((a, b) => a.x0 - b.x0); r.par = [[r.l[0]]]; for (let i = 1; i < r.l.length; i++) { if (r.l[i].x0 - r.l[i - 1].x1 > Math.max(boy * 2.6, w * 0.035)) r.par.push([]); r.par[r.par.length - 1].push(r.l[i]); } });
        const L = Math.min(...rows.map((r) => r.x0)), R = Math.max(...rows.map((r) => r.x1), ...tablolar.map((t) => t.x1)), en = Math.max(1, R - L);
        const aralar = rows.slice(1).map((r, i) => (r.y0 + r.y1 - rows[i].y0 - rows[i].y1) / 2).filter((v) => v > boy * 0.8), adim = orta(aralar.filter((v) => v < boy * 3)) || boy * 1.6;
        // Büyük harfin gövdesi küçük harften kalın görünür; her sınıf kendi ortancasıyla karşılaştırılır
        const BH = (k) => k.metin === k.metin.toLocaleUpperCase('tr') && /\p{L}/u.test(k.metin), kuskulu = [];
        rows.forEach((r) => r.par.forEach((p) => {
            p.forEach((k) => { k.kalin = k.metin.length > 1 && k.kal > kal * (BH(k) ? 1.36 : 1.27); });
            // Tek başına kalan kararsız sözcük satırdaki komşularına uyar
            const s = p.filter((k) => k.metin.length > 1), o = s.filter((k) => k.kalin).length / (s.length || 1);
            if (s.length > 1 && o >= 0.6) p.forEach((k) => { if (k.kal > kal * 1.12 || k.metin.length < 3) k.kalin = true; });
            else if (s.length > 2 && o <= 0.4) p.forEach((k) => { if (k.kalin && k.kal < kal * 1.42 && !((BH(k) && !s.every(BH)) || /:$/.test(k.metin))) k.kalin = false; });
        }));
        const kalin = (k) => k.kalin;
        const yaz = (l) => { let o = '', acik = false; l.forEach((k, i) => { const b = kalin(k) || (k.metin.length < 2 && acik && i < l.length - 1 && kalin(l[i + 1])); if (b !== acik) { o += (b ? (i ? ' ' : '') + '<b>' : '</b>' + (i ? ' ' : '')); acik = b; } else if (i) o += ' '; if (k.g < 60) kuskulu.push(k.metin); o += kacis(k.metin); }); return o + (acik ? '</b>' : ''); };
        const punto = (l) => { const b = l.filter(buyuk).map((k) => k.y1 - k.y0), o = orta(b) / boy; return b.length && (o > 1.22 || o < 0.8) ? Math.max(7, Math.min(28, Math.round(12 * o))) : 12; };
        const P = (ic, stil, p) => '<p class="udf-p" style="margin:0;font-family:Times New Roman;font-size:' + (p || 12) + 'pt;' + stil + '">' + ic + '</p>';
        const ortali = (r) => { const a = r.x0 - L, b = R - r.x1; return a > en * 0.05 && Math.abs(a - b) < Math.max(en * 0.035, boy); };
        const cikti = [];
        const ekle = (y0, y1, html, metin) => cikti.push({ y0, y1, html, metin });
        tablolar.forEach((t) => {
            const genis = t.x1 - t.x0;
            let govde = '';
            const duz = [];
            t.hucre.forEach((sat, r) => {
                govde += '<tr>'; const m = [];
                for (let c = 0; c < sat.length; c++) {
                    let s = 1; while (c + s < sat.length && !t.dikeyVar(t.xs[c + s], t.ys[r], t.ys[r + 1])) s++;
                    const k = sat[c], sl = []; k.sort((a, b) => a.y0 - b.y0).forEach((x) => { const o = sl[sl.length - 1]; if (o && x.y0 < o.y1 - (o.y1 - o.y0) * 0.5) { o.l.push(x); o.y1 = Math.max(o.y1, x.y1); } else sl.push({ l: [x], y0: x.y0, y1: x.y1 }); });
                    sl.forEach((x) => x.l.sort((a, b) => a.x0 - b.x0));
                    if (k.length === 1 && /^[Il|]$/.test(k[0].metin)) k[0].metin = '1';
                    const bx = k.length ? kutu(k) : null, a = bx ? bx.x0 - t.xs[c] : 0, b = bx ? t.xs[c + s] - bx.x1 : 0, hiza = bx && a > boy && Math.abs(a - b) < boy * 0.8 ? 'center' : bx && a > boy * 2 && b < boy ? 'right' : 'left';
                    govde += '<td' + (s > 1 ? ' colspan="' + s + '"' : '') + ' style="border:1px solid #000;padding:2px 5px;width:' + ((t.xs[c + s] - t.xs[c]) / genis * 100).toFixed(1) + '%">' + (sl.length ? P(sl.map((x) => yaz(x.l)).join(' '), 'text-align:' + hiza) : P('<br>', '')) + '</td>';
                    m.push(sl.map((x) => x.l.map((q) => q.metin).join(' ')).join(' ')); c += s - 1;
                }
                govde += '</tr>'; duz.push(m.join('\t'));
            });
            ekle(t.y0, t.y1, '<table style="border-collapse:collapse;width:100%"><tbody>' + govde + '</tbody></table>', duz.join('\n'));
        });
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            // Yan yana bloklar (imza yerleri, "etiket : değer"): en az iki satır aynı sütun düzenindeyse çizgisiz tablo
            if (r.par.length > 1) {
                const n = r.par.length, S = r.par.map(kutu); let j = i;
                const uyar = (q) => (q.par.length === n || (q.par.length < n && !ortali(q) && q.par.every((p) => { const k = kutu(p); return S.some((s) => k.x0 > s.x0 - boy * 2 && k.x1 < s.x1 + boy * 2); }))) && q.par.every((p) => { const k = kutu(p); return S.some((s) => k.x0 < s.x1 + boy * 3 && k.x1 > s.x0 - boy * 3); }) && !q.par.some((p) => { const k = kutu(p); return S.filter((s) => k.x0 < s.x1 && k.x1 > s.x0).length > 1; });
                while (j + 1 < rows.length && rows[j + 1].y0 - rows[j].y1 < adim * 1.6 && uyar(rows[j + 1]) && !tablolar.some((t) => t.y0 > rows[j].y1 && t.y0 < rows[j + 1].y0)) j++;
                if (j > i) {
                    const grup = rows.slice(i, j + 1), sut = S.map(() => []);
                    grup.forEach((q) => { const yer = S.map(() => null); q.par.forEach((p) => { const k = kutu(p), m = (k.x0 + k.x1) / 2; let en = 0; S.forEach((s, c) => { if (Math.abs((s.x0 + s.x1) / 2 - m) < Math.abs((S[en].x0 + S[en].x1) / 2 - m)) en = c; }); yer[en] = p; }); yer.forEach((p, c) => sut[c].push(p)); });
                    const hizalar = sut.map((s) => { const k = s.filter(Boolean).map(kutu), f = (d) => Math.max(...k.map(d)) - Math.min(...k.map(d)); return k.length > 1 && f((q) => q.x0) > boy * 0.7 && f((q) => q.x0 + q.x1) / 2 < boy * 1.2 ? 'center' : 'left'; });
                    const B = sut.map((s) => s.filter(Boolean).map(kutu)).map((k) => ({ x0: Math.min(...k.map((q) => q.x0)), x1: Math.max(...k.map((q) => q.x1)) })), sinir = [L, ...B.slice(1).map((q, c) => (hizalar[c + 1] === 'left' ? Math.max(B[c].x1 + 4, q.x0 - boy * 0.4) : (B[c].x1 + q.x0) / 2)), R];
                    ekle(r.y0, rows[j].y1, '<table style="border-collapse:collapse;width:100%;border:none"><tbody><tr>' + sut.map((s, c) => '<td style="border:none;padding:0 4px;width:' + ((sinir[c + 1] - sinir[c]) / en * 100).toFixed(1) + '%">' + s.map((p) => P(p ? yaz(p) : '<br>', 'text-align:' + hizalar[c])).join('') + '</td>').join('') + '</tr></tbody></table>', grup.map((q) => q.par.map((p) => p.map((k) => k.metin).join(' ')).join('\t')).join('\n'));
                    i = j; continue;
                }
            }
            const tek = r.par.length === 1, o = tek && ortali(r), sag = tek && !o && r.x0 - L > en * 0.4 && R - r.x1 < en * 0.03, par = [r];
            if (tek && !o && !sag) while (i + 1 < rows.length) {
                const a = rows[i], b = rows[i + 1], bas = b.l[0].metin + ' ' + (b.l[1] ? b.l[1].metin : '');
                if (b.par.length > 1 || a.x1 < R - Math.max(en * 0.07, (b.l[0].x1 - b.l[0].x0) + boy * 0.6) || b.y0 - a.y0 > adim * 1.5 || b.x0 - L > boy * 1.3 || (LISTE.test(bas) && /[.,;:!?]$/.test(a.l[a.l.length - 1].metin)) || tablolar.some((t) => t.y0 > a.y0 && t.y0 < b.y0)) break;
                par.push(b); i++;
            }
            // Satır sonunda bölünen sözcük birleşir
            const l = []; par.forEach((q) => { const s = l[l.length - 1]; if (s && /\p{Ll}-$/u.test(s.metin) && /^\p{Ll}/u.test(q.l[0].metin)) { s.metin = s.metin.slice(0, -1) + q.l[0].metin; l.push(...q.l.slice(1)); } else l.push(...q.l); });
            const ilk = Math.round((r.x0 - L) * pt), stil = o ? 'text-align:center' : sag ? 'text-align:right' : (par.length > 1 ? 'text-align:justify' : 'text-align:left') + (ilk > 5 ? ';text-indent:' + ilk + 'pt' : '');
            ekle(r.y0, par[par.length - 1].y1, P(tek ? yaz(l) : r.par.map(yaz).join('\t'), stil, punto(l)), l.map((k) => k.metin).join(' '));
        }
        cikti.sort((a, b) => a.y0 - b.y0);
        let html = '', metin = '';
        cikti.forEach((c, i) => { const bos = i ? Math.min(3, Math.round((c.y0 - cikti[i - 1].y1 - (adim - boy)) / adim)) : 0; for (let k = 0; k < bos; k++) html += P('<br>', ''); html += c.html; metin += (i ? '\n' : '') + (bos > 0 ? '\n' : '') + c.metin; });
        return { html, metin, kuskulu };
    }

    // ------------------------------------------------------------ motor
    const havuz = { dil: '', bos: [], toplam: 0, bekleyen: [], kapat: 0 };
    async function motorYukle() {
        if (window.Tesseract) return;
        await new Promise((ok, hata) => { const s = document.createElement('script'); s.src = 'assets/vendor/tesseract.min.js'; s.onload = ok; s.onerror = () => hata(new Error('OCR motoru yüklenemedi.')); document.head.appendChild(s); });
    }
    const enCokIsci = () => Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
    async function isciAl(dil) {
        clearTimeout(havuz.kapat);
        await motorYukle();
        if (havuz.dil !== dil) { havuz.bos.splice(0).forEach((i) => { i.terminate(); havuz.toplam--; }); havuz.dil = dil; }
        if (havuz.bos.length) return havuz.bos.pop();
        if (havuz.toplam >= enCokIsci()) return new Promise((ok) => havuz.bekleyen.push(ok));
        havuz.toplam++;
        const yol = (p) => new URL('assets/vendor/ocr/' + p, document.baseURI).href;
        try {
            const i = await window.Tesseract.createWorker(dil, 1, { workerPath: yol('worker.min.js'), corePath: yol(''), langPath: yol(''), gzip: false, logger: (m) => i_(m) });
            await i.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '0', user_defined_dpi: '300' });
            i.dil = dil;
            return i;
        } catch (e) { havuz.toplam--; throw e; }
    }
    let i_ = () => {};
    function isciVer(i) {
        if (i.dil !== havuz.dil) { i.terminate(); havuz.toplam--; return; }
        const b = havuz.bekleyen.shift(); if (b) { b(i); return; }
        havuz.bos.push(i);
        clearTimeout(havuz.kapat); havuz.kapat = setTimeout(() => { havuz.bos.splice(0).forEach((x) => { x.terminate(); havuz.toplam--; }); }, 60000);
    }

    /** Tek sayfayı okur. kaynak: çözümlenmiş <img>, canvas ya da ImageBitmap. */
    async function sayfaOku(kaynak, secenek = {}) {
        const bildir = secenek.ilerleme || (() => {}), dil = secenek.dil || 'tur';
        bildir(5, 'Görüntü temizleniyor…');
        let c = olcekle(kaynak, UZUN_KENAR), g = griye(c);
        // Koyu zeminde açık yazı (karanlık görünüm ekran görüntüsü) tersine çevrilir
        let kara = 0; for (let i = 0; i < g.length; i += 7) if (g[i] < 100) kara++;
        if (kara * 7 > g.length * 0.6) for (let i = 0; i < g.length; i++) g[i] = 255 - g[i];
        if (secenek.iyilestir !== false) g = zeminiDuzelt(g, c.width, c.height);
        c = gridenTuvale(g, c.width, c.height);
        const yon = yonBul(g, c.width, c.height);
        if (yon.yan || Math.abs(yon.aci) >= 0.15) c = cevir(c, yon.yan ? 3 : 0, yon.aci);
        const isci = await isciAl(dil);
        try {
            const dene = async (tuv) => {
                const gr = griye(tuv), tablolar = tablolariAyikla(gr, tuv.width, tuv.height);
                i_ = (m) => { if (m.status === 'recognizing text') bildir(15 + Math.round((m.progress || 0) * 80), 'Metin okunuyor…'); };
                const { data } = await isci.recognize(gridenTuvale(gr, tuv.width, tuv.height), {}, { blocks: true, text: true });
                return { data, gr, tablolar, w: tuv.width, h: tuv.height, guven: data.confidence || 0 };
            };
            let s = await dene(c);
            if (s.guven < 72) { bildir(20, 'Sayfa ters olabilir, çevrilip yeniden okunuyor…'); const t = await dene(cevir(c, 2, 0)); if (t.guven > s.guven) s = t; }
            const y = yerlestir(s.data, s.gr, s.w, s.h, s.tablolar);
            bildir(100, 'Tamamlandı');
            return { html: y.html, metin: y.metin, guven: Math.round(s.guven), kuskulu: y.kuskulu };
        } finally { isciVer(isci); }
    }
    /** Birden çok sayfayı aynı anda okur; sıra korunur. */
    async function sayfalariOku(adet, sayfaVer, secenek = {}) {
        const sonuc = new Array(adet); let sira = 0, biten = 0;
        await Promise.all(Array.from({ length: Math.min(adet, enCokIsci()) }, async () => { while (sira < adet) { const n = sira++; sonuc[n] = await sayfaOku(await sayfaVer(n), { ...secenek, ilerleme: adet === 1 ? secenek.ilerleme : null }); biten++; if (secenek.ilerleme && adet > 1) secenek.ilerleme(Math.round(biten / adet * 100), biten + ' / ' + adet + ' sayfa okundu'); } }));
        return sonuc;
    }
    window.UkiOcrMotor = { sayfaOku, sayfalariOku, _: { zeminiDuzelt, yonBul, tablolariAyikla, yerlestir } };
})(window, document);
