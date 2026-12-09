import { CF7_FORM, TraderApplication } from "./form.js";

export type ApplicationMode = "off" | "dry-run" | "live";

export interface SubmitterOptions {
  mode: ApplicationMode;
  wpBaseUrl: string;
  /** Shared key sent as X-TS-MCP-Key so the site can let MCP submissions past reCAPTCHA (see wordpress/). */
  submitKey?: string;
  /** Postcode lookup used to fill work_district/work_postcode like the website does. Empty string disables it. */
  postcodesApi: string;
  fetchImpl?: typeof fetch;
}

export interface WorkLocation {
  district: string;
  postcode: string;
}

export type SubmitStatus = "submitted" | "dry_run" | "rejected" | "blocked_as_spam" | "failed" | "disabled";

export interface SubmitResult {
  status: SubmitStatus;
  message: string;
  location: WorkLocation;
  invalidFields?: Array<{ field: string; message: string }>;
  /** Form fields that were (or in dry-run would have been) sent. */
  fields?: Record<string, string>;
}

const POSTCODE = /^[a-z]{1,2}\d[a-z\d]?(\s*\d[a-z]{2})?$/i;

/**
 * Best-effort: turn "Enfield" or "EN1 1AA" into the council district and outcode the website
 * stores in the hidden work_district / work_postcode fields. Never throws; empty on failure.
 */
export async function resolveWorkLocation(area: string, opts: Pick<SubmitterOptions, "postcodesApi" | "fetchImpl">): Promise<WorkLocation> {
  const empty = { district: "", postcode: "" };
  if (!opts.postcodesApi) return empty;
  const f = opts.fetchImpl ?? fetch;
  const text = area.trim();
  const get = async (path: string) => {
    const res = await f(`${opts.postcodesApi}${path}`, { signal: AbortSignal.timeout(4000) });
    return res.ok ? ((await res.json()) as { result?: unknown }) : {};
  };
  try {
    if (POSTCODE.test(text)) {
      const compact = text.replace(/\s+/g, "");
      if (compact.length > 4) {
        const r = (await get(`/postcodes/${encodeURIComponent(compact)}`)).result as { admin_district?: string; outcode?: string } | undefined;
        if (r?.admin_district) return { district: r.admin_district, postcode: r.outcode ?? "" };
      }
      const r = (await get(`/outcodes/${encodeURIComponent(compact)}`)).result as { admin_district?: string[]; outcode?: string } | undefined;
      if (r?.admin_district?.length) return { district: r.admin_district[0], postcode: r.outcode ?? compact.toUpperCase() };
      return empty;
    }
    const name = text.replace(/,.*$/, "").trim();
    const places = ((await get(`/places?limit=30&q=${encodeURIComponent(name)}`)).result ?? []) as Array<{
      name_1?: string;
      district_borough?: string;
      county_unitary?: string;
      outcode?: string;
      region?: string;
    }>;
    const norm = (s?: string) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
    const matches = places
      .filter((p) => norm(p.name_1) === norm(name))
      .map((p, i) => {
        const district = p.district_borough || p.county_unitary || "";
        // Same ranking as the website: a borough named after the place first, then London, then the rest.
        const rank = (norm(district) === norm(p.name_1) ? 0 : p.region === "London" ? 1 : 2) * 100 + i;
        return { district, postcode: p.outcode ?? "", rank };
      })
      .filter((p) => p.district)
      .sort((a, b) => a.rank - b.rank);
    return matches[0] ? { district: matches[0].district, postcode: matches[0].postcode } : empty;
  } catch {
    return empty;
  }
}

/** The exact fields the website's form posts to Contact Form 7. */
export function buildFormFields(app: TraderApplication, location: WorkLocation): Record<string, string> {
  const fields: Record<string, string> = {
    _wpcf7: String(CF7_FORM.id),
    _wpcf7_version: CF7_FORM.version,
    _wpcf7_locale: CF7_FORM.locale,
    _wpcf7_unit_tag: CF7_FORM.unitTag,
    _wpcf7_container_post: String(CF7_FORM.containerPost),
    _wpcf7_posted_data_hash: "",
    _wpcf7_recaptcha_response: "",
    trade: app.trade,
    other_trade: app.trade === "Something else" ? app.other_trade ?? "" : "",
    area: app.area,
    work_postcode: location.postcode,
    work_district: location.district,
    full_name: app.full_name,
    mobile: app.mobile,
    email: app.email,
    business_name: app.business_name ?? "",
    business_type: app.business_type,
    company_number: app.company_number ?? "",
    business_size: app.business_size,
    years_trading: app.years_trading,
    insurance: app.insurance,
    emergency: app.emergency,
    registrations: app.registrations ?? "",
    website: app.website ?? "",
    heard: app.heard ?? "",
    terms_privacy: app.agree_terms_privacy ? "1" : "",
    checks_ok: app.agree_checks ? "1" : "",
    utm_source: "mcp",
    utm_medium: "ai-assistant",
    utm_campaign: "trader-application",
  };
  if (app.marketing_updates) fields["marketing[]"] = "Send me occasional updates about new areas";
  return fields;
}

interface Cf7Response {
  status?: string;
  message?: string;
  invalid_fields?: Array<{ field?: string; message?: string; into?: string }>;
}

/**
 * Sends one application to the website's own Contact Form 7 endpoint, exactly as the /join-us/ form does.
 * It never approves, reserves or charges anything: the site emails the team, who review it by hand.
 */
export async function submitApplication(app: TraderApplication, opts: SubmitterOptions): Promise<SubmitResult> {
  const location = await resolveWorkLocation(app.area, opts);
  if (opts.mode === "off") {
    return { status: "disabled", location, message: "Submitting applications is turned off on this server." };
  }
  const fields = buildFormFields(app, location);
  if (opts.mode === "dry-run") {
    return {
      status: "dry_run",
      location,
      fields,
      message: "Dry run: the application was checked but NOT sent. Set APPLICATION_MODE=live to send it to the website.",
    };
  }

  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.submitKey) headers["X-TS-MCP-Key"] = opts.submitKey;

  const url = `${opts.wpBaseUrl.replace(/\/$/, "")}/wp-json/contact-form-7/v1/contact-forms/${CF7_FORM.id}/feedback`;
  let data: Cf7Response;
  try {
    const res = await (opts.fetchImpl ?? fetch)(url, { method: "POST", body, headers, signal: AbortSignal.timeout(20000) });
    data = (await res.json().catch(() => ({}))) as Cf7Response;
    if (!res.ok && !data.status) {
      return { status: "failed", location, message: `The website answered HTTP ${res.status}. The application was not sent.` };
    }
  } catch (err) {
    return { status: "failed", location, message: `Could not reach the website: ${(err as Error).message}. The application was not sent.` };
  }

  switch (data.status) {
    case "mail_sent":
      return { status: "submitted", location, message: data.message || "Application sent." };
    case "validation_failed":
      return {
        status: "rejected",
        location,
        message: data.message || "The website rejected some answers.",
        invalidFields: (data.invalid_fields ?? []).map((f) => ({
          field: f.field ?? (f.into ?? "").replace(/^.*\[data-name="?|"?\]$/g, ""),
          message: f.message ?? "",
        })),
      };
    case "spam":
      return {
        status: "blocked_as_spam",
        location,
        message:
          "The website's spam protection (reCAPTCHA) blocked this submission, so it was not sent. " +
          "The site needs the MCP allowlist snippet and a matching TS_MCP_SUBMIT_KEY (see README).",
      };
    default:
      return { status: "failed", location, message: data.message || `Unexpected answer from the website (${data.status ?? "no status"}).` };
  }
}
