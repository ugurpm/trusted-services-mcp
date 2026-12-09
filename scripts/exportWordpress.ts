// Writes the data the WordPress plugin (wordpress/ts-mcp) serves, from the same sources as this server,
// so both give identical tool definitions and answers. Usage: npm run export:wp
// test/exportWordpress.test.ts fails when the committed files are out of date.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildWordpressExport } from "../src/export/wordpress.js";

const out = await buildWordpressExport();
for (const [name, data] of Object.entries(out)) {
  const path = fileURLToPath(new URL(`../wordpress/ts-mcp/data/${name}`, import.meta.url));
  writeFileSync(path, data);
  console.log(`wrote ${path}`);
}
