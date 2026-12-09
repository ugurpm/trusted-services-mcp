import { describe, expect, it } from "vitest";
import { ChainedDistrictResolver, PostcodesIoResolver, StaticDistrictResolver } from "../src/data/districts.js";
import { fakeFetch } from "./helpers.js";

describe("StaticDistrictResolver", () => {
  const r = new StaticDistrictResolver();
  it.each([
    ["Enfield", "Enfield"],
    ["merton", "Merton"],
    ["Wallington", "Sutton"],
    ["Wimbledon", "Merton"],
    ["Ilford", "Redbridge"],
    ["Kingston", "Kingston upon Thames"],
    ["kingston-upon-thames", "Kingston upon Thames"],
    ["London Borough of Redbridge", "Redbridge"],
    ["Wallington, Surrey", "Sutton"],
    ["York", "York"],
  ])("%s -> %s", async (input, district) => {
    expect(await r.resolve(input)).toMatchObject({ status: "ok", district });
  });
  it("does not guess unknown places", async () => {
    expect((await r.resolve("Nowhereville")).status).toBe("not_found");
    expect((await r.resolve("SM6")).status).toBe("not_found");
  });
});

describe("PostcodesIoResolver", () => {
  const places = [
    { name_1: "Wallington", district_borough: null, county_unitary: "Northumberland", region: "North East", local_type: "Village" },
    { name_1: "Wallington", district_borough: "Fareham", county_unitary: null, region: "South East", local_type: "Suburban Area" },
    { name_1: "Wallington", district_borough: "Sutton", county_unitary: null, region: "London", local_type: "Suburban Area" },
    { name_1: "Wallington Green", district_borough: "Sutton", region: "London" },
  ];
  const { fn, calls } = fakeFetch({
    "/postcodes/SM68AB": { body: { result: { admin_district: "Sutton" } } },
    "/outcodes/SW19": { body: { result: { admin_district: ["Merton", "Wandsworth"] } } },
    "/places?limit=30&q=Wallington": { body: { result: places } },
    "/places?limit=30&q=Harrogate": {
      body: { result: [{ name_1: "Harrogate", county_unitary: "North Yorkshire", region: "Yorkshire and The Humber", local_type: "Town" }] },
    },
    "/places?limit=30&q=Boom": new Error("network down"),
  });
  const r = new PostcodesIoResolver("https://api.postcodes.io", fn);

  it("resolves a full postcode", async () => {
    expect(await r.resolve("SM6 8AB")).toMatchObject({ status: "ok", district: "Sutton" });
  });
  it("resolves an outcode and lists other districts", async () => {
    expect(await r.resolve("sw19")).toMatchObject({ status: "ok", district: "Merton", otherDistricts: ["Wandsworth"] });
  });
  it("prefers London for a place name, like the join form", async () => {
    expect(await r.resolve("Wallington")).toMatchObject({
      status: "ok",
      district: "Sutton",
      otherDistricts: ["Northumberland", "Fareham"],
    });
  });
  it("keeps the town name inside a large unitary county, like the join form", async () => {
    expect(await r.resolve("Harrogate")).toMatchObject({ status: "ok", district: "Harrogate" });
  });
  it("returns not_found and error distinctly", async () => {
    expect((await r.resolve("Atlantis")).status).toBe("not_found");
    expect((await r.resolve("Boom")).status).toBe("error");
  });
  it("only makes GET requests", () => {
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });
});

describe("ChainedDistrictResolver", () => {
  it("uses the static list first, then the online lookup", async () => {
    const { fn, calls } = fakeFetch({ "/outcodes/SM6": { body: { result: { admin_district: ["Sutton"] } } } });
    const r = new ChainedDistrictResolver([new StaticDistrictResolver(), new PostcodesIoResolver(undefined, fn)]);
    expect(await r.resolve("Merton")).toMatchObject({ district: "Merton" });
    expect(calls).toHaveLength(0);
    expect(await r.resolve("SM6")).toMatchObject({ district: "Sutton" });
    expect(calls).toHaveLength(1);
  });
  it("reports an online error rather than not_found", async () => {
    const { fn } = fakeFetch({ "/places": new Error("down") });
    const r = new ChainedDistrictResolver([new StaticDistrictResolver(), new PostcodesIoResolver(undefined, fn)]);
    expect((await r.resolve("Somewhere")).status).toBe("error");
  });
});
