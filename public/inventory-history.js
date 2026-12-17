const historyButton = document.getElementById('load-inventory-history');
const historyResults = document.getElementById('inventory-history-results');

async function loadInventoryHistory() {
  historyButton.disabled = true;
  historyResults.textContent = 'Loading inventory changes...';

  try {
    const response = await fetch('/api/inventory/history');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Unable to load inventory history');
    }

    historyResults.replaceChildren();

    if (!data.report) {
      historyResults.textContent = 'Awaiting first inventory check.';
      return;
    }

    const report = data.report;

    function addRow(text, color) {
      const row = document.createElement('p');
      row.textContent = text;
      if (color) row.style.color = color;
      historyResults.appendChild(row);
    }

    addRow('Last checked: ' +
      new Date(report.checkedAt).toLocaleString());
    addRow('Variants monitored: ' + report.variantsMonitored);
    addRow('Changes detected: ' + report.changes.length);

    if (!report.changes.length) {
      addRow('No changes in the latest comparison.', '#22c55e');
    }

    for (const change of report.changes) {
      addRow(
        change.type + ' | ' +
        change.product + ' | ' +
        change.variant + ' | Current quantity: ' +
        change.quantity,
        change.type === 'Newly out of stock'
          ? '#ef4444' : '#38bdf8'
      );
    }

  } catch (error) {
    historyResults.textContent = error.message;
  } finally {
    historyButton.disabled = false;
  }
}

historyButton.addEventListener('click', loadInventoryHistory);
loadInventoryHistory();
