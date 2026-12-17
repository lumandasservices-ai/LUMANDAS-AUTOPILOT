const reportButton = document.getElementById('generate-report');
const reportStatus = document.getElementById('report-status');
const reportResults = document.getElementById('daily-report-results');

reportButton.addEventListener('click', async () => {
  reportButton.disabled = true;
  reportStatus.textContent = 'Generating business report...';

  try {
    const response = await fetch('/api/reports/daily');
    const data = await response.json();

    if (!data.success) throw new Error(data.error);

    const r = data.report;

    const rows = [
      ['Report generated', new Date(r.generatedAt).toLocaleString()],
      ['Total products', r.products.total],
      ['Active products', r.products.active],
      ['Draft products', r.products.draft],
      ['Orders (60 days)', r.finance.totalOrders],
      ['Paid orders', r.finance.paidOrders],
      ['Paid order value', r.finance.currency + ' ' + r.finance.paidOrderValue],
      ['Refunds', r.finance.currency + ' ' + r.finance.totalRefunds],
      ['Recorded expenses (all time)', '$' + r.expenses.allTimeTotal.toFixed(2)],
      ['Customer opportunities', r.customerDemand.total],
      ['Pending approvals', r.customerDemand.pendingApproval],
      ['Approved opportunities', r.customerDemand.approved],
      ['Automatic spending', 'OFF'],
      ['Automatic publishing', 'OFF']
    ];

    reportResults.replaceChildren();

    for (const [label, value] of rows) {
      const row = document.createElement('p');
      row.textContent = label + ': ' + value;
      reportResults.appendChild(row);
    }

    const heading = document.createElement('h3');
    heading.textContent = 'Business Alerts';
    reportResults.appendChild(heading);

    for (const alert of r.alerts) {
      const row = document.createElement('p');
      row.textContent = alert;
      reportResults.appendChild(row);
    }

    if (!r.alerts.length) {
      const row = document.createElement('p');
      row.textContent = 'No alerts from current report checks.';
      reportResults.appendChild(row);
    }

    reportStatus.textContent = 'Business report generated';
    reportStatus.className = 'online';

  } catch (error) {
    reportStatus.textContent = error.message;
    reportStatus.className = 'pending';
  } finally {
    reportButton.disabled = false;
  }
});
