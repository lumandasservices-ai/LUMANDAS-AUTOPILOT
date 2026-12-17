const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  createShopifyWebhookService,
  verifyHmac,
  WebhookError
} = require('./shopify-webhooks');

const secret = 'fixture-webhook-secret';

function signedInput(payload, overrides = {}) {
  const rawBody = Buffer.from(JSON.stringify(payload));
  const signature = crypto.createHmac('sha256', secret)
    .update(rawBody)
    .digest('base64');
  return {
    rawBody,
    signature,
    webhookId: 'fixture-event-1',
    topic: 'orders/paid',
    shopDomain: 'store.myshopify.com',
    ...overrides
  };
}

function makeService(t, overrides = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lumandas-webhooks-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const scheduled = [];
  const logs = [];
  const service = createShopifyWebhookService({
    file: path.join(folder, 'events.json'),
    getSecret: () => secret,
    getAllowedShopDomains: async () => ['store.myshopify.com'],
    getOrder: async id => ({
      id,
      name: '#1001',
      displayFinancialStatus: 'PAID',
      displayFulfillmentStatus: 'UNFULFILLED',
      lineItems: { nodes: [{ title: 'Desk lamp' }] },
      fulfillments: { nodes: [] }
    }),
    logger: (...args) => logs.push(args),
    schedule: (callback, delay) => scheduled.push({ callback, delay }),
    ...overrides
  });
  return { service, scheduled, logs, folder };
}

const orderPayload = {
  id: 1001,
  admin_graphql_api_id: 'gid://shopify/Order/1001',
  email: 'not-persisted@example.invalid'
};

test('webhook verifies HMAC, verifies shop, stores only a minimal event and deduplicates IDs', async t => {
  const { service, folder } = makeService(t);
  const input = signedInput(orderPayload);

  assert.equal(verifyHmac(input.rawBody, input.signature, secret), true);
  const first = await service.receive(input);
  const duplicate = await service.receive(input);

  assert.deepEqual(first, { duplicate: false, status: 'processed' });
  assert.deepEqual(duplicate, { duplicate: true, status: 'processed' });
  const saved = fs.readFileSync(path.join(folder, 'events.json'), 'utf8');
  const records = JSON.parse(saved);
  assert.equal(records.length, 1);
  assert.equal(records[0].orderSnapshot.financialStatus, 'PAID');
  assert.equal(saved.includes('not-persisted@example.invalid'), false);
});

test('webhook rejects invalid signatures and mismatched shops without storing events', async t => {
  const { service, folder } = makeService(t);
  const input = signedInput(orderPayload);

  await assert.rejects(
    service.receive({ ...input, signature: 'invalid' }),
    error => error instanceof WebhookError && error.statusCode === 401
  );
  await assert.rejects(
    service.receive(signedInput(orderPayload, { shopDomain: 'other.myshopify.com' })),
    error => error instanceof WebhookError && error.statusCode === 403
  );
  assert.equal(fs.existsSync(path.join(folder, 'events.json')), false);
});

test('failed order reads are retried and logged without persisting webhook payload', async t => {
  let reads = 0;
  const { service, scheduled, logs, folder } = makeService(t, {
    getOrder: async id => {
      reads += 1;
      if (reads === 1) throw new Error('Temporary Shopify read failure');
      return {
        id,
        name: '#1001',
        displayFinancialStatus: 'PAID',
        displayFulfillmentStatus: 'FULFILLED',
        lineItems: { nodes: [] },
        fulfillments: { nodes: [] }
      };
    }
  });

  const first = await service.receive(signedInput(orderPayload));
  assert.equal(first.status, 'retrying');
  assert.equal(scheduled.length, 1);
  assert.ok(scheduled[0].delay >= 1000);
  assert.equal(logs.length, 1);
  await scheduled[0].callback();
  assert.equal(service.list()[0].status, 'processed');
  assert.equal(service.list()[0].attempts, 2);
  assert.equal(fs.readFileSync(path.join(folder, 'events.json'), 'utf8')
    .includes('not-persisted@example.invalid'), false);
});

test('startup recovers interrupted work and terminates exhausted processing records', t => {
  const scheduled = [];
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lumandas-recovery-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'events.json');
  const recovery = createShopifyWebhookService({
    file,
    maxAttempts: 2,
    getSecret: () => secret,
    getAllowedShopDomains: async () => ['store.myshopify.com'],
    getOrder: async () => ({}),
    schedule: (callback, delay) => scheduled.push({ callback, delay })
  });
  fs.writeFileSync(file, JSON.stringify([
    { webhookId: 'retry-me', status: 'processing', attempts: 1 },
    { webhookId: 'stop-here', status: 'processing', attempts: 2 }
  ]));

  recovery.resumePending();
  const records = recovery.list();
  assert.equal(records.find(item => item.webhookId === 'retry-me').status, 'retrying');
  assert.equal(records.find(item => item.webhookId === 'stop-here').status, 'failed');
  assert.equal(scheduled.length, 1);
});
