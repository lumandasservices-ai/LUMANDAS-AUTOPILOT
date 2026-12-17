const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const shopify = require('./shopify');

const defaultFile = path.resolve(
  __dirname, '../../data/product-approvals.json'
);

function createProductApprovalService({
  file = defaultFile,
  shopifyClient = shopify
} = {}) {
  function readAll() {
    if (!fs.existsSync(file)) return [];
    const records = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(records)) {
      throw new Error('Product approval data is invalid.');
    }
    return records;
  }

  function writeAll(records) {
    fs.mkdirSync(path.dirname(file), {
      recursive: true,
      mode: 0o700
    });
    const temporaryFile = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(
      temporaryFile,
      JSON.stringify(records, null, 2),
      { mode: 0o600 }
    );
    fs.renameSync(temporaryFile, file);
  }

  async function requestPublishApprovals(productIds) {
    if (!Array.isArray(productIds) ||
        productIds.length === 0 ||
        productIds.length > 100 ||
        new Set(productIds).size !== productIds.length) {
      throw new Error('Select between 1 and 100 unique products.');
    }

    const products = [];
    for (const productId of productIds) {
      products.push(await shopifyClient.getProduct(productId));
    }

    const records = readAll();
    const alreadyPending = new Set(records
      .filter(record =>
        record.status === 'pending' && record.action === 'publish'
      )
      .map(record => record.productId));
    if (products.some(product => alreadyPending.has(product.id))) {
      throw new Error(
        'A publication approval for one or more selected products is already pending.'
      );
    }

    for (const product of products) {
      const onlineStore = product.resourcePublications?.nodes?.find(item =>
        item.publication?.name?.toLowerCase() === 'online store'
      );
      if (onlineStore?.isPublished) {
        throw new Error(
          `${product.title} is already published to the Online Store.`
        );
      }
    }

    const requestedAt = new Date().toISOString();
    const approvals = products.map(product => ({
      id: crypto.randomUUID(),
      productId: product.id,
      productTitle: product.title,
      action: 'publish',
      status: 'pending',
      requestedAt
    }));

    writeAll([...records, ...approvals]);
    return approvals;
  }

  async function requestPriceApproval(productId, changes) {
    const product = await shopifyClient.getProduct(productId);
    shopifyClient.validateProductChanges(changes, product);
    const currentPrices = new Map(
      product.variants.nodes.map(variant =>
        [variant.id, String(variant.price)]
      )
    );
    const changed = changes.variants.some(variant =>
      currentPrices.get(variant.id) !== String(variant.price)
    );
    if (!changed) {
      throw new Error('No price changes need approval.');
    }
    if (readAll().some(record =>
      record.status === 'pending' &&
      record.action === 'update' &&
      record.productId === product.id
    )) {
      throw new Error(
        'A price approval for this product is already pending.'
      );
    }

    const approval = {
      id: crypto.randomUUID(),
      productId: product.id,
      productTitle: product.title,
      action: 'update',
      status: 'pending',
      requestedAt: new Date().toISOString(),
      priceChanges: product.variants.nodes
        .filter(variant =>
          currentPrices.get(variant.id) !== String(
            changes.variants.find(item => item.id === variant.id).price
          )
        )
        .map(variant => ({
          variant: variant.title,
          from: String(variant.price),
          to: String(
            changes.variants.find(item => item.id === variant.id).price
          )
        })),
      proposedTitle: changes.title.trim(),
      changes
    };
    writeAll([...readAll(), approval]);
    return approval;
  }

  async function approve(id) {
    const records = readAll();
    const approval = records.find(record => record.id === id);
    if (!approval) throw new Error('Product approval not found.');
    if (approval.status !== 'pending') {
      throw new Error('This product approval is no longer pending.');
    }

    approval.status = 'processing';
    writeAll(records);
    try {
      const product = approval.action === 'publish'
        ? await shopifyClient.publishProduct(approval.productId)
        : await shopifyClient.updateProduct(
          approval.productId,
          approval.changes
        );
      approval.status = 'approved';
      approval.approvedAt = new Date().toISOString();
      delete approval.changes;
      writeAll(records);
      return { approval, product };
    } catch (error) {
      approval.status = 'pending';
      approval.lastError = error.message;
      writeAll(records);
      throw error;
    }
  }

  function reject(id) {
    const records = readAll();
    const approval = records.find(record => record.id === id);
    if (!approval) throw new Error('Product approval not found.');
    if (approval.status !== 'pending') {
      throw new Error('This product approval is no longer pending.');
    }
    approval.status = 'rejected';
    approval.rejectedAt = new Date().toISOString();
    delete approval.changes;
    writeAll(records);
    return approval;
  }

  async function approveMany(ids) {
    if (!Array.isArray(ids) ||
        ids.length === 0 ||
        new Set(ids).size !== ids.length) {
      throw new Error('Select one or more pending approvals.');
    }

    const records = readAll();
    for (const id of ids) {
      const record = records.find(item => item.id === id);
      if (!record || record.status !== 'pending' ||
          record.action !== 'publish') {
        throw new Error(
          'Bulk approval only supports pending product publications.'
        );
      }
    }

    const approved = [];
    const failed = [];
    for (const id of ids) {
      try {
        const result = await approve(id);
        approved.push(result);
      } catch (error) {
        failed.push({ id, error: error.message });
      }
    }
    return { approved, failed };
  }

  return {
    list: readAll,
    requestPublishApprovals,
    requestPriceApproval,
    approve,
    approveMany,
    reject
  };
}

module.exports = {
  createProductApprovalService,
  ...createProductApprovalService()
};
