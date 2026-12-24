import type { NextFunction, Request, Response } from 'express';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
}

/**
 * Lightweight bounded in-memory sliding-window rate limiter for Express API routes.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();
  const maxEntries = 5_000;

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix ?? 'api'}:${clientIp}`;

    if (buckets.size >= maxEntries) {
      for (const [entryKey, bucket] of buckets.entries()) {
        if (bucket.resetAt <= now) {
          buckets.delete(entryKey);
        }
      }
      if (buckets.size >= maxEntries) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }
    }

    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    current.count += 1;
    if (current.count > options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: 'Demasiados pedidos em pouco tempo. Aguarda alguns segundos e tenta novamente.',
      });
      return;
    }

    next();
  };
}
