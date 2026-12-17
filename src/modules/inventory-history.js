const fs = require('fs');
const path = require('path');
const { getProducts } = require('./shopify');

const folder = path.resolve(__dirname, '../../data/inventory');
const file = path.join(folder, 'latest.json');

async function checkInventoryChanges() {
  const products = await getProducts();
  const current = {};
  const changes = [];

  const previous = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : null;

  for (const product of products) {
    if (product.status !== 'ACTIVE') continue;

    for (const variant of product.variants.nodes) {
      if (variant.inventoryItem?.tracked !== true ||
          !Number.isFinite(variant.inventoryQuantity)) continue;

      current[variant.id] = {
        product: product.title,
        variant: variant.title,
        quantity: variant.inventoryQuantity
      };

      const old = previous?.variants?.[variant.id];

      if (previous && !old) {
        changes.push({
          ...current[variant.id],
          type: 'Newly monitored variant'
        });
      } else if (old && old.quantity !== variant.inventoryQuantity) {
        changes.push({
          ...current[variant.id],
          previousQuantity: old.quantity,
          difference: variant.inventoryQuantity - old.quantity,
          type: variant.inventoryQuantity <= 0 && old.quantity > 0
            ? 'Newly out of stock'
            : old.quantity <= 0 && variant.inventoryQuantity > 0
              ? 'Restocked'
              : 'Quantity changed'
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

  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(report, null, 2));
  fs.renameSync(file + '.tmp', file);

  return report;
}

module.exports = { checkInventoryChanges };
