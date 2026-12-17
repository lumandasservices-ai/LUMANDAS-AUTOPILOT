const customerForm = document.getElementById('customer-form');
const customerStatus = document.getElementById('customer-status');
const customerResults = document.getElementById('customer-results');

customerForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const keyword = document.getElementById('customer-keyword').value.trim();
  if (!keyword) return;
  if (!window.confirm(
    'Customer Hunter may incur paid API charges. Proceed?'
  )) return;

  const button = customerForm.querySelector('button');
  button.disabled = true;
  customerResults.replaceChildren();
  customerStatus.textContent = 'Searching for potential customers...';

  try {
    const response = await fetch('/api/customers/hunt', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({keyword})
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Search failed');
    }

    const leads = data.results.results || [];

    customerStatus.textContent =
      leads.length + ' recent potential leads found';

    for (const lead of leads) {
      const card = document.createElement('div');
      card.className = 'card';

      const title = document.createElement('h3');
      title.textContent = lead.title || 'Potential customer';
      card.appendChild(title);

      const rating = document.createElement('p');
      rating.textContent = 'Lead Score: ' +
        (lead.score ?? 'Not scored') + '/100 | Priority: ' +
        (lead.priority || 'Unknown');

      rating.style.fontWeight = 'bold';
      rating.style.color = lead.score >= 80 ? '#22c55e' :
                           lead.score >= 50 ? '#fbbf24' :
                           '#94a3b8';

      card.appendChild(rating);

      const reasons = document.createElement('p');
      reasons.textContent = (lead.reasons || []).join(' | ');
      card.appendChild(reasons);

      const date = document.createElement('p');
      date.textContent = 'Posted: ' + lead.publish_date;
      card.appendChild(date);

      if (/^https?:\/\//i.test(lead.url || '')) {
        const link = document.createElement('a');
        link.href = lead.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'View Original Post';
        link.style.color = '#38bdf8';
        card.appendChild(link);
      }

      const evidence = document.createElement('p');
      evidence.textContent = (lead.excerpts || []).join('\n\n');
      evidence.style.overflowWrap = 'anywhere';
      card.appendChild(evidence);

      const matching = document.createElement('h4');
      matching.textContent = 'Shopify Product Matches';
      card.appendChild(matching);

      const matchStatus = document.createElement('p');
      matchStatus.textContent = lead.matchStatus || 'Not checked';
      card.appendChild(matchStatus);

      for (const product of lead.matchingProducts || []) {
        const item = document.createElement('p');

        const prices = product.variants
          .map(v => '$' + v.price).join(' / ');

        item.textContent = product.title +
          ' | Prices: ' + prices +
          ' | Inventory: ' + product.inventory;

        card.appendChild(item);
      }

      customerResults.appendChild(card);
    }

  } catch (error) {
    customerStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
