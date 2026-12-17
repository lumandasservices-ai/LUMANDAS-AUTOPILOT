function hasDescription(descriptionHtml) {
  return String(descriptionHtml || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;|&#x0*a0;/gi, ' ')
    .trim().length > 0;
}

function inventorySummary(variants, issues) {
  if (!variants.length) {
    issues.add('No variants or inventory data');
    return 'No variants';
  }

  const tracked = variants.filter(variant =>
    variant.inventoryItem?.tracked === true
  );
  const untracked = variants.length - tracked.length;
  const outOfStock = tracked.filter(variant =>
    variant.inventoryQuantity === null ||
    variant.inventoryQuantity === undefined ||
    !Number.isFinite(Number(variant.inventoryQuantity)) ||
    Number(variant.inventoryQuantity) <= 0
  );

  if (untracked) {
    issues.add('Inventory untracked or unavailable');
  }
  if (outOfStock.length) {
    issues.add('Tracked inventory is zero or unavailable');
  }

  return `${tracked.length} tracked, ${outOfStock.length} out of stock, ${untracked} untracked`;
}

function shippingSummary(variants, issues) {
  if (!variants.length) return 'Unavailable';

  const required = variants.filter(variant =>
    variant.inventoryItem?.requiresShipping === true
  ).length;
  const notRequired = variants.filter(variant =>
    variant.inventoryItem?.requiresShipping === false
  ).length;
  const unknown = variants.length - required - notRequired;

  if (unknown) {
    issues.add('Shipping requirement unavailable');
  }
  if (notRequired) {
    issues.add('Shipping not required; verify item type');
  }

  if (required === variants.length) return 'Required for all variants';
  if (notRequired === variants.length) return 'Not required for any variant';
  if (required && notRequired) return 'Mixed variant settings';
  return 'Partially available';
}

function auditProducts(identity, products) {
  const rows = products.map(product => {
    const issues = new Set();
    const variants = product.variants?.nodes || [];
    const status = String(product.status || 'UNKNOWN').toUpperCase();

    if (!product.featuredImage?.url) issues.add('Missing product image');
    if (!hasDescription(product.descriptionHtml)) {
      issues.add('Missing description');
    }
    if (!variants.length || variants.some(variant => {
      const price = Number(variant.price);
      return !Number.isFinite(price) || price <= 0;
    })) {
      issues.add('Missing or zero variant price');
    }
    if (status !== 'ACTIVE') issues.add(`Inactive listing (${status})`);

    const inventory = inventorySummary(variants, issues);
    const shipping = shippingSummary(variants, issues);
    const invalidPriceVariants = variants
      .filter(variant => {
        const price = Number(variant.price);
        return !Number.isFinite(price) || price <= 0;
      })
      .map(variant => ({
        title: variant.title || 'Untitled variant',
        price: variant.price ?? null
      }));
    const inventoryExceptions = variants
      .filter(variant => variant.inventoryItem?.tracked !== true ||
        variant.inventoryQuantity === null ||
        variant.inventoryQuantity === undefined ||
        !Number.isFinite(Number(variant.inventoryQuantity)) ||
        Number(variant.inventoryQuantity) <= 0)
      .map(variant => ({
        title: variant.title || 'Untitled variant',
        tracked: variant.inventoryItem?.tracked === true,
        quantity: variant.inventoryQuantity ?? null,
        policy: variant.inventoryPolicy || 'UNKNOWN'
      }));
    const vendor = String(product.vendor || '').trim() || null;
    if (!vendor) issues.add('Supplier/vendor information missing');

    const onlineStorePublished = (product.resourcePublications?.nodes || [])
      .some(publication =>
        publication.publication?.name?.toLowerCase() === 'online store' &&
        publication.isPublished === true
      );
    if (!onlineStorePublished) issues.add('Not published to Online Store');

    return {
      id: product.id,
      title: product.title?.trim() || 'Unnamed product',
      status,
      vendor,
      variantCount: variants.length,
      inventory,
      shipping,
      invalidPriceVariants,
      inventoryExceptions,
      verdict: issues.size ? 'Needs attention' : 'Ready to sell',
      issues: [...issues]
    };
  });

  const countWith = predicate => rows.filter(predicate).length;
  return {
    auditedAt: new Date().toISOString(),
    shop: {
      id: identity.storeId,
      name: identity.store,
      canonicalDomain: identity.domain,
      primaryDomain: identity.primaryDomain,
      configuredDomain: identity.configuredDomain,
      domainMatches: identity.domainMatches
    },
    counts: {
      total: rows.length,
      readyToSell: countWith(row => row.verdict === 'Ready to sell'),
      needsAttention: countWith(row => row.verdict === 'Needs attention'),
      missingImages: countWith(row => row.issues.includes('Missing product image')),
      missingDescriptions: countWith(row => row.issues.includes('Missing description')),
      missingOrZeroPrices: countWith(row => row.issues.includes('Missing or zero variant price')),
      inactiveListings: countWith(row => row.issues.some(issue => issue.startsWith('Inactive listing'))),
      inventoryIssues: countWith(row => row.issues.some(issue =>
        issue.startsWith('Inventory') || issue.startsWith('Tracked inventory') ||
        issue.startsWith('No variants')
      )),
      shippingIssues: countWith(row => row.issues.some(issue =>
        issue.startsWith('Shipping')
      )),
      missingSupplierInfo: countWith(row => row.issues.includes('Supplier/vendor information missing')),
      unpublished: countWith(row => row.issues.includes('Not published to Online Store'))
    },
    supplierNote: 'Supplier values are Shopify product vendor labels; they do not verify supplier identity, stock, or automatic fulfillment.',
    shippingNote: 'Shipping flags reflect Shopify variant requiresShipping settings; verify item type when shipping is disabled.',
    products: rows
  };
}

module.exports = { auditProducts };