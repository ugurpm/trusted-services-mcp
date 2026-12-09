import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Express, Request, Response } from "express";
import type { Config } from "./config.js";
import { DataSource } from "./data/types.js";
import { DistrictResolver } from "./data/districts.js";
import { mcpRateLimit } from "./http/rateLimit.js";
import { createServer } from "./server.js";

export interface AppDeps {
  config: Config;
  dataSource: DataSource;
  districts: DistrictResolver;
}

/** The HTTP app: /healthz and a stateless Streamable HTTP endpoint at POST /mcp, rate limited. */
export function createApp({ config, dataSource, districts }: AppDeps): Express {
  const app = createMcpExpressApp({
    host: config.host,
    ...(config.allowedHosts.length ? { allowedHosts: config.allowedHosts } : {}),
  });
  // Behind a proxy/load balancer, req.ip must come from X-Forwarded-For or every client shares one limit.
  app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");

  app.get("/healthz", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      dataSource: config.dataSource,
      districtLookup: config.districtLookup,
      applicationMode: config.applicationMode,
    });
  });

  // Stateless Streamable HTTP: a fresh server + transport per request, no sessions.
  app.post("/mcp", mcpRateLimit({ ...config.rateLimit, applyUrl: config.applyUrl }), async (req: Request, res: Response) => {
    const server = createServer({
      dataSource,
      districts,
      applyUrl: config.applyUrl,
      application:
        config.applicationMode === "off"
          ? undefined
          : {
              mode: config.applicationMode,
              wpBaseUrl: config.wpBaseUrl,
              submitKey: config.mcpSubmitKey,
              postcodesApi: config.districtLookup === "postcodes" ? config.postcodesApiUrl : "",
            },
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("MCP request failed", err);
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null });
      }
    }
  });

  // No server-initiated streams or sessions in stateless mode.
  const methodNotAllowed = (_req: Request, res: Response) => {
    res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
  };
  app.get("/mcp", methodNotAllowed);
  app.delete("/mcp", methodNotAllowed);

  return app;
}
