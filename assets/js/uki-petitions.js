(function () {
    'use strict';

    const catalog = 'https://657.com.tr/veri/sablonlar/';
    const marker = /\[([^\[\]\r\n]+)\]/g;
    const generic = /^(?:adı soyadı|açık adres|açık yerleşim yeri adresi|x{11}|11 haneli t\.c\. kimlik no)$/i;
    const party = /^\s*(DAVACI(?: EŞ)?|DAVALI(?: EŞ)?|MÜŞTEKİ|ŞÜPHELİ|ALACAKLI|BORÇLU)\s*:/i;

    function parts(text) {
        const lines = text.split('\n');
        const roles = [...new Set(lines.map(line => line.match(party)?.[1]).filter(Boolean))];
        let signature = 0;
        return lines.map(line => {
            const role = line.match(party)?.[1];
            const signatureLine = roles.length === 2 && !role && /^\s*\[Adı Soyadı\](?:\s*\[Adı Soyadı\])?\s*$/i.test(line);
            let start = 0;
            const result = [];
            for (const match of line.matchAll(marker)) {
                const raw = match[1].trim();
                if (/^(?:imza|seçenek\s+[ab]\b)/i.test(raw)) continue;
                result.push(line.slice(start, match.index));
                const label = /^x{11}$/i.test(raw) ? 'T.C. kimlik numarası' : raw;
                const qualifier = role || (signatureLine ? roles[signature++ % 2] : '');
                const key = roles.length > 1 && qualifier && generic.test(raw)
                    ? `${qualifier.toLocaleLowerCase('tr-TR').replace(/^./, l => l.toLocaleUpperCase('tr-TR'))} · ${label}`
                    : label;
                result.push({ key, example: match[0] });
                start = match.index + match[0].length;
            }
            result.push(line.slice(start));
            return result;
        });
    }

    function showPetition(source) {
        const dialog = document.createElement('dialog');
        dialog.className = 'petition-dialog';
        dialog.setAttribute('aria-labelledby', 'petition-title');
        dialog.innerHTML = `
            <div class="petition-dialog__head">
                <h2 id="petition-title"></h2>
                <button type="button" class="petition-dialog__close">Kapat</button>
            </div>
            <p class="petition-dialog__help">Yazdığınız bilgiler tarayıcınızda kalır. Boş bıraktığınız yerleri editörde tamamlayabilirsiniz.</p>
            <form><div class="petition-dialog__fields"></div>
                <div class="petition-dialog__actions">
                    <button type="submit" class="tool-btn tool-btn-primary">Dilekçeyi oluştur</button>
                    <button type="button" class="tool-btn petition-dialog__skip">Boş şablonu aç</button>
                </div>
            </form>`;
        dialog.querySelector('h2').textContent = source.baslik;
        const form = dialog.querySelector('form');
        const lines = parts(source.metin);
        const controls = new Map();
        for (const part of lines.flat()) {
            if (typeof part === 'string' || controls.has(part.key)) continue;
            const label = document.createElement('label');
            const caption = document.createElement('span');
            const input = document.createElement(part.key.length > 60 || /adres|açıklama|gerekçe|neden/i.test(part.key) ? 'textarea' : 'input');
            caption.textContent = part.key;
            const field = part.key.toLocaleLowerCase('tr-TR');
            if (input instanceof HTMLInputElement && /^(?:doğum |vefat |evlenme |duruşma |tebliğ |başvuru )?tarih(?:i)?$/.test(field)) input.type = 'date';
            if (input instanceof HTMLInputElement && /kimlik (?:no|numarası)/.test(field)) input.inputMode = 'numeric';
            input.autocomplete = 'off';
            input.maxLength = 1500;
            if (controls.size === 0) input.autofocus = true;
            label.append(caption, input);
            form.querySelector('.petition-dialog__fields').append(label);
            controls.set(part.key, input);
        }

        function apply(fill) {
            const doc = document.createElement('div');
            const fieldValue = part => {
                if (!fill) return part.example;
                const control = controls.get(part.key);
                const value = control.value.trim();
                return (control.type === 'date' ? value.split('-').reverse().join('.') : value) || part.example;
            };
            for (const [lineNumber, line] of lines.entries()) {
                const p = document.createElement('p');
                const value = line.map(part => typeof part === 'string' ? part : fieldValue(part)).join('');
                const first = lineNumber === 0;
                const heading = /^[A-ZÇĞİÖŞÜ\s/]{4,65}:?$/.test(value.trim());
                const body = first || heading ? document.createElement('strong') : p;
                if (first) p.style.textAlign = 'center';
                value.split('\n').forEach((run, index) => {
                    if (index) body.append(document.createElement('br'));
                    body.append(run);
                });
                if (body !== p) p.append(body);
                if (!value) p.append(document.createElement('br'));
                doc.append(p);
            }
            window.UkiApp.replaceDocument(doc.innerHTML, source.baslik, { source: 'dilekce', track: false });
            dialog.close();
        }

        dialog.querySelector('.petition-dialog__close').addEventListener('click', () => dialog.close());
        dialog.querySelector('.petition-dialog__skip').addEventListener('click', () => apply(false));
        form.addEventListener('submit', event => { event.preventDefault(); apply(true); });
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        document.body.append(dialog);
        dialog.showModal();
    }

    window.UkiPetitions = {
        async openFromLocation(documentUrl) {
            let id = new URLSearchParams(location.search).get('dilekce');
            if (!id && documentUrl?.startsWith(catalog) && documentUrl.endsWith('.udf')) {
                id = documentUrl.slice(catalog.length, -4);
            }
            if (!id || id.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return false;
            try {
                const response = await fetch(catalog + id + '.json', { credentials: 'omit', signal: AbortSignal.timeout(7500) });
                if (!response.ok) return false;
                const source = await response.json();
                if (typeof source.baslik !== 'string' || typeof source.metin !== 'string' || source.metin.length > 60_000) return false;
                showPetition(source);
                return true;
            } catch {
                return false;
            }
        },
    };
})();
