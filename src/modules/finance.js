const { getOrders } = require('./shopify');

async function getFinancialSummary() {
  const orders = await getOrders();
  const active = orders.filter(o => !o.cancelledAt);

  const sum = (items, field) =>
    items.reduce((total, order) =>
      total + Number(order[field]?.shopMoney?.amount || 0), 0);

  const paid = active.filter(o =>
    o.displayFinancialStatus === 'PAID');

  return {
    reportingPeriod: 'Last 60 days',
    totalOrders: orders.length,
    activeOrders: active.length,
    cancelledOrders: orders.length - active.length,
    paidOrders: paid.length,
    orderValue: sum(active, 'totalPriceSet').toFixed(2),
    paidOrderValue: sum(paid, 'totalPriceSet').toFixed(2),
    totalRefunds: sum(orders, 'totalRefundedSet').toFixed(2),
    totalDiscounts: sum(active, 'totalDiscountsSet').toFixed(2),
    currency: orders[0]?.totalPriceSet?.shopMoney?.currencyCode || 'USD',
    netProfit: null,
    profitStatus: 'Supplier costs, fees and expenses required',
    updatedAt: new Date().toISOString()
  };
}

module.exports = { getFinancialSummary };
