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
| `list_trades_and_areas` | Anyone | Lists the trades and areas covered. |
| `check_trade_availability` | Traders | Returns `open`, `taken` or `unknown` for a trade in an area, plus `applyUrl` when open. |
| `find_local_traders` | Homeowners | Returns approved, published traders for a trade in an area, with profile links. |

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

## Project layout

```
src/
  index.ts           Express app, stateless Streamable HTTP endpoint at /mcp
  server.ts          MCP server and tool definitions
  config.ts          Environment config
  data/types.ts      Read-only DataSource interface
  data/fixtures.ts   Sample data for development
  data/wordpress.ts  GET-only WordPress client (endpoints still to map)
scripts/smoke.ts     Calls every tool against a running server
```

## Next steps

- Map `WordPressDataSource` to the real WordPress data and set the real `APPLY_URL`.
- Add short-lived caching for WordPress reads.
- Deploy behind HTTPS and decide on auth (public read-only vs. OAuth).
