/**
 * Read-only view of trusted-services.co.uk data.
 *
 * WordPress is the source of truth. Implementations of this interface may only
 * READ data. There are deliberately no methods to create, update, approve,
 * reject, reserve or charge anything.
 */

export interface Trade {
  /** Exactly as in the /join-us/ trade dropdown, e.g. "Gas engineer / Boiler". */
  label: string;
  /** slugify(label), e.g. "gas-engineer-boiler". */
  slug: string;
  /** Other words people use, e.g. "sparky", "boiler", "drains". */
  aliases: string[];
  /** Trade hub page on the site, when one is published, e.g. "/plumbing-services/". */
  hubPath?: string;
}

/** Listing state of a trader. Only "active" and approved listings are ever returned. */
export type ListingStatus = "active" | "pending" | "suspended" | "expired";

export interface Listing {
  businessName: string;
  trade: string; // Trade.slug
  /** Council district (borough) the listing covers, e.g. "Sutton". */
  district: string;
  /** Place name used on the page, e.g. "Wallington". Defaults to district. */
  areaName?: string;
  /** Published page on trusted-services.co.uk showing this trader. */
  pageUrl: string;
  status: ListingStatus;
  /** Set by a person in WordPress. This server never sets it. */
  approved: boolean;
}

export interface DataSource {
  /** Trades a trader can apply for (the /join-us/ dropdown). */
  listTrades(): Promise<Trade[]>;
  /** Council districts that have at least one published service page. */
  listAreas(): Promise<string[]>;
  /**
   * Whether the trade + council district spot already has a trader.
   * Callers must pass a validated trade and a real council district: the live
   * endpoint answers "not taken" for anything it doesn't recognise.
   */
  isSpotTaken(trade: Trade, district: string): Promise<boolean>;
  /** Trader listings, unfiltered. Callers filter with isListable(). */
  listListings(): Promise<Listing[]>;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Like slugify, but drops "and" so "Painter & decorator" and "painter-decorator" compare equal. */
export function matchKey(input: string): string {
  return slugify(input)
    .split("-")
    .filter((w) => w && w !== "and")
    .join("-");
}

/** A listing is shown to homeowners only when it is both active and approved. */
export function isListable(l: Listing): boolean {
  return l.status === "active" && l.approved === true;
}
