const { matchProducts } = require('./product-matching');

function matchCustomer(lead, keyword, products) {
  const title = String(lead.title || '').toLowerCase();

  let matches = matchProducts(keyword, products);

  if (/gaming headset|gaming headsets/.test(title)) {
    matches = matchProducts('gaming headset', products)
      .filter(p =>
        /gaming/i.test(p.title) &&
        /headset/i.test(p.title) &&
        !/earbuds|earphones|in-ear/i.test(p.title)
      );
  }

  return {
    ...lead,
    matchingProducts: matches,
    matchStatus: matches.length
      ? 'Potential match - verify specifications'
      : 'No suitable product found'
  };
}

module.exports = { matchCustomer };
