function createMarketing({productName, price, benefit}) {
  const name = String(productName || '').trim();
  const feature = String(benefit || '').trim();
  const amount = Number(price);

  if (!name || !Number.isFinite(amount) || amount <= 0) {
    throw new Error('Valid product name and price required');
  }

  const cost = '$' + amount.toFixed(2);
  const website = 'https://lumandas.myshopify.com';
  const description = feature ? feature + '\n' : '';

  return {
    product: name,
    price: cost,

    headline: 'Discover ' + name + " at LUMANDA'S!",

    facebook:
      'Discover your next favorite find!\n\n' +
      name + ' — ' + cost + '\n' +
      description +
      '\nShop now: ' + website,

    instagram:
      name + ' | ' + cost + '\n' +
      description +
      'Discover more at LUMANDA’S.\n' +
      website + '\n' +
      '#Lumandas #OnlineShopping #EverydayFinds',

    flyer:
      "LUMANDA'S\n" +
      name + '\n' +
      cost + '\n' +
      description +
      'SHOP NOW\n' +
      website + '\n' +
      "If it's out there, we'll find it.",

    campaign: {
      name: name + ' Promotion',
      budget: 0,
      status: 'Draft - awaiting owner approval'
    },

    status: 'Draft - awaiting owner approval'
  };
}

module.exports = { createMarketing };
