# LUMANDA'S AUTOPILOT AI

Owner-operated Shopify business dashboard. It supports product discovery,
catalog editing and audits, inventory monitoring, pricing suggestions, customer
demand research, marketing drafts, orders, financial summaries, and daily
reports.

## Setup

Requirements: Node.js 20 or newer and npm.

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `SHOPIFY_SHOP_DOMAIN` to the store's
   `.myshopify.com` domain, along with the Shopify app client ID and secret.
   `SESSION_SECRET` is optional when using the locally generated key in
   `data/auth/session.key`; if set, use at least 32 characters. Add
   `PARALLEL_API_KEY` only when you intend to run product discovery,
   supplier/competitor research, or Customer Hunter; those requests may use
   paid API credits.
3. Create the private owner account by running `npm run setup-owner` and
   providing a password of at least 12 characters on standard input. The
   account hash and session key are stored in the ignored `data/auth/`
   directory with private file permissions.
4. Start the server with `npm start`.

The Shopify app needs `read_products`, `read_orders`, and `read_publications`
for dashboard reads, plus `write_products` and `write_publications` for
owner-approved product edits and publication. Product queries showing Online
Store publication status require `read_publications`.

This app uses Shopify's client-credentials grant, not a browser OAuth
redirect/callback. Tokens inherit the scopes approved for the app installation.
When adding scopes to a Dev Dashboard app version, release that version, open
the installed app in the target store's Shopify Admin, and approve the access
update when prompted. Restart this server afterward so it requests a token
with the updated grants. For this catalog error, `read_publications` is the
minimum required scope; approve the write scopes too only if you intend to use
the owner-approved editing and publishing actions.

The owner-only **Reconnect Shopify** control in Shopify Management opens the
store's Shopify Admin Apps page. Open this app there and approve the scope
update, then return to the dashboard and choose **Verify Shopify Access**.
Verification refreshes the in-memory client-credentials token, checks the
granted scopes, and tests product and order reads. Tokens are never written to
disk or returned to the browser.

The dashboard reports both the configured store domain and the canonical
domain returned by Shopify. Confirm they identify the intended store before
using catalog or order data. This app's same-organization client-credentials
grant does not use a browser OAuth callback, so it does not require `APP_URL`
or OAuth state handling.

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
