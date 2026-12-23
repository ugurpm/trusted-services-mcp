import { PAGE_DISTRICTS, TRADES } from "./catalog.js";
import { DataSource, Listing, Trade } from "./types.js";

/**
 * Read-only client for the live WordPress site.
 *
 * Rules for this file:
 *  - Only HTTP GET requests. Never POST/PUT/PATCH/DELETE.
 *  - No credentials. Everything used here is public.
 *
 * Live: spot availability, from the site's custom plugin route
 *   GET /wp-json/ts/v1/spot?trade=<join-us label>&district=<council district>
 *   -> {"taken": true|false}. It does not validate input (unknown values answer
 *   "not taken"), so the tools validate trade and district before calling it.
 *
 * Live: trader listings, from this repo's WordPress plugin
 *   GET /wp-json/ts-mcp/v1/listings -> {"listings": Listing[]}, read from the
 *   trader records on every request, so removed traders disappear at once.
 *
 * Static (src/data/catalog.ts): trades and page districts.
 */
export class WordPressDataSource implements DataSource {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** The only network primitive in this class: GET JSON. */
  protected async getJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await this.fetchFn(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`GET ${url.pathname} failed with ${res.status}`);
    return (await res.json()) as T;
  }

  async listTrades(): Promise<Trade[]> {
    return TRADES;
  }

  async listAreas(): Promise<string[]> {
    return PAGE_DISTRICTS;
  }

  async isSpotTaken(trade: Trade, district: string): Promise<boolean> {
    const body = await this.getJson<{ taken?: unknown }>("/wp-json/ts/v1/spot", {
      trade: trade.label,
      district,
    });
    if (typeof body?.taken !== "boolean") throw new Error("Unexpected response from /ts/v1/spot");
    return body.taken;
  }

  async listListings(): Promise<Listing[]> {
    const body = await this.getJson<{ listings?: unknown }>("/wp-json/ts-mcp/v1/listings");
    if (!Array.isArray(body?.listings)) throw new Error("Unexpected response from /ts-mcp/v1/listings");
    return body.listings as Listing[];
  }
}
