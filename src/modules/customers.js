async function huntCustomers(keyword) {
  const product = String(keyword || '').trim();

  if (!product || product.length > 200) {
    throw new Error('Enter a valid product name');
  }

  const apiKey = process.env.PARALLEL_API_KEY;

  if (!apiKey) {
    throw new Error('Parallel API key missing');
  }

  const response = await fetch(
    'https://api.parallel.ai/v1/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey
      },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        objective: `Find recent public posts from US shoppers actively looking to buy ${product}. Prioritize posts from the last seven days. Include direct source links, dates and evidence of buying intent. Exclude advertisements, old discussions and unrelated results. Do not collect private contact information or invent leads.`,
        search_queries: [
          `${product} looking to buy recommendations Reddit`,
          `${product} where can I buy recent discussion`,
          `${product} wanted buying advice forum`
        ],
        mode: 'fast',
        advanced_settings: {
          max_results: 10
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Customer search error: ${response.status}`);
  }

  const data = await response.json();
  const catalog = await require('./shopify').getProducts();


  return {
    product,
    searchedAt: new Date().toISOString(),
    status: 'Potential leads require verification',
    results: filterRecentLeads(data.results || [])
      .map(require('./lead-scoring').scoreLead)
      .sort((a, b) => b.score - a.score)
      .map(lead => require('./customer-matching')
        .matchCustomer(lead, product, catalog))
      .map(lead => {
        const opportunity = require('./demand').saveDemand(
          /gaming headsets?/i.test(lead.title || '')
            ? 'Gaming headset' : product,
          lead
        );

        return {
          ...lead,
          demandSaved: Boolean(opportunity)
        };
      })
  };
}

module.exports = { huntCustomers };


function filterRecentLeads(results) {
  const seen = new Set();
  const now = Date.now();
  const cutoff = now - 7 * 24 * 60 * 60 * 1000;

  return results.filter(item => {
    const date = Date.parse(item.publish_date);

    if (!Number.isFinite(date)) return false;
    if (date < cutoff || date > now) return false;

    let url;
    try {
      url = new URL(item.url);
      if (!['http:', 'https:'].includes(url.protocol)) return false;
    } catch {
      return false;
    }

    const key = url.hostname.replace(/^www\./, '') +
      url.pathname.replace(/\/$/, '');

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}
