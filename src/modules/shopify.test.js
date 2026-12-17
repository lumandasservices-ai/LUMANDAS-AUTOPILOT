const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  assertCanPublishProduct,
  publishProduct,
  updateProduct,
  ProductValidationError
} = require('./shopify');

const productId = 'gid://shopify/Product/123';
const variantId = 'gid://shopify/ProductVariant/456';

function makeProduct(overrides = {}) {
  return {
    id: productId,
    title: 'Desk lamp',
    descriptionHtml: '<p>Warm light</p>',
    status: 'ACTIVE',
    totalInventory: 4,
    featuredImage: { url: 'https://cdn.shopify.com/lamp.jpg' },
    resourcePublications: { nodes: [] },
    variants: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: [{
        id: variantId,
        title: 'Default',
        price: '12.00',
        inventoryQuantity: 4
      }]
    },
    ...overrides
  };
}

function mockShopifyFetch(product = makeProduct()) {
  const calls = [];
  const originalFetch = global.fetch;
  process.env.SHOPIFY_CLIENT_ID = 'test-client';
  process.env.SHOPIFY_CLIENT_SECRET = 'test-secret';

  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/admin/oauth/access_token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'test-token',
          expires_in: 3600
        })
      };
    }

    const request = JSON.parse(options.body);
    calls.push(request.query);
    if (request.query.includes('publications(first: 50)')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            publications: {
              nodes: [{ id: 'gid://shopify/Publication/1', name: 'Online Store' }]
            }
          }
        })
      };
    }

    if (request.query.includes('productUpdate(')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { productUpdate: { userErrors: [] } }
        })
      };
    }

    if (request.query.includes('productVariantsBulkUpdate(')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { productVariantsBulkUpdate: { userErrors: [] } }
        })
      };
    }

    if (request.query.includes('publishablePublish(')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { publishablePublish: { userErrors: [] } }
        })
      };
    }

    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          product: {
            ...product,
            variants: {
              ...product.variants,
              pageInfo: {
                hasNextPage: false,
                endCursor: null
              }
            }
          }
        }
      })
    };
  };

  return {
    calls,
    restore() {
      global.fetch = originalFetch;
    }
  };
}

test('publishing rejects products without an image or a positive price', () => {
  assert.throws(
    () => assertCanPublishProduct(
      makeProduct({ featuredImage: null })
    ),
    ProductValidationError
  );
  assert.throws(
    () => assertCanPublishProduct(
      makeProduct({
        variants: {
          nodes: [{ id: variantId, price: '0.00' }]
        }
      })
    ),
    ProductValidationError
  );
});

test('publish checks Shopify product data before publishing', async () => {
  const mock = mockShopifyFetch(makeProduct({
    featuredImage: null
  }));
  try {
    await assert.rejects(
      publishProduct(productId),
      /Add a product image/
    );
    assert.equal(
      mock.calls.some(query => query.includes('publishablePublish(')),
      false
    );
  } finally {
    mock.restore();
  }
});

test('saving updates product text and approved variant prices', async () => {
  const mock = mockShopifyFetch();
  try {
    const result = await updateProduct(productId, {
      title: 'Updated lamp',
      descriptionHtml: '<p>Updated description</p>',
      variants: [{ id: variantId, price: '15.00' }]
    });

    assert.equal(result.id, productId);
    assert.equal(
      mock.calls.some(query => query.includes('productUpdate(')),
      true
    );
    assert.equal(
      mock.calls.some(query =>
        query.includes('productVariantsBulkUpdate(')
      ),
      true
    );
  } finally {
    mock.restore();
  }
});

test('saving rejects a zero price before sending Shopify mutations', async () => {
  const mock = mockShopifyFetch();
  try {
    await assert.rejects(
      updateProduct(productId, {
        title: 'Updated lamp',
        descriptionHtml: '',
        variants: [{ id: variantId, price: '0' }]
      }),
      /price greater than \$0/
    );
    assert.equal(
      mock.calls.some(query => query.includes('productUpdate(')),
      false
    );
  } finally {
    mock.restore();
  }
});
