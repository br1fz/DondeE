import type { NextFunction, Request, Response } from "express";

interface RateEntry {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  keyGenerator?: (req: Request) => string;
}

/**
 * Limitador de tasa en memoria con cabeceras estandar X-RateLimit-*.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const store = new Map<string, RateEntry>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = options.keyGenerator
      ? options.keyGenerator(req)
      : req.ip || req.socket.remoteAddress || "anonymous";
    const now = Date.now();
    const existing = store.get(key);

    if (!existing || now >= existing.resetAt) {
      const resetAt = now + options.windowMs;
      store.set(key, { count: 1, resetAt });
      res.setHeader("X-RateLimit-Limit", String(options.max));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.max - 1)));
      res.setHeader("X-RateLimit-Reset", String(Math.ceil(resetAt / 1000)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.max - existing.count);
    res.setHeader("X-RateLimit-Limit", String(options.max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(existing.resetAt / 1000)));

    if (existing.count > options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.status(429).json({
        error: "Límite de solicitudes excedido. Intente nuevamente en unos segundos.",
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds,
      });
      return;
    }

    next();
  };
}
