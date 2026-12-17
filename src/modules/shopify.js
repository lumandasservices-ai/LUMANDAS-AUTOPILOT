const API_VERSION = '2026-10';

let cachedToken = null;
let expiresAt = 0;

const SHOP = 'lumandas.myshopify.com';

class ProductValidationError extends Error {}

async function shopifyGraphQL(query, variables = {}) {
  const token = await getAccessToken();
  const response = await fetch(
    `https://${SHOP}/admin/api/${API_VERSION}/graphql.json`,
    {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': token
      },
      body: JSON.stringify({ query, variables })
    }
  );

  if (response.status === 401) {
    cachedToken = null;
    expiresAt = 0;
  }

  const data = await response.json();

  if (!response.ok || data.errors || !data.data) {
    throw new Error('Shopify request failed');
  }

  return data.data;
}

function assertCanPublishProduct(product) {
  if (!product?.featuredImage?.url) {
    throw new ProductValidationError(
      'Add a product image before publishing.'
    );
  }

  const variants = product.variants?.nodes || [];
  if (!variants.length || variants.some(variant => {
    const price = Number(variant.price);
    return !Number.isFinite(price) || price <= 0;
  })) {
    throw new ProductValidationError(
      'Set a price greater than $0 for every variant before publishing.'
    );
  }
}

function validateProductChanges(changes, product) {
  if (typeof changes?.title !== 'string' ||
      !changes.title.trim() ||
      changes.title.trim().length > 255) {
    throw new ProductValidationError(
      'Product title is required and must be 255 characters or fewer.'
    );
  }

  if (typeof changes.descriptionHtml !== 'string' ||
      changes.descriptionHtml.length > 50000) {
    throw new ProductValidationError('Product description is invalid.');
  }

  const currentVariants = product.variants?.nodes || [];
  if (!Array.isArray(changes.variants) ||
      changes.variants.length !== currentVariants.length) {
    throw new ProductValidationError(
      'Product variants changed. Reload the product and try again.'
    );
  }

  const currentIds = new Set(currentVariants.map(variant => variant.id));
  const seenIds = new Set();
  for (const variant of changes.variants) {
    const priceText = String(variant?.price ?? '');
    const price = Number(priceText);
    if (!currentIds.has(variant?.id) ||
        seenIds.has(variant.id) ||
        !/^\d+(\.\d{1,2})?$/.test(priceText) ||
        !Number.isFinite(price) ||
        price <= 0) {
      throw new ProductValidationError(
        'Each variant needs a valid price greater than $0.'
      );
    }
    seenIds.add(variant.id);
  }
}

async function getProduct(productId) {
  if (typeof productId !== 'string' ||
      !/^gid:\/\/shopify\/Product\/\d+$/.test(productId)) {
    throw new ProductValidationError('Invalid product ID.');
  }

  const productQuery = `
    query ($id: ID!, $cursor: String) {
      product(id: $id) {
        id
        title
        descriptionHtml
        status
        totalInventory
        featuredImage {
          url
          altText
        }
        resourcePublications(first: 50) {
          nodes {
            isPublished
            publication {
              id
              name
            }
          }
        }
        variants(first: 100, after: $cursor) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            title
            sku
            price
            inventoryQuantity
            inventoryPolicy
            inventoryItem {
              tracked
            }
          }
        }
      }
    }
  `;

  let cursor = null;
  let product = null;
  let hasNextPage = true;
  while (hasNextPage) {
    const data = await shopifyGraphQL(productQuery, {
      id: productId,
      cursor
    });
    const page = data.product?.variants;
    if (!data.product || !page) {
      throw new ProductValidationError('Product was not found.');
    }

    if (!product) {
      product = data.product;
    } else {
      product.variants.nodes.push(...page.nodes);
    }

    hasNextPage = page.pageInfo.hasNextPage;
    if (hasNextPage && page.pageInfo.endCursor === cursor) {
      throw new Error('Shopify variant pagination stalled');
    }
    cursor = page.pageInfo.endCursor;
  }

  return product;
}


async function getAccessToken() {
  if (cachedToken && Date.now() < expiresAt) {
    return cachedToken;
  }

  const response = await fetch(
    `https://${SHOP}/admin/oauth/access_token`,
    {
      method: 'POST',
      redirect: 'error',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: process.env.SHOPIFY_CLIENT_ID,
        client_secret: process.env.SHOPIFY_CLIENT_SECRET
      })
    }
  );

  const data = await response.json();

  if (!response.ok || !data.access_token) {
    throw new Error('Shopify token request failed');
  }

  cachedToken = data.access_token;
  expiresAt = Date.now() +
    Math.max(0, Number(data.expires_in || 0) - 300) * 1000;

  return cachedToken;
}

async function checkConnection() {
  if (!process.env.SHOPIFY_CLIENT_ID ||
      !process.env.SHOPIFY_CLIENT_SECRET) {
    return {
      connected: false,
      message: 'Shopify credentials missing'
    };
  }

  try {
    const token = await getAccessToken();

    const response = await fetch(
      `https://${SHOP}/admin/api/${API_VERSION}/graphql.json`,
      {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': token
        },
        body: JSON.stringify({
          query: '{ shop { name myshopifyDomain } }'
        })
      }
    );

    const data = await response.json();

    if (response.status === 401) {
      cachedToken = null;
      expiresAt = 0;
    }

    if (!response.ok || data.errors || !data.data?.shop) {
      return {
        connected: false,
        message: 'Shopify authentication failed'
      };
    }

    return {
      connected: true,
      store: data.data.shop.name,
      domain: data.data.shop.myshopifyDomain,
      mode: 'Read-only testing'
    };

  } catch (error) {
    require('./error-logger').logError(error, {
      method: 'SHOPIFY',
      path: '/connection-check'
    });
    return {
      connected: false,
      message: 'Shopify connection failed'
    };
  }
}

async function getProducts() {
  const token = await getAccessToken();
  const products = [];
  let cursor = null;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await fetch(
      `https://${SHOP}/admin/api/${API_VERSION}/graphql.json`,
      {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': token
        },
        body: JSON.stringify({
          query: `
            query ($cursor: String) {
              products(first: 50, after: $cursor) {
                pageInfo {
                  hasNextPage
                  endCursor
                }
                nodes {
                  id
                  title
                  descriptionHtml
                  status
                  totalInventory
                  featuredImage {
                    url
                    altText
                  }
                  resourcePublications(first: 50) {
                    nodes {
                      isPublished
                      publication {
                        id
                        name
                      }
                    }
                  }
                  variants(first: 100) {
                    pageInfo {
                      hasNextPage
                      endCursor
                    }
                    nodes {
                      id
                      title
                      sku
                      price
                      inventoryQuantity
                      inventoryPolicy
                      inventoryItem {
                        tracked
                      }
                    }
                  }
                }
              }
            }
          `,
          variables: { cursor }
        })
      }
    );

    const data = await response.json();

    if (!response.ok || data.errors) {
      throw new Error(JSON.stringify(data.errors || data));
    }

    const page = data.data.products;

    for (const product of page.nodes) {
      while (product.variants.pageInfo.hasNextPage) {
        const variantCursor = product.variants.pageInfo.endCursor;

        const variantResponse = await fetch(
          `https://${SHOP}/admin/api/${API_VERSION}/graphql.json`,
          {
            method: 'POST',
            redirect: 'error',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': token
            },
            body: JSON.stringify({
              query: `
                query ($id: ID!, $cursor: String) {
                  product(id: $id) {
                    variants(first: 100, after: $cursor) {
                      pageInfo {
                        hasNextPage
                        endCursor
                      }
                      nodes {
                        id
                        title
                        sku
                        price
                        inventoryQuantity
                        inventoryPolicy
                        inventoryItem {
                          tracked
                        }
                      }
                    }
                  }
                }
              `,
              variables: {
                id: product.id,
                cursor: variantCursor
              }
            })
          }
        );

        const variantData = await variantResponse.json();

        if (!variantResponse.ok || variantData.errors) {
          throw new Error(JSON.stringify(
            variantData.errors || variantData
          ));
        }

        const nextPage = variantData.data?.product?.variants;

        if (!nextPage) {
          throw new Error('Missing variant page');
        }

        if (nextPage.pageInfo.hasNextPage &&
            nextPage.pageInfo.endCursor === variantCursor) {
          throw new Error('Variant pagination stalled');
        }

        product.variants.nodes.push(...nextPage.nodes);
        product.variants.pageInfo = nextPage.pageInfo;
      }
    }

    products.push(...page.nodes);

    hasNextPage = page.pageInfo.hasNextPage;
    cursor = page.pageInfo.endCursor;
  }

  return products;
}

async function updateProduct(productId, changes) {
  const product = await getProduct(productId);
  validateProductChanges(changes, product);

  const currentVariants = new Map(
    product.variants.nodes.map(variant => [variant.id, variant])
  );
  const changedVariants = changes.variants
    .filter(variant =>
      String(currentVariants.get(variant.id).price) !== String(variant.price)
    )
    .map(variant => ({ id: variant.id, price: String(variant.price) }));

  const productResult = await shopifyGraphQL(`
    mutation UpdateProduct($product: ProductUpdateInput!) {
      productUpdate(product: $product) {
        product {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `, {
    product: {
      id: productId,
      title: changes.title.trim(),
      descriptionHtml: changes.descriptionHtml
    }
  });

  if (productResult.productUpdate.userErrors.length) {
    throw new Error('Shopify could not save the product details.');
  }

  if (changedVariants.length) {
    const priceResult = await shopifyGraphQL(`
      mutation UpdateVariantPrices(
        $productId: ID!,
        $variants: [ProductVariantsBulkInput!]!
      ) {
        productVariantsBulkUpdate(
          productId: $productId,
          variants: $variants
        ) {
          userErrors {
            field
            message
          }
        }
      }
    `, {
      productId,
      variants: changedVariants
    });

    if (priceResult.productVariantsBulkUpdate.userErrors.length) {
      throw new Error(
        'Some product details were saved, but Shopify could not save all prices. Reload and verify the product.'
      );
    }
  }

  return getProduct(productId);
}

async function publishProduct(productId) {
  const product = await getProduct(productId);
  assertCanPublishProduct(product);

  const data = await shopifyGraphQL(`
    query {
      publications(first: 50) {
        nodes {
          id
          name
        }
      }
    }
  `);
  const onlineStore = data.publications.nodes.find(
    publication => publication.name.toLowerCase() === 'online store'
  );
  if (!onlineStore) {
    throw new Error('The Shopify Online Store publication was not found.');
  }

  const publishResult = await shopifyGraphQL(`
    mutation PublishProduct($id: ID!, $input: [PublicationInput!]!) {
      publishablePublish(id: $id, input: $input) {
        userErrors {
          field
          message
        }
      }
    }
  `, {
    id: productId,
    input: [{ publicationId: onlineStore.id }]
  });

  if (publishResult.publishablePublish.userErrors.length) {
    throw new Error('Shopify could not publish this product.');
  }

  return getProduct(productId);
}

module.exports = {
  checkConnection,
  getProducts,
  getProduct,
  updateProduct,
  publishProduct,
  assertCanPublishProduct,
  validateProductChanges,
  ProductValidationError
};
async function getOrders() {
  const token = await getAccessToken();
  const orders = [];
  let cursor = null;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await fetch(
      `https://${SHOP}/admin/api/${API_VERSION}/graphql.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': token
        },
        body: JSON.stringify({
          query: `query ($cursor: String) {
            orders(first: 50, after: $cursor) {
              pageInfo {
                hasNextPage
                endCursor
              }
              nodes {
                id
                name
                createdAt
                cancelledAt
                displayFinancialStatus
                displayFulfillmentStatus
                totalPriceSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                }
                totalRefundedSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                }
                totalDiscountsSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                }
              }
            }
          }`,
          variables: {cursor}
        })
      }
    );

    const data = await response.json();

    if (!response.ok || data.errors) {
      throw new Error('Shopify order retrieval failed');
    }

    const page = data.data.orders;
    orders.push(...page.nodes);
    hasNextPage = page.pageInfo.hasNextPage;
    cursor = page.pageInfo.endCursor;
  }

  return orders;
}

module.exports.getOrders = getOrders;
