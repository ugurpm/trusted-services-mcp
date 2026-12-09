# trusted-services-mcp

A remote [MCP](https://modelcontextprotocol.io) server for [trusted-services.co.uk](https://trusted-services.co.uk).
It is read-only except for one thing: sending a trader's application. It lets AI assistants:

- **Traders:** answer "Is my trade still available in my area?", and **apply to join** by answering the same questions as the [join-us form](https://trusted-services.co.uk/join-us/), one at a time.
- **Homeowners:** answer "Who are the approved local traders for this job?"

Built in TypeScript with the official [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk), served over **Streamable HTTP** (stateless).

## Guardrails

These are design rules, not suggestions. Any change that breaks one needs an explicit decision from the owner first.

1. **Read-only, with one exception.** Every tool only reads data and is marked `readOnlyHint: true`, except `submit_trader_application`. That tool does one thing: it sends an application to the website's own join-us form endpoint (Contact Form 7), exactly as a trader filling in the form would. It cannot create, edit or delete anything else. Any other write needs an explicit decision from the owner first.
2. **No auto-approving traders.** Sending an application approves nothing and reserves no area. The site emails the team, and every application is reviewed by a person. If the area is taken, the trader goes on the waiting list, as on the website.
3. **The trader's own answers and consent.** The assistant must ask for missing answers rather than guess, the trader must say yes to the Trader Terms/Privacy policy and to the ID/insurance/registration checks themselves, and the tool only sends after the trader confirms a read-back summary (`confirmed: true`).
4. **No charging.** The server takes no payments, creates no invoices or subscriptions, and has no payment provider credentials.
5. **WordPress stays the source of truth.** The server keeps no database of its own and stores no applications. Trades, areas, availability and trader listings come from the WordPress site. Anything cached must be short-lived and never edited locally.

The smoke test (`npm run smoke`) and `npm run test:application` fail if any tool other than `submit_trader_application` is not marked read-only.

## Tools

| Tool | For | What it does |
| --- | --- | --- |
| `list_trades_and_areas` | Anyone | Lists the trades and areas covered. |
| `check_trade_availability` | Traders | Returns `open`, `taken` or `unknown` for a trade in an area, plus `applyUrl` when open. |
| `find_local_traders` | Homeowners | Returns approved, published traders for a trade in an area, with profile links. |
| `get_trader_application_questions` | Traders | Lists the join-us form questions in order, with the allowed options, so the assistant can ask them one at a time. |
| `submit_trader_application` | Traders | Checks the answers, returns a summary to read back (`confirmed: false`), then sends the application (`confirmed: true`). |

## Trader applications

`submit_trader_application` posts the same fields as the form at `/join-us/` to
`POST /wp-json/contact-form-7/v1/contact-forms/28073/feedback`. Field names, options and limits are in
`src/application/form.ts`, copied from the live form and its server rules on 2026-12-09. Like the website, it looks up the
council district and outcode for the area via postcodes.io and fills the hidden `work_district` / `work_postcode` fields.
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

**Testing.** `npm run test:application` runs against a local mock of Contact Form 7 and postcodes.io. Do not point a test at
the live site: every successful submission emails the team as a real application.

## Data sources

Set `DATA_SOURCE`:

- `fixtures` (default): made-up sample data in `src/data/fixtures.ts`, for development. It does **not** reflect the live site.
- `wordpress`: reads from the live site via `src/data/wordpress.ts`. **Not mapped yet.** The methods throw until we confirm how trades, areas, slot status and traders are stored in WordPress.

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
| `DATA_SOURCE` | `fixtures` | `fixtures` or `wordpress`. |
| `WP_BASE_URL` | `https://trusted-services.co.uk` | |
| `APPLY_URL` | `https://trusted-services.co.uk/` | Placeholder. Set to the real trader application page. |
| `APPLICATION_MODE` | `dry-run` | `off`, `dry-run` or `live`. See Trader applications. |
| `TS_MCP_SUBMIT_KEY` | (none) | Shared secret sent as `X-TS-MCP-Key`. Must match the site's `TS_MCP_SUBMIT_KEY`. Keep it secret. |
| `JOIN_URL` | `https://trusted-services.co.uk/join-us/` | Used for the prefilled fallback link. |
| `POSTCODES_API` | `https://api.postcodes.io` | Area to district lookup. Empty to turn off. |

## Project layout

```
src/
  index.ts           Express app, stateless Streamable HTTP endpoint at /mcp
  server.ts          MCP server and tool definitions
  config.ts          Environment config
  data/types.ts      Read-only DataSource interface
  data/fixtures.ts   Sample data for development
  data/wordpress.ts  GET-only WordPress client (endpoints still to map)
  application/       Trader application: form fields, submitter, MCP tools
scripts/smoke.ts     Calls every read-only tool against a running server
scripts/test-application.ts  Offline tests for the application tools (mock site)
wordpress/           Site-side snippet that lets keyed MCP applications past reCAPTCHA
```

## Next steps

- Map `WordPressDataSource` to the real WordPress data and set the real `APPLY_URL`.
- Add short-lived caching for WordPress reads.
- Deploy behind HTTPS and decide on auth (public read-only vs. OAuth).
- Install the reCAPTCHA allowlist snippet on the site, set `TS_MCP_SUBMIT_KEY` on both sides, then switch `APPLICATION_MODE=live`.
- Consider rate limiting `submit_trader_application` per client once the server is public.
