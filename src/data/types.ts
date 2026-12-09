/**
 * Read-only view of trusted-services.co.uk data.
 *
 * WordPress is the source of truth. Implementations of this interface may only
 * READ data. There are deliberately no methods to create, update, approve,
 * reject, or charge anything.
 */

export type SlotStatus = "open" | "taken" | "unknown";

export interface TradeAreaSlot {
  trade: string; // slug, e.g. "electrician"
  area: string; // slug, e.g. "enfield"
  status: SlotStatus;
}

export interface Trader {
  name: string;
  trade: string;
  area: string;
  profileUrl: string;
}

export interface DataSource {
  listTrades(): Promise<string[]>;
  listAreas(): Promise<string[]>;
  getSlot(trade: string, area: string): Promise<TradeAreaSlot>;
  /** Only traders already approved and published on the website. */
  findTraders(trade: string, area: string, limit: number): Promise<Trader[]>;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
