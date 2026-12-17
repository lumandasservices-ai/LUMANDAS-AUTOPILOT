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

### Owner password recovery

This workspace has no verified owner email address or email delivery
integration, so email reset links are unavailable. To recover locally, open an
interactive Codespaces terminal at the workspace root and run
`npm run reset-owner-password`. Enter and confirm the new password at the
hidden prompts; do not pass it as a command argument or pipe it into the
command. Recovery verifies the workspace and existing owner record, preserves
the owner account and other application data, updates the password using the
existing scrypt format, and rotates the local session signing key. Existing
sessions are invalidated by a session-version check on the next request,
including when `SESSION_SECRET` is configured. The command never displays or
logs the password or stored hash.

### Product repair plan

The owner-only Shopify audit can prepare a local, persistent proposal for each
flagged product. Priorities are prices first, then images, descriptions,
inventory, and listing/channel review. A price recommendation never invents a
price; the owner must verify costs and margin. Shopify vendor labels are not
verified supplier records. Approving a repair proposal records owner consent
only and does not change Shopify, publish a listing, place an order, or spend
money. The pending queue is stored in ignored `data/product-repair-plan.json`.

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

## Orders and webhooks

Order history and line items require the Shopify `read_orders` scope; product
vendor labels require `read_products`. Shopify may restrict historical orders
to the most recent 60 days unless `read_all_orders` is requested and approved.
The dashboard reports only orders Shopify returns, and reports a shipment only
when Shopify returns a successful fulfillment with tracking evidence.

Shopify webhooks use the app's `SHOPIFY_CLIENT_SECRET` for HMAC verification;
the secret and raw webhook bodies are never stored. In the owner dashboard,
refresh Orders to see the generated HTTPS endpoint and required topics. Add
`orders/create`, `orders/paid`, `orders/cancelled`, `orders/updated`,
`fulfillments/create`, and `fulfillments/update` in the Shopify Dev Dashboard
for Admin API version `2026-10`. The exact endpoint is
`https://<public-codespace-or-deployment-host>/webhooks/shopify`.
The Codespaces forwarded port must be reachable by Shopify; use a public
forwarded port only if the owner accepts that exposure, otherwise configure a
stable HTTPS deployment URL and ensure the request reaches this app.

Webhook records contain only event IDs, topics, order IDs, processing states,
and a minimal Shopify-verified order snapshot. Duplicate IDs are ignored;
temporary processing failures retry with bounded backoff and are logged in
ignored `logs/errors.log`. Shopify Collective and vendor names are treated as
routing clues only; verify the installed integration and assigned fulfillment
service before taking manual action. This app never places supplier orders,
issues refunds, or marks orders fulfilled.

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
