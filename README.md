# trusted-services-mcp

A remote [MCP](https://modelcontextprotocol.io) server for [trusted-services.co.uk](https://trusted-services.co.uk).
It is read-only except for one thing: sending a trader's application. It lets AI assistants:

- **Traders:** answer "Is my trade still available in my area?", and **apply to join** by answering the same questions as the [join-us form](https://trusted-services.co.uk/join-us/), one at a time.
- **Homeowners:** answer "Who are the approved local traders for this job?"

Built in TypeScript with the official [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk), served over **Streamable HTTP** (stateless).

## Connect it to your AI assistant

The server is live at `https://trusted-services.co.uk/wp-json/ts-mcp/v1/mcp` (no sign-in, no API key). Any MCP client that supports remote Streamable HTTP servers can use it, including Claude, ChatGPT (where custom MCP servers are enabled), Cursor and VS Code. In Claude, the easiest way is the listing in Claude's Connectors Directory: <https://claude.ai/directory/connectors/trusted-services> (click **Connect**). You can also go to **Customize > Connectors > Add custom connector** and paste that URL. In Claude Code:

```sh
claude mcp add --transport http trusted-services https://trusted-services.co.uk/wp-json/ts-mcp/v1/mcp
```

- Claude Connectors Directory listing: <https://claude.ai/directory/connectors/trusted-services>
- User guide, setup for each client, example prompts and FAQs: <https://trusted-services.co.uk/mcp/>
- Privacy policy (see "Our MCP server for AI assistants"): <https://trusted-services.co.uk/privacy-policy/#ai-connector>
- Support: <https://trusted-services.co.uk/contact/>

## Privacy Policy

Lookups use only what the assistant sends for that request (a trade and a town, borough or postcode) and are not stored. Postcodes are resolved through the public postcodes.io API. Requests are rate-limited with a hashed, per-IP counter that expires within two hours. A trader application is handled exactly like one sent through the website's join form. The server cannot read the user's conversation, memory or files. Full policy, including retention and contact details: <https://trusted-services.co.uk/privacy-policy/>.

## Two ways to run it

- **WordPress plugin (recommended for production):** `wordpress/ts-mcp/` runs the same tools inside the site at `https://trusted-services.co.uk/wp-json/ts-mcp/v1/mcp`. No separate hosting, live availability is read in-process, and applications go through the real Contact Form 7 form without the reCAPTCHA workaround. See [`wordpress/ts-mcp/readme.md`](wordpress/ts-mcp/readme.md) (Turkish install steps: [`KURULUM.md`](wordpress/ts-mcp/KURULUM.md)).
- **Node server (this package):** the reference implementation, for local development, the MCP Inspector, or hosting elsewhere.

The plugin's tool definitions and catalogue (`wordpress/ts-mcp/data/`) are generated from this package (`npm run export:wp`), and a parity test runs both through a real MCP client and checks they answer the same.

## Guardrails

These are design rules, not suggestions. Any change that breaks one needs an explicit decision from the owner first.

1. **Read-only, with one exception.** Every tool only reads data and is marked `readOnlyHint: true`, except `submit_trader_application`. That tool does one thing: it sends an application to the website's own join-us form endpoint (Contact Form 7), exactly as a trader filling in the form would. It cannot create, edit or delete anything else. Any other write needs an explicit decision from the owner first.
2. **No auto-approving traders.** Sending an application approves nothing and reserves no area. The site emails the team, and every application is reviewed by a person. If the area is taken, the trader goes on the waiting list, as on the website.
3. **The trader's own answers and consent.** The assistant must ask for missing answers rather than guess, the trader must say yes to the Trader Terms/Privacy policy and to the ID/insurance/registration checks themselves, and the tool only sends after the trader confirms a read-back summary (`confirmed: true`).
4. **No charging.** The server takes no payments, creates no invoices or subscriptions, and has no payment provider credentials.
5. **WordPress stays the source of truth.** The server keeps no database of its own and stores no applications. Trades, areas, availability and trader listings come from the WordPress site. Anything cached must be short-lived and never edited locally.

The smoke test (`npm run smoke`) and `npm test` fail if any tool other than `submit_trader_application` is not marked read-only.

## Tools

| Tool | For | What it does |
| --- | --- | --- |
| `list_trades_and_areas` | Anyone | Lists the 30 trades from the `/join-us/` form and the council areas that already have service pages. |
| `check_trade_availability` | Traders | Answers `available` or `taken` for a trade in an area, with a link to apply (`/join-us/?trade=<slug>&utm_source=mcp…#apply`). Taken spots link to the same form, which puts the trader on the waiting list. |
| `find_local_traders` | Homeowners | Returns active, approved traders for a trade in an area with a link to their page, plus the `/find-a-local-pro/` request link. |
| `get_membership_details` | Traders | Price, free month, term and cancellation, what membership includes, eligibility, checks, next steps and what is not guaranteed, as stated on the public `/join-us/` and `/how-we-check-tradespeople/` pages (`src/data/membership.ts`, with the date it was checked). No network calls. |
| `get_trader_application_questions` | Traders | Lists the join-us form questions in order, with the allowed options, so the assistant can ask them one at a time. |
| `submit_trader_application` | Traders | Checks the answers, returns a summary to read back (`confirmed: false`), then sends the application (`confirmed: true`). |

Inputs are forgiving: trades accept common words ("sparky", "boiler", "drains"), and areas accept a town, London borough or postcode ("Wallington", "Merton", "SM6 8AB").

### Validation, and why it matters

The site's availability endpoint does no validation: an unknown trade or place answers "not taken". So the tools never pass raw input to it:

- **Trade** must match one of the 30 join-us trades (label, slug or alias). Otherwise the answer is `unknown_trade` with suggestions, including close spellings ("electrican" → Electrician).
- **Area** is turned into a **council district**, the same way the join form does it: a built-in list (London boroughs, areas with pages, a few certain place names such as Wallington → Sutton), then [postcodes.io](https://postcodes.io) for anything else. If the place can't be found the answer is `unknown_area`. If it matches several districts, the most likely one is used (London first, like the form) and the others are listed.
- If the site or postcodes.io doesn't answer, the result is `lookup_failed`, never `available`.

## Trader applications

`submit_trader_application` posts the same fields as the form at `/join-us/` to
`POST /wp-json/contact-form-7/v1/contact-forms/28073/feedback`. Field names, options and limits are in
`src/application/form.ts`, copied from the live form and its server rules on 2026-12-09. Like the website, it looks up the
council district and outcode for the area via postcodes.io (unless `DISTRICT_LOOKUP=static`) and fills the hidden `work_district` / `work_postcode` fields.
Applications are tagged `utm_source=mcp`, `utm_medium=ai-assistant` so the team can tell them apart in the email.

Set `APPLICATION_MODE`:

- `dry-run` (default): checks the answers and returns what would be sent. Nothing is sent.
- `live`: sends to the website.
- `off`: the two application tools are not offered.

**reCAPTCHA.** The join-us form uses reCAPTCHA v3, so a submission from a server, with no browser token, is marked as spam and
not sent. The tool reports that (`blocked_as_spam`) and gives the trader a prefilled link to the form instead. To let
MCP applications through, install `wordpress/ts-mcp-application-allowlist.php` as a must-use plugin (or add it to
ts-trader-onboarding), define a long random `TS_MCP_SUBMIT_KEY` in `wp-config.php`, and set the same value as
`TS_MCP_SUBMIT_KEY` on this server. Only requests with that key in the `X-TS-MCP-Key` header skip the spam check, and only on
form 28073. All other form rules still apply.

**Testing.** `test/application.test.ts` (part of `npm test`) runs against a fake of Contact Form 7 and postcodes.io. Do not point a test at
the live site: every successful submission emails the team as a real application.

## Data sources

Set `DATA_SOURCE`:

- `wordpress` (default): **live availability** from the site's public, read-only plugin route `GET /wp-json/ts/v1/spot?trade=<join-us label>&district=<council district>` → `{"taken": true|false}`. Trades and trader listings come from the catalogue in `src/data/catalog.ts`.
- `fixtures`: made-up sample data in `src/data/fixtures.ts`, no network calls. For development and tests.

**Trader listings are a static catalogue for now.** WordPress doesn't expose traders through any API; they only appear as content on Elementor pages like `/electrician-services/enfield/`. `catalog.ts` lists the traders named on published pages as of 9 Dec 2026 (name and page link only; phone numbers stay on the page). Update it when a page changes, or replace it with a read-only `ts/v1` listings route in the plugin, which would keep WordPress the single source of truth.

A spot counts as **taken** if the endpoint says so **or** an active, approved trader is listed on its published page. The endpoint seems to know only each trader's main trade: Plumber in Redbridge (YM Plumbing) and Painter & decorator in Merton (Mss Home Improvement) are filled, but the endpoint, and so the `/join-us/` form, show them as free (checked 9 Dec 2026). The fix belongs in the `ts` plugin; until then the catalogue covers it.

## Running locally

Requires Node 20+.

```bash
npm install
cp .env.example .env   # optional; see the file for settings
npm run dev            # or: npm run build && npm start
```

The MCP endpoint is `POST http://127.0.0.1:3000/mcp`. A health check is at `GET /healthz`.

In another terminal:

```bash
npm run smoke
```

You can also point the MCP Inspector at it: `npx @modelcontextprotocol/inspector` and connect to `http://127.0.0.1:3000/mcp` using Streamable HTTP.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `3000` | |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` when deployed. |
| `ALLOWED_HOSTS` | (none) | Comma-separated `Host` headers to accept (DNS rebinding protection). Set this when binding to `0.0.0.0`. |
| `DATA_SOURCE` | `wordpress` | `wordpress` or `fixtures`. |
| `WP_BASE_URL` | `https://trusted-services.co.uk` | |
| `APPLY_URL` | `https://trusted-services.co.uk/join-us/` | Trader application form. Tools add `?trade=<slug>#apply`, which the form uses to preselect the trade. |
| `DISTRICT_LOOKUP` | `postcodes` (`static` with fixtures) | `postcodes`: built-in list, then postcodes.io. `static`: built-in list only. |
| `POSTCODES_API_URL` | `https://api.postcodes.io` | |
| `APPLICATION_MODE` | `dry-run` | `off`, `dry-run` or `live`. See Trader applications. |
| `TS_MCP_SUBMIT_KEY` | (none) | Shared secret sent as `X-TS-MCP-Key`. Must match the site's `TS_MCP_SUBMIT_KEY`. Keep it secret. |
| `RATE_LIMIT_PER_MINUTE` | `60` | Requests to `/mcp` per client IP per minute. `0` turns it off. |
| `RATE_LIMIT_GLOBAL_PER_MINUTE` | `600` | Requests to `/mcp` across all clients per minute, protecting the website and postcodes.io. `0` turns it off. |
| `RATE_LIMIT_APPLICATIONS_PER_HOUR` | `5` | Sent (`confirmed=true`) trader applications per client IP per hour. The summary step is not counted. `0` turns it off. |
| `TRUST_PROXY` | `false` | Express `trust proxy`. Set it when running behind a proxy or load balancer (e.g. `1` for one hop), otherwise every client shares the proxy's IP and limit. |

## Rate limiting and abuse protection

`POST /mcp` is rate limited in memory (fixed one-minute windows): per client IP, globally, and a stricter hourly limit on sent trader applications. Over the limit the server answers HTTP 429 with `Retry-After`, `RateLimit-*` headers and a JSON-RPC error (code `-32029`). Limits are per instance: with more than one instance, also limit at the proxy or edge. Other protections: strict input schemas with length caps, capped result counts, timeouts on every outbound call, a 100 KB request body cap, and no contact details or internal IDs in tool output.

## Project layout

```
src/
  index.ts                         Entry point: config, data source, listen
  app.ts                           Express app, stateless Streamable HTTP endpoint at /mcp
  http/rateLimit.ts                Per-IP, global and application rate limits
  server.ts                        MCP server and tool definitions
  config.ts                        Environment config
  data/types.ts                    Read-only DataSource interface, Listing, isListable()
  data/membership.ts               Membership facts from the public site pages, with the date checked
  data/catalog.ts                  Trades, published trader listings, known districts (checked 9 Dec 2026)
  data/districts.ts                Town/postcode -> council district (built-in list + postcodes.io)
  data/wordpress.ts                GET-only client for the live spot endpoint
  data/fixtures.ts                 Sample data for development and tests
  tools/checkTradeAvailability.ts  check_trade_availability logic
  tools/findLocalTraders.ts        find_local_traders logic
  tools/resolveTrade.ts            Trade matching and suggestions
  application/                     Trader application: form fields, submitter, MCP tools
test/                              Unit and in-memory MCP tests (npm test)
scripts/smoke.ts                   Calls every tool against a running server
src/export/wordpress.ts            Builds the WordPress plugin's data files (npm run export:wp)
wordpress/ts-mcp/                  WordPress plugin: the same MCP tools inside the site (recommended)
wordpress/ts-mcp-application-allowlist.php  Only for a separately hosted Node server: lets keyed applications past reCAPTCHA
```

## Testing

```bash
npm test           # unit + in-memory MCP tests, plus plugin-vs-server parity when PHP is installed
npm run test:php   # WordPress plugin tests
npm run typecheck
npm run zip:wp     # dist/ts-mcp.zip, ready to upload to WordPress
npm run smoke      # against a running server
```

GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci`, typecheck, tests and build on Node 22 and 24, and lints and tests the WordPress plugin on PHP 7.4 and 8.3, for every pull request and every push to `main`.

Links handed out by tools carry `utm_source=mcp&utm_medium=ai-assistant` (campaign `trader-apply-link` or `membership-details`) so site analytics can attribute visits and applications.

## Contributing and security

This repository is public for reading only and does not accept outside contributions; see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Next steps

- Re-check `src/data/membership.ts` against `/join-us/` and the trader terms whenever pricing or terms change (the `/trader-terms/` page could not be fetched on 9 Dec 2026).

- Add a read-only listings route to the `ts` plugin (active, approved traders with page URLs) and switch `listListings()` to it, retiring the static catalogue.
- Make the `ts` plugin record second trades (Plumber/Redbridge, Painter & decorator/Merton) so the endpoint and join form show them as taken. Until then the WordPress plugin corrects the endpoint's answer (`TS_MCP_FIX_SPOT_ENDPOINT`).
- Install the WordPress plugin when the site is back up (see `wordpress/ts-mcp/KURULUM.md`), test in dry-run, then set `TS_MCP_APPLICATION_MODE` to `live`.
- Connect it in Claude as a custom connector and run the trader and homeowner test conversations.
