const competitorForm = document.getElementById('competitor-form');
const competitorStatus = document.getElementById('competitor-status');
const competitorResults = document.getElementById('competitor-results');

competitorForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const productName = document.getElementById('competitor-name').value.trim();
  if (!productName) return;
  if (!window.confirm(
    'This competitor search may incur paid API charges. Proceed?'
  )) return;

  const button = competitorForm.querySelector('button');
  button.disabled = true;
  competitorResults.replaceChildren();
  competitorStatus.textContent = 'Comparing retail prices...';

  try {
    const response = await fetch('/api/competitors/search', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({productName})
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Search failed');
    }

    const items = data.results.results || [];

    competitorStatus.textContent =
      items.length + ' listings found. Verify prices and exact product matches.';

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'card';

      const title = document.createElement('h3');
      title.textContent = item.title || 'Competitor listing';
      card.appendChild(title);

      if (/^https?:\/\//i.test(item.url || '')) {
        const link = document.createElement('a');
        link.href = item.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Visit Retail Listing';
        link.style.color = '#38bdf8';
        card.appendChild(link);
      }

      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'View pricing and competitor information';
      details.appendChild(summary);

      const evidence = document.createElement('p');
      evidence.textContent = (item.excerpts || []).join('\n\n');
      evidence.style.whiteSpace = 'pre-wrap';
      evidence.style.overflowWrap = 'anywhere';
      details.appendChild(evidence);

      card.appendChild(details);
      competitorResults.appendChild(card);
    }
  } catch (error) {
    competitorStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
