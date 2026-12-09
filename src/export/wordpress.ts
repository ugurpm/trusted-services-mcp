import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { BUSINESS_SIZES, BUSINESS_TYPES, CF7_FORM, EMERGENCY, HEARD, INSURANCE, QUESTIONS, TRADES as FORM_TRADES, YEARS_TRADING } from "../application/form.js";
import { LISTINGS, LONDON_BOROUGHS, PAGE_DISTRICTS, PLACE_ALIASES, TRADES, URLS } from "../data/catalog.js";
import { StaticDistrictResolver } from "../data/districts.js";
import { FixtureDataSource } from "../data/fixtures.js";
import { CHECKED_ON, MEMBERSHIP, SOURCES } from "../data/membership.js";
import { createServer } from "../server.js";
import { MCP_UTM } from "../tools/checkTradeAvailability.js";
import { MAX_RESULTS } from "../tools/findLocalTraders.js";

const stable = (data: unknown) => JSON.stringify(data, null, 2) + "\n";

/** Tool definitions and server instructions, exactly as this server lists them (with application tools on). */
export async function exportTools(): Promise<{ instructions: string; tools: unknown[] }> {
  const server = createServer({
    dataSource: new FixtureDataSource(),
    districts: new StaticDistrictResolver(),
    applyUrl: URLS.joinUs,
    application: { mode: "dry-run", wpBaseUrl: URLS.site, postcodesApi: "" },
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "export", version: "0.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const { tools } = await client.listTools();
  const instructions = client.getInstructions() ?? "";
  await client.close();
  return { instructions, tools };
}

export function exportCatalog() {
  return {
    generatedFrom: "src/data/catalog.ts, src/data/membership.ts, src/application/form.ts",
    urls: URLS,
    utm: MCP_UTM,
    maxResults: MAX_RESULTS,
    trades: TRADES,
    listings: LISTINGS,
    pageDistricts: PAGE_DISTRICTS,
    londonBoroughs: LONDON_BOROUGHS,
    placeAliases: PLACE_ALIASES,
    membership: { checkedOn: CHECKED_ON, sources: SOURCES, ...MEMBERSHIP },
    application: {
      cf7: CF7_FORM,
      trades: FORM_TRADES,
      yearsTrading: YEARS_TRADING,
      businessTypes: BUSINESS_TYPES,
      businessSizes: BUSINESS_SIZES,
      insurance: INSURANCE,
      emergency: EMERGENCY,
      heard: HEARD,
      questions: QUESTIONS,
    },
  };
}

/** File name -> contents for wordpress/ts-mcp/data/. */
export async function buildWordpressExport(): Promise<Record<string, string>> {
  return { "tools.json": stable(await exportTools()), "catalog.json": stable(exportCatalog()) };
}
