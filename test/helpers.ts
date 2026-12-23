import type { Listing } from "../src/data/types.js";

const page = (path: string) => `https://trusted-services.co.uk${path}`;

/** What GET /wp-json/ts-mcp/v1/listings answers. Same traders as wordpress/ts-mcp/tests/bootstrap.php. */
export const LIVE_LISTINGS: Listing[] = [
  { businessName: "Test Electric Ltd", trade: "electrician", district: "Enfield", pageUrl: page("/electrician-services/enfield/"), status: "active", approved: true },
  { businessName: "Test Drains Ltd", trade: "drainage-specialist", district: "Sutton", areaName: "Wallington", pageUrl: page("/drain-specialist-services/wallington/"), status: "active", approved: true },
  { businessName: "Test Heating", trade: "plumber", district: "Redbridge", pageUrl: page("/plumbing-services/redbridge/"), status: "active", approved: true },
  { businessName: "Test Heating", trade: "gas-engineer-boiler", district: "Redbridge", pageUrl: page("/gas-engineer-boiler-services/redbridge/"), status: "active", approved: true },
];

export type Call = { url: string; method: string };

/** A fake fetch that answers from a map of URL substrings to JSON bodies, and records calls. */
export function fakeFetch(routes: Record<string, { status?: number; body: unknown } | Error>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString();
    calls.push({ url, method: init?.method ?? "GET" });
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) return new Response(JSON.stringify({ status: 404, result: null }), { status: 404 });
    const r = routes[key];
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { fn, calls };
}
