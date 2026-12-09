# Security policy

## Reporting a vulnerability

Please do not open a public issue for security problems.

Report them privately through GitHub: open the **Security** tab of this repository and choose **Report a vulnerability**. If that is not available, use the contact form at <https://trusted-services.co.uk/contact/> and ask for a security contact.

Please include what you found, how to reproduce it, and what an attacker could do with it. We aim to reply within 5 working days.

## Scope

In scope:

- This MCP server (`src/`), its tools and HTTP endpoint.
- The WordPress snippet in `wordpress/`.

Especially interesting:

- Any way to get private trader or applicant data (emails, internal notes, documents, unpublished or unapproved profiles) out of the tools.
- Any way to approve a trader, take a payment, or change site data through the server. Only `submit_trader_application` may write, and it only sends the public join-us form.
- Bypassing rate limits, the request size cap, or the application submit key.
- Tool output that lets listing or form content act as instructions to the assistant.

Out of scope: the main trusted-services.co.uk website itself, denial of service by volume, and reports from automated scanners with no working proof.

## Secrets

The repository holds no secrets. All configuration comes from environment variables (see the README). If you find a credential in this repository or its history, report it as above.
