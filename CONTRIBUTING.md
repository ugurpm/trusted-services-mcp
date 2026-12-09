# Contributing

This repository is public so people can read the code, but it is not open to outside contributions. Pull requests, issues and comments are limited to the maintainers, and unsolicited pull requests will not be merged.

If you want to suggest something, use the contact form at <https://trusted-services.co.uk/contact/>. For security problems, see [SECURITY.md](SECURITY.md).

## Rules for maintainers

- **Read-only by default.** Every tool must be marked `readOnlyHint: true`, except `submit_trader_application`. Tests and `npm run smoke` fail otherwise.
- **No approvals, no payments.** Nothing here may approve a trader, create a membership or charge anyone. The WordPress site stays the source of truth.
- **Public data only.** Tools return only what the site already publishes for customers. No emails, internal notes, documents or internal IDs.
- **No invented claims.** Membership facts come from public pages (`src/data/membership.ts`). Do not add ratings, guarantees or "verified" wording the site does not make.
- **No secrets in code or fixtures.** Use environment variables and update `.env.example`-style docs in the README.

## Workflow

1. Branch from `main`.
2. `npm ci`
3. Make the change, with tests in `test/`.
4. `npm run typecheck && npm test && npm run build`
5. Open a pull request. CI runs the same checks on Node 22 and 24.
