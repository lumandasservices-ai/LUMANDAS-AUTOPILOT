const { getProducts } = require('./shopify');

async function monitorInventory() {
  const products = await getProducts();
  const alerts = [];
  const summary = {
    activeProducts: 0,
    variantsChecked: 0,
    outOfStock: 0,
    lowStock: 0,
    backorders: 0,
    untracked: 0,
    unknown: 0,
    healthy: 0
  };

  for (const product of products) {
    if (product.status !== 'ACTIVE') continue;
    summary.activeProducts++;

    for (const variant of product.variants?.nodes || []) {
      summary.variantsChecked++;

      const quantity = variant.inventoryQuantity;
      let status;

      if (variant.inventoryItem?.tracked === false) {
        status = 'untracked';
      } else if (
        variant.inventoryItem?.tracked !== true ||
        !Number.isFinite(quantity)
      ) {
        status = 'unknown';
      } else if (quantity <= 0) {
        status = variant.inventoryPolicy === 'CONTINUE'
          ? 'backorders'
          : variant.inventoryPolicy === 'DENY'
            ? 'outOfStock'
            : 'unknown';
      } else if (quantity <= 5) {
        status = 'lowStock';
      } else {
        status = 'healthy';
      }

      summary[status]++;

      if (status !== 'healthy' && status !== 'untracked') {
        alerts.push({
          productId: product.id,
          variantId: variant.id,
          product: product.title,
          variant: variant.title,
          quantity,
          status
        });
      }
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    lowStockThreshold: 5,
    summary,
    alerts
  };
}

module.exports = { monitorInventory };
