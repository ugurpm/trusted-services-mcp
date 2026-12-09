// Smoke test: connect to a running server and call each tool.
// Usage: npm run smoke  (server must be running; MCP_URL defaults to http://127.0.0.1:3000/mcp)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL(process.env.MCP_URL ?? "http://127.0.0.1:3000/mcp");
const client = new Client({ name: "smoke", version: "0.0.0" });
await client.connect(new StreamableHTTPClientTransport(url));

const { tools } = await client.listTools();
console.log("tools:", tools.map((t) => `${t.name} (readOnly=${t.annotations?.readOnlyHint})`).join(", "));
if (!tools.every((t) => t.annotations?.readOnlyHint === true)) throw new Error("every tool must be read-only");

for (const [name, args] of [
  ["list_trades_and_areas", {}],
  ["check_trade_availability", { trade: "Plumber", area: "Merton" }],
  ["check_trade_availability", { trade: "electrician", area: "Enfield" }],
  ["check_trade_availability", { trade: "drains", area: "Wallington" }],
  ["check_trade_availability", { trade: "electrican", area: "Enfield" }],
  ["find_local_traders", { trade: "drainage", area: "wallington" }],
  ["find_local_traders", { trade: "roofer", area: "Croydon" }],
] as const) {
  const res = await client.callTool({ name, arguments: args });
  console.log(`\n${name} ${JSON.stringify(args)}\n`, JSON.stringify(res.structuredContent));
}
await client.close();
