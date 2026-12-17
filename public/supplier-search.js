const supplierForm = document.getElementById('supplier-form');
const supplierStatus = document.getElementById('supplier-status');
const supplierResults = document.getElementById('supplier-results');

supplierForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const productName = document.getElementById('supplier-name').value.trim();
  if (!productName) return;
  if (!window.confirm(
    'This supplier search may incur paid API charges. Proceed?'
  )) return;

  const button = supplierForm.querySelector('button');
  button.disabled = true;
  supplierResults.replaceChildren();
  supplierStatus.textContent = 'Searching for suppliers...';

  try {
    const response = await fetch('/api/suppliers/search', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({productName})
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Search failed');
    }

    const items = data.results.results || [];

    supplierStatus.textContent =
      items.length + ' listings found. Manual verification required.';

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'card';

      const title = document.createElement('h3');
      title.textContent = item.title || 'Supplier listing';
      card.appendChild(title);

      if (/^https?:\/\//i.test(item.url || '')) {
        const link = document.createElement('a');
        link.href = item.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Visit Supplier Listing';
        link.style.color = '#38bdf8';
        card.appendChild(link);
      }

      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'View pricing and supplier information';
      details.appendChild(summary);

      const evidence = document.createElement('p');
      evidence.textContent = (item.excerpts || []).join('\n\n');
      evidence.style.whiteSpace = 'pre-wrap';
      evidence.style.overflowWrap = 'anywhere';
      details.appendChild(evidence);

      card.appendChild(details);
      supplierResults.appendChild(card);
    }
  } catch (error) {
    supplierStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
