import { DataSource, Trader, TradeAreaSlot, slugify } from "./types.js";

/**
 * SAMPLE DATA ONLY, for local development and tests.
 * Names and statuses below are made up and do not reflect the live site.
 */
const TRADES = ["electrician", "plumber", "gas-and-boiler", "drainage", "painter-decorator", "handyman"];
const AREAS = ["enfield", "wallington", "redbridge", "merton"];

const TAKEN: Array<[string, string]> = [
  ["electrician", "enfield"],
  ["drainage", "wallington"],
];

const TRADERS: Trader[] = [
  {
    name: "Example Electrical Ltd (sample)",
    trade: "electrician",
    area: "enfield",
    profileUrl: "https://trusted-services.co.uk/example-electrical",
  },
  {
    name: "Example Drains (sample)",
    trade: "drainage",
    area: "wallington",
    profileUrl: "https://trusted-services.co.uk/example-drains",
  },
];

export class FixtureDataSource implements DataSource {
  async listTrades() {
    return TRADES;
  }

  async listAreas() {
    return AREAS;
  }

  async getSlot(trade: string, area: string): Promise<TradeAreaSlot> {
    const t = slugify(trade);
    const a = slugify(area);
    if (!TRADES.includes(t) || !AREAS.includes(a)) {
      return { trade: t, area: a, status: "unknown" };
    }
    const taken = TAKEN.some(([tt, aa]) => tt === t && aa === a);
    return { trade: t, area: a, status: taken ? "taken" : "open" };
  }

  async findTraders(trade: string, area: string, limit: number) {
    const t = slugify(trade);
    const a = slugify(area);
    return TRADERS.filter((tr) => tr.trade === t && tr.area === a).slice(0, limit);
  }
}
