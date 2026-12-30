import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import express, { type Express, type Request, type Response } from 'express';

/**
 * Lightweight browser shim for `/@vite/client` when HMR is disabled (`DISABLE_HMR=true`).
 * Provides Vite's CSS runtime helpers and no-op `import.meta.hot` hooks without opening a
 * WebSocket connection that fails behind reverse proxies when HMR ports are not exposed.
 */
export const NO_HMR_VITE_CLIENT_JS = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
let lastInsertedStyle;

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]')
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}

export class ErrorOverlay extends HTMLElement {}
`.trimStart();

/**
 * Standard Express compression middleware (handles streaming backpressure/`drain`,
 * Range/304/204 responses, and chunked/static file streams reliably).
 */
export const compressionMiddleware = compression({
  threshold: 1024,
});

export function resolveDistDir(moduleDir: string = import.meta.dirname): string {
  const cwdDist = path.resolve(process.cwd(), 'dist');
  const moduleDist = path.resolve(moduleDir, '..', 'dist');
  if (fs.existsSync(path.join(cwdDist, 'index.html'))) {
    return cwdDist;
  }
  if (fs.existsSync(path.join(moduleDist, 'index.html'))) {
    return moduleDist;
  }
  return cwdDist;
}

export function shouldRunProductionMode(
  nodeEnv: string | undefined,
  distDir: string
): boolean {
  if (nodeEnv === 'production') {
    return true;
  }
  if (nodeEnv === 'development') {
    return false;
  }
  return fs.existsSync(path.join(distDir, 'index.html'));
}

function sendFreshIndexHtml(res: Response, indexHtmlPath: string): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(indexHtmlPath);
}

/**
 * Mounts production static assets and SPA fallback safely:
 * - Hashed `/assets/*` bundles get long-lived immutable caching, and missing assets return 404
 *   (never `index.html`, which would trigger strict MIME `text/html` blocking).
 * - Non-index root files (`/favicon.png`, etc.) are served without serving cached `index.html`.
 * - Any missing path containing a file extension returns 404 instead of `index.html`.
 * - SPA HTML routes always serve `index.html` with `no-store, no-cache` so deploys never pin
 *   stale hashed script URLs.
 */
export function mountProductionStatic(app: Express, distDir: string): void {
  const indexHtmlPath = path.join(distDir, 'index.html');
  const assetsDir = path.join(distDir, 'assets');

  app.use(
    '/assets',
    express.static(assetsDir, {
      maxAge: '1y',
      immutable: true,
      etag: true,
      fallthrough: true,
    })
  );

  // Never fall back to index.html for missing `/assets/*` JS/CSS/font/image files
  app.use('/assets', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).type('text/plain').send('Asset não encontrado.');
  });

  // Serve public/root static files (e.g. manifest, robots, icons) WITHOUT serving index.html at 1h max-age
  app.use(
    express.static(distDir, {
      index: false,
      maxAge: '1h',
      etag: true,
    })
  );

  // Explicitly prevent stale caching if `/index.html` is requested directly
  app.get('/index.html', (_req: Request, res: Response) => {
    sendFreshIndexHtml(res, indexHtmlPath);
  });

  app.get('*', (req: Request, res: Response) => {
    if (path.extname(req.path) !== '') {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).type('text/plain').send('Recurso não encontrado.');
      return;
    }
    sendFreshIndexHtml(res, indexHtmlPath);
  });
}
