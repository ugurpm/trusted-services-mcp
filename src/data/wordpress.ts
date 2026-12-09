import { DataSource, Trader, TradeAreaSlot } from "./types.js";

/**
 * Read-only client for the live WordPress site.
 *
 * Rules for this file:
 *  - Only HTTP GET requests. Never POST/PUT/PATCH/DELETE.
 *  - No credentials that can write. If auth is ever needed, use a read-only
 *    application password scoped to a user with no edit capabilities.
 *
 * TODO: map these methods to the real endpoints once we know how trades,
 * areas, slot status and trader listings are stored in WordPress
 * (custom post types, taxonomies, or a plugin's REST routes).
 */
export class WordPressDataSource implements DataSource {
  constructor(private readonly baseUrl: string) {}

  /** The only network primitive in this class: GET JSON. */
  protected async getJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url, { method: "GET", headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`GET ${url.pathname} failed with ${res.status}`);
    return (await res.json()) as T;
  }

  async listTrades(): Promise<string[]> {
    throw notMapped("listTrades");
  }

  async listAreas(): Promise<string[]> {
    throw notMapped("listAreas");
  }

  async getSlot(_trade: string, _area: string): Promise<TradeAreaSlot> {
    throw notMapped("getSlot");
  }

  async findTraders(_trade: string, _area: string, _limit: number): Promise<Trader[]> {
    throw notMapped("findTraders");
  }
}

function notMapped(method: string) {
  return new Error(
    `WordPressDataSource.${method} is not mapped to a WordPress endpoint yet. Use DATA_SOURCE=fixtures for now.`,
  );
}
