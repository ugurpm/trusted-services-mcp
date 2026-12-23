# Trusted Services MCP (WordPress plugin)

Runs the Trusted Services MCP server inside the WordPress site, so no separate hosting is needed. AI assistants such as Claude connect to:

```
https://trusted-services.co.uk/wp-json/ts-mcp/v1/mcp
```

It offers the same six tools as the Node server in this repository, with the same names, descriptions, schemas and answers (a parity test checks this on every PR):

| Tool | What it does |
| --- | --- |
| `list_trades_and_areas` | Trades from the `/join-us/` form and areas with service pages |
| `check_trade_availability` | Whether a trade is free in an area, with an apply link (calls the ts plugin's `/ts/v1/spot` in-process) |
| `find_local_traders` | Approved, active traders for a job in an area, with links to their pages |
| `get_membership_details` | Price, term, what's included, checks, as on the public `/join-us/` page |
| `get_trader_application_questions` | The `/join-us/` form questions, in order |
| `submit_trader_application` | Sends an application through the `/join-us/` Contact Form 7 form, after a confirm step. Never approves, reserves or charges |

## Guardrails

- Read-only, apart from sending applications for the team to review. Nothing is approved, reserved or charged.
- Only active, approved listings and their page links are returned. No phone numbers, emails or internal IDs.
- Rate limited per client IP and in total; sent applications have their own hourly and daily limits.
- Applications go through the real Contact Form 7 form in-process, so every existing hook (emails, the ts onboarding plugin) runs as for a website submission. Only the browser spam check (reCAPTCHA) is skipped for that one call, because it cannot run without a browser; the rate limits and the confirm step replace it.

## Install

1. Build the zip: `npm run zip:wp` (creates `dist/ts-mcp.zip`), or zip the `wordpress/ts-mcp` folder without `tests/`.
2. WordPress admin → Plugins → Add New → Upload Plugin → choose `ts-mcp.zip` → Install → Activate.
3. Check it answers: `curl -s -X POST https://trusted-services.co.uk/wp-json/ts-mcp/v1/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
4. When happy with dry runs, turn on real applications in `wp-config.php` (see Settings).
5. Add the URL as a custom connector in Claude (Settings → Connectors → Add custom connector).

Needs WordPress 6.0+ and PHP 7.4+. Contact Form 7 and the ts-trader-onboarding plugin must be active for applications and live availability.

If a security or caching plugin blocks the REST API for visitors who aren't logged in, allow `/wp-json/ts-mcp/v1/mcp`. If the site is behind Cloudflare, set `TS_MCP_CLIENT_IP_HEADER` so limits apply per visitor, not per Cloudflare server.

The old `wordpress/ts-mcp-application-allowlist.php` snippet and `TS_MCP_SUBMIT_KEY` are only for the separately hosted Node server. With this plugin they are not needed.

## Settings (`wp-config.php`)

| Constant | Default | Notes |
| --- | --- | --- |
| `TS_MCP_APPLICATION_MODE` | `'dry-run'` | `'off'` hides the application tools, `'dry-run'` checks answers but sends nothing, `'live'` sends the form. Can also be set in wp-admin under Settings > Trusted Services MCP; the constant wins when defined. |
| `TS_MCP_RATE_LIMIT_PER_MINUTE` | `60` | Requests per client IP per minute. `0` = off. |
| `TS_MCP_RATE_LIMIT_GLOBAL_PER_MINUTE` | `600` | Requests from everyone per minute. `0` = off. |
| `TS_MCP_APPLICATIONS_PER_HOUR` | `5` | Sent applications per client IP per hour. |
| `TS_MCP_APPLICATIONS_PER_DAY` | `50` | Sent applications from everyone per day. |
| `TS_MCP_CLIENT_IP_HEADER` | (none) | e.g. `'HTTP_CF_CONNECTING_IP'` behind Cloudflare. Only set it when the proxy always sets that header. |
| `TS_MCP_FIX_SPOT_ENDPOINT` | `true` | See "Second trades" below. |
| `TS_MCP_POSTCODES_API` | `'https://api.postcodes.io'` | Place and postcode lookup, cached for a day. |

Filters: `ts_mcp_config` (all settings), `ts_mcp_listings` and `ts_mcp_trades` (catalogue), `ts_mcp_client_ip`, `ts_mcp_abilities_public`.

## Second trades show as free (ts plugin bug) and the workaround

The ts-trader-onboarding plugin's `GET /ts/v1/spot` only knows a trader's main trade. So Plumber/Redbridge (YM Plumbing, main trade Gas) answers `taken: false`, on the `/join-us/` form too.

This plugin corrects that answer: when `/ts/v1/spot` says free for a trade + district that a live trader shows on a page, or that a trader holds as an extra page (5th column of the Area pages line), it answers taken. That fixes the join form as well. Turn it off with `define( 'TS_MCP_FIX_SPOT_ENDPOINT', false );` once the ts plugin is fixed properly.

The proper fix belongs in ts-trader-onboarding: when it decides whether a spot is taken, it should match every trade an approved trader holds (main and additional trades), not only the main one. Its source is not in this repository, so that change has to be made there.

## Data

`data/tools.json` and `data/catalog.json` are generated from the Node server's sources (`npm run export:wp`). Do not edit them by hand: change `src/data/catalog.ts`, `src/data/membership.ts` or `src/application/form.ts`, then run the export. A test fails when they are out of date.

Trader listings are not in these files. `includes/Listings.php` reads them on every request from the ts-trader-onboarding plugin (Area pages setting + trader records), so adding or removing a trader never needs a new plugin version. `GET /wp-json/ts-mcp/v1/listings` returns the same public facts (business name, trade, district, page link) for the Node server.

## WordPress Abilities

On WordPress 6.9+ the four read-only tools are also registered as Abilities (`trusted-services/check-trade-availability` and so on) for WordPress's own AI features. They are kept off the MCP Adapter's default server, which needs a logged-in user anyway; return true from `ts_mcp_abilities_public` to expose them there.

## Tests

```bash
php wordpress/ts-mcp/tests/run.php     # plugin tests with small WordPress fakes
npm test                               # includes a parity test: plugin vs Node server, through a real MCP client
```
