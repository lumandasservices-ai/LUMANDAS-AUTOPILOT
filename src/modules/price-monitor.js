const fs = require('fs');
const path = require('path');
const { getProducts } = require('./shopify');

const file = path.resolve(
  __dirname, '../../data/prices/latest.json'
);

async function monitorPrices() {
  const products = await getProducts();
  const previous = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : null;

  const current = {};
  const changes = [];

  for (const product of products) {
    for (const variant of product.variants.nodes) {
      const price = Number(variant.price);
      if (!Number.isFinite(price)) continue;

      current[variant.id] = {
        product: product.title,
        variant: variant.title,
        price
      };

      const old = previous?.variants?.[variant.id];

      if (old && old.price !== price) {
        changes.push({
          ...current[variant.id],
          previousPrice: old.price,
          difference: Number((price - old.price).toFixed(2)),
          type: price > old.price
            ? 'Price increased'
            : 'Price decreased'
        });
      }
    }
  }

  const report = {
    checkedAt: new Date().toISOString(),
    baselineCreated: !previous,
    variantsMonitored: Object.keys(current).length,
    changes,
    variants: current
  };

  fs.writeFileSync(file + '.tmp',
    JSON.stringify(report, null, 2));
  fs.renameSync(file + '.tmp', file);

  return report;
}

module.exports = { monitorPrices };
