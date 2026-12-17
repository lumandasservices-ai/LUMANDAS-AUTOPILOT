async function comparePrices(productName) {
  const name = String(productName || '').trim();

  if (!name || name.length > 200) {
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
        objective: `Find current US retail listings for ${name}. Compare exact models, specifications, advertised prices, shipping costs and availability. Identify retailer names and direct product links. Do not invent missing prices.`,
        search_queries: [
          `${name} Amazon Walmart retail price`,
          `${name} eBay Target retail price`,
          `${name} lowest US retail price`
        ],
        mode: 'fast',
        advanced_settings: {
          max_results: 10
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Competitor API error: ${response.status}`);
  }

  const data = await response.json();

  return {
    product: name,
    researchedAt: new Date().toISOString(),
    status: 'Price and product match verification required',
    results: data.results || []
  };
}

module.exports = { comparePrices };
