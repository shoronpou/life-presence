// Serves the pre-rendered images, and nothing else. Meant to listen on 127.0.0.1 only.
// Allowed: GET/HEAD /v<version>/<HHMM>.gif and /v<version>/small.png. Everything else is 404, with no directory listing.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROUTE = /^\/v(\d{1,4})\/((?:[01]\d|2[0-3])[0-5]\d\.gif|small\.png)$/;

export function createImageServer({ renderRoot }) {
  return http.createServer((req, res) => {
    const m = ROUTE.exec((req.url ?? '').split('?')[0]);
    const file = m && path.join(renderRoot, `v${m[1]}`, m[2]);
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !file || !fs.existsSync(file)) {
      res.writeHead(404, { 'Content-Length': 0 }).end();
      return;
    }
    const body = fs.readFileSync(file);
    res.writeHead(200, {
      'Content-Type': m[2].endsWith('.gif') ? 'image/gif' : 'image/png',
      'Content-Length': body.length,
      'Cache-Control': 'public, max-age=31536000, immutable', // a version never changes once rendered
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}
