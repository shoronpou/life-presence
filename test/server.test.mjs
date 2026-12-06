import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createImageServer } from '../src/server.mjs';

let server, base, root;
const GIF = Buffer.from('GIF89a-test-bytes');
const PNG_BYTES = Buffer.from('png-test-bytes');

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'life-presence-test-'));
  fs.mkdirSync(path.join(root, 'v123'), { recursive: true });
  fs.writeFileSync(path.join(root, 'v123', '0941.gif'), GIF);
  fs.writeFileSync(path.join(root, 'v123', 'small.png'), PNG_BYTES);
  fs.writeFileSync(path.join(root, 'v123', 'complete.json'), '{}');
  fs.writeFileSync(path.join(root, 'secret.txt'), 'must not be served');
  server = createImageServer({ renderRoot: root });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));

const get = (p, init) => fetch(base + p, init);

test('listens on the loopback interface only', () => {
  assert.equal(server.address().address, '127.0.0.1');
});

test('serves a rendered GIF with the right type and cache header', async () => {
  const r = await get('/v123/0941.gif');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/gif');
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), GIF);
});

test('serves small.png, ignoring a query string', async () => {
  const r = await get('/v123/small.png?x=1');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
});

test('HEAD returns headers and no body', async () => {
  const r = await get('/v123/0941.gif', { method: 'HEAD' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-length'), String(GIF.length));
  assert.equal((await r.arrayBuffer()).byteLength, 0);
});

test('root, directories and unknown paths are 404 with no listing', async () => {
  for (const p of ['/', '/v123', '/v123/', '/v999/0941.gif', '/v123/0942.gif', '/favicon.ico', '/renders/']) {
    const r = await get(p);
    assert.equal(r.status, 404, p);
    assert.equal((await r.text()), '', p);
  }
});

test('only whitelisted file names are served', async () => {
  for (const p of ['/v123/complete.json', '/v123/still.png', '/v123/2460.gif', '/v123/0941.gif.tmp', '/v123/rendering.lock']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('path traversal is 404', async () => {
  for (const p of ['/v123/../secret.txt', '/v123/%2e%2e/secret.txt', '/v123/..%2fsecret.txt', '/..%2fsecret.txt', '/v123/%2e%2e%2fsecret.txt']) {
    assert.equal((await get(p)).status, 404, p);
  }
  // a raw request line keeps "../" as is (fetch would normalise it)
  const raw = await new Promise((resolve) => {
    import('node:net').then(({ default: net }) => {
      const s = net.connect(server.address().port, '127.0.0.1', () => s.write('GET /v123/../secret.txt HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'));
      let out = ''; s.on('data', (d) => { out += d; }); s.on('close', () => resolve(out));
    });
  });
  assert.match(raw, /^HTTP\/1\.1 404/);
  assert.doesNotMatch(raw, /must not be served/);
});

test('other methods are 404', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    assert.equal((await get('/v123/0941.gif', { method })).status, 404, method);
  }
});
