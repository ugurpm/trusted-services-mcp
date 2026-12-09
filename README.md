# trusted-services-mcp

A **read-only** remote [MCP](https://modelcontextprotocol.io) server for [trusted-services.co.uk](https://trusted-services.co.uk).
It lets AI assistants answer two questions:

- **Traders:** "Is my trade still available in my area?" If it is, the answer includes a link to apply on the website.
- **Homeowners:** "Who are the approved local traders for this job?"

Built in TypeScript with the official [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk), served over **Streamable HTTP** (stateless).

## Guardrails

These are design rules, not suggestions. Any change that breaks one needs an explicit decision from the owner first.

1. **Read-only.** Every tool only reads data and is marked `readOnlyHint: true`. The server never creates, edits or deletes anything. The WordPress client only makes `GET` requests and must never hold write-capable credentials.
2. **No auto-approving traders.** The server can say a trade/area slot is open and link to the application page. It cannot reserve a slot, submit an application, or approve or reject a trader. Every application is reviewed by a person on the website.
3. **No charging.** The server takes no payments, creates no invoices or subscriptions, and has no payment provider credentials.
4. **WordPress stays the source of truth.** The server keeps no database of its own. Trades, areas, availability and trader listings come from the WordPress site. Anything cached must be short-lived and never edited locally.

The smoke test (`npm run smoke`) fails if any tool is not marked read-only.

## Tools

| Tool | For | What it does |
| --- | --- | --- |
| `list_trades_and_areas` | Anyone | Lists the 30 trades from the `/join-us/` form and the council areas that already have service pages. |
| `check_trade_availability` | Traders | Answers `available` or `taken` for a trade in an area, with a link to apply (`/join-us/?trade=<slug>#apply`). Taken spots link to the same form, which puts the trader on the waiting list. |
| `find_local_traders` | Homeowners | Returns active, approved traders for a trade in an area with a link to their page, plus the `/find-a-local-pro/` request link. |

Inputs are forgiving: trades accept common words ("sparky", "boiler", "drains"), and areas accept a town, London borough or postcode ("Wallington", "Merton", "SM6 8AB").

### Validation, and why it matters

The site's availability endpoint does no validation: an unknown trade or place answers "not taken". So the tools never pass raw input to it:

- **Trade** must match one of the 30 join-us trades (label, slug or alias). Otherwise the answer is `unknown_trade` with suggestions, including close spellings ("electrican" → Electrician).
- **Area** is turned into a **council district**, the same way the join form does it: a built-in list (London boroughs, areas with pages, a few certain place names such as Wallington → Sutton), then [postcodes.io](https://postcodes.io) for anything else. If the place can't be found the answer is `unknown_area`. If it matches several districts, the most likely one is used (London first, like the form) and the others are listed.
- If the site or postcodes.io doesn't answer, the result is `lookup_failed`, never `available`.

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

## Project layout

```
src/
  index.ts                         Express app, stateless Streamable HTTP endpoint at /mcp
  server.ts                        MCP server and tool definitions
  config.ts                        Environment config
  data/types.ts                    Read-only DataSource interface, Listing, isListable()
  data/catalog.ts                  Trades, published trader listings, known districts (checked 9 Dec 2026)
  data/districts.ts                Town/postcode -> council district (built-in list + postcodes.io)
  data/wordpress.ts                GET-only client for the live spot endpoint
  data/fixtures.ts                 Sample data for development and tests
  tools/checkTradeAvailability.ts  check_trade_availability logic
  tools/findLocalTraders.ts        find_local_traders logic
  tools/resolveTrade.ts            Trade matching and suggestions
test/                              Unit and in-memory MCP tests (npm test)
scripts/smoke.ts                   Calls every tool against a running server
```

## Testing

```bash
npm test           # unit + in-memory MCP tests, no network
npm run typecheck
npm run smoke      # against a running server
```

## Next steps

- Add a read-only listings route to the `ts` plugin (active, approved traders with page URLs) and switch `listListings()` to it, retiring the static catalogue.
- Make the `ts` plugin record second trades (Plumber/Redbridge, Painter & decorator/Merton) so the endpoint and join form show them as taken.
- Add short-lived caching for spot and postcodes.io reads.
- Deploy behind HTTPS and decide on auth (public read-only vs. OAuth).
