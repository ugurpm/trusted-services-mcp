import type { ApplicationMode } from "./application/submit.js";

export type DataSourceKind = "fixtures" | "wordpress";
export type DistrictLookupKind = "static" | "postcodes";

export interface Config {
  port: number;
  host: string;
  allowedHosts: string[];
  dataSource: DataSourceKind;
  wpBaseUrl: string;
  applyUrl: string;
  districtLookup: DistrictLookupKind;
  postcodesApiUrl: string;
  /** Trader applications: "off", "dry-run" (default, checks but never sends) or "live". */
  applicationMode: ApplicationMode;
  /** Shared secret sent as X-TS-MCP-Key with live applications (see wordpress/ts-mcp-application-allowlist.php). */
  mcpSubmitKey?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataSource = (env.DATA_SOURCE ?? "wordpress") as DataSourceKind;
  if (dataSource !== "fixtures" && dataSource !== "wordpress") {
    throw new Error(`DATA_SOURCE must be "fixtures" or "wordpress", got "${dataSource}"`);
  }
  const districtLookup = (env.DISTRICT_LOOKUP ?? (dataSource === "fixtures" ? "static" : "postcodes")) as DistrictLookupKind;
  if (districtLookup !== "static" && districtLookup !== "postcodes") {
    throw new Error(`DISTRICT_LOOKUP must be "static" or "postcodes", got "${districtLookup}"`);
  }
  const applicationMode = (env.APPLICATION_MODE ?? "dry-run") as ApplicationMode;
  if (!["off", "dry-run", "live"].includes(applicationMode)) {
    throw new Error(`APPLICATION_MODE must be "off", "dry-run" or "live", got "${applicationMode}"`);
  }
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? "127.0.0.1",
    allowedHosts: (env.ALLOWED_HOSTS ?? "")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean),
    dataSource,
    wpBaseUrl: env.WP_BASE_URL ?? "https://trusted-services.co.uk",
    applyUrl: env.APPLY_URL ?? "https://trusted-services.co.uk/join-us/",
    districtLookup,
    postcodesApiUrl: env.POSTCODES_API_URL ?? "https://api.postcodes.io",
    applicationMode,
    mcpSubmitKey: env.TS_MCP_SUBMIT_KEY || undefined,
  };
}
