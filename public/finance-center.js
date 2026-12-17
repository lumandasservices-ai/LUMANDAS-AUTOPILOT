const financeButton = document.getElementById('load-finance');
const financeStatus = document.getElementById('finance-status');
const financeResults = document.getElementById('finance-results');

async function loadFinance() {
  financeButton.disabled = true;
  financeStatus.textContent = 'Retrieving Shopify financial data...';

  try {
    const response = await fetch('/api/finance/summary');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Financial report failed');
    }

    const report = data.summary;

    const money = value =>
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: report.currency
      }).format(Number(value));

    const rows = [
      ['Total orders', report.totalOrders],
      ['Active orders', report.activeOrders],
      ['Cancelled orders', report.cancelledOrders],
      ['Paid orders', report.paidOrders],
      ['Total order value', money(report.orderValue)],
      ['Paid order value', money(report.paidOrderValue)],
      ['Refunds', money(report.totalRefunds)],
      ['Discounts', money(report.totalDiscounts)],
      ['Net profit', 'Awaiting expense data']
    ];

    financeResults.replaceChildren();

    for (const [label, value] of rows) {
      const line = document.createElement('p');
      line.textContent = label + ': ' + value;
      financeResults.appendChild(line);
    }

    financeStatus.textContent = 'Financial report connected';
    financeStatus.className = 'online';

  } catch (error) {
    financeStatus.textContent = error.message;
    financeStatus.className = 'pending';
    financeResults.textContent = 'Financial data unavailable.';
  } finally {
    financeButton.disabled = false;
  }
}

financeButton.addEventListener('click', loadFinance);
