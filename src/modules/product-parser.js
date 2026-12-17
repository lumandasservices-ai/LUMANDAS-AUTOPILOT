function parseProducts(sources) {
  const products = new Map();

  for (const source of sources || []) {
    for (const excerpt of source.excerpts || []) {
      for (const line of excerpt.split('\n')) {
        if (!line.trim().startsWith('|')) continue;

        const cells = line.split('|')
          .slice(1, -1)
          .map(cell => cell.trim());

        const name = cells[0];
        if (!name || !/[a-z]/i.test(name)) continue;
        if (/^(product|product type|#)$/i.test(name)) continue;

        const prices = line.match(/\$\d+(?:,\d{3})*(?:\.\d{2})?/g) || [];
        if (!prices.length) continue;

        const key = name.toLowerCase();

        if (!products.has(key)) {
          products.set(key, {
            name,
            reportedPrices: prices,
            source: source.title,
            sourceUrl: source.url,
            supplierVerified: false,
            status: 'Needs verification'
          });
        }
      }
    }
  }

  return Array.from(products.values()).slice(0, 10);
}

module.exports = { parseProducts };
