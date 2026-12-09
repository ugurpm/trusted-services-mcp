// Trader application tools. Never contacts the live website: a fake fetch stands in
// for Contact Form 7, postcodes.io and the spot endpoint.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { applicationSchema } from "../src/application/form.js";
import { buildFormFields, resolveWorkLocation, submitApplication } from "../src/application/submit.js";
import { StaticDistrictResolver } from "../src/data/districts.js";
import { WordPressDataSource } from "../src/data/wordpress.js";
import { createServer } from "../src/server.js";

const JOIN = "https://trusted-services.co.uk/join-us/";
const CF7 = "/wp-json/contact-form-7/v1/contact-forms/28073/feedback";

function fakeSite(cf7: Record<string, unknown> = { status: "mail_sent", message: "Thank you." }) {
  const posts: Array<{ url: string; headers: Headers; form: FormData }> = [];
  const state = { cf7 };
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString();
    const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.includes("/places?")) {
      return ok({
        result: [
          { name_1: "Enfield", county_unitary: "Somewhere Else", outcode: "XX1", region: "South East" },
          { name_1: "Enfield", district_borough: "Enfield", outcode: "EN1", region: "London" },
        ],
      });
    }
    if (url.includes("/postcodes/SW191AA")) return ok({ result: { admin_district: "Merton", outcode: "SW19" } });
    if (url.includes("/ts/v1/spot")) return ok({ taken: url.includes("district=Enfield") });
    if (url.includes(CF7) && init?.method === "POST") {
      posts.push({ url, headers: new Headers(init.headers), form: init.body as FormData });
      return ok(state.cf7);
    }
    return ok({}, 404);
  }) as typeof fetch;
  return { fn, posts, state };
}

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
const KEY = "k".repeat(32);
const base = (fn: typeof fetch) => ({ wpBaseUrl: "https://site.test", postcodesApi: "https://pc.test", submitKey: KEY, fetchImpl: fn });

describe("application form", () => {
  it("validates like the website", () => {
    expect(applicationSchema.safeParse(answers).success).toBe(true);
    expect(applicationSchema.safeParse({ ...answers, mobile: "12345" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...answers, trade: "Plumbing" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...answers, trade: "Something else" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...answers, trade: "Something else", other_trade: "Chimney sweep" }).success).toBe(true);
    expect(applicationSchema.safeParse({ ...answers, website: "example.com" }).success).toBe(false);
  });

  it("resolves the work district like the website", async () => {
    const { fn } = fakeSite();
    expect(await resolveWorkLocation("Enfield", base(fn))).toEqual({ district: "Enfield", postcode: "EN1" });
    expect(await resolveWorkLocation("SW19 1AA", base(fn))).toEqual({ district: "Merton", postcode: "SW19" });
    expect(await resolveWorkLocation("Nowhere", base(fn))).toEqual({ district: "", postcode: "" });
    expect(await resolveWorkLocation("Enfield", { postcodesApi: "" })).toEqual({ district: "", postcode: "" });
  });

  it("only adds other_trade and marketing when they apply", () => {
    const f = buildFormFields(applicationSchema.parse({ ...answers, marketing_updates: false, other_trade: "x" }), { district: "", postcode: "" });
    expect(f.other_trade).toBe("");
    expect(f["marketing[]"]).toBeUndefined();
  });
});

describe("submitApplication", () => {
  it("sends nothing in dry-run", async () => {
    const { fn, posts } = fakeSite();
    const r = await submitApplication(applicationSchema.parse(answers), { ...base(fn), mode: "dry-run" });
    expect(r.status).toBe("dry_run");
    expect(posts).toHaveLength(0);
  });

  it("posts the same fields as the join-us form", async () => {
    const { fn, posts } = fakeSite();
    const r = await submitApplication(applicationSchema.parse(answers), { ...base(fn), mode: "live" });
    expect(r.status).toBe("submitted");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe(`https://site.test${CF7}`);
    expect(posts[0].headers.get("x-ts-mcp-key")).toBe(KEY);
    expect(Object.fromEntries(posts[0].form.entries())).toMatchObject({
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
      insurance: "Yes",
      emergency: "No",
      terms_privacy: "1",
      checks_ok: "1",
      "marketing[]": "Send me occasional updates about new areas",
      utm_source: "mcp",
    });
  });

  it("maps the website's answers", async () => {
    const { fn, state } = fakeSite({ status: "spam" });
    const app = applicationSchema.parse(answers);
    expect((await submitApplication(app, { ...base(fn), mode: "live" })).status).toBe("blocked_as_spam");
    state.cf7 = { status: "validation_failed", invalid_fields: [{ field: "mobile", message: "Please enter a valid UK phone number." }] };
    const bad = await submitApplication(app, { ...base(fn), mode: "live" });
    expect(bad.status).toBe("rejected");
    expect(bad.invalidFields).toEqual([{ field: "mobile", message: "Please enter a valid UK phone number." }]);
    state.cf7 = { status: "mail_failed" };
    expect((await submitApplication(app, { ...base(fn), mode: "live" })).status).toBe("failed");
  });
});

async function connect(cf7?: Record<string, unknown>, withApplication = true) {
  const site = fakeSite(cf7);
  const server = createServer({
    dataSource: new WordPressDataSource("https://trusted-services.co.uk", site.fn),
    districts: new StaticDistrictResolver(),
    applyUrl: JOIN,
    ...(withApplication ? { application: { ...base(site.fn), mode: "live" as const } } : {}),
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (args: Record<string, unknown>) =>
    (await client.callTool({ name: "submit_trader_application", arguments: args })).structuredContent as Record<string, unknown>;
  return { client, call, ...site };
}

describe("application tools over MCP", () => {
  it("submit_trader_application is the only tool that is not read-only", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint, t.name).toBe(t.name !== "submit_trader_application");
      expect(t.annotations?.destructiveHint, t.name).toBe(false);
    }
    expect(tools.map((t) => t.name)).toContain("get_trader_application_questions");
  });

  it("is not offered when applications are off", async () => {
    const { client } = await connect(undefined, false);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).not.toContain("submit_trader_application");
  });

  it("lists the questions in order", async () => {
    const { client } = await connect();
    const r = (await client.callTool({ name: "get_trader_application_questions", arguments: {} })).structuredContent as {
      questions: Array<{ field: string }>;
    };
    expect(r.questions[0].field).toBe("trade");
    expect(r.questions.at(-1)?.field).toBe("agree_checks");
  });

  it("asks, summarises, and only sends after confirmation", async () => {
    const { call, posts } = await connect();
    expect((await call({ ...answers, agree_checks: false })).status).toBe("needs_input");
    const preview = await call(answers);
    expect(preview).toMatchObject({ status: "needs_confirmation", areaStatus: "taken", district: "Enfield" });
    expect(preview.message).toMatch(/waiting list/);
    expect(posts).toHaveLength(0);
    expect((await call({ ...answers, confirmed: true })).status).toBe("submitted");
    expect(posts).toHaveLength(1);
  });

  it("offers a prefilled form link when the site blocks it", async () => {
    const { call } = await connect({ status: "spam" });
    const r = await call({ ...answers, confirmed: true });
    expect(r.status).toBe("blocked_as_spam");
    expect(r.fallbackUrl).toBe(`${JOIN}?trade=electrician&area=Enfield&utm_source=mcp&utm_medium=ai-assistant&utm_campaign=trader-apply-link#apply`);
  });
});
