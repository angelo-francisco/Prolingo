import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import {
  compressionMiddleware,
  mountProductionStatic,
  NO_HMR_VITE_CLIENT_JS,
  shouldRunProductionMode,
} from './httpMiddleware';

function startTestServer(staticDir: string): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(compressionMiddleware);

  app.use('/assets', express.static(staticDir, { maxAge: '1y', immutable: true, etag: true }));

  app.get('/json', (_req, res) => {
    res.json({
      ok: true,
      message: 'Prolingo Prolog test payload '.repeat(60),
    });
  });

  app.get('/writehead-html', (_req, res) => {
    const body = `<!doctype html><html><body>${'Prolingo '.repeat(200)}</body></html>`;
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
  });

  app.get('/not-modified', (_req, res) => {
    res.writeHead(304);
    res.end();
  });

  app.get('/binary', (_req, res) => {
    res.setHeader('Content-Type', 'image/png');
    res.send(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  });

  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Unexpected server address');
      }
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((resClose, rejClose) =>
            server.close((err) => (err ? rejClose(err) : resClose()))
          ),
      });
    });
  });
}

function rawGet(
  url: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
  });
}

test('NO_HMR_VITE_CLIENT_JS exports expected Vite CSS/HMR symbols without opening any WebSocket', () => {
  assert.equal(NO_HMR_VITE_CLIENT_JS.includes('WebSocket'), false);
  assert.match(NO_HMR_VITE_CLIENT_JS, /export function updateStyle/);
  assert.match(NO_HMR_VITE_CLIENT_JS, /export function removeStyle/);
  assert.match(NO_HMR_VITE_CLIENT_JS, /export function createHotContext/);
  assert.match(NO_HMR_VITE_CLIENT_JS, /export function injectQuery/);
  assert.match(NO_HMR_VITE_CLIENT_JS, /export class ErrorOverlay/);
});

test('compressionMiddleware streams large static JS files (>500KB) completely without truncation or hang', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prolingo-static-'));
  const bigJsPath = path.join(tmpDir, 'vendor-react-test.js');
  const payload = `/* start */const x=${JSON.stringify('prolog_'.repeat(80000))};/* end */\n`;
  fs.writeFileSync(bigJsPath, payload, 'utf8');

  const { baseUrl, close } = await startTestServer(tmpDir);
  try {
    const res = await rawGet(`${baseUrl}/assets/vendor-react-test.js`, {
      'Accept-Encoding': 'gzip',
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-encoding'], 'gzip');
    const decoded = zlib.gunzipSync(res.body).toString('utf8');
    assert.equal(decoded.length, payload.length);
    assert.equal(decoded, payload);
  } finally {
    await close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('compressionMiddleware compresses JSON and writeHead HTML responses cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prolingo-static-'));
  const { baseUrl, close } = await startTestServer(tmpDir);
  try {
    const jsonRes = await rawGet(`${baseUrl}/json`, { 'Accept-Encoding': 'gzip' });
    assert.equal(jsonRes.status, 200);
    assert.equal(jsonRes.headers['content-encoding'], 'gzip');
    const jsonParsed = JSON.parse(zlib.gunzipSync(jsonRes.body).toString('utf8'));
    assert.equal(jsonParsed.ok, true);

    const htmlRes = await rawGet(`${baseUrl}/writehead-html`, { 'Accept-Encoding': 'gzip' });
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers['content-encoding'], 'gzip');
    assert.equal(htmlRes.headers['content-length'], undefined);
    const htmlDecoded = zlib.gunzipSync(htmlRes.body).toString('utf8');
    assert.match(htmlDecoded, /Prolingo/);
  } finally {
    await close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('compressionMiddleware leaves 304 and binary responses uncompressed', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prolingo-static-'));
  const { baseUrl, close } = await startTestServer(tmpDir);
  try {
    const res304 = await rawGet(`${baseUrl}/not-modified`, { 'Accept-Encoding': 'gzip' });
    assert.equal(res304.status, 304);
    assert.equal(res304.headers['content-encoding'], undefined);
    assert.equal(res304.body.length, 0);

    const resPng = await rawGet(`${baseUrl}/binary`, { 'Accept-Encoding': 'gzip' });
    assert.equal(resPng.status, 200);
    assert.equal(resPng.headers['content-encoding'], undefined);
    assert.deepEqual(resPng.body, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  } finally {
    await close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mountProductionStatic serves fresh index.html with no-store and returns 404 (never text/html) for missing assets', async () => {
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'prolingo-dist-'));
  const assetsDir = path.join(tmpDist, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(path.join(tmpDist, 'index.html'), '<!doctype html><html><body>SPA</body></html>');
  fs.writeFileSync(path.join(assetsDir, 'app-abc123.js'), 'console.log("ok");');
  fs.writeFileSync(path.join(assetsDir, 'style-abc123.css'), 'body{color:#000;}');

  const app = express();
  mountProductionStatic(app, tmpDist);

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Unexpected address');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const rootRes = await rawGet(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    assert.match(String(rootRes.headers['content-type']), /text\/html/);
    assert.match(String(rootRes.headers['cache-control']), /no-store/);

    const spaRouteRes = await rawGet(`${baseUrl}/mapa`);
    assert.equal(spaRouteRes.status, 200);
    assert.match(String(spaRouteRes.headers['content-type']), /text\/html/);
    assert.match(String(spaRouteRes.headers['cache-control']), /no-store/);

    const jsRes = await rawGet(`${baseUrl}/assets/app-abc123.js`);
    assert.equal(jsRes.status, 200);
    assert.match(String(jsRes.headers['content-type']), /javascript/);
    assert.match(String(jsRes.headers['cache-control']), /immutable/);

    const cssRes = await rawGet(`${baseUrl}/assets/style-abc123.css`);
    assert.equal(cssRes.status, 200);
    assert.match(String(cssRes.headers['content-type']), /text\/css/);

    const missingAssetJs = await rawGet(`${baseUrl}/assets/vendor-query-OLDHASH.js`);
    assert.equal(missingAssetJs.status, 404);
    assert.doesNotMatch(String(missingAssetJs.headers['content-type']), /text\/html/);

    const missingAssetCss = await rawGet(`${baseUrl}/assets/index-OLDHASH.css`);
    assert.equal(missingAssetCss.status, 404);
    assert.doesNotMatch(String(missingAssetCss.headers['content-type']), /text\/html/);

    const missingFileExt = await rawGet(`${baseUrl}/missing-bundle.js`);
    assert.equal(missingFileExt.status, 404);

    assert.equal(shouldRunProductionMode('production', tmpDist), true);
    assert.equal(shouldRunProductionMode('development', tmpDist), false);
    assert.equal(shouldRunProductionMode(undefined, tmpDist), true);
  } finally {
    await new Promise<void>((resClose, rejClose) =>
      server.close((err) => (err ? rejClose(err) : resClose()))
    );
    fs.rmSync(tmpDist, { recursive: true, force: true });
  }
});
