'use strict';
const http = require('node:http');
const { randomBytes } = require('node:crypto');

const TTL = 1800000;
const MAX_FILE = 8 * 1024 * 1024 + 1024;
const MAX_STORE = 128 * 1024 * 1024;
function createServer({origin = 'https://udf.657.com.tr', now = Date.now, capacity = MAX_STORE} = {}) {
    const files = new Map(), limits = new Map();
    let used = 0, pending = 0;
    function remove(id) {
        const item = files.get(id);
        if (!item) return;
        files.delete(id);
        used -= item.data.length;
        clearTimeout(item.timer);
    }
    const server = http.createServer({requestTimeout: 45000, headersTimeout: 10000}, async (req, res) => {
        const end = (status, data) => { res.writeHead(status); res.end(data); };
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Type', 'application/octet-stream');
        if (req.url === '/health' && req.method === 'GET') return end(200, 'ok');
        if (!['/put', '/get'].includes(req.url)) return end(404);
        if (req.headers.origin !== origin) return end(403);
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods', 'POST');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            return end(204);
        }
        if (req.method !== 'POST') return end(405);
        if (req.headers['content-type'] !== 'application/octet-stream') return end(415);
        const put = req.url === '/put';
        const size = Number(req.headers['content-length']);
        if (!Number.isSafeInteger(size)) return end(411);
        if (put ? size < 32 || size > MAX_FILE : size !== 32) return end(413);
        // Nginx overwrites X-Real-IP. Only the loopback proxy may connect.
        const ip = req.headers['x-real-ip'] || req.socket.remoteAddress;
        const time = now();
        for (const [k, entry] of limits) if (entry.until <= time) limits.delete(k);
        if (!limits.has(ip) && limits.size >= 4096) return end(429);
        const budget = limits.get(ip) || {until: time + 60000, put: 0, get: 0};
        limits.set(ip, budget);
        if (put ? ++budget.put > 10 : ++budget.get > 60) return end(429);
        if (put && (files.size >= 1000 || used + pending + size > capacity)) return end(503);
        if (put) pending += size;
        try {
            const data = Buffer.alloc(size);
            let offset = 0;
            for await (const chunk of req) {
                if (offset + chunk.length > size) return end(400);
                offset += chunk.copy(data, offset);
            }
            if (offset !== size) return end(400);
            if (put) {
                if (files.size >= 1000) return end(503);
                const id = randomBytes(24).toString('base64url');
                const expiresAt = now() + TTL;
                const timer = setTimeout(() => remove(id), TTL).unref();
                files.set(id, { data, expiresAt, timer });
                used += size;
                res.setHeader('Content-Type', 'application/json');
                return end(201, JSON.stringify({id, expiresAt}));
            }
            const id = data.toString('utf8');
            const item = files.get(id);
            if (!item || item.expiresAt <= now()) {
                remove(id);
                return end(404);
            }
            return end(200, item.data);
        } catch { res.destroy(); }
        finally { if (put) pending -= size; }
    });
    server.on('close', () => { for (const id of files.keys()) remove(id); });
    return server;
}
module.exports = { createServer };
if (require.main === module) createServer().listen(4349, '127.0.0.1');
