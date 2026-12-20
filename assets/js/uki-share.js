// Local UDF links by default, optional encrypted relay only after a separate click. The entire fragment is a bearer link, not a revocable grant.
(function (window) {
    'use strict';
    const TTL = 30 * 60 * 1000;
    const MAX_LINK = 65536;
    const $ = id => document.getElementById(id);
    const invalid = 'Bağlantı eksik veya geçersiz. Tam bağlantıyı kopyalayın ya da UDF dosyasını isteyin.';
    const expired = 'Bağlantının 30 dakikalık süresi dolmuştur. Yeni bir bağlantı isteyin.';
    let local, selected, timer, bannerTimer;
    const incoming = () => /^#(?:udfpaylas|paylas)=/.test(location.hash);
    function takeHash() {
        if (!incoming()) return '';
        const hash = location.hash;
        history.replaceState(history.state, '', location.pathname + location.search);
        return hash;
    }
    let initial = takeHash();

    function encode(bytes) {
        let out = '';
        for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(out).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    }
    function decode(s) {
        return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    }
    function safeName(name) {
        return (name.replace(/\.udf$/i, '').replace(/[^\p{L}\p{N} ._()-]/gu, '').trim().slice(0, 120) || 'belge') + '.udf';
    }
    async function validateUdf(data, name = '') {
        if (!/\.udf$/i.test(data.name || name)) throw new Error('Yalnızca UYAP Doküman Formatı (.udf) dosyaları kabul edilmektedir.');
        const buffer = data.arrayBuffer ? await data.arrayBuffer() : data;
        try {
            const zip = await window.JSZip.loadAsync(new Uint8Array(buffer));
            if (!zip.file('content.xml')) throw new Error();
        } catch {
            throw new Error('Geçerli bir UDF paketi seçin. Dosyada content.xml bulunamadı veya paket bozuk.');
        }
        return buffer;
    }
    function checkExpiry(exp) {
        if (!Number.isSafeInteger(exp) || exp > Date.now() + TTL + 60000) throw new Error(invalid);
        if (exp <= Date.now()) throw new Error(expired);
    }

    async function transfer(action, body) {
        const base = 'https://657.com.tr/_657-servis/udf-transfer/';
        let res;
        try {
            res = await fetch(base + action, {
                method: 'POST', body, credentials: 'omit', referrerPolicy: 'no-referrer',
                cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45000),
                headers: { 'Content-Type': 'application/octet-stream' }
            });
        } catch { throw new Error('Aktarım servisine ulaşılamadı. İnternet bağlantınızı kontrol edin.'); }
        if (res.status === 404 && action === 'get') throw new Error('Paylaşım bulunamadı veya süresi doldu. Yeni bir bağlantı isteyin.');
        if (res.status === 429 || res.status === 503) throw new Error('Aktarım servisi yoğun. Biraz sonra tekrar deneyin.');
        if (!res.ok) throw new Error('Aktarım tamamlanamadı. UDF dosyasını doğrudan gönderebilirsiniz.');
        return res;
    }
    async function createShare(data, name = 'belge.udf', relay = false) {
        const buffer = await validateUdf(data, name);
        const expiresAt = Date.now() + TTL;
        if (relay && buffer.byteLength > 8 * 1024 * 1024) throw new Error('Kısa bağlantı için dosya en fazla 8 MB olabilir.');
        if (!relay && buffer.byteLength > MAX_LINK * 0.75) return null;
        if (!window.crypto?.subtle) throw new Error('Paylaşmak için siteyi HTTPS üzerinden açın.');
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const raw = crypto.getRandomValues(new Uint8Array(32));
        const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
        const meta = new TextEncoder().encode(JSON.stringify([expiresAt, safeName(data.name || name)]) + '\n');
        const payload = new Uint8Array(meta.length + buffer.byteLength);
        payload.set(meta);
        payload.set(new Uint8Array(buffer), meta.length);
        const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload);
        let part;
        if (relay) {
            const response = await transfer('put', encrypted);
            const { id } = await response.json();
            if (!/^[\w-]{32}$/.test(id)) throw new Error(invalid);
            part = 'r2.' + encode(raw) + '.' + encode(iv) + '.' + id;
        } else {
            part = 'v2.' + [raw, iv, new Uint8Array(encrypted)].map(encode).join('.');
        }
        const link = location.origin + location.pathname + '#udfpaylas=' + part;
        if (link.length > MAX_LINK) return null;
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
        local = { code, link, minutes: 30, expiresAt };
        return local;
    }
    async function resolveShare(input) {
        let value = input.trim();
        if (/^\d{3}\s?\d{3}$/.test(value)) {
            if (value.replace(/\s/, '') !== local?.code) {
                throw new Error('Kod yalnızca paylaşımı oluşturan sekmede geçerli. Başka cihazda tam bağlantıyı yapıştırın.');
            }
            value = local.link;
        }
        if (!value || value.length > MAX_LINK) throw new Error(invalid);
        let fileName, expiresAt, buffer;
        let target;
        try { target = new URL(value, location.origin); } catch { throw new Error(invalid); }
        const short = /^#udfpaylas=r2\.([\w-]{43})\.([\w-]{16})\.([\w-]{32})$/.exec(target.hash);
        if (target.origin !== location.origin || target.pathname !== location.pathname) throw new Error(invalid);
        const packet = short && await (await transfer('get', new TextEncoder().encode(short[3]))).arrayBuffer();
        try {
            const match = short || /^#udfpaylas=v2\.([\w-]{43})\.([\w-]{16})\.([\w-]+)$/.exec(target.hash);
            if (!match) throw new Error();
            const key = await crypto.subtle.importKey('raw', decode(match[1]), 'AES-GCM', false, ['decrypt']);
            const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(match[2]) }, key, packet || decode(match[3]));
            const sep = new Uint8Array(raw).indexOf(10);
            if (sep < 1 || sep > 700) throw new Error();
            [expiresAt, fileName] = JSON.parse(new TextDecoder().decode(raw.slice(0, sep)));
            if (typeof fileName !== 'string') throw new Error();
            buffer = raw.slice(sep + 1);
        } catch { throw new Error(invalid); }
        checkExpiry(expiresAt);
        await validateUdf(buffer, fileName);
        return { buffer, fileName: safeName(fileName), expiresAt };
    }
    function message(id, text) {
        $(id).textContent = text;
        $(id).style.display = text ? 'block' : 'none';
    }
    function countdown(id, exp, end) {
        const tick = () => {
            const seconds = Math.max(0, Math.ceil((exp - Date.now()) / 1000));
            $(id).textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
            if (!seconds) { clearInterval(handle); end(); }
        };
        const handle = setInterval(tick, 1000);
        tick();
        return handle;
    }
    function resetResult() {
        clearInterval(timer);
        local = selected = null;
        $('ude-share-result').style.display = 'none';
        $('ude-share-link-input').value = '';
        $('ude-share-code-display').textContent = '';
        $('ude-share-qr-container').replaceChildren();
        $('ude-share-dropzone').style.display = 'block';
        $('ude-btn-share-current').parentElement.style.display = 'block';
        $('ude-share-files').hidden = true;
        message('ude-share-error', '');
    }
    function showQr(link) {
        const container = $('ude-share-qr-container');
        if (link.length <= 2953 && typeof window.qrcode === 'function') {
            try {
                const qr = window.qrcode(0, 'L');
                qr.addData(link);
                qr.make();
                const cell = link.length < 200 ? 5 : 2;
                container.innerHTML = qr.createSvgTag(cell, cell * 4);
                return;
            } catch { /* Fallback for older QR encoders. */ }
        }
        container.textContent = 'Bu belge karekoda sığmıyor. Tam bağlantıyı kopyalayın veya dosyayı gönderin.';
    }
    async function prepare(getFile, relay = false) {
        const btn = $('ude-btn-share-current');
        if (btn.disabled) return;
        const prior = selected;
        if (relay && !prior) return;
        resetResult();
        btn.disabled = true;
        try {
            const file = relay ? prior : await getFile();
            const share = await createShare(file, file.name, relay);
            selected = file;
            $('ude-selected-file').textContent = file.name + ' · ' + Math.ceil(file.size / 1024) + ' KB';
            $('ude-share-files').hidden = false;
            $('ude-relay-choice').hidden = relay || file.size > 8388608;
            $('ude-share-label').textContent = relay ? 'Kısa bağlantı hazır' : 'Tam bağlantı hazır (yerel)';
            $('ude-btn-send-file').hidden = !navigator.canShare?.({ files: [file] });
            if (!share) {
                message('ude-share-error', 'Dosya yerel bağlantıya sığmıyor. Kısa bağlantı için sınır 8 MB. Dosyayı doğrudan da gönderebilirsiniz.');
                return;
            }
            $('ude-share-link-input').value = share.link;
            $('ude-share-code-display').textContent = share.code.slice(0, 3) + ' ' + share.code.slice(3);
            $('ude-share-dropzone').style.display = 'none';
            btn.parentElement.style.display = 'none';
            $('ude-share-result').style.display = 'block';
            showQr(share.link);
            timer = countdown('ude-share-countdown-text', share.expiresAt, () => {
                resetResult();
                message('ude-share-error', expired);
            });
        } catch (err) {
            if (relay) {
                selected = prior;
                $('ude-share-files').hidden = false;
                $('ude-relay-choice').hidden = false;
            }
            message('ude-share-error', err.message);
        }
        finally { btn.disabled = false; }
    }
    function openShareModal() {
        resetResult();
        $('modal-udf-share').style.display = 'flex';
        $('ude-btn-share-current').focus();
    }
    function openAccessCodeModal() {
        message('ude-access-error', '');
        $('modal-udf-access-code').style.display = 'flex';
        $('ude-input-access-code').value = '';
        $('ude-input-access-code').focus();
    }
    function hideBanner() {
        clearInterval(bannerTimer);
        $('ude-share-countdown-banner').style.display = 'none';
    }
    async function openInput(value) {
        const btn = $('ude-btn-submit-code');
        if (btn.disabled) return;
        btn.disabled = true;
        try {
            const { buffer, fileName, expiresAt } = await resolveShare(value);
            checkExpiry(expiresAt);
            if (!await window.UkiApp.openSharedUdf(new File([buffer], fileName))) return;
            $('ude-input-access-code').value = '';
            $('modal-udf-access-code').style.display = 'none';
            hideBanner();
            $('ude-share-countdown-banner').style.display = 'flex';
            bannerTimer = countdown('ude-active-share-timer', expiresAt, hideBanner);
        } catch (err) {
            openAccessCodeModal();
            message('ude-access-error', err.message);
        } finally { btn.disabled = false; }
    }
    async function checkIncomingHash() {
        const hash = initial || takeHash();
        initial = '';
        if (!hash) return false;
        await openInput(location.origin + location.pathname + hash);
        return true;
    }
    function init() {
        const zone = $('ude-share-dropzone'), picker = $('ude-share-file-input');
        if (!zone || !picker) return;
        zone.onclick = e => { if (e.target !== picker) picker.click(); };
        zone.onkeydown = e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picker.click(); }
        };
        zone.ondragover = e => { e.preventDefault(); zone.classList.add('dragover'); };
        zone.ondragleave = () => zone.classList.remove('dragover');
        zone.ondrop = e => {
            e.preventDefault();
            e.stopPropagation();
            zone.classList.remove('dragover');
            const file = e.dataTransfer.files[0];
            if (file) prepare(() => file);
        };
        picker.onchange = () => {
            const file = picker.files[0];
            picker.value = '';
            if (file) prepare(() => file);
        };
        $('ude-btn-share-current').onclick = () => prepare(async () => {
            if (window.UkiApp.isSigned()) throw new Error('İmzayı korumak için yukarıdan imzalı UDF dosyasının aslını seçin.');
            const blob = await window.__ukiBuildUdfBlob();
            return new File([blob], safeName(window.__ukiDocTitle()));
        });
        $('ude-btn-relay').onclick = () => prepare(null, true);
        $('ude-btn-copy-link').onclick = async () => {
            const field = $('ude-share-link-input');
            try {
                checkExpiry(local?.expiresAt);
                await navigator.clipboard.writeText(field.value);
                window.showToast('Bağlantı kopyalandı.', 'success');
            } catch {
                field.focus();
                field.select();
                message('ude-share-error', 'Otomatik kopyalama yapılamadı. Seçili bağlantıyı kopyalayın.');
            }
        };
        $('ude-btn-save-file').onclick = () => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(selected);
            a.download = selected.name;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        };
        $('ude-btn-send-file').onclick = async () => {
            try { await navigator.share({ files: [selected] }); }
            catch (e) { if (e.name !== 'AbortError') message('ude-share-error', 'Dosyayı indirip ek olarak gönderebilirsiniz.'); }
        };
        const input = $('ude-input-access-code');
        $('ude-btn-submit-code').onclick = () => openInput(input.value);
        input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); openInput(input.value); } };
        $('ude-btn-close-shared-doc').onclick = hideBanner;
        window.addEventListener('hashchange', checkIncomingHash);
    }
    window.UkiShare = { validateUdf, createShare, resolveShare, openShareModal, openAccessCodeModal, checkIncomingHash };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})(window);
