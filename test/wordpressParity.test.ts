import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { StaticDistrictResolver } from "../src/data/districts.js";
import { WordPressDataSource } from "../src/data/wordpress.js";
import { createServer } from "../src/server.js";
import { LIVE_LISTINGS, fakeFetch } from "./helpers.js";

// Talks to the WordPress plugin (wordpress/ts-mcp) through PHP's built-in server and a real MCP client,
// and checks it answers exactly like this server. Skipped when PHP is not installed.
const hasPhp = spawnSync("php", ["-v"]).status === 0;
const PORT = 8000 + Math.floor(Math.random() * 900);
const router = fileURLToPath(new URL("../wordpress/ts-mcp/tests/http-router.php", import.meta.url));

describe.skipIf(!hasPhp)("WordPress plugin parity", () => {
  let php: ChildProcess;
  let wp: Client;
  let node: Client;

  beforeAll(async () => {
    php = spawn("php", ["-S", `127.0.0.1:${PORT}`, router], { stdio: "ignore" });
    for (let i = 0; i < 50; i++) {
      try {
        await fetch(`http://127.0.0.1:${PORT}/mcp`);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    wp = new Client({ name: "parity", version: "0.0.0" });
    await wp.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`)));

    const { fn } = fakeFetch({
      "trade=Electrician&district=Enfield": { body: { taken: true } },
      "/wp-json/ts/v1/spot": { body: { taken: false } },
      "/wp-json/ts-mcp/v1/listings": { body: { listings: LIVE_LISTINGS } },
    });
    const server = createServer({
      dataSource: new WordPressDataSource("https://trusted-services.co.uk", fn),
      districts: new StaticDistrictResolver(),
      applyUrl: "https://trusted-services.co.uk/join-us/",
      application: { mode: "dry-run", wpBaseUrl: "https://trusted-services.co.uk", postcodesApi: "" },
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    node = new Client({ name: "parity", version: "0.0.0" });
    await Promise.all([server.connect(a), node.connect(b)]);
  });

  afterAll(async () => {
    await wp?.close();
    await node?.close();
    php?.kill();
  });

  it("lists the same tools", async () => {
    const [w, n] = await Promise.all([wp.listTools(), node.listTools()]);
    const strip = (t: Record<string, unknown>) => JSON.parse(JSON.stringify(t).replaceAll(',"$schema":"http://json-schema.org/draft-07/schema#"', ""));
    expect(w.tools.map(strip)).toEqual(n.tools.map(strip));
    expect(wp.getInstructions()).toBe(node.getInstructions());
  });

  const cases: Array<[string, Record<string, unknown>]> = [
    ["list_trades_and_areas", {}],
    ["get_membership_details", {}],
    ["get_trader_application_questions", {}],
    ["check_trade_availability", { trade: "sparky", area: "Enfield" }],
    ["check_trade_availability", { trade: "plumber", area: "Wallington" }],
    ["check_trade_availability", { trade: "Plumber", area: "Redbridge" }],
    ["check_trade_availability", { trade: "painter", area: "Wimbledon" }],
    ["check_trade_availability", { trade: "electrican", area: "Enfield" }],
    ["check_trade_availability", { trade: "window fitting", area: "Merton" }],
    ["check_trade_availability", { trade: "zzzz", area: "Merton" }],
    ["check_trade_availability", { trade: "roofer", area: "Royal Borough of Kingston upon Thames" }],
    ["find_local_traders", { trade: "drains", area: "Wallington" }],
    ["find_local_traders", { trade: "gas", area: "Ilford" }],
    ["find_local_traders", { trade: "roofer", area: "Croydon", limit: 3 }],
    ["find_local_traders", { trade: "chimney sweep", area: "Croydon" }],
    [
      "submit_trader_application",
      {
        trade: "Electrician",
        area: "Enfield",
        full_name: "Test Trader",
        mobile: "07700 900123",
        email: "test@example.com",
        business_type: "Sole trader",
        business_size: "Just me",
        years_trading: "3–10 years",
        insurance: "Yes",
        emergency: "No",
        agree_terms_privacy: true,
        agree_checks: true,
      },
    ],
  ];

  it.each(cases)("%s %j answers the same", async (name, args) => {
    const [w, n] = await Promise.all([wp.callTool({ name, arguments: args }), node.callTool({ name, arguments: args })]);
    expect(w.isError ?? false).toBe(n.isError ?? false);
    expect(w.structuredContent).toEqual(n.structuredContent);
  });
});
