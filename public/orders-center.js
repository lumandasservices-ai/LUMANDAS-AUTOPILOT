const ordersButton = document.getElementById('load-orders');
const ordersStatus = document.getElementById('orders-status');
const ordersResults = document.getElementById('orders-results');

async function loadOrders() {
  ordersButton.disabled = true;
  ordersStatus.textContent = 'Retrieving Shopify orders...';

  try {
    const response = await fetch('/api/orders/summary');
    const data = await response.json();

    if (!data.success) throw new Error(data.error);

    const report = data.summary;

    const rows = [
      ['Total orders', report.totalOrders],
      ['Active orders', report.activeOrders],
      ['Paid orders', report.paidOrders],
      ['Fulfilled', report.fulfilledOrders],
      ['Unfulfilled', report.unfulfilledOrders],
      ['Partially fulfilled', report.partiallyFulfilledOrders],
      ['Other fulfillment statuses', report.otherFulfillmentStatuses],
      ['Cancelled', report.cancelledOrders]
    ];

    ordersResults.replaceChildren();

    for (const [label, value] of rows) {
      const row = document.createElement('p');
      row.textContent = label + ': ' + value;
      ordersResults.appendChild(row);
    }

    for (const order of report.orders) {
      const row = document.createElement('p');
      row.textContent =
        order.name + ' | ' +
        order.paymentStatus + ' | ' +
        order.fulfillmentStatus + ' | ' +
        order.currency + ' ' + order.amount +
        (order.cancelled ? ' | Cancelled' : '');
      ordersResults.appendChild(row);
    }

    ordersStatus.textContent = 'Shopify orders connected';
    ordersStatus.className = 'online';

  } catch (error) {
    ordersStatus.textContent = error.message;
    ordersStatus.className = 'pending';
  } finally {
    ordersButton.disabled = false;
  }
}

ordersButton.addEventListener('click', loadOrders);
