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

    const metrics = [
      ['New (24h)', report.newOrders],
      ['New paid (24h)', report.newPaidOrders],
      ['Paid', report.paidOrders],
      ['Unfulfilled', report.unfulfilledOrders],
      ['Shipped with tracking', report.shippedOrders],
      ['Fulfillment exceptions', report.exceptionCount]
    ];

    ordersResults.replaceChildren();

    const metricRow = document.createElement('div');
    metricRow.style.display = 'grid';
    metricRow.style.gridTemplateColumns = 'repeat(auto-fit, minmax(130px, 1fr))';
    metricRow.style.gap = '8px';
    for (const [label, value] of metrics) {
      const metric = document.createElement('p');
      metric.textContent = `${label}: ${value}`;
      metricRow.appendChild(metric);
    }
    ordersResults.appendChild(metricRow);

    const alertHeading = document.createElement('h3');
    alertHeading.textContent = 'Owner alerts';
    ordersResults.appendChild(alertHeading);
    if (!report.alerts.length) {
      const none = document.createElement('p');
      none.textContent = 'No new paid-order or fulfillment exception alerts.';
      ordersResults.appendChild(none);
    }
    for (const alert of report.alerts) {
      const item = document.createElement('p');
      item.textContent = `${alert.name}: ${alert.message}`;
      ordersResults.appendChild(item);
    }

    for (const order of report.orders) {
      const section = document.createElement('section');
      section.style.borderTop = '1px solid #263750';
      section.style.padding = '10px 0';
      const heading = document.createElement('h3');
      heading.textContent = `${order.name} | ${order.paymentStatus} | ${order.fulfillmentStatus}${order.cancelled ? ' | Cancelled' : ''}`;
      section.appendChild(heading);
      const amount = document.createElement('p');
      amount.textContent = `${order.currency || ''} ${order.amount ?? 'Unknown'} | ${new Date(order.date).toLocaleString()} | Source: ${order.sourceName}${order.possibleCollective ? ' (possible Shopify Collective; verify integration)' : ''}`;
      section.appendChild(amount);

      const lines = document.createElement('ul');
      for (const line of order.lineItems) {
        const row = document.createElement('li');
        row.textContent = `${line.title} | SKU: ${line.sku || 'not provided'} | Qty: ${line.quantity} | Vendor: ${line.vendor || 'not provided'} | ${line.route}`;
        lines.appendChild(row);
      }
      section.appendChild(lines);

      for (const fulfillment of order.fulfillments) {
        const row = document.createElement('p');
        const tracking = fulfillment.trackingInfo
          .map(info => [info.company, info.number, info.url].filter(Boolean).join(' '))
          .filter(Boolean)
          .join('; ');
        row.textContent = `Shopify fulfillment: ${fulfillment.status}${tracking ? ` | Tracking: ${tracking}` : ' | No tracking returned'}`;
        section.appendChild(row);
      }
      ordersResults.appendChild(section);
    }

    ordersStatus.textContent = `Shopify confirmed ${report.totalOrders} orders; updated ${new Date(report.updatedAt).toLocaleString()}`;
    ordersStatus.className = 'online';
    await loadWebhookStatus();

  } catch (error) {
    ordersStatus.textContent = error.message;
    ordersStatus.className = 'pending';
  } finally {
    ordersButton.disabled = false;
  }
}

async function loadWebhookStatus() {
  const response = await fetch('/api/shopify/webhooks/status', {
    cache: 'no-store'
  });
  const result = await response.json();
  const status = document.getElementById('webhook-status');
  const eventsContainer = document.getElementById('webhook-events');
  if (!status) return;
  if (!response.ok || !result.success) {
    status.textContent = 'Unable to load Shopify webhook status.';
    return;
  }
  const counts = Object.entries(result.counts)
    .map(([state, count]) => `${state}: ${count}`).join(', ') || 'no events yet';
  const subscriptionTopics = new Set((result.subscriptions || [])
    .map(subscription => subscription.topic));
  const registered = result.topics.filter(topic => subscriptionTopics.has(topic));
  const missing = result.topics.filter(topic => !subscriptionTopics.has(topic));
  const subscriptionSummary = result.subscriptionStatus === 'verified'
    ? `Shopify subscriptions registered: ${registered.length}/${result.topics.length}; missing: ${missing.join(', ') || 'none'}`
    : `Shopify subscriptions ${result.subscriptionStatus}`;
  status.textContent = `Admin API ${result.apiVersion} | ${result.configured ? 'HMAC key available' : 'HMAC secret missing'} | ${subscriptionSummary} | ${result.endpoint} | ${counts} | Required topics: ${result.topics.join(', ')}`;
  if (!eventsContainer) return;
  eventsContainer.replaceChildren();
  for (const event of result.events || []) {
    const row = document.createElement('p');
    row.textContent = `${event.topic} | ${event.status} | attempt ${event.attempts} | ${event.orderSnapshot?.name || 'Order awaiting verification'}${event.lastError ? ` | ${event.lastError}` : ''}`;
    eventsContainer.appendChild(row);
  }
}

ordersButton.addEventListener('click', loadOrders);
