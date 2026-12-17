const { getOrders } = require('./shopify');

async function getOrderSummary() {
  const orders = await getOrders();

  const active = orders.filter(o => !o.cancelledAt);

  const fulfilled = active.filter(o =>
    o.displayFulfillmentStatus === 'FULFILLED'
  );

  const unfulfilled = active.filter(o =>
    o.displayFulfillmentStatus === 'UNFULFILLED'
  );

  const partial = active.filter(o =>
    o.displayFulfillmentStatus === 'PARTIALLY_FULFILLED'
  );

  return {
    totalOrders: orders.length,
    activeOrders: active.length,
    cancelledOrders: orders.length - active.length,
    fulfilledOrders: fulfilled.length,
    unfulfilledOrders: unfulfilled.length,
    partiallyFulfilledOrders: partial.length,
    otherFulfillmentStatuses:
      active.length - fulfilled.length -
      unfulfilled.length - partial.length,
    paidOrders: active.filter(o =>
      o.displayFinancialStatus === 'PAID'
    ).length,
    orders: orders.map(o => ({
      id: o.id,
      name: o.name,
      date: o.createdAt,
      paymentStatus: o.displayFinancialStatus,
      fulfillmentStatus: o.displayFulfillmentStatus,
      cancelled: Boolean(o.cancelledAt),
      amount: o.totalPriceSet?.shopMoney?.amount,
      currency: o.totalPriceSet?.shopMoney?.currencyCode
    })),
    updatedAt: new Date().toISOString()
  };
}

module.exports = { getOrderSummary };
