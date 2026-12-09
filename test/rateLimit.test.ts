import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { FixtureDataSource } from "../src/data/fixtures.js";
import { StaticDistrictResolver } from "../src/data/districts.js";
import { FixedWindowLimiter, isConfirmedApplication } from "../src/http/rateLimit.js";

describe("FixedWindowLimiter", () => {
  it("allows up to the limit, then blocks until the window resets", () => {
    let t = 0;
    const l = new FixedWindowLimiter(3, 1000, () => t);
    expect([1, 2, 3].map(() => l.hit("a").allowed)).toEqual([true, true, true]);
    expect(l.hit("a")).toMatchObject({ allowed: false, remaining: 0 });
    expect(l.hit("b").allowed).toBe(true);
    t = 1000;
    expect(l.hit("a")).toMatchObject({ allowed: true, remaining: 2 });
  });

  it("caps memory when flooded with keys", () => {
    const l = new FixedWindowLimiter(1, 60_000, () => 0, 100);
    for (let i = 0; i < 1000; i++) l.hit(`k${i}`);
    expect(l.size).toBeLessThanOrEqual(100);
  });
});

describe("isConfirmedApplication", () => {
  const call = (confirmed: unknown) => ({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "submit_trader_application", arguments: { confirmed } },
  });
  it("only matches a confirmed submit_trader_application call, also inside a batch", () => {
    expect(isConfirmedApplication(call(true))).toBe(true);
    expect(isConfirmedApplication(call(false))).toBe(false);
    expect(isConfirmedApplication([{ method: "tools/list" }, call(true)])).toBe(true);
    expect(isConfirmedApplication({ method: "tools/call", params: { name: "find_local_traders" } })).toBe(false);
    expect(isConfirmedApplication(null)).toBe(false);
    expect(isConfirmedApplication("x")).toBe(false);
  });
});

describe("loadConfig rate limits", () => {
  it("has safe defaults and rejects bad values", () => {
    expect(loadConfig({}).rateLimit).toEqual({ perIpPerMinute: 60, globalPerMinute: 600, applicationsPerIpPerHour: 5 });
    expect(loadConfig({ RATE_LIMIT_PER_MINUTE: "0" }).rateLimit.perIpPerMinute).toBe(0);
    expect(() => loadConfig({ RATE_LIMIT_PER_MINUTE: "-1" })).toThrow(/RATE_LIMIT_PER_MINUTE/);
    expect(() => loadConfig({ RATE_LIMIT_PER_MINUTE: "lots" })).toThrow(/RATE_LIMIT_PER_MINUTE/);
    expect(loadConfig({}).trustProxy).toBe(false);
    expect(loadConfig({ TRUST_PROXY: "1" }).trustProxy).toBe(1);
    expect(loadConfig({ TRUST_PROXY: "loopback" }).trustProxy).toBe("loopback");
  });
});

describe("POST /mcp rate limiting", () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

  async function start(env: Record<string, string>) {
    const config = loadConfig({ DATA_SOURCE: "fixtures", APPLICATION_MODE: "dry-run", ...env });
    const app = createApp({ config, dataSource: new FixtureDataSource(), districts: new StaticDistrictResolver() });
    server = await new Promise<Server>((r) => {
      const s = app.listen(0, "127.0.0.1", () => r(s));
    });
    const { port } = server.address() as AddressInfo;
    return (body: unknown) =>
      fetch(`http://127.0.0.1:${port}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify(body),
      });
  }

  const listTools = { jsonrpc: "2.0", id: 7, method: "tools/list", params: {} };

  it("answers 429 with Retry-After and a JSON-RPC error once an IP is over its limit", async () => {
    const post = await start({ RATE_LIMIT_PER_MINUTE: "2" });
    expect((await post(listTools)).status).toBe(200);
    const second = await post(listTools);
    expect(second.status).toBe(200);
    expect(second.headers.get("ratelimit-remaining")).toBe("0");
    const third = await post(listTools);
    expect(third.status).toBe(429);
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await third.json()).toMatchObject({ jsonrpc: "2.0", id: 7, error: { code: -32029 } });
  });

  it("applies the global limit across clients", async () => {
    const post = await start({ RATE_LIMIT_PER_MINUTE: "0", RATE_LIMIT_GLOBAL_PER_MINUTE: "1" });
    expect((await post(listTools)).status).toBe(200);
    expect((await post(listTools)).status).toBe(429);
  });

  it("limits confirmed applications separately, and never the summary step", async () => {
    const post = await start({ RATE_LIMIT_APPLICATIONS_PER_HOUR: "1" });
    const submit = (confirmed: boolean, id: number) => ({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name: "submit_trader_application", arguments: { confirmed } },
    });
    expect((await post(submit(false, 1))).status).toBe(200);
    expect((await post(submit(false, 2))).status).toBe(200);
    expect((await post(submit(true, 3))).status).toBe(200);
    const blocked = await post(submit(true, 4));
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { error: { message: string } }).error.message).toContain("/join-us/");
    expect((await post(listTools)).status).toBe(200);
  });
});
