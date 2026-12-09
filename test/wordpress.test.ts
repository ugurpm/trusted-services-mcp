import { describe, expect, it } from "vitest";
import { LISTINGS, TRADES } from "../src/data/catalog.js";
import { WordPressDataSource } from "../src/data/wordpress.js";
import { isListable } from "../src/data/types.js";
import { fakeFetch } from "./helpers.js";

const gas = TRADES.find((t) => t.slug === "gas-engineer-boiler")!;

describe("WordPressDataSource", () => {
  it("calls the spot endpoint with the join-us label and district", async () => {
    const { fn, calls } = fakeFetch({ "/wp-json/ts/v1/spot": { body: { taken: true } } });
    const wp = new WordPressDataSource("https://trusted-services.co.uk", fn);
    expect(await wp.isSpotTaken(gas, "Redbridge")).toBe(true);
    const url = new URL(calls[0].url);
    expect(url.origin + url.pathname).toBe("https://trusted-services.co.uk/wp-json/ts/v1/spot");
    expect(url.searchParams.get("trade")).toBe("Gas engineer / Boiler");
    expect(url.searchParams.get("district")).toBe("Redbridge");
    expect(calls[0].method).toBe("GET");
  });

  it("throws on an HTTP error or an unexpected body", async () => {
    const bad = new WordPressDataSource("https://x.test", fakeFetch({ "/spot": { status: 500, body: {} } }).fn);
    await expect(bad.isSpotTaken(gas, "Redbridge")).rejects.toThrow(/500/);
    const odd = new WordPressDataSource("https://x.test", fakeFetch({ "/spot": { body: { taken: "yes" } } }).fn);
    await expect(odd.isSpotTaken(gas, "Redbridge")).rejects.toThrow(/Unexpected/);
  });

  it("catalogue listings are all listable, use known trades and site URLs", () => {
    const slugs = new Set(TRADES.map((t) => t.slug));
    for (const l of LISTINGS) {
      expect(isListable(l)).toBe(true);
      expect(slugs.has(l.trade)).toBe(true);
      expect(l.pageUrl).toMatch(/^https:\/\/trusted-services\.co\.uk\/[a-z-]+-services\/[a-z-]+\/$/);
    }
  });
});
