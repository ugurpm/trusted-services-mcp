import { describe, expect, it } from "vitest";
import { FixtureDataSource } from "../src/data/fixtures.js";
import { StaticDistrictResolver, DistrictResolver } from "../src/data/districts.js";
import { DataSource } from "../src/data/types.js";
import { checkTradeAvailability } from "../src/tools/checkTradeAvailability.js";
import { findLocalTraders } from "../src/tools/findLocalTraders.js";

const dataSource = new FixtureDataSource();
const districts = new StaticDistrictResolver();
const applyUrl = "https://trusted-services.co.uk/join-us/";
const deps = { dataSource, districts, applyUrl };

/** The fixture source with a replaced spot check. */
function withSpot(isSpotTaken: DataSource["isSpotTaken"]): DataSource {
  return {
    listTrades: () => dataSource.listTrades(),
    listAreas: () => dataSource.listAreas(),
    listListings: () => dataSource.listListings(),
    isSpotTaken,
  };
}

describe("check_trade_availability", () => {
  it("available: links to the join form with the trade prefilled", async () => {
    const r = await checkTradeAvailability(deps, "plumber", "Merton");
    expect(r).toMatchObject({ status: "available", trade: "Plumber", waitingList: false });
    expect(r.applyUrl).toBe("https://trusted-services.co.uk/join-us/?trade=plumber&utm_source=mcp&utm_medium=ai-assistant&utm_campaign=trader-apply-link#apply");
    expect(r.message).toMatch(/reviewed/);
  });

  it("taken: offers the waiting list", async () => {
    const r = await checkTradeAvailability(deps, "Electrician", "enfield");
    expect(r).toMatchObject({ status: "taken", waitingList: true });
    expect(r.applyUrl).toContain("trade=electrician");
  });

  it("counts an active approved listing as taken when the spot check says free", async () => {
    const r = await checkTradeAvailability({ ...deps, dataSource: withSpot(async () => false) }, "electrician", "Enfield");
    expect(r.status).toBe("taken");
    // An unapproved listing does not make a spot taken.
    const r2 = await checkTradeAvailability({ ...deps, dataSource: withSpot(async () => false) }, "handyman", "Enfield");
    expect(r2.status).toBe("available");
  });

  it("maps a town to its council district before checking", async () => {
    const r = await checkTradeAvailability(deps, "drains", "Wallington");
    expect(r).toMatchObject({ status: "taken", trade: "Drainage specialist", area: { district: "Sutton" } });
    expect(r.message).toContain("Wallington (Sutton)");
  });

  it("rejects unknown trades without calling the spot check", async () => {
    let called = false;
    const spy = withSpot(async () => ((called = true), false));
    const r = await checkTradeAvailability({ ...deps, dataSource: spy }, "electrican", "Enfield");
    expect(r.status).toBe("unknown_trade");
    expect(r.suggestions?.length).toBeGreaterThan(0);
    expect(called).toBe(false);
  });

  it("rejects unknown areas without calling the spot check", async () => {
    let called = false;
    const spy = withSpot(async () => ((called = true), false));
    const r = await checkTradeAvailability({ ...deps, dataSource: spy }, "plumber", "Nowhereville");
    expect(r.status).toBe("unknown_area");
    expect(r.applyUrl).toBeUndefined();
    expect(called).toBe(false);
  });

  it("never reports available when the site can't be reached", async () => {
    const broken = withSpot(async () => {
      throw new Error("down");
    });
    const r = await checkTradeAvailability({ ...deps, dataSource: broken }, "plumber", "Merton");
    expect(r.status).toBe("lookup_failed");
  });

  it("reports a failed place lookup", async () => {
    const failing: DistrictResolver = { resolve: async (place) => ({ status: "error", place, error: "down" }) };
    const r = await checkTradeAvailability({ ...deps, districts: failing }, "plumber", "SM6");
    expect(r.status).toBe("lookup_failed");
  });

  it("mentions other districts for ambiguous places", async () => {
    const amb: DistrictResolver = { resolve: async (place) => ({ status: "ok", place, district: "Merton", otherDistricts: ["Wandsworth"] }) };
    const r = await checkTradeAvailability({ ...deps, districts: amb }, "plumber", "SW19");
    expect(r.area?.otherDistricts).toEqual(["Wandsworth"]);
    expect(r.message).toContain("Wandsworth");
  });
});

describe("find_local_traders", () => {
  it("returns active approved traders with public fields only", async () => {
    const r = await findLocalTraders({ dataSource, districts }, "electrician", "Enfield");
    expect(r.status).toBe("found");
    expect(r.traders).toEqual([
      {
        businessName: "Example Electrical Ltd (sample)",
        trade: "Electrician",
        area: "Enfield",
        profileUrl: "https://trusted-services.co.uk/electrician-services/enfield/",
      },
    ]);
    expect(r.tradePageUrl).toBe("https://trusted-services.co.uk/electrician-services/");
  });

  it("finds a trader by town name via the council district", async () => {
    const r = await findLocalTraders({ dataSource, districts }, "drainage", "Wallington");
    expect(r.traders.map((t) => t.businessName)).toEqual(["Example Drains (sample)"]);
    expect(r.traders[0].area).toBe("Wallington");
  });

  it("excludes pending, unapproved and suspended listings", async () => {
    expect((await findLocalTraders({ dataSource, districts }, "electrician", "Merton")).traders).toEqual([]);
    expect((await findLocalTraders({ dataSource, districts }, "handyman", "Enfield")).traders).toEqual([]);
    const sutton = await findLocalTraders({ dataSource, districts }, "drainage", "Sutton");
    expect(JSON.stringify(sutton)).not.toContain("Suspended");
  });

  it("points to the request form when no one is listed", async () => {
    const r = await findLocalTraders({ dataSource, districts }, "roofer", "Croydon");
    expect(r).toMatchObject({ status: "none_found", requestUrl: "https://trusted-services.co.uk/find-a-local-pro/" });
  });

  it("handles unknown trade and area", async () => {
    expect((await findLocalTraders({ dataSource, districts }, "astronaut", "Enfield")).status).toBe("unknown_trade");
    expect((await findLocalTraders({ dataSource, districts }, "plumber", "Atlantis")).status).toBe("unknown_area");
  });
});
