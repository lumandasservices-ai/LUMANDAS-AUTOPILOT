const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  createProductApprovalService
} = require('./product-approvals');

const productId = 'gid://shopify/Product/123';
const variantId = 'gid://shopify/ProductVariant/456';

function makeShopifyClient() {
  const calls = [];
  const product = {
    id: productId,
    title: 'Desk lamp',
    resourcePublications: { nodes: [] },
    variants: {
      nodes: [{ id: variantId, title: 'Default', price: '12.00' }]
    }
  };
  return {
    calls,
    getProduct: async id => {
      assert.equal(id, productId);
      return product;
    },
    validateProductChanges(changes) {
      assert.equal(changes.variants[0].id, variantId);
    },
    publishProduct: async id => {
      calls.push({ action: 'publish', id });
      return product;
    },
    updateProduct: async (id, changes) => {
      calls.push({ action: 'update', id, changes });
      return product;
    }
  };
}

function makeService() {
  const folder = fs.mkdtempSync(
    path.join(os.tmpdir(), 'lumandas-approvals-')
  );
  const file = path.join(folder, 'approvals.json');
  const shopifyClient = makeShopifyClient();
  const service = createProductApprovalService({ file, shopifyClient });
  return {
    ...service,
    file,
    shopifyClient,
    cleanup: () => fs.rmSync(folder, { recursive: true, force: true })
  };
}

test('publication requests remain pending until explicit approval', async () => {
  const service = makeService();
  try {
    const [approval] =
      await service.requestPublishApprovals([productId]);

    assert.equal(approval.status, 'pending');
    assert.equal(service.shopifyClient.calls.length, 0);

    const result = await service.approve(approval.id);
    assert.equal(result.approval.status, 'approved');
    assert.deepEqual(service.shopifyClient.calls, [{
      action: 'publish',
      id: productId
    }]);
  } finally {
    service.cleanup();
  }
});

test('rejected publication requests never publish', async () => {
  const service = makeService();
  try {
    const [approval] =
      await service.requestPublishApprovals([productId]);
    const rejected = service.reject(approval.id);

    assert.equal(rejected.status, 'rejected');
    assert.equal(service.shopifyClient.calls.length, 0);
    await assert.rejects(service.approve(approval.id), /no longer pending/);
  } finally {
    service.cleanup();
  }
});

test('price changes are queued and only applied after approval', async () => {
  const service = makeService();
  const changes = {
    title: 'Updated lamp',
    descriptionHtml: '<p>Updated</p>',
    variants: [{ id: variantId, price: '15.00' }]
  };
  try {
    const approval =
      await service.requestPriceApproval(productId, changes);

    assert.equal(approval.action, 'update');
    assert.deepEqual(approval.priceChanges, [{
      variant: 'Default',
      from: '12.00',
      to: '15.00'
    }]);
    assert.equal(service.shopifyClient.calls.length, 0);

    await service.approve(approval.id);
    assert.equal(service.shopifyClient.calls[0].action, 'update');
    assert.deepEqual(
      service.shopifyClient.calls[0].changes,
      changes
    );
  } finally {
    service.cleanup();
  }
});

test('bulk approval only publishes queued products after approval', async () => {
  const service = makeService();
  try {
    const [approval] =
      await service.requestPublishApprovals([productId]);
    const result = await service.approveMany([approval.id]);

    assert.equal(result.approved.length, 1);
    assert.equal(result.failed.length, 0);
    assert.equal(service.shopifyClient.calls[0].action, 'publish');
    await assert.rejects(
      service.approveMany(['unknown']),
      /Bulk approval only supports/
    );
  } finally {
    service.cleanup();
  }
});
