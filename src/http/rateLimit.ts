import type { NextFunction, Request, RequestHandler, Response } from "express";

/**
 * Small in-memory fixed-window rate limiter. Good enough for one server instance;
 * behind several instances, put the limit in the proxy/edge instead (or as well).
 */
export class FixedWindowLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly now: () => number = Date.now,
    /** Upper bound on tracked keys, so a flood of spoofed keys cannot exhaust memory. */
    private readonly maxKeys = 50_000,
  ) {}

  /** Count one hit for key. Returns whether it is allowed, and the window state. */
  hit(key: string): { allowed: boolean; remaining: number; resetMs: number } {
    const t = this.now();
    let entry = this.hits.get(key);
    if (!entry || entry.resetAt <= t) {
      if (!entry && this.hits.size >= this.maxKeys) this.prune(t);
      entry = { count: 0, resetAt: t + this.windowMs };
      this.hits.set(key, entry);
    }
    entry.count++;
    return {
      allowed: entry.count <= this.limit,
      remaining: Math.max(0, this.limit - entry.count),
      resetMs: entry.resetAt - t,
    };
  }

  private prune(t: number): void {
    for (const [k, v] of this.hits) if (v.resetAt <= t) this.hits.delete(k);
    // Still full: drop the oldest entries (Map keeps insertion order).
    for (const k of this.hits.keys()) {
      if (this.hits.size < this.maxKeys) break;
      this.hits.delete(k);
    }
  }

  get size(): number {
    return this.hits.size;
  }
}

export interface RateLimitOptions {
  /** Requests to /mcp per client IP per minute. 0 turns it off. */
  perIpPerMinute: number;
  /** Requests to /mcp across all clients per minute, to protect the website and postcodes.io. 0 turns it off. */
  globalPerMinute: number;
  /** Confirmed submit_trader_application calls per client IP per hour. 0 turns it off. */
  applicationsPerIpPerHour: number;
  /** Where to send traders who hit the application limit. */
  applyUrl?: string;
  now?: () => number;
}

type JsonRpcMessage = { method?: unknown; params?: { name?: unknown; arguments?: { confirmed?: unknown } }; id?: unknown };

/** Whether a JSON-RPC body (single or batch) contains a confirmed (sending) trader application. */
export function isConfirmedApplication(body: unknown): boolean {
  const msgs = (Array.isArray(body) ? body : [body]) as JsonRpcMessage[];
  return msgs.some(
    (m) =>
      m &&
      typeof m === "object" &&
      m.method === "tools/call" &&
      m.params?.name === "submit_trader_application" &&
      m.params?.arguments?.confirmed === true,
  );
}

function reject(res: Response, retryAfterMs: number, message: string, body: unknown): void {
  const id = !Array.isArray(body) && body && typeof body === "object" ? ((body as JsonRpcMessage).id ?? null) : null;
  res.setHeader("Retry-After", String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
  res.status(429).json({ jsonrpc: "2.0", error: { code: -32029, message }, id });
}

/**
 * Express middleware for POST /mcp. Runs after the JSON body parser.
 * Checks, in order: per-IP limit, global limit, then the stricter per-IP limit on sending applications.
 */
export function mcpRateLimit(opts: RateLimitOptions): RequestHandler {
  const now = opts.now ?? Date.now;
  const perIp = opts.perIpPerMinute > 0 ? new FixedWindowLimiter(opts.perIpPerMinute, 60_000, now) : undefined;
  const global = opts.globalPerMinute > 0 ? new FixedWindowLimiter(opts.globalPerMinute, 60_000, now) : undefined;
  const apps =
    opts.applicationsPerIpPerHour > 0 ? new FixedWindowLimiter(opts.applicationsPerIpPerHour, 3_600_000, now) : undefined;

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";

    if (perIp) {
      const r = perIp.hit(ip);
      res.setHeader("RateLimit-Limit", String(perIp.limit));
      res.setHeader("RateLimit-Remaining", String(r.remaining));
      res.setHeader("RateLimit-Reset", String(Math.ceil(r.resetMs / 1000)));
      if (!r.allowed) return reject(res, r.resetMs, "Too many requests. Please wait a minute and try again.", req.body);
    }
    if (global) {
      const r = global.hit("*");
      if (!r.allowed) return reject(res, r.resetMs, "The service is busy. Please try again shortly.", req.body);
    }
    if (apps && isConfirmedApplication(req.body)) {
      const r = apps.hit(ip);
      if (!r.allowed) {
        return reject(
          res,
          r.resetMs,
          `Too many applications sent from this connection. Please try again later${opts.applyUrl ? ` or apply at ${opts.applyUrl}` : ""}.`,
          req.body,
        );
      }
    }
    next();
  };
}
