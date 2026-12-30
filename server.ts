import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import express, { type NextFunction, type Request, type Response } from 'express';
import { apiRouter } from './server/routes.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const COMPRESSIBLE_CONTENT_TYPE =
  /^(text\/|application\/(json|javascript|xml|x-javascript)|image\/svg\+xml)/i;

function compressionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
  if (!/\bgzip\b/i.test(acceptEncoding) || req.method === 'HEAD') {
    next();
    return;
  }

  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);
  let gzipStream: zlib.Gzip | null = null;
  let bypass = false;

  const ensureStream = (): zlib.Gzip | null => {
    if (bypass) return null;
    if (gzipStream) return gzipStream;
    const contentType = String(res.getHeader('content-type') ?? '');
    const alreadyEncoded = Boolean(res.getHeader('content-encoding'));
    if (alreadyEncoded || !COMPRESSIBLE_CONTENT_TYPE.test(contentType)) {
      bypass = true;
      return null;
    }
    res.removeHeader('content-length');
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    gzipStream = zlib.createGzip({ level: zlib.constants.Z_BEST_SPEED });
    gzipStream.on('data', (chunk: Buffer) => {
      originalWrite(chunk);
    });
    gzipStream.on('end', () => {
      originalEnd();
    });
    return gzipStream;
  };

  res.write = ((
    chunk: unknown,
    encodingOrCallback?: BufferEncoding | ((error?: Error | null) => void),
    callback?: (error?: Error | null) => void
  ): boolean => {
    const stream = ensureStream();
    if (!stream) {
      return originalWrite(
        chunk as Parameters<typeof originalWrite>[0],
        encodingOrCallback as BufferEncoding,
        callback
      );
    }
    if (typeof encodingOrCallback === 'function') {
      return stream.write(chunk, encodingOrCallback);
    }
    if (encodingOrCallback) {
      return stream.write(chunk as string, encodingOrCallback, callback);
    }
    return stream.write(chunk);
  }) as Response['write'];

  res.end = ((
    chunk?: unknown,
    encodingOrCallback?: BufferEncoding | (() => void),
    callback?: () => void
  ): Response => {
    const stream = ensureStream();
    if (!stream) {
      return originalEnd(
        chunk as Parameters<typeof originalEnd>[0],
        encodingOrCallback as BufferEncoding,
        callback
      );
    }
    if (typeof chunk === 'function') {
      stream.end(chunk);
    } else if (typeof encodingOrCallback === 'function') {
      stream.end(chunk, encodingOrCallback);
    } else if (chunk !== undefined) {
      stream.end(chunk as string, encodingOrCallback as BufferEncoding, callback);
    } else {
      stream.end(callback);
    }
    return res;
  }) as Response['end'];

  next();
}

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
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        '/assets',
        express.static(path.join(distDir, 'assets'), {
          maxAge: '1y',
          immutable: true,
          etag: true,
        })
      );
      app.use(
        express.static(distDir, {
          maxAge: '1h',
          etag: true,
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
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
