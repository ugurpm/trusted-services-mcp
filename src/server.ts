import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DataSource } from "./data/types.js";
import { ApplicationToolOptions, registerApplicationTools } from "./application/tools.js";

export interface ServerOptions {
  dataSource: DataSource;
  applyUrl: string;
  /** Trader application tools. Omit to leave them off. */
  application?: Omit<ApplicationToolOptions, "dataSource">;
}

/**
 * Every tool is read-only except submit_trader_application, the one agreed exception (see README, Guardrails).
 */
const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function json(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data as Record<string, unknown>,
  };
}

export function createServer({ dataSource, applyUrl, application }: ServerOptions): McpServer {
  const server = new McpServer(
    { name: "trusted-services", version: "0.1.0" },
    {
      instructions:
        "Read-only information about trusted-services.co.uk. Use it to tell a trader whether a trade is open in an area " +
        "(and link them to the website to apply), or to help a homeowner find approved local traders. " +
        "It can also send a trader's application to join, exactly like the form at trusted-services.co.uk/join-us/: " +
        "ask the trader for any missing answers one at a time, read the summary back, and only send after they confirm. " +
        "This server cannot approve traders, reserve areas, take payments, or change anything else on the website.",
    },
  );

  server.registerTool(
    "list_trades_and_areas",
    {
      title: "List trades and areas",
      description: "List the trades and areas that Trusted Services covers.",
      inputSchema: {},
      outputSchema: { trades: z.array(z.string()), areas: z.array(z.string()) },
      annotations: READ_ONLY,
    },
    async () => {
      const [trades, areas] = await Promise.all([dataSource.listTrades(), dataSource.listAreas()]);
      return json({ trades, areas });
    },
  );

  server.registerTool(
    "check_trade_availability",
    {
      title: "Check trade availability in an area",
      description:
        "For traders: check whether a trade is still open in an area. If it is, returns the link to apply on the website. " +
        "This only reports availability. It does not reserve the slot or approve anyone.",
      inputSchema: {
        trade: z.string().min(1).describe("Trade, e.g. electrician, plumber, drainage"),
        area: z.string().min(1).describe("Area or borough, e.g. Enfield"),
      },
      outputSchema: {
        trade: z.string(),
        area: z.string(),
        status: z.enum(["open", "taken", "unknown"]),
        applyUrl: z.string().optional(),
        message: z.string(),
      },
      annotations: READ_ONLY,
    },
    async ({ trade, area }) => {
      const slot = await dataSource.getSlot(trade, area);
      const messages = {
        open: `${slot.trade} in ${slot.area} is open. Apply on the website; every application is reviewed by the Trusted Services team.`,
        taken: `${slot.trade} in ${slot.area} is already taken.`,
        unknown: `We don't have ${slot.trade} in ${slot.area} listed. Check the website or contact Trusted Services.`,
      };
      return json({
        ...slot,
        ...(slot.status === "open" ? { applyUrl } : {}),
        message: messages[slot.status],
      });
    },
  );

  server.registerTool(
    "find_local_traders",
    {
      title: "Find local traders",
      description: "For homeowners: find approved Trusted Services traders for a trade in an area, with links to their profiles.",
      inputSchema: {
        trade: z.string().min(1).describe("Trade needed, e.g. plumber"),
        area: z.string().min(1).describe("Area or borough, e.g. Redbridge"),
        limit: z.number().int().min(1).max(20).default(5).describe("Max traders to return"),
      },
      outputSchema: {
        traders: z.array(
          z.object({ name: z.string(), trade: z.string(), area: z.string(), profileUrl: z.string() }),
        ),
      },
      annotations: READ_ONLY,
    },
    async ({ trade, area, limit }) => {
      const traders = await dataSource.findTraders(trade, area, limit ?? 5);
      return json({ traders });
    },
  );

  if (application) registerApplicationTools(server, { ...application, dataSource });

  return server;
}
