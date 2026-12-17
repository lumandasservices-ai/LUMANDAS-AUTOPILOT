async function discoverProducts() {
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
          'Find affordable trending products for Lumandas online store in the United States. Look for evidence of customer demand, reliable suppliers, wholesale costs and competitor retail prices.',
        search_queries: [
          'trending affordable consumer products',
          'USA dropshipping wholesale suppliers',
          'popular products retail prices'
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
      `Research API error: ${response.status}`
    );
  }

  const data = await response.json();

  return {
    researchedAt: new Date().toISOString(),
    results: data.results || [],
    products: require("./product-parser").parseProducts(data.results || [])
  };
}

module.exports = { discoverProducts };