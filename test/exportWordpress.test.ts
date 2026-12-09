import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWordpressExport } from "../src/export/wordpress.js";

describe("WordPress plugin data", () => {
  it("is up to date with this server (run npm run export:wp if this fails)", async () => {
    const out = await buildWordpressExport();
    for (const [name, data] of Object.entries(out)) {
      const committed = readFileSync(new URL(`../wordpress/ts-mcp/data/${name}`, import.meta.url), "utf8");
      expect(committed, name).toBe(data);
    }
  });
});
