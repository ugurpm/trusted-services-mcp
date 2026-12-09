import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DistrictResolver } from "./data/districts.js";
import { DataSource } from "./data/types.js";
import { checkTradeAvailability } from "./tools/checkTradeAvailability.js";
import { MAX_RESULTS, findLocalTraders } from "./tools/findLocalTraders.js";
import { ApplicationToolOptions, registerApplicationTools } from "./application/tools.js";

export interface ServerOptions {
  dataSource: DataSource;
  districts: DistrictResolver;
  /** The /join-us/ page. Tools add ?trade=<slug>#apply. */
  applyUrl: string;
  /** Trader application tools. Omit to leave them off. */
  application?: Omit<ApplicationToolOptions, "dataSource" | "districts" | "applyUrl">;
}

/**
 * Every tool is read-only except submit_trader_application, the one agreed exception (see README, Guardrails).
 */
const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

function json(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data as Record<string, unknown>,
  };
}

const areaOut = z.object({
  input: z.string(),
  district: z.string().optional(),
  otherDistricts: z.array(z.string()).optional(),
});

export function createServer({ dataSource, districts, applyUrl, application }: ServerOptions): McpServer {
  const server = new McpServer(
    { name: "trusted-services", version: "0.2.0" },
    {
      instructions:
        "Read-only information about trusted-services.co.uk, a directory with one approved trader per trade per area. " +
        "Use check_trade_availability when a trader asks if their trade is free in an area: share the applyUrl so they can apply on the website. " +
        "Use find_local_traders when a homeowner needs a trader: share the trader's page link, or the request link if none is listed. " +
        "If the server offers submit_trader_application, it can also send a trader's application exactly like the /join-us/ form: " +
        "ask for missing answers one at a time, read the summary back, and only send after the trader confirms. " +
        "This server cannot reserve spots, approve traders, take payments, or change anything else on the website.",
    },
  );

  server.registerTool(
    "list_trades_and_areas",
    {
      title: "List trades and areas",
      description:
        "List the trades Trusted Services covers, and the council areas that already have service pages. " +
        "Traders can apply for any UK area, not only those listed.",
      inputSchema: {},
      outputSchema: { trades: z.array(z.string()), areasWithPages: z.array(z.string()) },
      annotations: READ_ONLY,
    },
    async () => {
      const [trades, areas] = await Promise.all([dataSource.listTrades(), dataSource.listAreas()]);
      return json({ trades: trades.map((t) => t.label), areasWithPages: areas });
    },
  );

  server.registerTool(
    "check_trade_availability",
    {
      title: "Check trade availability in an area",
      description:
        "For traders: check whether a trade is still free in an area (one trader per trade per council area). " +
        "Accepts a trade name (e.g. electrician, boiler, drains) and a town, London borough or postcode (e.g. Wallington, Merton, SM6 8AB). " +
        "Returns available or taken, plus a link to apply on the website (taken spots have a waiting list). " +
        "It only reports availability: it does not reserve the spot or approve anyone.",
      inputSchema: {
        trade: z.string().min(1).max(80).describe("Trade, e.g. electrician, plumber, drainage, gas engineer"),
        area: z.string().min(1).max(80).describe("Town, London borough or UK postcode, e.g. Enfield, Wallington, SM6 8AB"),
      },
      outputSchema: {
        status: z.enum(["available", "taken", "unknown_trade", "unknown_area", "lookup_failed"]),
        trade: z.string().optional(),
        area: areaOut.optional(),
        applyUrl: z.string().optional(),
        waitingList: z.boolean().optional(),
        message: z.string(),
        suggestions: z.array(z.string()).optional(),
      },
      annotations: READ_ONLY,
    },
    async ({ trade, area }) => json(await checkTradeAvailability({ dataSource, districts, applyUrl }, trade, area)),
  );

  server.registerTool(
    "find_local_traders",
    {
      title: "Find local traders",
      description:
        "For homeowners: find approved Trusted Services traders for a job in an area, with links to their pages. " +
        "Accepts a trade name and a town, London borough or postcode. Only active, approved traders are returned. " +
        "If none is listed, share requestUrl so the homeowner can ask Trusted Services to find someone.",
      inputSchema: {
        trade: z.string().min(1).max(80).describe("Trade needed, e.g. plumber, electrician, handyman"),
        area: z.string().min(1).max(80).describe("Town, London borough or UK postcode, e.g. Ilford, Redbridge, IG1 1AA"),
        limit: z.number().int().min(1).max(MAX_RESULTS).default(5).describe("Max traders to return"),
      },
      outputSchema: {
        status: z.enum(["found", "none_found", "unknown_trade", "unknown_area", "lookup_failed"]),
        trade: z.string().optional(),
        area: areaOut.optional(),
        traders: z.array(
          z.object({ businessName: z.string(), trade: z.string(), area: z.string(), profileUrl: z.string() }),
        ),
        requestUrl: z.string(),
        tradePageUrl: z.string().optional(),
        message: z.string(),
        suggestions: z.array(z.string()).optional(),
      },
      annotations: READ_ONLY,
    },
    async ({ trade, area, limit }) => json(await findLocalTraders({ dataSource, districts }, trade, area, limit ?? 5)),
  );

  if (application) registerApplicationTools(server, { ...application, dataSource, districts, applyUrl });

  return server;
}
