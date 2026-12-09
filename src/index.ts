import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import { loadConfig } from "./config.js";
import { FixtureDataSource } from "./data/fixtures.js";
import { WordPressDataSource } from "./data/wordpress.js";
import { DataSource } from "./data/types.js";
import { ChainedDistrictResolver, DistrictResolver, PostcodesIoResolver, StaticDistrictResolver } from "./data/districts.js";
import { createServer } from "./server.js";

const config = loadConfig();

const dataSource: DataSource =
  config.dataSource === "wordpress" ? new WordPressDataSource(config.wpBaseUrl) : new FixtureDataSource();

const districts: DistrictResolver =
  config.districtLookup === "postcodes"
    ? new ChainedDistrictResolver([new StaticDistrictResolver(), new PostcodesIoResolver(config.postcodesApiUrl)])
    : new StaticDistrictResolver();

const app = createMcpExpressApp({
  host: config.host,
  ...(config.allowedHosts.length ? { allowedHosts: config.allowedHosts } : {}),
});

app.get("/healthz", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    dataSource: config.dataSource,
    districtLookup: config.districtLookup,
    applicationMode: config.applicationMode,
  });
});

// Stateless Streamable HTTP: a fresh server + transport per request, no sessions.
app.post("/mcp", async (req: Request, res: Response) => {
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

app.listen(config.port, config.host, () => {
  console.log(`trusted-services MCP listening on http://${config.host}:${config.port}/mcp (data: ${config.dataSource}, applications: ${config.applicationMode})`);
});
