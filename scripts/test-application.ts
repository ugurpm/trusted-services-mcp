// Offline test for the trader application tools. Never contacts the live website:
// a local mock stands in for Contact Form 7 and postcodes.io.
// Usage: npm run test:application
import assert from "node:assert/strict";
import { createServer as createHttpServer, IncomingMessage } from "node:http";
import { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { FixtureDataSource } from "../src/data/fixtures.js";
import { createServer } from "../src/server.js";
import { submitApplication, resolveWorkLocation } from "../src/application/submit.js";
import { applicationSchema } from "../src/application/form.js";

let cf7Answer: Record<string, unknown> = { status: "mail_sent", message: "Thank you." };
const seen: Array<{ url: string; headers: IncomingMessage["headers"]; form: FormData }> = [];

const mock = createHttpServer(async (req, res) => {
  const url = req.url ?? "";
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (url.startsWith("/pc/places")) {
    return send(200, {
      result: [
        { name_1: "Enfield", district_borough: "Enfield", outcode: "EN1", region: "London" },
        { name_1: "Enfield", county_unitary: "Somewhere Else", outcode: "XX1", region: "South East" },
      ],
    });
  }
  if (url.startsWith("/pc/postcodes/")) return send(200, { result: { admin_district: "Merton", outcode: "SW19" } });
  if (url.startsWith("/pc/")) return send(404, {});
  if (req.method === "POST" && url === "/wp-json/contact-form-7/v1/contact-forms/28073/feedback") {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const form = await new Response(Buffer.concat(chunks), { headers: { "content-type": req.headers["content-type"]! } }).formData();
    seen.push({ url, headers: req.headers, form });
    return send(200, cf7Answer);
  }
  send(404, {});
});
await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`;

const answers = {
  trade: "Electrician" as const,
  area: "Enfield",
  full_name: "Test Person",
  mobile: "07700 900123",
  email: "test@example.com",
  business_type: "Sole trader" as const,
  business_size: "Just me" as const,
  years_trading: "3–10 years" as const,
  insurance: "Yes" as const,
  emergency: "No" as const,
  marketing_updates: true,
  agree_terms_privacy: true,
  agree_checks: true,
};
const opts = { wpBaseUrl: base, postcodesApi: `${base}/pc`, submitKey: "k".repeat(32) };

// Area resolution mirrors the website.
assert.deepEqual(await resolveWorkLocation("Enfield", opts), { district: "Enfield", postcode: "EN1" });
assert.deepEqual(await resolveWorkLocation("SW19 1AA", opts), { district: "Merton", postcode: "SW19" });
assert.deepEqual(await resolveWorkLocation("Nowhere", { postcodesApi: `${base}/missing` }), { district: "", postcode: "" });

// Validation.
assert.equal(applicationSchema.safeParse({ ...answers, mobile: "12345" }).success, false);
assert.equal(applicationSchema.safeParse({ ...answers, trade: "Something else" }).success, false);
assert.equal(applicationSchema.safeParse({ ...answers, trade: "Something else", other_trade: "Chimney sweep" }).success, true);

// Dry run sends nothing.
const dry = await submitApplication(applicationSchema.parse(answers), { ...opts, mode: "dry-run" });
assert.equal(dry.status, "dry_run");
assert.equal(seen.length, 0);

// Live (against the mock) posts the same fields as the website form.
const live = await submitApplication(applicationSchema.parse(answers), { ...opts, mode: "live" });
assert.equal(live.status, "submitted");
assert.equal(seen.length, 1);
const f = seen[0].form;
assert.equal(seen[0].headers["x-ts-mcp-key"], opts.submitKey);
for (const [k, v] of Object.entries({
  _wpcf7: "28073",
  _wpcf7_unit_tag: "wpcf7-f28073-p28074-o1",
  _wpcf7_container_post: "28074",
  trade: "Electrician",
  area: "Enfield",
  work_district: "Enfield",
  work_postcode: "EN1",
  mobile: "07700 900123",
  business_type: "Sole trader",
  business_size: "Just me",
  years_trading: "3–10 years",
  terms_privacy: "1",
  checks_ok: "1",
  "marketing[]": "Send me occasional updates about new areas",
  utm_source: "mcp",
})) {
  assert.equal(f.get(k), v, `field ${k}`);
}

// Website answers are mapped.
cf7Answer = { status: "spam", message: "There was an error" };
assert.equal((await submitApplication(applicationSchema.parse(answers), { ...opts, mode: "live" })).status, "blocked_as_spam");
cf7Answer = { status: "validation_failed", message: "Errors", invalid_fields: [{ field: "mobile", message: "Please enter a valid UK phone number." }] };
const bad = await submitApplication(applicationSchema.parse(answers), { ...opts, mode: "live" });
assert.equal(bad.status, "rejected");
assert.deepEqual(bad.invalidFields, [{ field: "mobile", message: "Please enter a valid UK phone number." }]);
cf7Answer = { status: "mail_sent", message: "Thank you." };

// Through MCP: questions, then needs_input / needs_confirmation / submitted.
const server = createServer({
  dataSource: new FixtureDataSource(),
  applyUrl: "https://trusted-services.co.uk/join-us/",
  application: { ...opts, mode: "live", joinUrl: "https://trusted-services.co.uk/join-us/" },
});
const [ct, st] = InMemoryTransport.createLinkedPair();
await server.connect(st);
const client = new Client({ name: "test", version: "0.0.0" });
await client.connect(ct);

const { tools } = await client.listTools();
const submitTool = tools.find((t) => t.name === "submit_trader_application");
assert.ok(submitTool);
assert.equal(submitTool.annotations?.readOnlyHint, false);
assert.equal(submitTool.annotations?.destructiveHint, false);
for (const t of tools) if (t.name !== "submit_trader_application") assert.equal(t.annotations?.readOnlyHint, true, t.name);

const q = (await client.callTool({ name: "get_trader_application_questions", arguments: {} })).structuredContent as { questions: unknown[] };
assert.ok(q.questions.length >= 15);

const call = async (args: Record<string, unknown>) =>
  (await client.callTool({ name: "submit_trader_application", arguments: args })).structuredContent as Record<string, unknown>;

const before = seen.length;
assert.equal((await call({ ...answers, agree_checks: false })).status, "needs_input");
assert.equal((await call(answers)).status, "needs_confirmation");
assert.equal(seen.length, before, "nothing sent before confirmation");
const sent = await call({ ...answers, confirmed: true });
assert.equal(sent.status, "submitted");
assert.equal(seen.length, before + 1);

cf7Answer = { status: "spam" };
const blocked = await call({ ...answers, confirmed: true });
assert.equal(blocked.status, "blocked_as_spam");
assert.equal(blocked.fallbackUrl, "https://trusted-services.co.uk/join-us/?trade=electrician&area=Enfield#apply");

await client.close();
mock.close();
console.log("application tests passed");
