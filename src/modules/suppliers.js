async function findSuppliers(productName) {
  const name = String(productName || '').trim();

  if (!name || name.length > 200) {
    throw new Error('Enter a valid product name');
  }

  const apiKey = process.env.PARALLEL_API_KEY;

  if (!apiKey) {
    throw new Error('Parallel API key missing');
  }

  const response = await fetch(
    'https://api.parallel.ai/v1/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey
      },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        objective:
          `Find actual supplier listings for ${name}. Look for listed wholesale prices, US shipping costs, delivery estimates, minimum orders, supplier policies and competitor retail prices. Do not invent missing information.`,
        search_queries: [
          `${name} wholesale supplier USA`,
          `${name} dropshipping supplier shipping price`,
          `${name} competitor retail price`
        ],
        mode: 'fast',
        advanced_settings: {
          max_results: 10
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error(
      `Supplier research error: ${response.status}`
    );
  }

  const data = await response.json();

  return {
    product: name,
    researchedAt: new Date().toISOString(),
    status: 'Manual verification required',
    results: data.results || []
  };
}

module.exports = { findSuppliers };
