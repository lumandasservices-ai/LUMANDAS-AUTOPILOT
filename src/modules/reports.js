const { getProducts } = require('./shopify');
const { getFinancialSummary } = require('./finance');
const { getExpenses } = require('./expenses');
const { getDemand } = require('./demand');

async function generateDailyReport() {
  const [products, finance] = await Promise.all([
    getProducts(),
    getFinancialSummary()
  ]);

  const expenses = getExpenses();
  const demand = getDemand();

  const totalExpenses = expenses.reduce(
    (sum, item) => sum + Number(item.amount), 0
  );

  const pending = demand.filter(item =>
    item.status === 'Awaiting owner review'
  );

  const alerts = [];

  if (finance.totalOrders === 0) {
    alerts.push('No Shopify orders in the reporting period.');
  }

  if (pending.length > 0) {
    alerts.push('Customer opportunities awaiting owner review.');
  }

  return {
    business: "LUMANDA'S",
    generatedAt: new Date().toISOString(),
    products: {
      total: products.length,
      active: products.filter(p => p.status === 'ACTIVE').length,
      draft: products.filter(p => p.status === 'DRAFT').length
    },
    finance,
    expenses: {
      totalRecords: expenses.length,
      allTimeTotal: Number(totalExpenses.toFixed(2))
    },
    customerDemand: {
      total: demand.length,
      pendingApproval: pending.length,
      approved: demand.filter(item =>
        item.status === 'Approved for further research'
      ).length
    },
    alerts,
    controls: {
      automaticSpending: false,
      automaticPublishing: false
    }
  };
}

module.exports = { generateDailyReport };
