const { getOrders } = require('./shopify');

function buildOrderSummary(orders, {
  now = Date.now(),
  newOrderWindowHours = 24,
  fulfillmentAlertAfterHours = 48
} = {}) {
  const asNodes = value => Array.isArray(value) ? value : value?.nodes || [];
  const active = orders.filter(order => !order.cancelledAt);
  const recent = order => {
    const created = Date.parse(order.createdAt || '');
    return Number.isFinite(created) && created <= now &&
      now - created <= newOrderWindowHours * 60 * 60 * 1000;
  };
  const isPaid = order => order.displayFinancialStatus === 'PAID';
  const hasTracking = order => asNodes(order.fulfillments)
    .some(fulfillment => fulfillment.status === 'SUCCESS' &&
      (fulfillment.trackingInfo || []).some(info => info.number || info.url));
  const routeFor = (order, item) => {
    const vendor = item.vendor || item.variant?.product?.vendor || null;
    const collective = /collective/i.test(order.sourceName || '');
    return {
      vendor,
      possibleCollective: collective,
      route: collective
        ? 'Possible Shopify Collective order; verify its integration and assigned fulfillment before routing.'
        : vendor
          ? 'Vendor label found; supplier service and automatic routing are unverified. Owner must confirm.'
          : 'No vendor label; supplier and fulfillment route require owner verification.'
    };
  };

  const exceptions = [];
  const alerts = [];
  const newPaid = active.filter(order => isPaid(order) && recent(order));

  for (const order of orders) {
    const status = order.displayFulfillmentStatus || 'UNKNOWN';
    const paid = isPaid(order);
    const created = Date.parse(order.createdAt || '');
    const aged = Number.isFinite(created) &&
      now - created > fulfillmentAlertAfterHours * 60 * 60 * 1000;
    const problems = [];

    if (status === 'ON_HOLD' || status === 'INCOMPLETE') {
      problems.push(`Fulfillment status ${status}`);
    }
    if (paid && aged &&
        ['UNFULFILLED', 'PARTIALLY_FULFILLED'].includes(status)) {
      problems.push(`Paid order remains ${status.toLowerCase()} beyond ${fulfillmentAlertAfterHours} hours`);
    }
    if (order.cancelledAt && paid) {
      problems.push('Cancelled order still reports paid; verify refund state');
    }
    if (problems.length) {
      exceptions.push({ orderId: order.id, name: order.name, problems });
      alerts.push({ type: 'fulfillment-problem', orderId: order.id, name: order.name, message: problems.join('; ') });
    }
  }

  for (const order of newPaid) {
    alerts.push({
      type: 'new-paid-order',
      orderId: order.id,
      name: order.name,
      message: 'Shopify confirms this recent order is paid; owner review required for supplier routing.'
    });
  }

  return {
    totalOrders: orders.length,
    activeOrders: active.length,
    cancelledOrders: orders.length - active.length,
    newOrders: active.filter(recent).length,
    newPaidOrders: newPaid.length,
    paidOrders: active.filter(isPaid).length,
    fulfilledOrders: active.filter(order =>
      order.displayFulfillmentStatus === 'FULFILLED'
    ).length,
    shippedOrders: active.filter(hasTracking).length,
    unfulfilledOrders: active.filter(order =>
      order.displayFulfillmentStatus === 'UNFULFILLED'
    ).length,
    partiallyFulfilledOrders: active.filter(order =>
      order.displayFulfillmentStatus === 'PARTIALLY_FULFILLED'
    ).length,
    exceptionCount: exceptions.length,
    exceptions,
    alerts,
    orders: orders.map(order => ({
      id: order.id,
      name: order.name,
      date: order.createdAt,
      updatedAt: order.updatedAt,
      paymentStatus: order.displayFinancialStatus || 'UNKNOWN',
      fulfillmentStatus: order.displayFulfillmentStatus || 'UNKNOWN',
      cancelled: Boolean(order.cancelledAt),
      sourceName: order.sourceName || 'Unknown',
      possibleCollective: /collective/i.test(order.sourceName || ''),
      amount: order.totalPriceSet?.shopMoney?.amount,
      currency: order.totalPriceSet?.shopMoney?.currencyCode,
      lineItems: asNodes(order.lineItems).map(item => ({
        title: item.title,
        sku: item.sku,
        quantity: item.currentQuantity ?? item.quantity,
        fulfillableQuantity: item.fulfillableQuantity,
        requiresShipping: item.requiresShipping,
        ...routeFor(order, item)
      })),
      fulfillments: asNodes(order.fulfillments).map(fulfillment => ({
        status: fulfillment.status,
        createdAt: fulfillment.createdAt,
        trackingInfo: fulfillment.trackingInfo || []
      })),
      hasVerifiedTracking: hasTracking(order)
    })),
    updatedAt: new Date(now).toISOString()
  };
}

async function getOrderSummary(options) {
  return buildOrderSummary(await getOrders(), options);
}

module.exports = { getOrderSummary, buildOrderSummary };
