import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  compressionMiddleware,
  mountProductionStatic,
  NO_HMR_VITE_CLIENT_JS,
  resolveDistDir,
  shouldRunProductionMode,
} from './server/httpMiddleware.ts';
import { apiRouter } from './server/routes.ts';

const PORT = Number(process.env.PORT) || 3000;
const distDir = resolveDistDir(import.meta.dirname);
const isProduction = shouldRunProductionMode(process.env.NODE_ENV, distDir);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (omitting X-Frame-Options because AI Studio runs in an iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.use(compressionMiddleware);
  app.use(express.json({ limit: '100kb' }));

  // Mount versioned REST API with no-store caching for authenticated responses
  app.use(
    '/api/v1',
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    },
    apiRouter
  );

  // Explicit 404 for unknown API paths (do not fall through to SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint não encontrado.' });
  });

  if (!isProduction) {
    // Ensure Vite respects HMR/watcher disablement even when DISABLE_HMR wasn't inherited
    process.env.DISABLE_HMR = 'true';

    // Serve a clean WebSocket-free /@vite/client shim so reverse-proxied dev sessions never throw
    // createWebSocketModuleRunnerTransport connection errors when HMR is disabled.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NO_HMR_VITE_CLIENT_JS);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    mountProductionStatic(app, distDir);
  }

  // Centralized error handler — never expose internal stack traces
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Erro interno no servidor.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prolingo server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
