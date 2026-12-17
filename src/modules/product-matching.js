function matchProducts(keyword, products) {
  const words = String(keyword || '')
    .toLowerCase()
    .replace(/headphones|headsets|headphone/g, 'headset')
    .split(/\W+/)
    .filter(word => word.length > 2);

  if (!words.length) return [];

  return products
    .filter(product => product.status === 'ACTIVE')
    .map(product => {
      const title = product.title.toLowerCase()
        .replace(/headphones|headsets|headphone/g, 'headset');

      const matches = words.filter(word => title.includes(word));
      const score = Math.round(matches.length / words.length * 100);

      const variants = (product.variants?.nodes || [])
        .filter(v => v.inventoryQuantity > 0 && Number(v.price) > 0);

      return {
        id: product.id,
        title: product.title,
        matchScore: score,
        inventory: product.totalInventory,
        variants
      };
    })
    .filter(product =>
      product.matchScore >= 50 &&
      product.variants.length > 0
    )
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5);
}

module.exports = { matchProducts };
