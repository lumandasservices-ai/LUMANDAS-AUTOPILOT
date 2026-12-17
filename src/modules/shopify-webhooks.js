const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEFAULT_FILE = path.resolve(__dirname, '../../data/shopify-webhooks.json');
const SUPPORTED_TOPICS = new Set([
  'orders/create',
  'orders/paid',
  'orders/cancelled',
  'orders/updated',
  'fulfillments/create',
  'fulfillments/update'
]);

class WebhookError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'WebhookError';
    this.statusCode = statusCode;
  }
}

function verifyHmac(rawBody, signature, secret) {
  if (!Buffer.isBuffer(rawBody) || typeof secret !== 'string' ||
      !secret || typeof signature !== 'string' ||
      !/^[A-Za-z0-9+/]{43}=$/.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret)
    .update(rawBody)
    .digest();
  const supplied = Buffer.from(signature, 'base64');
  return supplied.length === expected.length &&
    crypto.timingSafeEqual(supplied, expected);
}

function normalizeShopDomain(domain) {
  return typeof domain === 'string'
    ? domain.trim().toLowerCase().replace(/\.$/, '')
    : '';
}

function getOrderId(payload, topic) {
  const graphId = payload.admin_graphql_api_id ||
    (topic.startsWith('orders/') ? payload.admin_graphql_api_id : null);
  if (typeof graphId === 'string' &&
      /^gid:\/\/shopify\/Order\/\d+$/.test(graphId)) return graphId;

  const numericId = topic.startsWith('fulfillments/')
    ? payload.order_id
    : payload.id;
  if (/^\d+$/.test(String(numericId || ''))) {
    return `gid://shopify/Order/${numericId}`;
  }
  throw new WebhookError('Webhook does not contain a valid order reference.');
}

function createShopifyWebhookService({
  file = DEFAULT_FILE,
  getSecret = () => process.env.SHOPIFY_CLIENT_SECRET,
  getAllowedShopDomains,
  getOrder,
  logger = () => {},
  maxAttempts = 5,
  backgroundProcessing = false,
  schedule = (callback, delay) => {
    const timer = setTimeout(callback, delay);
    timer.unref?.();
  }
}) {
  let receiveChain = Promise.resolve();
  const processing = new Set();
  const scheduledRetries = new Set();

  function readAll() {
    if (!fs.existsSync(file)) return [];
    const events = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(events)) throw new Error('Webhook event store is invalid.');
    return events;
  }

  function writeAll(events) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(events, null, 2), {
        mode: 0o600,
        flag: 'wx'
      });
      fs.renameSync(temporary, file);
      fs.chmodSync(file, 0o600);
    } catch (error) {
      try {
        fs.unlinkSync(temporary);
      } catch {
        // Cleanup is best effort; never replace the original storage error.
      }
      throw error;
    }
  }

  function scheduleRetry(event, delayOverride) {
    if (event.attempts >= maxAttempts || scheduledRetries.has(event.webhookId) ||
        processing.has(event.webhookId)) return;
    const delay = delayOverride ??
      Math.min(1000 * (2 ** Math.max(0, event.attempts - 1)), 300000);
    scheduledRetries.add(event.webhookId);
    schedule(() => {
      scheduledRetries.delete(event.webhookId);
      processEvent(event.webhookId).catch(error =>
        logger(error, { method: 'SHOPIFY_WEBHOOK', path: '/webhooks/shopify' })
      );
    }, delay);
  }

  async function processEvent(webhookId) {
    const events = readAll();
    const event = events.find(item => item.webhookId === webhookId);
    if (!event || !['pending', 'retrying', 'processing'].includes(event.status)) {
      return event || null;
    }
    if (processing.has(webhookId)) return event;

    processing.add(webhookId);
    let result;
    try {
      event.status = 'processing';
      event.attempts += 1;
      event.updatedAt = new Date().toISOString();
      writeAll(events);

      try {
        const order = await getOrder(event.orderId);
        event.status = 'processed';
        event.processedAt = new Date().toISOString();
        event.orderSnapshot = {
          id: order.id,
          name: order.name,
          financialStatus: order.displayFinancialStatus || 'UNKNOWN',
          fulfillmentStatus: order.displayFulfillmentStatus || 'UNKNOWN',
          cancelled: Boolean(order.cancelledAt),
          lineItemCount: order.lineItems?.nodes?.length || 0,
          fulfillmentCount: Array.isArray(order.fulfillments)
            ? order.fulfillments.length
            : order.fulfillments?.nodes?.length || 0
        };
        delete event.lastError;
        delete event.nextAttemptAt;
      } catch (error) {
        event.status = event.attempts < maxAttempts ? 'retrying' : 'failed';
        event.lastError = String(error?.message || 'Order verification failed')
          .replace(/(shpat_|shpca_|Bearer\s+)[A-Za-z0-9._-]+/gi, '[redacted]')
          .slice(0, 300);
        event.nextAttemptAt = event.status === 'retrying'
          ? new Date(Date.now() + Math.min(1000 * (2 ** (event.attempts - 1)), 300000)).toISOString()
          : null;
        logger(error, { method: 'SHOPIFY_WEBHOOK', path: '/webhooks/shopify' });
      }

      event.updatedAt = new Date().toISOString();
      writeAll(events);
      result = event;
    } finally {
      processing.delete(webhookId);
    }
    if (result.status === 'retrying') scheduleRetry(result);
    return result;
  }

  async function receiveOne({ rawBody, signature, webhookId, topic, shopDomain }) {
    const secret = getSecret();
    if (!secret) throw new WebhookError('Webhook verification is not configured.', 503);
    if (!verifyHmac(rawBody, signature, secret)) {
      throw new WebhookError('Invalid Shopify webhook signature.', 401);
    }

    if (typeof webhookId !== 'string' || webhookId.length > 128 ||
        !webhookId.trim()) {
      throw new WebhookError('Missing Shopify webhook event ID.');
    }
    const normalizedTopic = String(topic || '').toLowerCase();
    if (!SUPPORTED_TOPICS.has(normalizedTopic)) {
      throw new WebhookError('Unsupported Shopify webhook topic.');
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new WebhookError('Invalid Shopify webhook JSON.');
    }
    const orderId = getOrderId(payload, normalizedTopic);
    if (typeof getAllowedShopDomains !== 'function') {
      throw new WebhookError('Shopify webhook store verification is not configured.', 503);
    }
    const allowed = await getAllowedShopDomains();
    const normalizedDomain = normalizeShopDomain(shopDomain);
    const allowedDomains = new Set((allowed || []).map(normalizeShopDomain));
    if (!normalizedDomain || !allowedDomains.has(normalizedDomain)) {
      throw new WebhookError('Webhook shop does not match the connected Shopify store.', 403);
    }

    const events = readAll();
    const existing = events.find(item => item.webhookId === webhookId);
    if (existing) {
      if (['pending', 'retrying', 'processing'].includes(existing.status)) {
        scheduleRetry(existing);
      }
      return { duplicate: true, status: existing.status };
    }

    const event = {
      webhookId,
      topic: normalizedTopic,
      shopDomain: normalizedDomain,
      orderId,
      receivedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'pending',
      attempts: 0
    };
    writeAll([...events, event]);
    if (backgroundProcessing) scheduleRetry(event, 0);
    else await processEvent(webhookId);
    const saved = readAll().find(item => item.webhookId === webhookId);
    return { duplicate: false, status: saved.status };
  }

  function receive(input) {
    const result = receiveChain.then(() => receiveOne(input));
    receiveChain = result.catch(() => {});
    return result;
  }

  function resumePending() {
    const events = readAll();
    let changed = false;
    for (const event of events) {
      if (event.status === 'processing') {
        event.status = event.attempts >= maxAttempts ? 'failed' : 'retrying';
        event.lastError = 'Processing was interrupted by a server restart.';
        event.updatedAt = new Date().toISOString();
        changed = true;
      }
    }
    if (changed) writeAll(events);

    for (const event of events) {
      if (['pending', 'retrying', 'processing'].includes(event.status)) {
        scheduleRetry(event);
      }
    }
  }

  return { receive, list: readAll, processEvent, resumePending };
}

module.exports = {
  createShopifyWebhookService,
  verifyHmac,
  WebhookError,
  SUPPORTED_TOPICS
};
