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
            ? bodyText // htmlOku yalıtılmış çerçevede ayıklar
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

    // ---------- Belge modeli yükleyici ----------
    const BICIM = { docx: 'Word', doc: 'Word', odt: 'ODT', rtf: 'RTF', html: 'HTML' };
    /** Okunan her biçim önce belge modeline çevrilir; sayfa yapısı, üst/alt bilgi ve imza durumu önceki belgeden kalmaz. */
    async function modelAc(file, handlers, model, tur, ileti) {
        if (!handlers.modelYukle) throw new Error('Belge yükleyici hazır değil. Sayfayı yenileyip yeniden deneyin.');
        await handlers.modelYukle(file, model, tur, ileti || `"${file.name}" (${BICIM[tur] || tur.toUpperCase()}) açıldı.`);
        return true;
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
                await modelAc(file, handlers, await window.UkiDonusum.htmlOku(res.html), 'pdf', res.usedOcr
                    ? `"${file.name}" taranmış PDF olarak yerel OCR ile açıldı (${res.pageCount} sayfa).`
                    : `"${file.name}" açıldı (${res.pageCount} sayfa PDF).`);
                return true;
            }
            if (fname.endsWith('.odt')) {
                setStat('ODT açılıyor...');
                return await modelAc(file, handlers, await window.UkiDonusum.odtOku(await file.arrayBuffer()), 'odt');
            }
            if (fname.endsWith('.rtf')) {
                setStat('RTF açılıyor...');
                return await modelAc(file, handlers, await window.UkiDonusum.rtfOku(new Uint8Array(await file.arrayBuffer())), 'rtf');
            }
            if (/\.(html?|xhtml)$/.test(fname)) {
                return await modelAc(file, handlers, await window.UkiDonusum.htmlOku(await file.arrayBuffer()), 'html');
            }
            if (fname.endsWith('.csv') || fname.endsWith('.tsv')) {
                const raw = await file.text();
                await modelAc(file, handlers, await window.UkiDonusum.htmlOku(parseCsvToHtml(raw, fname.endsWith('.tsv'))), 'csv', `"${file.name}" tablo olarak açıldı.`);
                return true;
            }
            if (fname.endsWith('.eml')) {
                const raw = await file.text();
                await modelAc(file, handlers, await window.UkiDonusum.htmlOku(parseEmlToHtml(raw)), 'eml', `"${file.name}" (E-posta) açıldı.`);
                return true;
            }
            if (fname.endsWith('.xml') || fname.endsWith('.json')) {
                const raw = await file.text();
                await modelAc(file, handlers, await window.UkiDonusum.htmlOku(parsePlainCodeToHtml(raw, fname.endsWith('.json'))), fname.endsWith('.json') ? 'json' : 'xml', `"${file.name}" açıldı.`);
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
    function exportHtmlString(editorEl, title, model) {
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

        const docModel = model || (window.__ukiGetCurrentDocModel && window.__ukiGetCurrentDocModel()) || window.currentDocModel || {};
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

        const webId = model ? (model.webId || '') : liveCfg ? (liveCfg.showFooter ? liveCfg.webId : '') : (docModel.webId || '');
        const footerHtml = webId
            ? `<footer class="udf-html-footer">UYAP Bilişim Sistemindeki bu dokümana http://vatandas.uyap.gov.tr adresinden <strong>${esc(webId)}</strong> ile erişebilirsiniz.</footer>`
            : '';

        // Üst ve alt bilgi, sayfa ölçüleri: belge yeniden açıldığında eksilmesin diye nitelik olarak da yazılır
        const paragraflar = l => window.UkiCore.udfModelToHtml({ elements: l, pageProperties: pp });
        const ust = model && model.headerElement, alt = model && model.footerElement, num = model && window.UkiDonusum._.sayfaNumarasi(model);
        const ustHtml = ust ? `<header class="udf-html-ust" data-ilk="${ust.startPage || 1}"${(ust.startPage || 1) > 1 ? ' hidden' : ''}>${paragraflar(ust.paragraphs)}</header>` : '';
        const altHtml = alt ? `<div class="udf-html-alt">${paragraflar(alt.paragraphs)}${num ? `<p data-numara="${esc(JSON.stringify(num))}" hidden></p>` : ''}</div>` : '';
        const sayfaNit = model ? ` data-udf-sayfa="${[pp.paperOrientation || 1, pp.leftMargin, pp.rightMargin, pp.topMargin, pp.bottomMargin, pp.headerFOffset, pp.footerFOffset].join(',')}"${webId ? ` data-web="${esc(webId)}"` : ''}` : '';

        const safeTitle = esc(title || currentBaseName());
        return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
${model ? `<meta name="generator" content="${window.UkiDonusum.HTML_ISARET}">\n` : ''}<title>${safeTitle}</title>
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
<body><div class="page"${sayfaNit}>${ustHtml}<div class="page-body">${cleanBodyHtml}</div>${altHtml}${footerHtml}</div></body>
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

    /** Dışa aktarılan her biçim, kaydedilecek UDF'nin aynısından üretilir. */
    async function suankiModel() {
        const blob = await window.__ukiBuildUdfBlob();
        return window.UkiCore.parseUdf(await blob.arrayBuffer());
    }
    const sayfaAyari = () => ({ sayfaSayisi: window.UkiPages && window.UkiPages.getConfig ? window.UkiPages.getConfig().pageCount : undefined });
    const sayac = tur => { if (window.UkiStats && window.UkiStats.recordDocumentDownloaded) window.UkiStats.recordDocumentDownloaded(tur); };

    async function convertTo(fmt) {
        try { await cevir(fmt); } catch (err) {
            console.error('[UkiFormats.convertTo]', err);
            setStat('Hata');
            notify('Belge dönüştürülemedi: ' + (err.message || err), 'error');
        }
    }
    async function cevir(fmt) {
        const f = String(fmt || '').toLowerCase();
        const base = currentBaseName();
        const note = signedNote();
        if (f === 'udf') { const b = document.getElementById('btn-save'); if (b) b.click(); return; }
        if (f === 'docx') { const b = document.getElementById('btn-export-docx'); if (b) b.click(); return; }
        if (f === 'pdf') { window.print(); return; }
        if (f === 'odt') {
            downloadBlob(await window.UkiDonusum.odtYaz(await suankiModel(), sayfaAyari()), `${base}.odt`);
            sayac('odt');
            notify(`"${base}.odt" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'md') {
            if (window.UkiMarkdown) window.UkiMarkdown.exportMdFile();
            notify(`"${base}.md" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'rtf') {
            downloadBlob(new Blob([await window.UkiDonusum.rtfYaz(await suankiModel(), sayfaAyari())], { type: 'application/rtf' }), `${base}.rtf`);
            sayac('rtf');
            notify(`"${base}.rtf" indirildi.${note}`, 'success');
            return;
        }
        if (f === 'html') {
            const html = exportHtmlString(getCleanEditorClone(), base, await suankiModel());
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
        parseCsvToHtml,
        parseEmlToHtml,
        parsePlainCodeToHtml,
        exportHtmlString,
        exportPlainText,
        exportCsvString
    };
})(window, document);
