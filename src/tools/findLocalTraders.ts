import { URLS } from "../data/catalog.js";
import { DistrictResolver } from "../data/districts.js";
import { DataSource, isListable, Listing } from "../data/types.js";
import { resolveTrade, suggestTrades } from "./resolveTrade.js";

/** The only trader fields ever returned. Contact details stay on the trader's page. */
export interface PublicTrader {
  businessName: string;
  trade: string;
  area: string;
  profileUrl: string;
}

export interface FindTradersResult {
  status: "found" | "none_found" | "unknown_trade" | "unknown_area" | "lookup_failed";
  trade?: string;
  area?: { input: string; district?: string };
  traders: PublicTrader[];
  /** Where a homeowner can ask Trusted Services to find them a pro. */
  requestUrl: string;
  /** The trade's page on the site, when there is one. */
  tradePageUrl?: string;
  message: string;
  suggestions?: string[];
}

export const MAX_RESULTS = 20;

/**
 * For homeowners: approved local traders for a job. Returns only listings that
 * are both active and approved, and only their public fields.
 */
export async function findLocalTraders(
  deps: { dataSource: DataSource; districts: DistrictResolver },
  tradeInput: string,
  areaInput: string,
  limit = 5,
): Promise<FindTradersResult> {
  const requestUrl = URLS.findALocalPro;
  const trades = await deps.dataSource.listTrades();
  const trade = resolveTrade(trades, tradeInput);
  if (!trade) {
    return {
      status: "unknown_trade",
      traders: [],
      requestUrl,
      message: `"${tradeInput}" isn't a trade we list. Pick one of the suggestions, or send a request and we'll find someone.`,
      suggestions: suggestTrades(trades, tradeInput),
    };
  }
  const tradePageUrl = trade.hubPath ? new URL(trade.hubPath, URLS.site).toString() : undefined;
  const base = { trade: trade.label, requestUrl, ...(tradePageUrl ? { tradePageUrl } : {}) };

  const area = await deps.districts.resolve(areaInput);
  if (area.status !== "ok") {
    return {
      ...base,
      status: area.status === "error" ? "lookup_failed" : "unknown_area",
      area: { input: areaInput },
      traders: [],
      message:
        area.status === "error"
          ? `We couldn't look up "${areaInput}" just now. Try a postcode, or send a request on the website.`
          : `We couldn't find a UK place called "${areaInput}". Try a town, London borough or postcode.`,
    };
  }

  const cap = Math.max(1, Math.min(Math.floor(limit) || 5, MAX_RESULTS));
  const district = area.district.toLowerCase();
  let listings: Listing[];
  try {
    listings = await deps.dataSource.listListings();
  } catch {
    return {
      ...base,
      status: "lookup_failed",
      area: { input: areaInput, district: area.district },
      traders: [],
      message: "We couldn't look up traders just now. Send a request on the website and Trusted Services will try to help.",
    };
  }
  const traders = listings
    .filter(isListable)
    .filter((l) => l.trade === trade.slug && l.district.toLowerCase() === district)
    .sort((a, b) => a.businessName.localeCompare(b.businessName))
    .slice(0, cap)
    .map<PublicTrader>((l) => ({
      businessName: l.businessName,
      trade: trade.label,
      area: l.areaName ?? l.district,
      profileUrl: l.pageUrl,
    }));

  const where = area.district.toLowerCase() === areaInput.trim().toLowerCase() ? area.district : `${areaInput.trim()} (${area.district})`;
  if (!traders.length) {
    return {
      ...base,
      status: "none_found",
      area: { input: areaInput, district: area.district },
      traders,
      message: `There's no approved ${trade.label.toLowerCase()} listed for ${where} yet. Send a request on the website and Trusted Services will try to help.`,
    };
  }
  return {
    ...base,
    status: "found",
    area: { input: areaInput, district: area.district },
    traders,
    message: `Approved ${trade.label.toLowerCase()} for ${where}: ${traders.map((t) => t.businessName).join(", ")}. Contact details are on their Trusted Services page.`,
  };
}
