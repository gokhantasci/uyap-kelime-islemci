/**
 * UkiFormats — Evrensel Belge Okuyucu & Dönüştürücü (100% Tarayıcı İçi, Sunucusuz)
 * Desteklenen giriş: UDF, PDF (metin katmanı + taranmış PDF için yerel OCR), DOCX, ODT, RTF,
 *                    HTML/HTM/XHTML, MD/Markdown, TXT, CSV/TSV, EML, XML, JSON ve görseller (OCR).
 * Desteklenen çıkış: UDF (kopya), DOCX, PDF, ODT, RTF, HTML, TXT, MD, CSV (tablo varsa).
 * E-imzalı belgelerde "Düzenlemeyi Etkinleştir" demeden doğrudan dönüştürülmüş kopya indirilebilir.
 */
(function (window, document) {
    'use strict';

    const esc = (s) => String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const WIN1254 = {
        0x80: '\u20ac', 0x82: '\u201a', 0x83: '\u0192', 0x84: '\u201e', 0x85: '\u2026',
        0x86: '\u2020', 0x87: '\u2021', 0x88: '\u02c6', 0x89: '\u2030', 0x8a: '\u0160',
        0x8b: '\u2039', 0x8c: '\u0152', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201c',
        0x94: '\u201d', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014', 0x98: '\u02dc',
        0x99: '\u2122', 0x9a: '\u0161', 0x9b: '\u203a', 0x9c: '\u0153', 0x9f: '\u0178',
        0xd0: '\u011e', 0xdd: '\u0130', 0xde: '\u015e', 0xf0: '\u011f', 0xfd: '\u0131', 0xfe: '\u015f'
    };

    function byteToTrChar(b) {
        if (b >= 0x80 && WIN1254[b]) return WIN1254[b];
        return String.fromCharCode(b);
    }

    function notify(msg, type) {
        if (typeof window.showToast === 'function') window.showToast(msg, type || 'info');
    }

    function setStat(msg) {
        const s = document.getElementById('stat-status');
        if (s) s.textContent = msg;
    }

    function currentBaseName() {
        const el = document.getElementById('doc-title');
        const raw = (el && el.value ? el.value.trim() : '') || 'belge';
        return raw.replace(/\.(udf|pdf|docx|odt|rtf|html?|xhtml|md|markdown|txt|csv|tsv|eml|xml|json)$/i, '') || 'belge';
    }

    function isSignedDoc() {
        const m = typeof window.__ukiGetCurrentDocModel === 'function' ? window.__ukiGetCurrentDocModel() : window.currentDocModel;
        return !!(m && m.isSigned);
    }

    function signedNote() {
        return isSignedDoc() ? ' (Orijinal e-imza korunur; indirilen kopya imzasızdır.)' : '';
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1200);
    }

    function getCleanEditorClone() {
        const ed = document.getElementById('editor');
        if (!ed) throw new Error('Editör bulunamadı.');
        const copy = ed.cloneNode(true);
        copy.querySelectorAll('.pb-spacer,.page-boundaries-layer,.a4-watermark-layer,.a4-antet-layer,.ude-page-seal-ribbon,.udf-watermark,.udf-seal-stamp,.udf-footer-bar,.udf-header,[contenteditable="false"]:not(.udf-tab)').forEach(n => n.remove());
        return copy;
    }

    // ---------- 1. PDF.js Yükleyici & PDF Okuyucu ----------
    let pdfJsPromise = null;
    function ensurePdfJs() {
        if (window.pdfjsLib) {
            try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'assets/vendor/pdf/pdf.worker.min.js'; } catch (_) {}
            return Promise.resolve(window.pdfjsLib);
        }
        if (pdfJsPromise) return pdfJsPromise;
        pdfJsPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'assets/vendor/pdf/pdf.min.js';
            s.onload = () => {
                if (window.pdfjsLib) {
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'assets/vendor/pdf/pdf.worker.min.js';
                    resolve(window.pdfjsLib);
                } else {
                    reject(new Error('PDF motoru başlatılamadı.'));
                }
            };
            s.onerror = () => reject(new Error('Yerel PDF motoru (pdf.min.js) yüklenemedi.'));
            document.head.appendChild(s);
        });
        return pdfJsPromise;
    }

    function itemsToParagraphsHtml(items) {
        const rows = [];
        for (const it of items) {
            const str = String(it.str || '');
            if (!str && !it.hasEOL) continue;
            const tr = it.transform || [1, 0, 0, 12, 0, 0];
            const x = Number(tr[4]) || 0;
            const y = Number(tr[5]) || 0;
            const h = Math.max(8, Math.round(Math.abs(tr[3] || it.height || 12)));
            const isBold = /bold|black|heavy|demi|semi/i.test(it.fontName || '');
            const isItalic = /italic|oblique/i.test(it.fontName || '');
            let row = rows.find(r => Math.abs(r.y - y) <= Math.max(3, h * 0.35));
            if (!row) {
                row = { y, h, parts: [] };
                rows.push(row);
            }
            row.parts.push({ x, w: Number(it.width) || 0, text: str, bold: isBold, italic: isItalic, size: h });
        }
        rows.sort((a, b) => b.y - a.y);
        const out = [];
        let prevY = null;
        for (const row of rows) {
            row.parts.sort((a, b) => a.x - b.x);
            if (prevY !== null && (prevY - row.y) > row.h * 2.1) {
                out.push('<p><br></p>');
            }
            let lineHtml = '';
            let lastEnd = null;
            for (const p of row.parts) {
                if (!p.text) continue;
                if (lastEnd !== null) {
                    const gap = p.x - lastEnd;
                    if (gap > row.h * 2.5) lineHtml += '<span class="udf-tab" contenteditable="false" style="display:inline-block;width:24pt;"></span>';
                    else if (gap > row.h * 0.28 && !lineHtml.endsWith(' ') && !p.text.startsWith(' ')) lineHtml += ' ';
                }
                const style = [];
                if (p.bold) style.push('font-weight:bold');
                if (p.italic) style.push('font-style:italic');
                if (Math.abs(p.size - 12) >= 2 && p.size <= 36) style.push(`font-size:${p.size}pt`);
                lineHtml += style.length ? `<span style="${style.join(';')}">${esc(p.text)}</span>` : esc(p.text);
                lastEnd = p.x + p.w;
            }
            if (lineHtml.replace(/<[^>]+>/g, '').trim()) {
                out.push(`<p style="font-family:'Times New Roman',serif;font-size:12pt;margin:0;padding:1pt 0;">${lineHtml}</p>`);
            }
            prevY = row.y;
        }
        return out.join('\n');
    }

    async function ocrCanvasBlob(canvas) {
        if (!window.Tesseract) {
            await new Promise((res, rej) => {
                const s = document.createElement('script');
                s.src = 'assets/vendor/tesseract.min.js';
                s.onload = res;
                s.onerror = () => rej(new Error('Yerel OCR motoru yüklenemedi.'));
                document.head.appendChild(s);
            });
        }
        const worker = await window.Tesseract.createWorker('tur+eng', 1, {
            workerPath: 'assets/vendor/ocr/worker.min.js',
            langPath: 'assets/vendor/ocr',
            corePath: 'assets/vendor/ocr',
            gzip: false
        });
        try {
            const ret = await worker.recognize(canvas);
            return (ret && ret.data && ret.data.text) || '';
        } finally {
            await worker.terminate();
        }
    }

    async function parsePdfToHtml(buffer, onProgress) {
        const pdfjs = await ensurePdfJs();
        const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
        const pageHtmls = [];
        let totalTextLen = 0;

        for (let p = 1; p <= doc.numPages; p++) {
            if (onProgress) onProgress(`PDF okunuyor (${p}/${doc.numPages})...`);
            const page = await doc.getPage(p);
            const tc = await page.getTextContent();
            const textLen = (tc.items || []).reduce((acc, it) => acc + String(it.str || '').trim().length, 0);
            totalTextLen += textLen;
            if (textLen > 0) {
                pageHtmls.push(itemsToParagraphsHtml(tc.items));
            }
        }

        // Taranmış (metin katmanı olmayan) PDF ise yerel Tesseract OCR ile oku
        if (totalTextLen < 25) {
            const maxOcrPages = Math.min(doc.numPages, 10);
            const ocrHtmls = [];
            for (let p = 1; p <= maxOcrPages; p++) {
                if (onProgress) onProgress(`Taranmış PDF OCR ile okunuyor (${p}/${maxOcrPages})...`);
                const page = await doc.getPage(p);
                const vp = page.getViewport({ scale: 1.8 });
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(vp.width);
                canvas.height = Math.round(vp.height);
                await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
                const txt = await ocrCanvasBlob(canvas);
                const paras = txt.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
                    .map(line => `<p style="font-family:'Times New Roman',serif;font-size:12pt;margin:0;padding:1pt 0;">${esc(line)}</p>`);
                if (paras.length) ocrHtmls.push(paras.join('\n'));
            }
            return { html: ocrHtmls.join('\n<p><br></p>\n') || '<p><br></p>', pageCount: doc.numPages, usedOcr: true };
        }

        return { html: pageHtmls.join('\n<p><br></p>\n') || '<p><br></p>', pageCount: doc.numPages, usedOcr: false };
    }

    // ---------- 2. ODT Okuyucu ----------
    async function parseOdtToHtml(buffer) {
        const JSZipClass = typeof JSZip !== 'undefined' ? JSZip : window.JSZip;
        if (!JSZipClass) throw new Error('JSZip bulunamadı.');
        const zip = await JSZipClass.loadAsync(buffer);
        const xmlFile = zip.file('content.xml');
        if (!xmlFile) throw new Error('Geçersiz ODT dosyası (content.xml eksik).');
        const xml = await xmlFile.async('string');
        const parser = new window.DOMParser();
        const doc = parser.parseFromString(xml, 'text/xml');

        const styleMap = {};
        Array.from(doc.getElementsByTagNameNS('*', 'style')).forEach(st => {
            const name = st.getAttribute('style:name') || st.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:style:1.0', 'name');
            if (!name) return;
            const info = {};
            const pp = st.getElementsByTagNameNS('*', 'paragraph-properties')[0];
            if (pp) {
                const ta = pp.getAttribute('fo:text-align');
                if (ta) info.align = ta === 'start' ? 'left' : (ta === 'end' ? 'right' : ta);
            }
            const tp = st.getElementsByTagNameNS('*', 'text-properties')[0];
            if (tp) {
                if (tp.getAttribute('fo:font-weight') === 'bold') info.bold = true;
                if (tp.getAttribute('fo:font-style') === 'italic') info.italic = true;
                if (tp.getAttribute('style:text-underline-style') && tp.getAttribute('style:text-underline-style') !== 'none') info.underline = true;
                const col = tp.getAttribute('fo:color');
                if (col) info.color = col;
                const sz = tp.getAttribute('fo:font-size');
                if (sz) info.size = sz;
                const fam = tp.getAttribute('fo:font-family') || tp.getAttribute('style:font-name');
                if (fam) info.family = fam.replace(/['"]/g, '');
            }
            styleMap[name] = info;
        });

        function walkInline(node) {
            let out = '';
            for (const ch of node.childNodes) {
                if (ch.nodeType === 3) {
                    out += esc(ch.nodeValue);
                } else if (ch.nodeType === 1) {
                    const ln = ch.localName;
                    if (ln === 's') out += ' '.repeat(Math.max(1, parseInt(ch.getAttribute('text:c') || '1', 10)));
                    else if (ln === 'tab') out += '<span class="udf-tab" contenteditable="false" style="display:inline-block;width:24pt;"></span>';
                    else if (ln === 'line-break') out += '<br>';
                    else if (ln === 'span') {
                        const sn = ch.getAttribute('text:style-name') || ch.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:text:1.0', 'style-name');
                        const s = styleMap[sn] || {};
                        const css = [];
                        if (s.bold) css.push('font-weight:bold');
                        if (s.italic) css.push('font-style:italic');
                        if (s.underline) css.push('text-decoration:underline');
                        if (s.color) css.push('color:' + esc(s.color));
                        if (s.size) css.push('font-size:' + esc(s.size));
                        if (s.family) css.push('font-family:' + esc(s.family));
                        const inner = walkInline(ch);
                        out += css.length ? `<span style="${css.join(';')}">${inner}</span>` : inner;
                    } else {
                        out += walkInline(ch);
                    }
                }
            }
            return out;
        }

        function walkBlock(node) {
            const parts = [];
            for (const ch of node.childNodes) {
                if (ch.nodeType !== 1) continue;
                const ln = ch.localName;
                if (ln === 'p' || ln === 'h') {
                    const s = styleMap[ch.getAttribute('text:style-name')] || {};
                    const align = s.align ? `text-align:${s.align};` : '';
                    const inner = walkInline(ch);
                    const wrapped = s.bold ? `<span style="font-weight:bold">${inner}</span>` : inner;
                    parts.push(`<p style="${align}margin:0;padding:1pt 0;">${wrapped || '<br>'}</p>`);
                } else if (ln === 'list') {
                    for (const li of ch.children) {
                        if (li.localName === 'list-item') {
                            for (const sub of walkBlockList(li)) {
                                parts.push(sub.replace(/^<p([^>]*)>/, '<p$1>• '));
                            }
                        }
                    }
                } else if (ln === 'table') {
                    let tbl = '<table style="width:100%;border-collapse:collapse;">';
                    for (const tr of ch.children) {
                        if (tr.localName !== 'table-row') continue;
                        tbl += '<tr>';
                        for (const tc of tr.children) {
                            if (tc.localName !== 'table-cell') continue;
                            tbl += '<td style="border:1px solid #888;padding:3pt;">' + walkBlock(tc) + '</td>';
                        }
                        tbl += '</tr>';
                    }
                    tbl += '</table>';
                    parts.push(tbl);
                }
            }
            return parts.join('\n');
        }
        function walkBlockList(node) {
            return walkBlock(node).split('\n').filter(Boolean);
        }

        const textRoot = doc.getElementsByTagNameNS('*', 'text')[0];
        if (!textRoot) throw new Error('ODT metin gövdesi bulunamadı.');
        return walkBlock(textRoot) || '<p><br></p>';
    }

    // ---------- 3. RTF Okuyucu ----------
    function parseRtfToHtml(rawStr) {
        const SKIP_DEST = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'header', 'footer', 'pict', 'object', 'themedata', 'colorschememapping', 'datastore', 'latentstyles', 'listtable', 'listoverridetable', 'rsidtbl', 'generator']);
        const stack = [];
        let state = { bold: false, italic: false, underline: false, align: 'left', skip: false, uc: 1 };
        const paras = [];
        let cur = [];

        const flushPara = () => {
            const inner = cur.map(seg => {
                if (seg.tab) return '<span class="udf-tab" contenteditable="false" style="display:inline-block;width:24pt;"></span>';
                if (seg.br) return '<br>';
                const css = [];
                if (seg.bold) css.push('font-weight:bold');
                if (seg.italic) css.push('font-style:italic');
                if (seg.underline) css.push('text-decoration:underline');
                return css.length ? `<span style="${css.join(';')}">${esc(seg.t)}</span>` : esc(seg.t);
            }).join('');
            paras.push(`<p style="text-align:${state.align};font-family:'Times New Roman',serif;font-size:12pt;margin:0;padding:1pt 0;">${inner || '<br>'}</p>`);
            cur = [];
        };

        const pushText = (t) => {
            if (state.skip || !t) return;
            const prev = cur[cur.length - 1];
            if (prev && !prev.tab && !prev.br && prev.bold === state.bold && prev.italic === state.italic && prev.underline === state.underline) {
                prev.t += t;
            } else {
                cur.push({ t, bold: state.bold, italic: state.italic, underline: state.underline });
            }
        };

        let i = 0;
        const n = rawStr.length;
        let unicodeSkip = 0;
        while (i < n) {
            const ch = rawStr[i];
            if (ch === '{') {
                stack.push({ ...state });
                if (rawStr[i + 1] === '\\' && rawStr[i + 2] === '*') {
                    state.skip = true;
                    i += 3;
                    continue;
                }
                i++;
            } else if (ch === '}') {
                if (stack.length) state = stack.pop();
                i++;
            } else if (ch === '\\') {
                i++;
                if (i >= n) break;
                const nx = rawStr[i];
                if (nx === '\\' || nx === '{' || nx === '}') {
                    if (unicodeSkip > 0) unicodeSkip--; else pushText(nx);
                    i++;
                } else if (nx === "'") {
                    const hex = rawStr.slice(i + 1, i + 3);
                    const b = parseInt(hex, 16);
                    i += 3;
                    if (unicodeSkip > 0) unicodeSkip--;
                    else if (!isNaN(b)) pushText(byteToTrChar(b));
                } else if (nx === '\n' || nx === '\r') {
                    flushPara();
                    i++;
                } else if (nx === '~') {
                    pushText('\u00a0'); i++;
                } else if (/[a-zA-Z]/.test(nx)) {
                    let word = '';
                    while (i < n && /[a-zA-Z]/.test(rawStr[i])) word += rawStr[i++];
                    let sign = 1;
                    if (rawStr[i] === '-') { sign = -1; i++; }
                    let numStr = '';
                    while (i < n && /[0-9]/.test(rawStr[i])) numStr += rawStr[i++];
                    const hasParam = numStr.length > 0;
                    const param = hasParam ? sign * parseInt(numStr, 10) : null;
                    if (rawStr[i] === ' ') i++;

                    if (SKIP_DEST.has(word)) { state.skip = true; continue; }
                    if (state.skip) continue;
                    if (word === 'par' || word === 'row') flushPara();
                    else if (word === 'line') cur.push({ br: true });
                    else if (word === 'tab') cur.push({ tab: true });
                    else if (word === 'cell') cur.push({ t: ' | ' });
                    else if (word === 'b') state.bold = param !== 0;
                    else if (word === 'i') state.italic = param !== 0;
                    else if (word === 'ul') state.underline = param !== 0;
                    else if (word === 'ulnone') state.underline = false;
                    else if (word === 'ql') state.align = 'left';
                    else if (word === 'qc') state.align = 'center';
                    else if (word === 'qr') state.align = 'right';
                    else if (word === 'qj') state.align = 'justify';
                    else if (word === 'plain') { state.bold = false; state.italic = false; state.underline = false; }
                    else if (word === 'uc' && hasParam) state.uc = Math.max(0, param);
                    else if (word === 'u' && hasParam) {
                        const code = param < 0 ? param + 65536 : param;
                        pushText(String.fromCharCode(code));
                        unicodeSkip = state.uc;
                    }
                } else {
                    i++;
                }
            } else if (ch === '\r' || ch === '\n') {
                i++;
            } else {
                if (unicodeSkip > 0) unicodeSkip--;
                else pushText(ch);
                i++;
            }
        }
        if (cur.length) flushPara();
        return paras.join('\n') || '<p><br></p>';
    }

    // ---------- 4. Güvenli HTML Okuyucu ----------
    const ALLOWED_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'BR', 'BLOCKQUOTE', 'SPAN', 'PRE', 'CODE']);
    function sanitizeHtmlToEditor(rawHtml) {
        const parser = new window.DOMParser();
        const doc = parser.parseFromString(rawHtml, 'text/html');
        doc.querySelectorAll('script,style,iframe,object,embed,link,meta,noscript,svg,form,input,button').forEach(el => el.remove());

        function cleanNode(n) {
            if (n.nodeType === 3) return esc(n.nodeValue);
            if (n.nodeType !== 1) return '';
            const tag = n.tagName.toUpperCase();
            if (!ALLOWED_TAGS.has(tag)) {
                return Array.from(n.childNodes).map(cleanNode).join('');
            }
            const inner = Array.from(n.childNodes).map(cleanNode).join('');
            if (tag === 'BR') return '<br>';
            const safeStyle = [];
            const st = n.style;
            if (st) {
                if (st.textAlign && /^(left|center|right|justify)$/.test(st.textAlign)) safeStyle.push(`text-align:${st.textAlign}`);
                if (st.fontWeight) safeStyle.push(`font-weight:${esc(st.fontWeight)}`);
                if (st.fontStyle) safeStyle.push(`font-style:${esc(st.fontStyle)}`);
                if (st.textDecoration) safeStyle.push(`text-decoration:${esc(st.textDecoration)}`);
                if (st.color && /^(#[0-9a-f]{3,6}|rgb\([\d\s,]+\))$/i.test(st.color)) safeStyle.push(`color:${st.color}`);
                if (st.fontSize && /^[\d.]+(pt|px|em)$/.test(st.fontSize)) safeStyle.push(`font-size:${st.fontSize}`);
            }
            const attr = safeStyle.length ? ` style="${safeStyle.join(';')}"` : '';
            if (/^H[1-6]$/.test(tag)) return `<p style="font-weight:bold;font-size:${Math.max(12, 20 - parseInt(tag[1], 10) * 1.5)}pt;margin:4pt 0 2pt 0;">${inner}</p>`;
            if (tag === 'TABLE') return `<table style="width:100%;border-collapse:collapse;">${inner}</table>`;
            if (tag === 'TD' || tag === 'TH') return `<td style="border:1px solid #888;padding:3pt;${tag === 'TH' ? 'font-weight:bold;' : ''}">${inner}</td>`;
            if (tag === 'LI') return `<p style="margin:0;padding:1pt 0;">• ${inner}</p>`;
            if (tag === 'UL' || tag === 'OL' || tag === 'THEAD' || tag === 'TBODY') return inner;
            const outTag = (tag === 'DIV' || tag === 'BLOCKQUOTE') ? 'p' : tag.toLowerCase();
            return `<${outTag}${attr}>${inner}</${outTag}>`;
        }
        return Array.from(doc.body.childNodes).map(cleanNode).join('\n') || '<p><br></p>';
    }

    // ---------- 5. CSV / TSV Okuyucu ----------
    function parseCsvRows(text, delim) {
        const rows = [];
        let row = [], cell = '', inQ = false;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (inQ) {
                if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
                else if (c === '"') inQ = false;
                else cell += c;
            } else {
                if (c === '"') inQ = true;
                else if (c === delim) { row.push(cell); cell = ''; }
                else if (c === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
                else if (c === '\n' || c === '\r') { row.push(cell); rows.push(row); row = []; cell = ''; }
                else cell += c;
            }
        }
        if (cell.length || row.length) { row.push(cell); rows.push(row); }
        return rows;
    }

    function parseCsvToHtml(text, isTsv) {
        const clean = text.replace(/^\ufeff/, '');
        const firstLine = clean.split(/\r?\n/)[0] || '';
        const delim = isTsv ? '\t' : ((firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',');
        const rows = parseCsvRows(clean, delim);
        if (!rows.length) return '<p><br></p>';
        const trs = rows.map((r, ri) => '<tr>' + r.map(c =>
            `<td style="border:1px solid #888;padding:3pt;${ri === 0 ? 'font-weight:bold;background:#f3f4f6;' : ''}">${esc(c)}</td>`
        ).join('') + '</tr>').join('');
        return `<table style="width:100%;border-collapse:collapse;">${trs}</table>`;
    }

    // ---------- 6. EML (E-posta) Okuyucu ----------
    function decodeQuotedPrintable(str) {
        const soft = str.replace(/=\r?\n/g, '');
        const bytes = [];
        for (let i = 0; i < soft.length; i++) {
            if (soft[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(soft.slice(i + 1, i + 3))) {
                bytes.push(parseInt(soft.slice(i + 1, i + 3), 16));
                i += 2;
            } else {
                bytes.push(soft.charCodeAt(i) & 0xff);
            }
        }
        try { return new TextDecoder('utf-8').decode(new Uint8Array(bytes)); } catch (_) { return bytes.map(byteToTrChar).join(''); }
    }

    function parseEmlToHtml(raw) {
        const sepIdx = raw.search(/\r?\n\r?\n/);
        const headRaw = sepIdx >= 0 ? raw.slice(0, sepIdx) : '';
        const bodyRaw = sepIdx >= 0 ? raw.slice(sepIdx).replace(/^\r?\n\r?\n/, '') : raw;
        const headers = {};
        headRaw.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(line => {
            const m = line.match(/^([^:]+):\s*(.*)$/);
            if (m) headers[m[1].toLowerCase()] = m[2].trim();
        });
        const metaLines = [];
        if (headers.subject) metaLines.push(`<p><b>Konu:</b> ${esc(headers.subject)}</p>`);
        if (headers.from) metaLines.push(`<p><b>Kimden:</b> ${esc(headers.from)}</p>`);
        if (headers.to) metaLines.push(`<p><b>Kime:</b> ${esc(headers.to)}</p>`);
        if (headers.date) metaLines.push(`<p><b>Tarih:</b> ${esc(headers.date)}</p>`);
        const isQp = /quoted-printable/i.test(headers['content-transfer-encoding'] || '');
        const bodyText = isQp ? decodeQuotedPrintable(bodyRaw) : bodyRaw;
        const bodyHtml = /text\/html/i.test(headers['content-type'] || '')
            ? sanitizeHtmlToEditor(bodyText)
            : bodyText.split(/\r?\n/).map(l => `<p style="margin:0;padding:1pt 0;">${esc(l) || '<br>'}</p>`).join('\n');
        return metaLines.concat(metaLines.length ? ['<p><br></p>'] : [], [bodyHtml]).join('\n');
    }

    // ---------- 7. Plain XML / JSON Okuyucu ----------
    function parsePlainCodeToHtml(raw, isJson) {
        let txt = raw;
        if (isJson) {
            try { txt = JSON.stringify(JSON.parse(raw), null, 2); } catch (_) {}
        }
        return txt.split(/\r?\n/).map(l => `<p style="font-family:'Courier New',monospace;font-size:10pt;margin:0;padding:0;">${esc(l).replace(/ /g, '&nbsp;') || '<br>'}</p>`).join('\n');
    }

    // ---------- Editöre HTML Yükleyici (ortak) ----------
    function loadHtmlIntoEditor(file, html, sourceTag, toastMsg) {
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
        const titleEl = document.getElementById('doc-title');
        if (titleEl) titleEl.value = cleanTitle;
        const ed = document.getElementById('editor');
        if (window.UkiApp && window.UkiApp.editor && window.UkiApp.editor.setContentHtml) {
            window.UkiApp.editor.setContentHtml(html);
        } else if (ed) {
            ed.innerHTML = html;
        }
        // Yeni açılan PDF/ODT/RTF vb. belge imzasızdır
        document.body.classList.remove('ude-signed-readonly');
        const banner = document.getElementById('ude-signed-banner');
        if (banner) banner.hidden = true;
        if (ed) ed.setAttribute('contenteditable', 'true');
        if (window.UkiSeal) window.UkiSeal.setSignatures([]);
        const sigBadge = document.getElementById('signature-badge');
        if (sigBadge) sigBadge.style.display = 'none';
        if (window.UkiApp && window.UkiApp.markSaved) window.UkiApp.markSaved();
        if (window.UkiPages && window.UkiPages.repaginate) setTimeout(() => window.UkiPages.repaginate(), 80);
        if (window.UkiStats && window.UkiStats.recordDocumentOpened) {
            window.UkiStats.recordDocumentOpened({ text: ed ? ed.innerText : '', fileName: file.name, source: sourceTag });
        }
        setStat('Hazır');
        notify(toastMsg || `"${file.name}" açıldı.`, 'success');
    }

    async function openAnyFile(file, handlers) {
        let fname = (file.name || '').toLowerCase();
        handlers = handlers || {};
        try {
            // Uzantı yanlış olabilir: belge biçimlerinde dosyanın içeriği esas alınır
            if (/\.(udf|usf|docx?|odt|rtf|pdf|html?|xml|p7s|imz)$/.test(fname) && window.UkiCore && window.UkiCore.gercekUzanti) {
                const gercek = window.UkiCore.gercekUzanti(await window.UkiCore.baytlar(file));
                if (gercek && !(gercek === 'html' && fname.endsWith('.xhtml'))) fname = 'belge.' + gercek;
            }
            if (/\.(usf|p7s|imz)$/.test(fname)) fname = 'belge.udf';
            if (fname.endsWith('.doc')) throw new Error('Eski Word (.doc) biçimi tarayıcıda okunamıyor. Belgeyi Word’de .docx olarak kaydedin veya UDF Belge Stüdyosu ile açın.');
            if (fname.endsWith('.udf')) {
                return handlers.loadUdfFile ? await handlers.loadUdfFile(file) : false;
            }
            if (fname.endsWith('.docx')) {
                return handlers.loadDocxFile ? await handlers.loadDocxFile(file) : false;
            }
            if (fname.endsWith('.pdf')) {
                setStat('PDF açılıyor...');
                notify('PDF okunuyor (taranmışsa otomatik yerel OCR çalışır)...', 'info');
                const buf = await file.arrayBuffer();
                const res = await parsePdfToHtml(buf, setStat);
                loadHtmlIntoEditor(file, res.html, 'pdf', res.usedOcr
                    ? `"${file.name}" taranmış PDF olarak yerel OCR ile açıldı (${res.pageCount} sayfa).`
                    : `"${file.name}" açıldı (${res.pageCount} sayfa PDF).`);
                return true;
            }
            if (fname.endsWith('.odt')) {
                setStat('ODT açılıyor...');
                const html = await parseOdtToHtml(await file.arrayBuffer());
                loadHtmlIntoEditor(file, html, 'odt', `"${file.name}" (ODT) açıldı.`);
                return true;
            }
            if (fname.endsWith('.rtf')) {
                setStat('RTF açılıyor...');
                const bytes = new Uint8Array(await file.arrayBuffer());
                const raw = new TextDecoder('latin1').decode(bytes);
                loadHtmlIntoEditor(file, parseRtfToHtml(raw), 'rtf', `"${file.name}" (RTF) açıldı.`);
                return true;
            }
            if (/\.(html?|xhtml)$/.test(fname)) {
                const raw = await file.text();
                loadHtmlIntoEditor(file, sanitizeHtmlToEditor(raw), 'html', `"${file.name}" (HTML) açıldı.`);
                return true;
            }
            if (fname.endsWith('.csv') || fname.endsWith('.tsv')) {
                const raw = await file.text();
                loadHtmlIntoEditor(file, parseCsvToHtml(raw, fname.endsWith('.tsv')), 'csv', `"${file.name}" tablo olarak açıldı.`);
                return true;
            }
            if (fname.endsWith('.eml')) {
                const raw = await file.text();
                loadHtmlIntoEditor(file, parseEmlToHtml(raw), 'eml', `"${file.name}" (E-posta) açıldı.`);
                return true;
            }
            if (fname.endsWith('.xml') || fname.endsWith('.json')) {
                const raw = await file.text();
                loadHtmlIntoEditor(file, parsePlainCodeToHtml(raw, fname.endsWith('.json')), fname.endsWith('.json') ? 'json' : 'xml', `"${file.name}" açıldı.`);
                return true;
            }
            if ((fname.endsWith('.md') || fname.endsWith('.markdown') || fname.endsWith('.txt')) && window.UkiMarkdown) {
                return await window.UkiMarkdown.importMdFile(file);
            }
            if ((file.type.startsWith('image/') || /\.(png|jpe?g|bmp|tiff?|webp)$/.test(fname)) && window.UkiOCR) {
                window.UkiOCR.openModal(file);
                return true;
            }
            if (handlers.loadUdfFile) return await handlers.loadUdfFile(file);
            return false;
        } catch (err) {
            console.error('[UkiFormats.openAnyFile]', err);
            setStat('Hata');
            notify(`"${file.name}" açılamadı: ` + (err.message || err), 'error');
            return false;
        }
    }

    // ---------- 8. Çıkış Dönüştürücüleri (RTF, HTML, TXT, CSV) ----------
    function rtfEsc(str) {
        let out = '';
        for (let i = 0; i < str.length; i++) {
            const code = str.charCodeAt(i);
            if (code === 0x5c || code === 0x7b || code === 0x7d) out += '\\' + str[i];
            else if (code === 0x09) out += '\\tab ';
            else if (code < 128) out += str[i];
            else out += '\\u' + (code > 32767 ? code - 65536 : code) + '?';
        }
        return out;
    }

    function exportRtfString(editorEl) {
        const root = editorEl || getCleanEditorClone();
        const lines = ['{\\rtf1\\ansi\\ansicpg1254\\deff0{\\fonttbl{\\f0 Times New Roman;}{\\f1 Arial;}}\\f0\\fs24\\lang1055'];
        function walkRuns(node, st) {
            if (node.nodeType === 3) {
                const txt = node.nodeValue.replace(/\u200b/g, '');
                if (!txt) return '';
                let pre = '';
                if (st.b) pre += '\\b ';
                if (st.i) pre += '\\i ';
                if (st.u) pre += '\\ul ';
                const post = (st.u ? '\\ul0 ' : '') + (st.i ? '\\i0 ' : '') + (st.b ? '\\b0 ' : '');
                return pre + rtfEsc(txt) + post;
            }
            if (node.nodeType !== 1) return '';
            if (node.classList && node.classList.contains('udf-tab')) return '\\tab ';
            if (node.tagName === 'BR') return '\\line ';
            const nx = { ...st };
            if (/^(B|STRONG)$/.test(node.tagName) || node.style.fontWeight === 'bold' || parseInt(node.style.fontWeight, 10) >= 600) nx.b = true;
            if (/^(I|EM)$/.test(node.tagName) || node.style.fontStyle === 'italic') nx.i = true;
            if (node.tagName === 'U' || (node.style.textDecoration && node.style.textDecoration.includes('underline'))) nx.u = true;
            return Array.from(node.childNodes).map(ch => walkRuns(ch, nx)).join('');
        }
        for (const el of Array.from(root.children)) {
            const tag = el.tagName;
            if (tag === 'TABLE') {
                for (const tr of Array.from(el.rows)) {
                    const cnt = Math.max(1, tr.cells.length);
                    const cellW = Math.floor(9000 / cnt);
                    lines.push('\\trowd\\trgaph60' + tr.cells.length * 0 + Array.from({ length: cnt }, (_, ci) => `\\cellx${(ci + 1) * cellW}`).join(''));
                    for (const td of Array.from(tr.cells)) {
                        const cellParts = Array.from(td.querySelectorAll(':scope > p, :scope > div'));
                        const body = cellParts.length
                            ? cellParts.map(cp => walkRuns(cp, { b: false, i: false, u: false })).join('\\line ')
                            : walkRuns(td, { b: false, i: false, u: false });
                        lines.push('\\intbl ' + body + '\\cell');
                    }
                    lines.push('\\row');
                }
            } else if (/^(P|DIV|H[1-6])$/.test(tag)) {
                const jc = el.style.textAlign === 'center' ? '\\qc' : (el.style.textAlign === 'right' ? '\\qr' : (el.style.textAlign === 'justify' ? '\\qj' : '\\ql'));
                lines.push(`\\pard${jc} ` + walkRuns(el, { b: false, i: false, u: false }) + '\\par');
            }
        }
        lines.push('}');
        return lines.join('\n');
    }

    function exportHtmlString(editorEl, title) {
        const clone = (editorEl || getCleanEditorClone()).cloneNode(true);
        // Piksel bazlı sekme genişliklerini pt birimine çevir (zoom/yazdırmada 12pt metinle birebir ölçeklenir)
        clone.querySelectorAll('.udf-tab').forEach(tab => {
            const w = parseFloat(tab.style && tab.style.width);
            if (!isNaN(w)) {
                const pt = (w * 0.75).toFixed(2) + 'pt';
                tab.style.width = pt;
                tab.style.minWidth = pt;
            }
            tab.removeAttribute('contenteditable');
        });
        // Çiftlenmiş Times New Roman font tanımlarını sadeleştir
        const cleanBodyHtml = clone.innerHTML.replace(/"Times New Roman",\s*"Times New Roman"/g, '"Times New Roman"');

        const docModel = window.currentDocModel || {};
        const pp = docModel.pageProperties || {};
        const liveCfg = (window.UkiPages && window.UkiPages.getConfig) ? window.UkiPages.getConfig() : null;
        const isLandscape = pp.paperOrientation == 2 || pp.orientation == 2;
        const pageW = isLandscape ? '297mm' : '210mm';
        const pageH = isLandscape ? '210mm' : '297mm';
        const ptOr = (v, fb) => (v !== undefined && v !== null && !isNaN(parseFloat(v))) ? `${parseFloat(v).toFixed(2)}pt` : fb;
        const mTop = ptOr(pp.topMargin, '15mm');
        const mRight = ptOr(pp.rightMargin, '15mm');
        const mBottom = ptOr(pp.bottomMargin, '15mm');
        const mLeft = ptOr(pp.leftMargin, '15mm');

        const webId = liveCfg ? (liveCfg.showFooter ? liveCfg.webId : '') : (docModel.webId || '');
        const footerHtml = webId
            ? `<footer class="udf-html-footer">UYAP Bilişim Sistemindeki bu dokümana http://vatandas.uyap.gov.tr adresinden <strong>${esc(webId)}</strong> ile erişebilirsiniz.</footer>`
            : '';

        const safeTitle = esc(title || currentBaseName());
        return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
<title>${safeTitle}</title>
<style>
  @page { size: ${pageW} ${pageH}; margin: 0; }
  html, body { background: #f3f4f6; margin: 0; padding: 24px 0; font-family: 'Times New Roman', serif; color: #000; }
  .page {
    background: #fff;
    width: ${pageW};
    min-height: ${pageH};
    margin: 0 auto;
    padding: ${mTop} ${mRight} ${mBottom} ${mLeft};
    box-shadow: 0 2px 12px rgba(0,0,0,.1);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
  }
  .page-body { flex: 1 0 auto; }
  p { margin: 0; line-height: 1.15; }
  table { border-collapse: collapse; width: 100%; }
  .udf-tab { display: inline-block; vertical-align: baseline; }
  .udf-html-footer {
    margin-top: auto;
    padding-top: 6pt;
    border-top: 0.75pt solid #333;
    font-size: 7.5pt;
    color: #222;
    font-family: Arial, sans-serif;
  }
  @media print {
    html, body { background: #fff; padding: 0; margin: 0; }
    .page { box-shadow: none; margin: 0; }
  }
</style>
</head>
<body><div class="page"><div class="page-body">${cleanBodyHtml}</div>${footerHtml}</div></body>
</html>`;
    }

    function exportPlainText(editorEl) {
        const root = editorEl || getCleanEditorClone();
        const out = [];
        for (const el of Array.from(root.children)) {
            if (el.tagName === 'TABLE') {
                for (const tr of Array.from(el.rows)) {
                    out.push(Array.from(tr.cells).map(td => (td.textContent || '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim()).join('\t'));
                }
            } else {
                const clone = el.cloneNode(true);
                clone.querySelectorAll('.udf-tab').forEach(t => t.replaceWith('\t'));
                clone.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
                out.push((clone.textContent || '').replace(/\u200b/g, ''));
            }
        }
        return out.join('\n');
    }

    function exportCsvString(editorEl) {
        const root = editorEl || getCleanEditorClone();
        const tables = root.querySelectorAll('table');
        if (!tables.length) return '';
        const csvEsc = (v) => {
            const s = String(v || '').replace(/\u200b/g, '').replace(/\r?\n/g, ' ').trim();
            return /[;"\n,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };
        const lines = [];
        tables.forEach((tbl, ti) => {
            if (ti > 0) lines.push('');
            Array.from(tbl.rows).forEach(tr => {
                lines.push(Array.from(tr.cells).map(td => csvEsc(td.textContent)).join(';'));
            });
        });
        return '\ufeff' + lines.join('\r\n');
    }

    async function convertTo(fmt) {
        const f = String(fmt || '').toLowerCase();
        const base = currentBaseName();
        const note = signedNote();
        if (f === 'udf') { const b = document.getElementById('btn-save'); if (b) b.click(); return; }
        if (f === 'docx') { const b = document.getElementById('btn-export-docx'); if (b) b.click(); return; }
        if (f === 'pdf') { window.print(); return; }
        if (f === 'odt') {
            if (window.UkiODT) await window.UkiODT.download();
            notify(`"${base}.odt" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'md') {
            if (window.UkiMarkdown) window.UkiMarkdown.exportMdFile();
            notify(`"${base}.md" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'rtf') {
            const rtf = exportRtfString(getCleanEditorClone());
            downloadBlob(new Blob([rtf], { type: 'application/rtf;charset=utf-8' }), `${base}.rtf`);
            notify(`"${base}.rtf" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'html') {
            const html = exportHtmlString(getCleanEditorClone(), base);
            downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${base}.html`);
            notify(`"${base}.html" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'txt') {
            const txt = exportPlainText(getCleanEditorClone());
            downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${base}.txt`);
            notify(`"${base}.txt" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'csv') {
            const csv = exportCsvString(getCleanEditorClone());
            if (!csv) { notify('Bu belgede dışa aktarılacak tablo bulunamadı.', 'warning'); return; }
            downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${base}.csv`);
            notify(`"${base}.csv" indirildi.${note}`, 'success');
        }
    }

    function initConvertMenu() {
        const btn = document.getElementById('ude-btn-convert');
        const menu = document.getElementById('ude-convert-menu');
        if (!btn || !menu) return;
        // #ude-top-viewer-toolbar overflow:auto nedeniyle menü kırpılmasın diye body'ye taşı ve fixed konumlandır
        if (menu.parentElement !== document.body) {
            document.body.appendChild(menu);
        }
        function positionMenu() {
            const r = btn.getBoundingClientRect();
            const mw = Math.max(195, menu.offsetWidth || 195);
            let left = Math.round(r.left);
            if (left + mw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - mw - 8);
            const mh = menu.offsetHeight || 280;
            let top = Math.round(r.bottom + 4);
            if (top + mh > window.innerHeight - 8 && r.top > mh + 8) {
                top = Math.round(r.top - mh - 4);
            }
            menu.style.position = 'fixed';
            menu.style.top = top + 'px';
            menu.style.left = left + 'px';
            menu.style.right = 'auto';
        }
        function closeMenu() {
            if (!menu.hidden) {
                menu.hidden = true;
                btn.setAttribute('aria-expanded', 'false');
            }
        }
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const opening = menu.hidden;
            if (opening) {
                document.dispatchEvent(new CustomEvent('uki-menu-open', { detail: 'convert' }));
                menu.hidden = false;
                positionMenu();
                btn.setAttribute('aria-expanded', 'true');
            } else {
                closeMenu();
            }
        });
        menu.querySelectorAll('[data-convert]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                closeMenu();
                convertTo(el.getAttribute('data-convert'));
            });
        });
        document.addEventListener('click', (e) => {
            if (!menu.contains(e.target) && !btn.contains(e.target)) closeMenu();
        });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
        document.addEventListener('uki-menu-open', (e) => { if (e.detail !== 'convert') closeMenu(); });
        window.addEventListener('resize', () => { if (!menu.hidden) positionMenu(); });
        window.addEventListener('scroll', () => { if (!menu.hidden) positionMenu(); }, true);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initConvertMenu);
    else initConvertMenu();

    window.UkiFormats = {
        openAnyFile,
        convertTo,
        parsePdfToHtml,
        parseOdtToHtml,
        parseRtfToHtml,
        sanitizeHtmlToEditor,
        parseCsvToHtml,
        parseEmlToHtml,
        parsePlainCodeToHtml,
        exportRtfString,
        exportHtmlString,
        exportPlainText,
        exportCsvString
    };
})(window, document);
