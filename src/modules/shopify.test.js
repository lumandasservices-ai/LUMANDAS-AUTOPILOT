const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  assertCanPublishProduct,
  publishProduct,
  updateProduct,
  ProductValidationError,
  ShopifyAccessScopeError,
  checkConnection,
  getProducts,
  getOrders,
  getWebhookSubscriptions,
  reconnectShopify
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

test('product reads report the missing Shopify access scope', async () => {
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

    assert.equal(options.method, 'POST');
    assert.equal(
      JSON.parse(options.body).query.includes('mutation'),
      false
    );
    return {
      ok: true,
      status: 200,
      json: async () => ({
        errors: [{
          message: 'Access denied for resourcePublications field.',
          extensions: {
            code: 'ACCESS_DENIED',
            requiredAccess: '`read_publications` access scope.'
          }
        }]
      })
    };
  };

  try {
    await assert.rejects(getProducts(), error => {
      assert.ok(error instanceof ShopifyAccessScopeError);
      assert.equal(error.scope, 'read_publications');
      assert.equal(error.code, 'SHOPIFY_ACCESS_SCOPE_MISSING');
      assert.match(error.message, /approve the access update/);
      return true;
    });
  } finally {
    global.fetch = originalFetch;
  }
});

test('reconnect refreshes the token and checks products and orders read-only', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  process.env.SHOPIFY_CLIENT_ID = 'test-client';
  process.env.SHOPIFY_CLIENT_SECRET = 'test-secret';
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/admin/oauth/access_token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'fresh-test-token',
          expires_in: 3600
        })
      };
    }

    const query = JSON.parse(options.body).query;
    calls.push(query);
    assert.equal(query.includes('mutation'), false);

    if (query.includes('currentAppInstallation')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            currentAppInstallation: {
              accessScopes: [
                'write_products',
                'read_inventory',
                'read_locations',
                'read_orders',
                'write_publications'
              ].map(handle => ({ handle }))
            }
          }
        })
      };
    }

    if (query.includes('products(first: 50')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            products: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: []
            }
          }
        })
      };
    }

    if (query.includes('orders(first: 50')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            orders: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: []
            }
          }
        })
      };
    }

    throw new Error('Unexpected mocked Shopify request');
  };

  try {
    const result = await reconnectShopify();
    assert.equal(result.connected, true);
    assert.deepEqual(result.missingScopes, []);
    assert.equal(result.productsCount, 0);
    assert.equal(result.ordersCount, 0);
    assert.equal(calls.length, 3);
  } finally {
    global.fetch = originalFetch;
  }
});

test('reconnect reports unapproved scopes without reading Shopify data', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  process.env.SHOPIFY_CLIENT_ID = 'test-client';
  process.env.SHOPIFY_CLIENT_SECRET = 'test-secret';
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/admin/oauth/access_token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'fresh-test-token',
          expires_in: 3600
        })
      };
    }

    const query = JSON.parse(options.body).query;
    calls.push(query);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          currentAppInstallation: {
            accessScopes: [
              'read_inventory',
              'read_locations',
              'read_orders',
              'read_products'
            ].map(handle => ({ handle }))
          }
        }
      })
    };
  };

  try {
    const result = await reconnectShopify();
    assert.deepEqual(result.missingScopes, [
      'write_products',
      'read_publications',
      'write_publications'
    ]);
    assert.equal(result.productsCount, undefined);
    assert.equal(result.ordersCount, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].includes('mutation'), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('connection status exposes the configured and canonical Shopify domains', async () => {
  const originalFetch = global.fetch;
  process.env.SHOPIFY_CLIENT_ID = 'test-client';
  process.env.SHOPIFY_CLIENT_SECRET = 'test-secret';
  global.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      data: {
        shop: {
          id: 'gid://shopify/Shop/123',
          name: 'Lumandas',
          myshopifyDomain: 'azk4bp-3i.myshopify.com',
          primaryDomain: {
            host: 'lumandas.myshopify.com',
            url: 'https://lumandas.myshopify.com'
          }
        },
        currentAppInstallation: { accessScopes: [] }
      }
    })
  });

  try {
    const status = await checkConnection();
    assert.equal(status.connected, true);
    assert.equal(status.storeId, 'gid://shopify/Shop/123');
    assert.equal(status.configuredDomain, 'lumandas.myshopify.com');
    assert.equal(status.domain, 'azk4bp-3i.myshopify.com');
    assert.equal(status.primaryDomain, 'lumandas.myshopify.com');
    assert.equal(status.domainMatches, true);
  } finally {
    global.fetch = originalFetch;
  }
});

test('order reads include payment, line supplier, and list-shaped fulfillment data without mutations', async () => {
  const originalFetch = global.fetch;
  process.env.SHOPIFY_CLIENT_ID = 'test-client';
  process.env.SHOPIFY_CLIENT_SECRET = 'test-secret';
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/admin/oauth/access_token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'test-token', expires_in: 3600 })
      };
    }
    const request = JSON.parse(options.body);
    assert.equal(request.query.includes('mutation'), false);
    assert.match(request.query, /displayFinancialStatus/);
    assert.match(request.query, /fulfillableQuantity/);
    assert.match(request.query, /trackingInfo/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          orders: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{
              id: 'gid://shopify/Order/1001',
              name: '#1001',
              displayFinancialStatus: 'PAID',
              displayFulfillmentStatus: 'FULFILLED',
              sourceName: 'web',
              lineItems: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [{
                  title: 'Desk lamp',
                  vendor: 'Lumanda Supply',
                  quantity: 1,
                  currentQuantity: 1,
                  fulfillableQuantity: 0,
                  requiresShipping: true
                }]
              },
              fulfillments: [{
                status: 'SUCCESS',
                trackingInfo: [{ number: 'TEST-TRACKING', url: 'https://carrier.example/track' }]
              }]
            }]
          }
        }
      })
    };
  };

  try {
    const orders = await getOrders();
    assert.equal(orders.length, 1);
    assert.equal(orders[0].displayFinancialStatus, 'PAID');
    assert.equal(orders[0].lineItems.nodes[0].vendor, 'Lumanda Supply');
    assert.equal(Array.isArray(orders[0].fulfillments), true);
    assert.equal(orders[0].fulfillments[0].trackingInfo[0].number, 'TEST-TRACKING');
  } finally {
    global.fetch = originalFetch;
  }
});

test('order reads paginate line items beyond the first 100', async () => {
  const originalFetch = global.fetch;
  process.env.SHOPIFY_CLIENT_ID = 'test-client';
  process.env.SHOPIFY_CLIENT_SECRET = 'test-secret';
  const queries = [];
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/admin/oauth/access_token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'test-token', expires_in: 3600 })
      };
    }
    const query = JSON.parse(options.body).query;
    queries.push(query);
    assert.equal(query.includes('mutation'), false);
    if (query.includes('orders(first: 50')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            orders: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{
                id: 'gid://shopify/Order/1002',
                lineItems: {
                  pageInfo: { hasNextPage: true, endCursor: 'line-1' },
                  nodes: [{ id: 'line-1', title: 'First item' }]
                },
                fulfillments: []
              }]
            }
          }
        })
      };
    }
    assert.match(query, /order\(id: \$id\)/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          order: {
            lineItems: {
              pageInfo: { hasNextPage: false, endCursor: 'line-2' },
              nodes: [{ id: 'line-2', title: 'Second item' }]
            }
          }
        }
      })
    };
  };

  try {
    const orders = await getOrders();
    assert.equal(orders[0].lineItems.nodes.length, 2);
    assert.equal(queries.length, 2);
  } finally {
    global.fetch = originalFetch;
  }
});

test('webhook subscription inspection is read-only and returns registered Shopify topics', async () => {
  const originalFetch = global.fetch;
  process.env.SHOPIFY_CLIENT_ID = 'test-client';
  process.env.SHOPIFY_CLIENT_SECRET = 'test-secret';
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/admin/oauth/access_token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'test-token', expires_in: 3600 })
      };
    }
    const request = JSON.parse(options.body);
    assert.equal(request.query.includes('mutation'), false);
    assert.match(request.query, /webhookSubscriptions/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          webhookSubscriptions: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{
              id: 'gid://shopify/WebhookSubscription/1',
              topic: 'ORDERS_PAID',
              uri: 'https://store.example/webhooks/shopify',
              format: 'JSON'
            }]
          }
        }
      })
    };
  };

  try {
    const subscriptions = await getWebhookSubscriptions();
    assert.equal(subscriptions.length, 1);
    assert.equal(subscriptions[0].topic, 'ORDERS_PAID');
  } finally {
    global.fetch = originalFetch;
  }
});
