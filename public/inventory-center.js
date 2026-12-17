const inventoryButton = document.getElementById('check-inventory');
const inventoryStatus = document.getElementById('inventory-status');
const inventoryResults = document.getElementById('inventory-results');

inventoryButton.addEventListener('click', async () => {
  inventoryButton.disabled = true;
  inventoryStatus.textContent = 'Checking Shopify inventory...';
  inventoryResults.replaceChildren();

  try {
    const response = await fetch('/api/inventory/summary');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Inventory check failed');
    }

    const report = data.report;
    const labels = {
      activeProducts: 'Active products',
      variantsChecked: 'Variants checked',
      outOfStock: 'Out of stock',
      lowStock: 'Low stock',
      backorders: 'Backorders allowed',
      untracked: 'Untracked inventory',
      unknown: 'Unknown inventory',
      healthy: 'Healthy inventory'
    };

    for (const [key, label] of Object.entries(labels)) {
      const row = document.createElement('p');
      row.textContent = label + ': ' + report.summary[key];
      inventoryResults.appendChild(row);
    }

    const heading = document.createElement('h3');
    heading.textContent = 'Inventory Alerts';
    inventoryResults.appendChild(heading);

    for (const alert of report.alerts) {
      const row = document.createElement('p');
      row.textContent = alert.product + ' | ' +
        alert.variant + ' | Quantity: ' +
        alert.quantity + ' | ' + alert.status;
      row.style.color = alert.status === 'outOfStock'
        ? '#ef4444' : '#fbbf24';
      inventoryResults.appendChild(row);
    }

    inventoryStatus.textContent = 'Inventory check complete';
    inventoryStatus.className = 'online';

  } catch (error) {
    inventoryStatus.textContent = error.message;
    inventoryStatus.className = 'pending';
  } finally {
    inventoryButton.disabled = false;
  }
});
