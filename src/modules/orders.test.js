const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildOrderSummary } = require('./orders');

const now = Date.parse('2026-12-17T12:00:00.000Z');

function makeOrder(overrides = {}) {
  return {
    id: 'gid://shopify/Order/1',
    name: '#1001',
    createdAt: '2026-12-17T10:00:00.000Z',
    cancelledAt: null,
    displayFinancialStatus: 'PAID',
    displayFulfillmentStatus: 'UNFULFILLED',
    sourceName: 'web',
    totalPriceSet: { shopMoney: { amount: '25.00', currencyCode: 'USD' } },
    lineItems: { nodes: [{
      title: 'Desk lamp',
      sku: 'LAMP-1',
      currentQuantity: 1,
      fulfillableQuantity: 1,
      vendor: 'Lumanda Supply',
      requiresShipping: true
    }] },
    fulfillments: { nodes: [] },
    ...overrides
  };
}

test('orders summary counts only Shopify-confirmed payment and tracked shipments', () => {
  const orders = [
    makeOrder(),
    makeOrder({
      id: 'gid://shopify/Order/2',
      name: '#1002',
      displayFinancialStatus: 'PENDING',
      displayFulfillmentStatus: 'FULFILLED',
      fulfillments: { nodes: [{
        status: 'SUCCESS',
        trackingInfo: [{ number: 'TRACK-1', url: 'https://carrier.example/1' }]
      }] }
    })
  ];
  const summary = buildOrderSummary(orders, { now });

  assert.equal(summary.newOrders, 2);
  assert.equal(summary.newPaidOrders, 1);
  assert.equal(summary.paidOrders, 1);
  assert.equal(summary.shippedOrders, 1);
  assert.equal(summary.unfulfilledOrders, 1);
  assert.equal(summary.alerts[0].type, 'new-paid-order');
  assert.equal(summary.orders[0].lineItems[0].vendor, 'Lumanda Supply');
});

test('Collective orders and aged paid fulfillment problems require owner review', () => {
  const order = makeOrder({
    createdAt: '2026-12-14T00:00:00.000Z',
    displayFulfillmentStatus: 'PARTIALLY_FULFILLED',
    sourceName: 'shopify_collective'
  });
  const summary = buildOrderSummary([order], { now });

  assert.equal(summary.orders[0].possibleCollective, true);
  assert.match(summary.orders[0].lineItems[0].route, /verify its integration/);
  assert.equal(summary.exceptions.length, 1);
  assert.match(summary.exceptions[0].problems[0], /remains partially_fulfilled/);
  assert.equal(summary.orders[0].hasVerifiedTracking, false);
});

test('fulfilled orders without tracking are not counted as shipped', () => {
  const summary = buildOrderSummary([makeOrder({
    displayFulfillmentStatus: 'FULFILLED',
    fulfillments: { nodes: [{ status: 'SUCCESS', trackingInfo: [] }] }
  })], { now });

  assert.equal(summary.fulfilledOrders, 1);
  assert.equal(summary.shippedOrders, 0);
});