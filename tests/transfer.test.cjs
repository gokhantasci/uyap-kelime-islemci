const test = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('../transfer/server.cjs');

test('UDF aktarımı: erişim, CORS, boyut, kota, süre ve sunucu kapanışı', async t => {
    let clock = Date.now();
    const server = createServer({ now: () => clock, capacity: 80 });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const origin = 'https://udf.657.com.tr';
    const request = (path, body, from = origin) => fetch(base + path, {
        method: 'POST', headers: {origin: from, 'content-type': 'application/octet-stream'}, body
    });
    const sample = Buffer.alloc(64, 12);
    assert.equal((await request('/put', sample, 'https://example.org')).status, 403);
    assert.equal((await request('/put', 'abc')).status, 413);
    assert.equal((await request('/get', 'x'.repeat(32))).status, 404);
    assert.equal((await request('/list', '')).status, 404);
    const res = await request('/put', sample);
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('access-control-allow-origin'), origin);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    const {id,expiresAt} = await res.json();
    assert.match(id, /^[\w-]{32}$/);
    assert.equal(expiresAt - clock, 1800000);
    assert.equal((await request('/put', sample)).status, 503);
    clock += 1799999;
    assert.deepEqual(Buffer.from(await (await request('/get', id)).arrayBuffer()), sample);
    clock++;
    assert.equal((await request('/get', id)).status, 404);
    assert.equal((await request('/put', sample)).status, 201);
    for (let i=0; i<9; i++) await request('/put', sample);
    assert.equal((await request('/put', sample)).status, 429);
});
