import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { FixtureDataSource } from "./data/fixtures.js";
import { WordPressDataSource } from "./data/wordpress.js";
import { DataSource } from "./data/types.js";
import { ChainedDistrictResolver, DistrictResolver, PostcodesIoResolver, StaticDistrictResolver } from "./data/districts.js";

const config = loadConfig();

const dataSource: DataSource =
  config.dataSource === "wordpress" ? new WordPressDataSource(config.wpBaseUrl) : new FixtureDataSource();

const districts: DistrictResolver =
  config.districtLookup === "postcodes"
    ? new ChainedDistrictResolver([new StaticDistrictResolver(), new PostcodesIoResolver(config.postcodesApiUrl)])
    : new StaticDistrictResolver();

const app = createApp({ config, dataSource, districts });

app.listen(config.port, config.host, () => {
  const rl = config.rateLimit;
  console.log(
    `trusted-services MCP listening on http://${config.host}:${config.port}/mcp ` +
      `(data: ${config.dataSource}, applications: ${config.applicationMode}, ` +
      `rate limit: ${rl.perIpPerMinute}/min per IP, ${rl.globalPerMinute}/min total, ${rl.applicationsPerIpPerHour} applications/hour per IP)`,
  );
});
