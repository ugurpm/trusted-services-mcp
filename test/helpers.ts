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
