export type DataSourceKind = "fixtures" | "wordpress";

export interface Config {
  port: number;
  host: string;
  allowedHosts: string[];
  dataSource: DataSourceKind;
  wpBaseUrl: string;
  applyUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataSource = (env.DATA_SOURCE ?? "fixtures") as DataSourceKind;
  if (dataSource !== "fixtures" && dataSource !== "wordpress") {
    throw new Error(`DATA_SOURCE must be "fixtures" or "wordpress", got "${dataSource}"`);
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
    applyUrl: env.APPLY_URL ?? "https://trusted-services.co.uk/",
  };
}
