/** UkiDonusum — RTF yazıcı ve okuyucu. Ortak belge modelini kullanır (uki-donusum.js). */
(function (window, document) {
    'use strict';
    const D = window.UkiDonusum, U = D._, { C, yuv, tw, VARSAYILAN_YAZI } = U;

    // ================================================================== yazıcı
    const kacis = s => String(s ?? '').replace(/[\\{}]/g, '\\$&').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[^\x00-\x7f]/g, c => { const n = c.charCodeAt(0); return `\\u${n > 32767 ? n - 65536 : n}?`; });
    const NFC = { decimal: 0, upperRoman: 1, lowerRoman: 2, upperLetter: 3, lowerLetter: 4 };
    const onalti = b => { let s = ''; for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; };

    async function rtfYaz(model, ayar = {}) {
        const pp = model.pageProperties, o = U.sayfaOlculeri(pp), liste = U.listeler(model.elements), resim = await U.resimleriTopla(model, o.ic);
        const yazilar = [VARSAYILAN_YAZI, 'Segoe UI Symbol'], renkler = ['#000000'];
        const yaziNo = f => { let i = yazilar.indexOf(f); if (i < 0) i = yazilar.push(f) - 1; return i; };
        const renkNo = r => { r = String(r || '#000000').toLowerCase(); let i = renkler.indexOf(r); if (i < 0) i = renkler.push(r) - 1; return i + 1; };
        const harf = r => `\\plain\\f${yaziNo(r.family)}\\fs${Math.round(r.size * 2)}\\cf${renkNo(r.foreground)}` + (r.bold ? '\\b' : '') + (r.italic ? '\\i' : '') + (r.underline ? '\\ul' : '') + (r.strikethrough ? '\\strike' : '') + (r.superscript ? '\\super' : r.subscript ? '\\sub' : '') + (r.background && r.background !== '#ffffff' ? `\\chshdng0\\chcbpat${renkNo(r.background)}` : '') + ' ';
        // GIF ve BMP, RTF'te doğrudan yer almaz; PNG'ye çevrilir
        const pngler = new Map();
        const cevir = async g => { if (g.uz === 'png' || g.uz === 'jpg') return g; try { const b = await window.createImageBitmap(new window.Blob([g.b], { type: g.mime })), t = document.createElement('canvas'); t.width = b.width; t.height = b.height; t.getContext('2d').drawImage(b, 0, 0); return Object.assign({}, g, { uz: 'png', b: U.cozB64(t.toDataURL('image/png').split(',')[1]) }); } catch (_) { return null; } };
        const hazirla = async p => { for (const x of U.duzParcalar(p)) if (x.tur === 'resim' || x.tur === 'barkod') { const g = resim(x); if (g && !pngler.has(g)) pngler.set(g, await cevir(g)); } };
        const hepsi = []; U.gez(model.elements, p => hepsi.push(p)); for (const b of [model.headerElement, model.footerElement]) if (b) hepsi.push(...b.paragraphs);
        for (const p of hepsi) await hazirla(p);

        const alan = (ad, r) => `{\\field{\\*\\fldinst{${harf(r)}${ad}}}{\\fldrslt{${harf(r)}1}}}`;
        const ara = (cx, son) => `\\pard\\plain${cx.d ? `\\intbl\\itap${cx.d}` : ''}\\sl-20\\slmult0\\fs2 ${son}\n`;
        function paragraf(p, cx, son, kes) {
            const l = cx.liste && cx.liste.paragraf.get(p), H = p.hanging || 0, F = p.firstLineIndent || 0, sol = (p.leftIndent || 0) + H, ilk = F - H - (l ? 12.5 : 0), duraklar = U.sekmeler(p, cx.genislik);
            if (l && F !== H) duraklar.push({ yer: (p.leftIndent || 0) + F, hiza: 'left' });
            duraklar.sort((a, b) => a.yer - b.yer);
            const im = Object.assign({}, U.bosBicim(p), l ? { bold: l.kalin } : null);
            let x = `\\pard\\plain${cx.d ? `\\intbl\\itap${cx.d}` : ''}${kes ? '\\pagebb' : ''}\\q${{ center: 'c', right: 'r', justify: 'j' }[p.alignment] || 'l'}\\fi${tw(ilk)}\\li${tw(sol)}\\ri${tw(p.rightIndent)}\\sb${tw(p.spaceAbove)}\\sa${tw(p.spaceBelow)}\\sl${Math.round(240 * (1 + (p.lineSpacing || 0)))}\\slmult1`
                + duraklar.map(s => `${{ right: '\\tqr', center: '\\tqc' }[s.hiza] || ''}\\tx${tw(s.yer)}`).join('') + (l ? `\\ls${l.grup.no}\\ilvl0` : '') + ' ';
            if (l) x += `{\\listtext${harf(Object.assign({}, im, { size: 12, foreground: l.grup.renk || null, background: null }, l.grup.madde ? { family: 'Segoe UI Symbol' } : null))}${kacis(l.im)}\\tab}`;
            for (const r of U.duzParcalar(p)) {
                if (r.tur === 'metin') { x += `{${harf(r)}${kacis(r.metin)}}`; continue; }
                if (r.tur === 'sekme') { x += `{${harf(r)}\\tab}`; continue; }
                const g = resim(r), b = g && pngler.get(g);
                if (!b) { if (r.tur === 'barkod') x += `{${harf(r)}${kacis(r.veri)}}`; continue; }
                const i = U.resimBilgisi(b.b) || { w: 0, h: 0 };
                x += `{${harf(r)}{\\*\\shppict{\\pict${g.ad ? `{\\*\\picprop{\\sp{\\sn wzDescription}{\\sv ${kacis(g.ad)}}}}` : ''}\\picw${i.w}\\pich${i.h}\\picwgoal${tw(g.w)}\\pichgoal${tw(g.h)}\\picscalex100\\picscaley100\\${b.uz === 'png' ? 'pngblip' : 'jpegblip'}\n${onalti(b.b)}}}}`;
            }
            return x + `{${harf(im)}${son}}\n`;
        }
        const kenar = (y, k) => `\\clbrdr${y}` + (k ? `\\brdr${{ dashed: 'dash', dotted: 'dot' }[k.tur] || 's'}\\brdrw${Math.max(5, tw(k.kalin))}\\brdrcf${renkNo(k.renk)}` : '\\brdrnone');
        function tablo(t, cx, icte) {
            const iz = U.izgara(t), gen = iz.sutunlar.map(v => tw(v * cx.genislik)), n = gen.length, d = cx.d + 1, sinir = [0]; gen.forEach((g, i) => sinir.push(sinir[i] + g));
            return iz.satirlar.map((r, ri) => {
                const boy = U.satirBoyu(t, ri); let tanim = `\\trowd\\trgaph0\\trleft0${boy ? `\\trrh${tw(boy)}` : ''}\\trkeep${r.satir.rowType === 'headerRow' ? '\\trhdr' : ''}\\trpaddl0\\trpaddr0\\trpaddfl3\\trpaddfr3`, ic = '';
                for (const h of r.hucreler) {
                    if (h.ek) continue;
                    const k = U.kenarlar(t, r.satir, h, ri, iz.satirlar.length, n, icte), son = d === 1 ? '\\cell' : '\\nestcell', c2 = Object.assign({}, cx, { d, genislik: (sinir[h.son] - sinir[h.bas]) / 20 });
                    tanim += (h.devam ? '\\clvmrg' : h.rowSpan > 1 ? '\\clvmgf' : '') + '\\clvertalt' + kenar('t', k.ust) + kenar('l', k.sol) + kenar('b', k.alt) + kenar('r', k.sag) + `\\cellx${sinir[h.son]}`;
                    const b = h.devam || h.bos ? [] : U.hucreBloklari(h.hucre);
                    ic += b.length ? bloklar(b, c2, son, U.yalnizCerceveliTablo(b) && !!(k.ust || k.sol)) : ara(c2, son);
                }
                return d === 1 ? `${tanim}\n${ic}${/\\nestrow/.test(ic) ? tanim : ''}\\row\n` : `${ic}{\\*\\nesttableprops${tanim}\\nestrow}{\\nonesttables\\par}\n`;
            }).join('');
        }
        function bloklar(l, cx, son, icte) {
            let x = '', kes = false; const g = cx.d ? l.filter(b => b.type !== 'page-break') : l;
            g.forEach((b, i) => {
                if (b.type === 'page-break') { if (kes) x += '\\pard\\plain\\page\\par\n'; kes = true; return; }
                const bitis = i === g.length - 1 ? son || '\\par' : '\\par';
                if (b.type === 'table') { if (kes) { x += '\\pard\\plain\\pagebb\\sl-20\\slmult0\\fs2 \\par\n'; kes = false; } else if (i && g[i - 1].type === 'table') x += ara(cx, '\\par'); x += tablo(b, cx, icte); if (son && i === g.length - 1) x += ara(cx, son); } else { x += paragraf(b, cx, bitis, kes); kes = false; }
            });
            return kes ? x + '\\pard\\plain\\page\\par\n' : x;
        }
        const govde = bloklar(model.elements, { d: 0, genislik: o.ic, liste }), duz = { d: 0, genislik: o.ic, liste: null };
        const num = U.sayfaNumarasi(model, ayar.sayfaSayisi), ust = model.headerElement, alt = model.footerElement, web = String(model.webId || '').trim(), dolu = ps => (ps || []).some(p => U.duzParcalar(p).some(r => r.tur !== 'metin' || r.metin.trim()));
        const ustVar = ust && dolu(ust.paragraphs), gecUst = ustVar && (ust.startPage || 1) > 1, ilkAyri = gecUst || (num && num.ilkteYok), ustIc = ustVar ? ust.paragraphs.map(p => paragraf(p, duz, '\\par')).join('') : '';
        const altIc = numarali => {
            const r = num && numarali ? num.bicim : null, [once, sonra] = num ? (num.once.includes('{page}') ? num.once.split('{page}') : [num.once, '']) : [], m = t => t ? `{${harf(r)}${kacis(t)}}` : '';
            return (alt && alt.paragraphs || []).filter((p, i, a) => a.length > 1 || U.duzParcalar(p).length).map(p => paragraf(p, duz, '\\par')).join('')
                + (r ? `\\pard\\plain\\q${{ center: 'c', left: 'l' }[num.yer] || 'r'} ${m(once)}${alan('PAGE', r)}${num.toplam ? m(num.ayrac) + alan('NUMPAGES', r) : ''}${m((sonra || '') + num.sonra)}\\par\n` : '')
                + (web ? `\\pard\\plain\\brdrt\\brdrs\\brdrw10\\brsp40 {${harf({ size: 7, family: VARSAYILAN_YAZI, foreground: '#222222' })}${kacis(U.webYazisi(web))}}\\par\n` : '');
        };
        let bilgi = '';
        if (ustVar) bilgi += `{\\header ${ustIc}}` + (ilkAyri ? `{\\headerf ${gecUst ? '\\pard\\plain\\par' : ustIc}}` : '');
        if (num || web || (alt && dolu(alt.paragraphs))) bilgi += `{\\footer ${altIc(true)}}` + (ilkAyri ? `{\\footerf ${altIc(!(num && num.ilkteYok)) || '\\pard\\plain\\par'}}` : '');
        const listeler = liste.gruplar.length ? `{\\*\\listtable${liste.gruplar.map(g => {
            const m = g.madde ? `\\'01${kacis(g.im)}` : `\\'${('0' + (g.bicim.on + g.bicim.art).length.toString(16)).slice(-2).replace(/^../, x => ('0' + (parseInt(x, 16) + 1).toString(16)).slice(-2))}${kacis(g.bicim.on)}\\'00${kacis(g.bicim.art)}`;
            return `{\\list\\listtemplateid${1000 + g.no}\\listsimple1{\\listlevel\\levelnfc${g.madde ? 23 : NFC[g.bicim.fmt]}\\leveljc1\\levelstartat${g.basla}\\levelfollow0{\\leveltext${m};}{\\levelnumbers${g.madde ? '' : `\\'0${g.bicim.on ? 2 : 1}`};}${g.madde ? '\\f1' : ''}\\fs24${g.renk ? `\\cf${renkNo(g.renk)}` : ''}\\fi-250\\li500}\\listid${1000 + g.no}}`;
        }).join('\n')}}\n{\\*\\listoverridetable${liste.gruplar.map(g => `{\\listoverride\\listid${1000 + g.no}\\listoverridecount0\\ls${g.no}}`).join('')}}\n` : '';
        return `{\\rtf1\\ansi\\ansicpg1254\\deff0\\deflang1055\\uc1\n{\\fonttbl${yazilar.map((f, i) => `{\\f${i}\\fnil\\fcharset162 ${kacis(f).replace(/;/g, '')};}`).join('')}}\n{\\colortbl;${renkler.map(r => { const v = parseInt(r.slice(1), 16) || 0; return `\\red${v >> 16}\\green${(v >> 8) & 255}\\blue${v & 255};`; }).join('')}}\n${listeler}{\\*\\generator UDF Belge Editoru;}\n`
            + `\\paperw${tw(o.w)}\\paperh${tw(o.h)}\\margl${tw(pp.leftMargin)}\\margr${tw(pp.rightMargin)}\\margt${tw(pp.topMargin)}\\margb${tw(pp.bottomMargin)}${o.yatay ? '\\landscape' : ''}\\deftab1440\\nowidctlpar\\viewkind1\n\\sectd\\pgwsxn${tw(o.w)}\\pghsxn${tw(o.h)}\\marglsxn${tw(pp.leftMargin)}\\margrsxn${tw(pp.rightMargin)}\\margtsxn${tw(pp.topMargin)}\\margbsxn${tw(pp.bottomMargin)}${o.yatay ? '\\lndscpsxn' : ''}\\headery${tw(pp.headerFOffset)}\\footery${tw(U.kirpAltUzaklik(pp))}${ilkAyri ? '\\titlepg' : ''}${num && num.basla > 1 ? `\\pgnstarts${num.basla}\\pgnrestart` : ''}\n${bilgi}\n${govde}}`;
    }

    // ================================================================== okuyucu
    const KOD = { 0: '', 1: '', 2: 'simge', 77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
    const FMT = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 22: 'decimalZero', 23: 'bullet', 255: 'none' };
    const HARF = { emdash: '—', endash: '–', emspace: '\u2003', enspace: '\u2002', qmspace: '\u2005', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', '~': '\u00a0', _: '\u2011', zwnj: '', zwj: '' };
    const CIZGI = { brdrs: '', brdrth: '', brdrsh: '', brdrdb: '', brdrhair: '', brdrtriple: '', brdrwavy: '', brdremboss: '', brdrengrave: '', brdrinset: '', brdroutset: '', brdrtnthsg: '', brdrthtnsg: '', brdrdot: 'borderStyle-dotted', brdrdash: 'borderStyle-dashed', brdrdashsm: 'borderStyle-dashed', brdrdashd: 'borderStyle-dashed', brdrdashdd: 'borderStyle-dashed' };
    const ATLA = new Set(['stylesheet', 'info', 'nonshppict', 'nonesttables', 'objdata', 'themedata', 'datastore', 'latentstyles', 'rsidtbl', 'generator', 'filetbl', 'revtbl', 'xmlnstbl', 'mmathPr', 'pgptbl', 'ftnsep', 'ftnsepc', 'aftnsep', 'aftnsepc', 'ftncn', 'aftncn', 'bkmkstart', 'bkmkend', 'annotation', 'atnid', 'atnauthor', 'atrfstart', 'atrfend', 'template', 'pnseclvl', 'pn', 'sp', 'blipuid', 'tc', 'xe', 'colorschememapping', 'wgrffmtfilter', 'private', 'fchars', 'lchars', 'do', 'datafield', 'formfield', 'levelpicture', 'panose', 'falt']);
    const TOPLA = new Set(['fldinst', 'leveltext', 'levelnumbers', 'listname', 'picprop']);
    const BOLUM = { header: 'ud', headerr: 'ud', headerf: 'uf', footer: 'ad', footerr: 'ad', footerf: 'af' };
    const Y0 = { family: null, size: 12 }, P0 = {};

    async function rtfOku(veri) {
        let s = veri;
        if (typeof s !== 'string') { const b = veri instanceof Uint8Array || (veri && veri.buffer) ? veri : new Uint8Array(veri); s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); }
        s = s.replace(/^\u00ef\u00bb\u00bf/, '');
        if (!/^\s*\{\\rtf/.test(s)) throw new Error('Bu dosya geçerli bir RTF belgesi değil.');

        const yazilar = U.bosHarita(), renkler = [], listeler = U.bosHarita(), numaralar = U.bosHarita(), numaraVer = U.numaralayici(), udfSayac = U.bosHarita(), notlar = [];
        const sayfa = { w: 11906, h: 16838, l: 1800, r: 1800, t: 1440, b: 1440, hy: 720, fy: 720 }; let kodSayfasi = 'windows-1252', varsSekme = 36, varsYazi = 0, baslik = false, basla = 1, renk = {}, satirTanimi = null, icTanim = null, resimSayisi = 0;
        const akislar = { govde: yeniAkis() }; const cozuculer = U.bosHarita();
        function yeniAkis(bilgi) { return { blok: [], T: [], metin: null, bilgi: !!bilgi }; }
        const yigin = []; let st = { dest: 'metin', uc: 1, harf: Y0, par: P0, akis: akislar.govde, alan: null };
        const ayarla = (k, v) => { st.harf = Object.assign({}, st.harf, { [k]: v }); }, pAyarla = o => { st.par = Object.assign({}, st.par, o); };
        const yaziTipi = () => yazilar[st.harf.f === undefined ? varsYazi : st.harf.f] || { ad: VARSAYILAN_YAZI, kod: '' };
        const bicim = () => { const h = st.harf; return { bold: h.b, italic: h.i, underline: h.u, strikethrough: h.s, superscript: h.ust, subscript: h.alt, size: h.size, family: yaziTipi().ad || VARSAYILAN_YAZI, foreground: (h.cf && renkler[h.cf]) || null, background: (h.cb && renkler[h.cb]) || (st.par.zemin && renkler[st.par.zemin]) || null }; };
        const akis = () => { const a = st.akis; if (!a.metin) a.metin = U.akis({}, {}); return a.metin; };

        let bayt = [], atla = 0;
        const bosalt = () => { if (!bayt.length) return; const b = Uint8Array.from(bayt); bayt = []; const y = yaziTipi(), k = y.kod || kodSayfasi; if (k === 'simge') { yaz([...b].map(x => { const c = '\uf000'.charCodeAt(0) + x; return { '\uf0b7': '•', '\uf0fc': '✓', '\uf0a8': '□', '\uf0fe': '☑', '\uf0d8': '➢', '\uf0e0': '→', '\uf0a7': '▪', '\uf06f': '□' }[String.fromCharCode(c)] || String.fromCharCode(x); }).join('')); return; } if (!cozuculer[k]) try { cozuculer[k] = new window.TextDecoder(k); } catch (_) { cozuculer[k] = new window.TextDecoder('windows-1254'); } yaz(cozuculer[k].decode(b)); };
        function yaz(t) {
            if (!t) return;
            switch (st.dest) {
                case 'metin': if (!st.harf.gizli) akis().koy(st.harf.caps ? t.toLocaleUpperCase('tr-TR') : t, bicim()); break;
                case 'yazi': if (st.yaziNo !== undefined) { const y = yazilar[st.yaziNo]; y.ad = (y.ad + t); const i = y.ad.indexOf(';'); if (i >= 0) y.ad = y.ad.slice(0, i).trim(); } break;
                case 'im': st.imKutu.t += t; break;
                case 'topla': st.kutu.t += t; break;
                case 'resim': st.resim.veri.push(t.replace(/[^0-9a-f]/gi, '')); break;
            }
        }

        // --- paragraf, hücre ve tablo sonları
        const derinlik = () => st.par.tablo ? Math.max(1, st.par.itap || 1) : st.par.itap > 1 ? st.par.itap : 0;
        const kat = (a, d) => { while (a.T.length < d) a.T.push({ rows: [], cells: [], blok: [] }); return a.T[d - 1]; };
        const hedef = (a, d) => d ? kat(a, d).blok : a.blok;
        function katlariKapat(a, d) { while (a.T.length > d) { const t = a.T.pop(); if (t.cells.length) t.rows.push({ cells: t.cells, tanim: tanimAl() }); if (!t.rows.length) { if (t.blok.length) hedef(a, a.T.length).push(...t.blok); continue; } const x = tabloKur(t.rows, a, a.T.length); hedef(a, a.T.length).push(...x, ...t.blok); } }
        function paragrafBitir(d, tur) {
            const a = st.akis, p = st.par, bosMetin = !a.metin || a.metin.bos; katlariKapat(a, d);
            if (tur === 'son' && bosMetin) return;
            const cikti = akis().bitti(); a.metin = null;
            const imR = bicim(), n = p.ls ? numaralar[p.ls] : null; let N = n ? numaraVer(p.ls, n, p.ilvl || 0) : null;
            if (!N && p.imMetni && p.imMetni.t.trim()) { const m = p.imMetni.t.replace(/[\t\s]+$/, ''); N = { l: { p: {}, r: {}, ek: 'tab' }, madde: !/[0-9a-z]/i.test(m), metin: m, sayi: -1, tur: U.imTuru(m), id: '' }; }
            const L = N ? N.l.p : {}, o = { sol: p.li ?? L.sol, sag: p.ri, ilk: p.fi ?? L.ilk, ust: p.sbauto ? 14 : p.sb, alt: p.saauto ? 14 : p.sa, hiza: p.q, sekme: p.tx, kes: p.pagebb && !d, baglam: p.baglam };
            if (p.sl) { if (p.slmult) { o.satir = p.sl / 20; o.kural = 'auto'; } else { o.satir = Math.abs(p.sl) / 20; o.kural = p.sl < 0 ? 'exact' : 'atLeast'; } }
            hedef(a, d).push(...U.paragrafYap(cikti, o, imR, N, { varsSekme, udfSayac, duzey: p.ilvl || 0, stilId: 's' + (p.s || 0), bilgi: a.bilgi, bolumSonu: tur === 'bolum' }));
            if (p.imMetni) p.imMetni.t = ''; // im tek paragrafındır; grup kapanınca da geri gelmemeli
        }
        const hucreBitir = d => { paragrafBitir(d, 'hucre'); const t = kat(st.akis, d); t.cells.push(t.blok); t.blok = []; };
        const satirBitir = d => { const a = st.akis; katlariKapat(a, d); const t = kat(a, d); if (t.cells.length) t.rows.push({ cells: t.cells, tanim: tanimAl() }); t.cells = []; t.blok = []; };
        // İç tablonun satır tanımı dış satırınkini ezmesin
        const tanimAl = () => { if (!st.icTablo) return satirTanimi; const t = icTanim; icTanim = null; return t; };
        const yeniTanim = () => ({ sol: 0, hucre: [], boy: 0, baslik: false, yer: '', kenar: {}, aday: { k: {} } });

        function tabloKur(rows, a, ustKat) {
            const sinir = [];
            rows.forEach(r => { const t = r.tanim || (r.tanim = yeniTanim()); let x = t.sol; r.h = r.cells.map((blok, i) => { const h = t.hucre[i], b = x; x = h ? Math.max(x + 1, h.x) : x + 1440; return { blok, b, s: x, t: h || { k: {} } }; });
                for (let i = r.h.length - 1; i > 0; i--) if (r.h[i].t.hm === 'devam') { r.h[i - 1].s = r.h[i].s; r.h.splice(i, 1); }
                r.h.forEach(h => [h.b, h.s].forEach(v => { if (!sinir.some(q => Math.abs(q - v) < 30)) sinir.push(v); })); });
            sinir.sort((x, y) => x - y); if (sinir.length < 2) return [];
            if (sinir.length > 250) throw new Error('Belgedeki bir tablo desteklenenden çok sütun içeriyor.');
            const yer = v => sinir.findIndex(q => Math.abs(q - v) < 30), n = sinir.length - 1, acikca = rows.some(r => r.h.some(h => Object.keys(h.t.k).length)), S = rows.length, izle = new Map(), sonuc = [];
            rows.forEach((r, ri) => {
                const cells = [], bosluk = (b, s) => { if (s > b) cells.push(U.yeniHucre({ colSpan: s - b, border: 'borderNone' })); }; let c = 0;
                r.h.forEach(h => {
                    const b = yer(h.b), e = Math.max(b + 1, yer(h.s)); bosluk(c, b); c = e;
                    const ust = h.t.vm === 'devam' && izle.get((ri - 1) + '|' + b);
                    if (ust && ust.colSpan === e - b) { ust.rowSpan++; if (h.t.k.bottom) ust._k.bottom = h.t.k.bottom; for (let j = b; j < e; j++) izle.set(ri + '|' + j, ust); return; }
                    const tk = r.tanim.kenar, _k = acikca ? { top: h.t.k.top || null, bottom: h.t.k.bottom || null, left: h.t.k.left || null, right: h.t.k.right || null } : { top: (ri ? tk.h : tk.top) || null, bottom: (ri < S - 1 ? tk.h : tk.bottom) || null, left: (b ? tk.v : tk.left) || null, right: (e < n ? tk.v : tk.right) || null };
                    const x = U.yeniHucre({ colSpan: e - b, blocks: U.baglamAraligi(h.blok.filter(q => q.type !== 'page-break')) }); x._k = _k; cells.push(x); for (let j = b; j < e; j++) izle.set(ri + '|' + j, x);
                    const z = h.t.zemin && renkler[h.t.zemin]; if (z) U.gez(x.blocks, p => p.runs.forEach(q => { if (!q.background && q.foreground && U.parlaklik(q.foreground) > 200) q.background = z; }));
                });
                if (c < n) bosluk(c, n);
                sonuc.push({ type: 'row', rowType: r.tanim.baslik ? 'headerRow' : 'dataRow', height: yuv(Math.abs(r.tanim.boy) / 20), border: '', borderWidth: 0, columnSpans: [], cells });
            });
            U.ortakKenarlar(izle, S, n);
            const t = U.yeniTablo({ columnCount: n, columnSpans: sinir.slice(1).map((v, i) => Math.max(1, Math.round((v - sinir[i]) / 20))), rows: sonuc });
            // İç tablo: dış çizgisi yoksa ve iç çizgileri varsa çerçeve, içinde durduğu hücreden gelir
            U.tabloKenarligi(t, ustKat > 0);
            const T = rows[0].tanim, gen = (sinir[n] - sinir[0]) / 20, kull = (sayfa.w - sayfa.l - sayfa.r) / 20;
            return [a.bilgi ? t : U.tabloyuYerlestir(t, gen, { yer: T.yer, girinti: (sinir[0] + (T.gaph || 0)) / 20, kullanilir: ustKat ? 0 : kull })];
        }

        // --- resim
        function resimBitir(r) {
            const h = r.veri.join(''); let b = new Uint8Array(h.length >> 1); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16);
            if (r.ikili) b = r.ikili;
            if (r.dib && b.length > 40) { const u = i => b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24, renkS = u(32) || (b[14] <= 8 ? 1 << b[14] : 0), ofs = 14 + u(0) + renkS * 4, y = new Uint8Array(14 + b.length), v = new DataView(y.buffer); y[0] = 0x42; y[1] = 0x4d; v.setUint32(2, y.length, true); v.setUint32(10, ofs, true); y.set(b, 14); b = y; }
            const g = U.resimBilgisi(b), m = /UDF-BARKOD:([^;{}]+)/.exec(r.tanim || ''), w = (r.wg || r.w * 15) / 20 * (r.sx || 100) / 100, y = (r.hg || r.h * 15) / 20 * (r.sy || 100) / 100;
            if ((g || m) && ++resimSayisi < 5000) akis().resim(g && Object.assign({ b64: U.yazB64(b) }, g), w, y, bicim(), m ? 'UDF-BARKOD:' + m[1].trim() : '');
        }

        // --- komutlar
        function komut(k, v, yildiz) {
            const acik = v !== 0;
            if (BOLUM[k]) { st.dest = 'metin'; st.akis = akislar[BOLUM[k]] = yeniAkis(true); st.akisSonu = true; st.par = P0; return; }
            if (k === 'headerl' || k === 'footerl') { st.dest = 'atla'; return; }
            if (TOPLA.has(k)) { if (st.dest === 'atla') return; st.dest = 'topla'; st.kutu = { tur: k, t: '' }; st.kutuSonu = true; return; }
            if (ATLA.has(k)) { st.dest = 'atla'; return; }
            switch (k) {
                case 'fonttbl': st.dest = 'yazi'; return; case 'colortbl': st.dest = 'renk'; return;
                case 'listtable': case 'listoverridetable': st.dest = 'liste'; return;
                case 'pict': if (st.dest !== 'atla') { st.dest = 'resim'; st.resim = { veri: [], w: 0, h: 0 }; st.resimSonu = true; } return;
                case 'listtext': case 'pntext': if (st.dest === 'metin') { st.dest = 'im'; st.imKutu = { t: '' }; st.imSonu = true; } return;
                case 'footnote': if (st.dest === 'metin') { const a = yeniAkis(true); notlar.push(a); akis().koy(String(notlar.length), Object.assign(bicim(), { superscript: true })); st.akis = a; st.akisSonu = true; st.par = P0; } return;
                case 'field': st.alan = { tur: '' }; return;
                case 'fldrslt': if (st.alan && st.alan.tur) st.dest = 'atla'; return;
                case 'shptxt': if (st.dest !== 'atla') { st.dest = 'metin'; } return;
                case 'shprslt': st.dest = 'atla'; return;
                case 'upr': st.udHedef = st.dest; st.dest = 'atla'; return; case 'ud': if (st.udHedef) st.dest = st.udHedef; return;
                case 'nesttableprops': st.icTablo = true; return; case 'shpinst': case 'shppict': return;
            }
            if (yildiz && !/^(shpinst|shppict|nesttableprops|listtable|listoverridetable|fldinst|picprop|ud|pntext|cs)$/.test(k)) { st.dest = 'atla'; return; }
            if (st.dest === 'atla' || (st.dest === 'topla' && !(st.kutu.tur === 'fldinst' && /^(plain|f|fs|cf|b|i|ul)$/.test(k)))) return;
            if (st.dest === 'yazi') { if (k === 'f') { st.yaziNo = v; yazilar[v] = { ad: '', kod: '' }; } else if (k === 'fcharset' && st.yaziNo !== undefined) yazilar[st.yaziNo].kod = KOD[v] || ''; return; }
            if (st.dest === 'renk') { if (k === 'red') renk.r = v; else if (k === 'green') renk.g = v; else if (k === 'blue') renk.b = v; return; }
            if (st.dest === 'liste') { listeKomutu(k, v); return; }
            if (st.dest === 'resim') { const r = st.resim; switch (k) { case 'picw': r.w = v; break; case 'pich': r.h = v; break; case 'picwgoal': r.wg = v; break; case 'pichgoal': r.hg = v; break; case 'picscalex': r.sx = v; break; case 'picscaley': r.sy = v; break; case 'dibitmap': r.dib = true; break; } return; }
            if (k in HARF) { yaz(HARF[k]); return; }
            switch (k) {
                case 'ansicpg': kodSayfasi = 'windows-' + v; if (v === 65001) kodSayfasi = 'utf-8'; if (v === 10000) kodSayfasi = 'macintosh'; break; case 'deff': varsYazi = v; break; case 'uc': st.uc = Math.max(0, v); break;
                case 'plain': st.harf = Y0; break; case 'f': ayarla('f', v); break; case 'fs': ayarla('size', Math.max(1, v / 2)); break;
                case 'b': ayarla('b', acik); break; case 'i': ayarla('i', acik); break; case 'strike': case 'striked': ayarla('s', acik); break;
                case 'ul': case 'uld': case 'uldb': case 'ulw': case 'ulth': case 'uldash': case 'ulwave': case 'uldashd': case 'uldashdd': case 'ulhwave': ayarla('u', acik); break; case 'ulnone': ayarla('u', false); break;
                case 'super': st.harf = Object.assign({}, st.harf, { ust: acik, alt: false }); break; case 'sub': st.harf = Object.assign({}, st.harf, { alt: acik, ust: false }); break; case 'nosupersub': st.harf = Object.assign({}, st.harf, { ust: false, alt: false }); break;
                case 'up': if (v) ayarla('ust', true); break; case 'dn': if (v) ayarla('alt', true); break;
                case 'cf': ayarla('cf', v); break; case 'highlight': case 'chcbpat': case 'cb': ayarla('cb', v); break; case 'caps': case 'scaps': ayarla('caps', acik); break; case 'v': case 'deleted': ayarla('gizli', acik); break;
                case 'pard': st.par = st.par.imMetni ? { imMetni: st.par.imMetni } : P0; break;
                case 'ql': pAyarla({ q: 'left' }); break; case 'qc': pAyarla({ q: 'center' }); break; case 'qr': pAyarla({ q: 'right' }); break; case 'qj': case 'qd': case 'qt': pAyarla({ q: 'justify' }); break;
                case 'li': pAyarla({ li: v / 20 }); break; case 'ri': pAyarla({ ri: v / 20 }); break; case 'fi': pAyarla({ fi: v / 20 }); break; case 'sb': pAyarla({ sb: v / 20 }); break; case 'sa': pAyarla({ sa: v / 20 }); break;
                case 'sbauto': pAyarla({ sbauto: v > 0 }); break; case 'saauto': pAyarla({ saauto: v > 0 }); break; case 'sl': pAyarla({ sl: Math.abs(v) === 1000 && !st.par.slmult ? v : v }); break; case 'slmult': pAyarla({ slmult: v }); break;
                case 'contextualspace': pAyarla({ baglam: true }); break; case 's': pAyarla({ s: v }); break; case 'pagebb': pAyarla({ pagebb: acik }); break; case 'cbpat': pAyarla({ zemin: v }); break;
                case 'tqr': case 'tqdec': pAyarla({ tq: 'right' }); break; case 'tqc': pAyarla({ tq: 'center' }); break;
                case 'tx': if ((st.par.tx || []).length < 200) pAyarla({ tx: (st.par.tx || []).concat({ yer: v / 20, tur: st.par.tq || 'left' }), tq: null }); break; case 'tb': pAyarla({ tq: null }); break;
                case 'ls': pAyarla({ ls: v }); break; case 'ilvl': pAyarla({ ilvl: Math.min(8, Math.max(0, v)) }); break;
                case 'intbl': pAyarla({ tablo: true }); break; case 'itap': pAyarla({ itap: Math.min(20, Math.max(0, v)) }); break;
                case 'tab': yaz('\t'); break; case 'line': case 'lbr': akis().bol('satir'); break; case 'page': akis().bol(derinlik() ? 'satir' : 'sayfa'); break; case 'par': paragrafBitir(derinlik(), 'par'); break;
                case 'sect': paragrafBitir(derinlik(), st.sbk ? 'par' : 'bolum'); break; case 'sectd': st.sbk = false; break; case 'sbknone': st.sbk = true; break;
                case 'chpgn': akis().koy('', bicim(), { _alan: 'sayfa' }); break;
                case 'cell': hucreBitir(1); break; case 'row': satirBitir(1); break; case 'nestcell': hucreBitir(Math.max(2, derinlik())); break; case 'nestrow': satirBitir(Math.max(2, derinlik())); break;
                case 'trowd': if (st.icTablo) icTanim = yeniTanim(); else satirTanimi = yeniTanim(); break;
                case 'paperw': case 'pgwsxn': sayfa.w = v; break; case 'paperh': case 'pghsxn': sayfa.h = v; break; case 'margl': case 'marglsxn': sayfa.l = v; break; case 'margr': case 'margrsxn': sayfa.r = v; break; case 'margt': case 'margtsxn': sayfa.t = Math.abs(v); break; case 'margb': case 'margbsxn': sayfa.b = Math.abs(v); break;
                case 'headery': sayfa.hy = v; break; case 'footery': sayfa.fy = v; break; case 'titlepg': baslik = true; break; case 'deftab': varsSekme = Math.max(1, v / 20); break; case 'pgnstarts': case 'pgnstart': basla = Math.max(1, v); break;
                default: satirKomutu(k, v);
            }
        }
        function satirKomutu(k, v) {
            const t = st.icTablo ? icTanim : satirTanimi; let m;
            if ((m = /^brdr([tblr])$/.exec(k)) || k === 'box') { st.kenar = {}; return; } // paragraf çerçevesi
            if (!t) return;
            if ((m = /^clbrdr([tblr])$/.exec(k))) { st.kenar = t.aday; st.yon = { t: 'top', b: 'bottom', l: 'left', r: 'right' }[m[1]]; t.aday.k[st.yon] = null; return; }
            if ((m = /^trbrdr([tblrhv])$/.exec(k))) { st.kenar = { k: t.kenar }; st.yon = { t: 'top', b: 'bottom', l: 'left', r: 'right', h: 'h', v: 'v' }[m[1]]; t.kenar[st.yon] = null; return; }
            const K = st.kenar && st.kenar.k;
            if (k in CIZGI) { if (K) K[st.yon] = { kalin: 0.5, tur: CIZGI[k], renk: '' }; return; }
            switch (k) {
                case 'brdrw': if (K && K[st.yon]) K[st.yon].kalin = Math.max(0.25, v / 20); break; case 'brdrcf': if (K && K[st.yon]) K[st.yon].renk = renkler[v] || ''; break; case 'brdrnone': case 'brdrnil': case 'brdrtbl': if (K) K[st.yon] = null; break;
                case 'trleft': t.sol = v; break; case 'trgaph': t.gaph = v; break; case 'trrh': t.boy = v; break; case 'trhdr': t.baslik = true; break; case 'trqc': t.yer = 'center'; break; case 'trqr': t.yer = 'right'; break;
                case 'clvmgf': t.aday.vm = 'bas'; break; case 'clvmrg': t.aday.vm = 'devam'; break; case 'clmgf': t.aday.hm = 'bas'; break; case 'clmrg': t.aday.hm = 'devam'; break; case 'clcbpat': t.aday.zemin = v; break;
                case 'cellx': if (t.hucre.length < 250) t.hucre.push(Object.assign(t.aday, { x: v })); t.aday = { k: {} }; st.kenar = null; break;
            }
        }
        // --- liste tabloları
        let L = null, D1 = null, O = null, OD = null;
        function listeKomutu(k, v) {
            switch (k) {
                case 'list': L = { d: U.bosHarita(), n: 0 }; O = null; break;
                case 'listlevel': D1 = { basla: 1, fmt: 'decimal', metin: '', p: {}, r: {}, ek: 'tab' }; if (OD) OD.d = D1; else if (L && L.n < 9) L.d[L.n++] = D1; break;
                case 'levelnfc': case 'levelnfcn': if (D1) D1.fmt = FMT[v] || 'decimal'; break; case 'levelstartat': if (OD && !OD.d) OD.basla = v; else if (D1) D1.basla = v; break; case 'levelfollow': if (D1) D1.ek = ['tab', 'space', 'nothing'][v] || 'tab'; break; case 'levelnorestart': if (D1 && v) D1.yenile = '0'; break;
                case 'listid': if (O) O.id = v; else if (L) listeler[v] = L; break; case 'listoverride': O = { d: [] }; L = null; break; case 'lfolevel': if (O) O.d.push(OD = { d: null }); break;
                case 'ls': if (O) { const l = listeler[O.id]; if (l) { const d = Object.assign(U.bosHarita(), l.d), sifirla = U.bosHarita(); O.d.forEach((x, i) => { if (x.d) d[i] = x.d; if (x.basla !== undefined) { if (d[i]) d[i] = Object.assign({}, d[i], { basla: x.basla }); sifirla[i] = true; } }); numaralar[v] = { aid: String(O.id), d, sifirla }; } O = null; OD = null; } break;
                case 'li': if (D1) D1.p.sol = v / 20; break; case 'fi': if (D1) D1.p.ilk = v / 20; break; case 'cf': if (D1) D1.r.foreground = renkler[v] || null; break; case 'b': if (D1) D1.r.bold = v !== 0; break; case 'i': if (D1) D1.r.italic = v !== 0; break; case 'fs': if (D1) D1.r.size = v / 2; break; case 'f': if (D1 && yazilar[v]) D1.yazi = yazilar[v]; break;
            }
        }
        function kutuBitir(k, eski) {
            if (k.tur === 'fldinst') { const a = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.exec(k.t); if (a && eski.alan && !eski.alan.tur) { eski.alan.tur = a[1].toUpperCase() === 'PAGE' ? 'sayfa' : 'toplam'; if (eski.dest === 'metin') { const s0 = st; st = eski; if (k.harf) st = Object.assign({}, eski, { harf: k.harf }); akis().koy('', bicim(), { _alan: eski.alan.tur }); st = s0; } } }
            else if (k.tur === 'leveltext' && D1) { const t = k.t.slice(1).replace(/;$/, ''); D1.metin = D1.fmt === 'bullet' ? (D1.yazi && D1.yazi.kod === 'simge' ? String.fromCharCode(0xf000 + (t.charCodeAt(0) & 255)) : t) : t.replace(/[\u0000-\u0008]/g, c => '%' + (c.charCodeAt(0) + 1)); }
            else if (k.tur === 'picprop' && eski.resim) eski.resim.tanim = k.t;
        }

        // --- ana döngü
        const R = /\\([a-zA-Z]+)(-?\d{1,10})? ?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z])|([{}])|[\r\n]+|[^\\{}\r\n]+/g; let m, yildiz = false;
        while ((m = R.exec(s))) {
            const [tum, k, v, hex, simge, parantez] = m;
            if (parantez === '{') { bosalt(); atla = 0; yigin.push(st); st = Object.assign({}, st, { akisSonu: false, kutuSonu: false, resimSonu: false, imSonu: false }); if (yigin.length > 5000) throw new Error('RTF belgesi bozuk: iç içe grup sayısı çok fazla.'); yildiz = false; continue; }
            if (parantez === '}') {
                bosalt(); atla = 0; const b = st; if (!yigin.length) break; const eski = yigin.pop();
                if (b.akisSonu) { paragrafBitir(derinlik(), 'son'); katlariKapat(b.akis, 0); st = eski; } else st = eski;
                if (b.kutuSonu) kutuBitir(Object.assign(b.kutu, { harf: b.kutu.harf }), eski); else if (b.dest === 'topla' && b.kutu && b.kutu.tur === 'fldinst' && b.harf !== eski.harf) b.kutu.harf = b.harf;
                if (b.resimSonu) resimBitir(b.resim); if (b.imSonu) pAyarla({ imMetni: b.imKutu });
                yildiz = false; continue;
            }
            if (k !== undefined) {
                if (k === 'u') { bosalt(); const n = +v; yaz(String.fromCharCode(n < 0 ? n + 65536 : n)); atla = st.uc; yildiz = false; continue; }
                if (k === 'bin') { const n = Math.min(s.length - R.lastIndex, Math.max(0, +v || 0)); if (st.dest === 'resim') { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = s.charCodeAt(R.lastIndex + i); st.resim.ikili = b; } R.lastIndex += n; continue; }
                if (atla > 0) { atla--; continue; }
                bosalt(); komut(k, v === undefined ? (k === 'b' || k === 'i' || k === 'ul' || k === 'strike' || k === 'itap' ? 1 : k === 'sbauto' || k === 'saauto' ? 1 : undefined) : +v, yildiz); yildiz = false; continue;
            }
            if (hex !== undefined) { if (atla > 0) { atla--; continue; } if (st.dest === 'topla') st.kutu.t += String.fromCharCode(parseInt(hex, 16)); else bayt.push(parseInt(hex, 16)); continue; }
            if (simge !== undefined) { if (simge === '*') { yildiz = true; continue; } if (atla > 0) { atla--; continue; } bosalt(); if (simge === '\\' || simge === '{' || simge === '}') yaz(simge); else if (simge in HARF) yaz(HARF[simge]); else if (simge === '\n' || simge === '\r') { if (st.dest === 'metin') paragrafBitir(derinlik(), 'par'); } continue; }
            if (tum[0] === '\r' || tum[0] === '\n') continue;
            let t = tum; if (atla > 0) { const n = Math.min(atla, t.length); atla -= n; t = t.slice(n); if (!t) continue; }
            if (st.dest === 'renk') { for (const c of t) if (c === ';') { renkler.push(renk.r === undefined && renk.g === undefined && renk.b === undefined ? null : '#' + [renk.r, renk.g, renk.b].map(x => ('0' + Math.min(255, Math.max(0, x || 0)).toString(16)).slice(-2)).join('')); renk = {}; } continue; }
            if (/[^\x00-\x7f]/.test(t) && st.dest !== 'resim') for (let i = 0; i < t.length; i++) bayt.push(t.charCodeAt(i) & 255); else { bosalt(); yaz(t); }
        }
        bosalt(); st = Object.assign({}, st, { akis: akislar.govde }); paragrafBitir(derinlik(), 'son'); katlariKapat(akislar.govde, 0);

        // --- belge
        const elements = U.baglamAraligi(akislar.govde.blok);
        if (notlar.length) { elements.push(U.yeniParagraf({ runs: [U.yeniParca({ text: '____________________', size: 10 })] })); notlar.forEach((a, i) => { const b = a.blok.filter(p => p.type === 'paragraph'); if (b[0]) b[0].runs.unshift(U.yeniParca({ text: (i + 1) + ' ', superscript: true, size: 10 })); elements.push(...b); }); }
        if (elements.length > 1 && elements[elements.length - 1].type === 'page-break') elements.pop();
        const P = { paperOrientation: sayfa.w > sayfa.h ? 2 : 1, leftMargin: sayfa.l / 20, rightMargin: sayfa.r / 20, topMargin: sayfa.t / 20, bottomMargin: sayfa.b / 20, headerFOffset: sayfa.hy / 20, footerFOffset: sayfa.fy / 20 };
        if (U.kagitBoyu(sayfa.w / 20, sayfa.h / 20)) P.kagit = U.kagitBoyu(sayfa.w / 20, sayfa.h / 20);
        const al = k => akislar[k] ? U.duzlestir(akislar[k].blok) : [], dolu = l => l.some(p => p.runs.some(r => (r.text || '').trim() || r.imageData || r.barcodeData || r._alan)), ud = al('ud'), uf = baslik ? al('uf') : [], ad = al('ad'), af = baslik ? al('af') : [];
        let ust = null, alt = null, webId = '';
        if (dolu(ud)) ust = U.bilgiBolumu('header', ud, baslik && !dolu(uf) ? 2 : 1); else if (dolu(uf)) ust = U.bilgiBolumu('header', uf, 1);
        const ap = dolu(ad) ? ad : dolu(af) ? af : null;
        if (ap) { alt = U.bilgiBolumu('footer', ap, 1); webId = U.webAyikla(alt); U.numaraAyikla(alt, baslik && dolu(ad) && !af.some(p => p.runs.some(r => r._alan)), basla); }
        if (ust) U.alanlariYaz(ust.paragraphs);
        U.gez(elements, p => U.alanlariYaz([p]));
        return U.yeniModel(elements, P, ust, alt, webId);
    }
    Object.assign(D, { rtfYaz, rtfOku });
})(window, document);
