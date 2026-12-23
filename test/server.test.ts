import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { StaticDistrictResolver } from "../src/data/districts.js";
import { WordPressDataSource } from "../src/data/wordpress.js";
import { createServer } from "../src/server.js";
import { LIVE_LISTINGS, fakeFetch } from "./helpers.js";

async function connect() {
  const { fn, calls } = fakeFetch({
    "district=Enfield": { body: { taken: true } },
    "/wp-json/ts/v1/spot": { body: { taken: false } },
    "/wp-json/ts-mcp/v1/listings": { body: { listings: LIVE_LISTINGS } },
  });
  const server = createServer({
    dataSource: new WordPressDataSource("https://trusted-services.co.uk", fn),
    districts: new StaticDistrictResolver(),
    applyUrl: "https://trusted-services.co.uk/join-us/",
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, calls };
}

describe("MCP server", () => {
  it("exposes four read-only tools when applications are off", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "check_trade_availability",
      "find_local_traders",
      "get_membership_details",
      "list_trades_and_areas",
    ]);
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.destructiveHint).toBe(false);
    }
  });

  it("returns membership details from the public join page without network calls or guarantees", async () => {
    const { client, calls } = await connect();
    const res = await client.callTool({ name: "get_membership_details", arguments: {} });
    expect(res.isError).toBeFalsy();
    const m = res.structuredContent as Record<string, any>;
    expect(m.sourceUrl).toBe("https://trusted-services.co.uk/join-us/");
    expect(m.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(m.price).toMatchObject({ monthlyExVat: 60, monthlyIncVat: 72, currency: "GBP" });
    expect(m.term.minimumTerm).toBe("None.");
    expect(m.includes.length).toBeGreaterThan(0);
    expect(m.applyUrl).toBe(
      "https://trusted-services.co.uk/join-us/?utm_source=mcp&utm_medium=ai-assistant&utm_campaign=membership-details#apply",
    );
    const text = JSON.stringify(m).toLowerCase();
    expect(text).not.toMatch(/guaranteed (leads|enquiries|jobs)/);
    expect(text).not.toContain("£190");
    expect(calls).toHaveLength(0);
  });

  it("checks availability end to end against the (faked) live endpoint", async () => {
    const { client, calls } = await connect();
    const taken = await client.callTool({ name: "check_trade_availability", arguments: { trade: "sparky", area: "Enfield" } });
    expect(taken.structuredContent).toMatchObject({ status: "taken", trade: "Electrician" });
    const open = await client.callTool({ name: "check_trade_availability", arguments: { trade: "plumber", area: "Wallington" } });
    expect(open.structuredContent).toMatchObject({ status: "available", area: { district: "Sutton" } });
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("reports spots with a published trader as taken even when the endpoint says free", async () => {
    const { client } = await connect();
    for (const [trade, area] of [
      ["Plumber", "Redbridge"],
      ["Gas engineer / Boiler", "Ilford"],
      ["drains", "Wallington"],
    ]) {
      const res = await client.callTool({ name: "check_trade_availability", arguments: { trade, area } });
      expect(res.structuredContent, `${trade} in ${area}`).toMatchObject({ status: "taken", waitingList: true });
    }
  });

  it("finds live traders and returns no contact details", async () => {
    const { client } = await connect();
    const res = await client.callTool({ name: "find_local_traders", arguments: { trade: "gas engineer", area: "Ilford" } });
    expect(res.structuredContent).toMatchObject({
      status: "found",
      traders: [{ businessName: "Test Heating", profileUrl: "https://trusted-services.co.uk/gas-engineer-boiler-services/redbridge/" }],
    });
    expect(JSON.stringify(res.structuredContent)).not.toMatch(/07\d{9}|@/);
  });

  it("lists the 30 trades", async () => {
    const { client } = await connect();
    const res = await client.callTool({ name: "list_trades_and_areas", arguments: {} });
    expect((res.structuredContent as { trades: string[] }).trades).toHaveLength(30);
  });
});
