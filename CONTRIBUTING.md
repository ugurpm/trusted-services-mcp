# Contributing

Thanks for helping. This server is small on purpose, so changes should keep it that way.

## Ground rules

- **Read-only by default.** Every tool must be marked `readOnlyHint: true`, except `submit_trader_application`. Tests and `npm run smoke` fail otherwise.
- **No approvals, no payments.** Nothing here may approve a trader, create a membership or charge anyone. The WordPress site stays the source of truth.
- **Public data only.** Tools return only what the site already publishes for customers. No emails, internal notes, documents or internal IDs.
- **No invented claims.** Membership facts come from public pages (`src/data/membership.ts`). Do not add ratings, guarantees or "verified" wording the site does not make.
- **No secrets in code or fixtures.** Use environment variables and update `.env.example`-style docs in the README.

## Workflow

1. Fork, then branch from `main`.
2. `npm ci`
3. Make the change, with tests in `test/`.
4. `npm run typecheck && npm test && npm run build`
5. Open a pull request. CI runs the same checks on Node 22 and 24.

Keep pull requests focused on one change and explain why it is needed.

## Reporting security issues

See [SECURITY.md](SECURITY.md). Please do not use public issues for them.
