import { LONDON_BOROUGHS, PAGE_DISTRICTS, PLACE_ALIASES } from "./catalog.js";

/**
 * Turns what a person types ("Wallington", "SM6", "SM6 8AB", "Merton") into the
 * council district the site's /ts/v1/spot endpoint expects ("Sutton", "Merton").
 *
 * This mirrors the /join-us/ form, which looks places and postcodes up on
 * postcodes.io and stores the council district (district_borough, or
 * county_unitary when there is none).
 */

export type DistrictResult =
  | { status: "ok"; district: string; place: string; otherDistricts?: string[] }
  | { status: "not_found"; place: string }
  | { status: "error"; place: string; error: string };

export interface DistrictResolver {
  resolve(input: string): Promise<DistrictResult>;
}

const norm = (s: string) => s.toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();

const FULL_POSTCODE = /^[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}$/i;
const OUTCODE = /^[a-z]{1,2}\d[a-z\d]?$/i;

/** Large unitary counties where the site keeps the town name instead (copied from the join form). */
const BIG_UNITARY =
  /^(North Yorkshire|Cumberland|Westmorland and Furness|Somerset|Buckinghamshire|Dorset|Wiltshire|Cornwall|Northumberland|County Durham|Shropshire|Herefordshire, County of)$/;

/** Offline resolver: known district names and a few unambiguous place names. */
export class StaticDistrictResolver implements DistrictResolver {
  private readonly known = new Map<string, string>();

  constructor(extraDistricts: string[] = []) {
    for (const d of [...LONDON_BOROUGHS, ...PAGE_DISTRICTS, ...extraDistricts]) this.known.set(norm(d), d);
    for (const [place, d] of Object.entries(PLACE_ALIASES)) this.known.set(norm(place), d);
  }

  async resolve(input: string): Promise<DistrictResult> {
    const place = input.trim();
    const key = norm(place.replace(/,.*$/, "").replace(/^(london borough of|royal borough of)\s+/i, ""));
    const district = this.known.get(key);
    return district ? { status: "ok", district, place } : { status: "not_found", place };
  }
}

interface PlacesResult {
  name_1: string;
  local_type?: string;
  district_borough?: string | null;
  county_unitary?: string | null;
  region?: string | null;
}

/** Online resolver backed by postcodes.io (free, no key, read-only GETs). */
export class PostcodesIoResolver implements DistrictResolver {
  constructor(
    private readonly baseUrl = "https://api.postcodes.io",
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async get<T>(path: string): Promise<T | null> {
    const res = await this.fetchFn(new URL(path, this.baseUrl), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`postcodes.io returned ${res.status}`);
    const body = (await res.json()) as { result: T | null };
    return body.result;
  }

  async resolve(input: string): Promise<DistrictResult> {
    const place = input.trim();
    try {
      const compact = place.replace(/\s+/g, "").toUpperCase();
      if (FULL_POSTCODE.test(place)) {
        const r = await this.get<{ admin_district: string | null }>(`/postcodes/${encodeURIComponent(compact)}`);
        return r?.admin_district ? { status: "ok", district: r.admin_district, place } : { status: "not_found", place };
      }
      if (OUTCODE.test(compact)) {
        const r = await this.get<{ admin_district: string[] | null }>(`/outcodes/${encodeURIComponent(compact)}`);
        const ds = r?.admin_district ?? [];
        if (!ds.length) return { status: "not_found", place };
        return { status: "ok", district: ds[0], place, ...(ds.length > 1 ? { otherDistricts: ds.slice(1) } : {}) };
      }
      const name = place.replace(/,.*$/, "").trim();
      const results = (await this.get<PlacesResult[]>(`/places?limit=30&q=${encodeURIComponent(name)}`)) ?? [];
      const seen = new Set<string>();
      const cands: { d: string; name: string; region: string; k: number }[] = [];
      results.forEach((p, i) => {
        if (norm(p.name_1) !== norm(name)) return;
        let d = p.district_borough || p.county_unitary || "";
        if (!p.district_borough && BIG_UNITARY.test(d) && /Town|City/.test(p.local_type ?? "")) d = p.name_1;
        if (!d || seen.has(d)) return;
        seen.add(d);
        const region = p.region ?? "";
        // Same preference as the join form: a district named like the place, then London, then the rest.
        const k = (norm(d) === norm(p.name_1) ? 0 : region === "London" ? 1 : 2) * 100 + i;
        cands.push({ d, name: p.name_1, region, k });
      });
      if (!cands.length) return { status: "not_found", place };
      cands.sort((a, b) => a.k - b.k);
      const [first, ...rest] = cands;
      return {
        status: "ok",
        district: first.d,
        place,
        ...(rest.length ? { otherDistricts: rest.slice(0, 9).map((c) => c.d) } : {}),
      };
    } catch (err) {
      return { status: "error", place, error: err instanceof Error ? err.message : String(err) };
    }
  }
}

/** Try the offline list first (fast, certain), then fall back to postcodes.io. */
export class ChainedDistrictResolver implements DistrictResolver {
  constructor(private readonly resolvers: DistrictResolver[]) {}

  async resolve(input: string): Promise<DistrictResult> {
    let last: DistrictResult = { status: "not_found", place: input.trim() };
    for (const r of this.resolvers) {
      const res = await r.resolve(input);
      if (res.status === "ok") return res;
      // Keep an error over a plain not_found so callers can say "try again later".
      if (res.status === "error" || last.status !== "error") last = res;
    }
    return last;
  }
}
