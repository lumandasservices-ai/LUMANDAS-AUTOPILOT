# LUMANDA'S AUTOPILOT AI

Owner-operated Shopify business dashboard. It supports product discovery,
catalog editing and audits, inventory monitoring, pricing suggestions, customer
demand research, marketing drafts, orders, financial summaries, and daily
reports.

## Setup

Requirements: Node.js 20 or newer and npm.

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and add the Shopify app client ID and secret.
   Add `PARALLEL_API_KEY` only when you intend to run product discovery,
   supplier/competitor research, or Customer Hunter; those requests may use
   paid API credits.
3. Create the private owner account by running `npm run setup-owner` and
   providing a password of at least 12 characters on standard input. The
   account hash and session key are stored in the ignored `data/auth/`
   directory with private file permissions.
4. Start the server with `npm start`.

The Shopify app must be granted the Admin API scopes needed by the enabled
features: `read_products`, `read_orders`, and `read_publications` for dashboard
reads, plus `write_products` and `write_publications` for owner-approved
product edits and publication. After changing app scopes, update the app's
configuration and restart this server so it obtains a token with the new
scopes before testing again. In particular, catalog
queries that show Online Store publication status require `read_publications`.

The exact startup command is `npm start` (equivalent to `node src/index.js`).
The app listens on port 3000 by default; set `PORT` to change it. Use the
workspace's HTTPS-forwarded port for browser login because the session cookie
is secure-only.

## Safety and approvals

Shopify credentials are read from environment variables and must not be
committed. Shopify product edits can save title and description changes;
variant price changes are queued for a separate owner approval. Individual or
bulk product publications are also queued, and only the explicit approval
action applies a live change. Automatic publishing and spending remain off.

Research and customer searches are user-triggered and can consume API credits.
Marketing content is created as a draft only; this app does not send messages
or place orders. Inventory monitoring and reports are read-only with respect
to Shopify. Application errors are recorded in the ignored `logs/errors.log`.

## Tests

Run the unit tests with `npm test`.
