# Muse API v1.1 — development only

Routes are mounted at `/api/muse/v1` independently of the owner session. They require bearer tokens:
- `MUSE_READ_TOKEN`: GET products, campaigns, performance, health.
- `MUSE_WRITE_TOKEN`: POST performance.
- `MUSE_PERFORMANCE_FILE`: optional durable JSON file location (default `data/muse/performance.json`).

Do not put tokens in GitHub or logs. Do not enable external access until reviewed, tested and separately approved.

## Current safety limitations
- Product feed is intentionally empty. No supplier-approved, all-variant $7-net-profit source has been verified; publishing is never initiated by this API.
- Campaign feed is intentionally empty pending approved LMS campaigns.
- `since` is validated but no product deltas are emitted until a verified feed exists.
- Health reports `last_shopify_verification_at: null` until verification is wired.
- POST performance currently accepts exactly one video per request with an idempotency key formatted `<brand>-<video_id>-<platform>-<metrics_at>`.
- File-based persistence is suitable only for one writable server instance with persistent disk; production requires transactional storage and concurrency-safe idempotency.
- The reporting GET endpoint returns up to 500 recent reports, not yet a fully paginated dashboard.
- UTM links and Shopify order attribution are NOT implemented; do not claim attributed sales.
- No live Muse credentials, deployment, scheduling changes or spending are included.

## Tests
Run `npm test` in a local checkout with dependencies installed. Tests have been added but not executed by the GitHub connector.
