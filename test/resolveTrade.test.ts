import { describe, expect, it } from "vitest";
import { TRADES } from "../src/data/catalog.js";
import { resolveTrade, suggestTrades } from "../src/tools/resolveTrade.js";

describe("resolveTrade", () => {
  it("has the 30 join-us trades with unique slugs", () => {
    expect(TRADES).toHaveLength(30);
    expect(new Set(TRADES.map((t) => t.slug)).size).toBe(30);
  });

  it.each([
    ["Electrician", "Electrician"],
    ["sparky", "Electrician"],
    ["Gas engineer / Boiler", "Gas engineer / Boiler"],
    ["gas-engineer-boiler", "Gas engineer / Boiler"],
    ["boiler", "Gas engineer / Boiler"],
    ["Painter & decorator", "Painter & decorator"],
    ["painter-decorator", "Painter & decorator"],
    ["painter and decorator", "Painter & decorator"],
    ["drains", "Drainage specialist"],
    ["drain-specialist", "Drainage specialist"],
    ["plumbing", "Plumber"],
    ["fly-screen-installation", "Fly Screen Installation"],
    ["carpet-upholstery-cleaner", "Carpet & upholstery cleaner"],
    ["  HANDYMAN ", "Handyman"],
  ])("matches %s", (input, label) => {
    expect(resolveTrade(TRADES, input)?.label).toBe(label);
  });

  it.each(["astronaut", "", "Something else", "electrican"])("rejects %s", (input) => {
    expect(resolveTrade(TRADES, input)).toBeUndefined();
  });

  it("suggests related trades", () => {
    expect(suggestTrades(TRADES, "window fitting")).toEqual(
      expect.arrayContaining(["Glazier / Windows & doors", "Window cleaner"]),
    );
    expect(suggestTrades(TRADES, "zzz")).toHaveLength(30);
  });
});

describe("suggestTrades for typos", () => {
  it.each([
    ["electrican", "Electrician"],
    ["plumer", "Plumber"],
    ["lockmsith", "Locksmith"],
  ])("%s -> %s", (input, label) => {
    expect(suggestTrades(TRADES, input)).toEqual([label]);
  });
});
