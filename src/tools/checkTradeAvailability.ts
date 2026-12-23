import { DataSource, isListable } from "../data/types.js";
import { DistrictResolver } from "../data/districts.js";
import { resolveTrade, suggestTrades } from "./resolveTrade.js";

export type AvailabilityStatus =
  | "available" // nobody holds the spot: the trader can apply
  | "taken" // a trader holds the spot: the trader can apply to join the waiting list
  | "unknown_trade"
  | "unknown_area"
  | "lookup_failed"; // the site or the place lookup didn't answer

export interface AvailabilityResult {
  status: AvailabilityStatus;
  trade?: string;
  area?: { input: string; district?: string; otherDistricts?: string[] };
  /** Link to apply on the website. Present for available and taken (waiting list). */
  applyUrl?: string;
  waitingList?: boolean;
  message: string;
  suggestions?: string[];
}

/** Marks links handed out by MCP tools so website analytics can attribute visits and applications. */
export const MCP_UTM = { utm_source: "mcp", utm_medium: "ai-assistant", utm_campaign: "trader-apply-link" } as const;

export function withUtm(url: URL): URL {
  for (const [k, v] of Object.entries(MCP_UTM)) url.searchParams.set(k, v);
  return url;
}

export function buildApplyUrl(joinUsUrl: string, tradeSlug: string): string {
  const url = new URL(joinUsUrl);
  url.searchParams.set("trade", tradeSlug);
  withUtm(url);
  url.hash = "apply";
  return url.toString();
}

const REVIEW_NOTE =
  "Applying happens on the website, and every application is reviewed by the Trusted Services team. Nothing is reserved until then.";

/**
 * For traders: is this trade free in this area? Read-only. It never reserves a
 * spot, submits an application or approves anyone.
 */
export async function checkTradeAvailability(
  deps: { dataSource: DataSource; districts: DistrictResolver; applyUrl: string },
  tradeInput: string,
  areaInput: string,
): Promise<AvailabilityResult> {
  const trades = await deps.dataSource.listTrades();
  const trade = resolveTrade(trades, tradeInput);
  if (!trade) {
    return {
      status: "unknown_trade",
      message: `"${tradeInput}" isn't one of the trades Trusted Services covers. Pick one of the suggestions, or apply on the website under "Something else".`,
      suggestions: suggestTrades(trades, tradeInput),
      applyUrl: deps.applyUrl,
    };
  }

  const area = await deps.districts.resolve(areaInput);
  if (area.status === "error") {
    return {
      status: "lookup_failed",
      trade: trade.label,
      area: { input: areaInput },
      message: `We couldn't look up "${areaInput}" just now. Try a postcode, or check on the website.`,
      applyUrl: buildApplyUrl(deps.applyUrl, trade.slug),
    };
  }
  if (area.status === "not_found") {
    return {
      status: "unknown_area",
      trade: trade.label,
      area: { input: areaInput },
      message: `We couldn't find a UK place called "${areaInput}". Try a town, London borough or postcode.`,
    };
  }

  const areaOut = {
    input: areaInput,
    district: area.district,
    ...(area.otherDistricts?.length ? { otherDistricts: area.otherDistricts } : {}),
  };
  const where = area.district.toLowerCase() === areaInput.trim().toLowerCase() ? area.district : `${areaInput.trim()} (${area.district})`;
  const otherNote = area.otherDistricts?.length
    ? ` If you meant a different ${areaInput.trim()}, ask again with its postcode or council (${area.otherDistricts.join(", ")}).`
    : "";

  let taken: boolean;
  try {
    taken = await deps.dataSource.isSpotTaken(trade, area.district);
    // The spot endpoint only knows a trader's main trade, so a trader listed on a
    // published page for a second trade (e.g. gas and plumbing in one borough) can
    // read as free there. A published, approved listing also counts as taken.
    if (!taken) {
      const district = area.district.toLowerCase();
      taken = (await deps.dataSource.listListings()).some(
        (l) => isListable(l) && l.trade === trade.slug && l.district.toLowerCase() === district,
      );
    }
  } catch {
    return {
      status: "lookup_failed",
      trade: trade.label,
      area: areaOut,
      message: `We couldn't check ${trade.label} in ${where} just now. You can still check and apply on the website.`,
      applyUrl: buildApplyUrl(deps.applyUrl, trade.slug),
    };
  }

  const applyUrl = buildApplyUrl(deps.applyUrl, trade.slug);
  if (taken) {
    return {
      status: "taken",
      trade: trade.label,
      area: areaOut,
      applyUrl,
      waitingList: true,
      message: `${trade.label} in ${where} already has a Trusted Services pro. You can apply to join the waiting list and the team will be in touch if it frees up. ${REVIEW_NOTE}${otherNote}`,
    };
  }
  return {
    status: "available",
    trade: trade.label,
    area: areaOut,
    applyUrl,
    waitingList: false,
    message: `${trade.label} in ${where} is available: there's one spot per trade per area and nobody holds it yet. ${REVIEW_NOTE}${otherNote}`,
  };
}
