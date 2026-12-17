const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const defaultFile = path.resolve(
  __dirname, '../../data/product-repair-plan.json'
);

const priorityOrder = [
  ['price', 'P1'],
  ['image', 'P2'],
  ['description', 'P3'],
  ['inventory', 'P4'],
  ['listing', 'P5'],
  ['supplier', 'P6'],
  ['shipping', 'P7']
];

function variantEvidence(variants, selector, format) {
  const matching = variants.filter(selector);
  const examples = matching.slice(0, 8).map(format);
  if (matching.length > examples.length) {
    examples.push(`${matching.length - 8} more affected variants`);
  }
  return examples;
}

function recommendationFor(issue, product) {
  const variants = product.invalidPriceVariants || [];
  if (issue === 'Missing or zero variant price') {
    const evidence = variantEvidence(
      variants,
      () => true,
      variant => `${variant.title}: ${variant.price ?? 'missing price'}`
    );
    return {
      key: 'price',
      area: 'Price',
      action: `Owner to verify supplier cost, shipping, fees, and margin, then enter an approved positive price. No price is inferred. Affected variants: ${evidence.join(', ') || 'price data unavailable'}.`
    };
  }
  if (issue === 'Missing product image') {
    return {
      key: 'image',
      area: 'Image',
      action: 'Obtain an owner-approved image from a verified source, confirm usage rights, then add it through the separate product-edit workflow.'
    };
  }
  if (issue === 'Missing description') {
    return {
      key: 'description',
      area: 'Description',
      action: 'Write a factual description from verified specifications; do not add unverified claims.'
    };
  }
  if (issue.startsWith('Inventory') || issue.startsWith('Tracked inventory') ||
      issue.startsWith('No variants')) {
    const exceptions = product.inventoryExceptions || [];
    const evidence = variantEvidence(
      exceptions,
      () => true,
      variant => `${variant.title}: ${variant.tracked ? `quantity ${variant.quantity ?? 'unknown'}` : 'not tracked'} (${variant.policy})`
    );
    return {
      key: 'inventory',
      area: 'Inventory',
      action: `Verify actual supplier availability and Shopify tracking for affected variants. Do not place an order or change stock automatically. ${evidence.join('; ') || 'Variant stock data unavailable'}.`
    };
  }
  if (issue.startsWith('Inactive listing')) {
    return {
      key: 'listing',
      area: 'Listing status',
      action: 'Owner to confirm the draft/archive state is intentional. No activation or publication is included in this proposal.'
    };
  }
  if (issue === 'Not published to Online Store') {
    return {
      key: 'listing',
      area: 'Online Store publication',
      action: 'Review product completeness and channel eligibility. Publication requires a separate explicit owner approval.'
    };
  }
  if (issue === 'Supplier/vendor information missing') {
    return {
      key: 'supplier',
      area: 'Supplier details',
      action: 'Verify the supplier and product source using existing records. No paid research or supplier order is proposed.'
    };
  }
  if (issue.startsWith('Shipping')) {
    return {
      key: 'shipping',
      area: 'Shipping',
      action: 'Verify physical/digital item type and the store shipping configuration. No rates or shipping profiles will be changed.'
    };
  }
  return {
    key: 'listing',
    area: 'Review',
    action: `Owner review required for: ${issue}. No Shopify change is proposed.`
  };
}

function buildProposal(product, report) {
  const recommendations = product.issues
    .map(issue => ({ issue, ...recommendationFor(issue, product) }))
    .sort((left, right) => {
      const leftPriority = priorityOrder.findIndex(([key]) => key === left.key);
      const rightPriority = priorityOrder.findIndex(([key]) => key === right.key);
      return leftPriority - rightPriority;
    })
    .map(({ key, ...recommendation }) => ({
      ...recommendation,
      priority: priorityOrder.find(([priorityKey]) => priorityKey === key)?.[1] || 'P8'
    }));

  return {
    id: crypto.randomUUID(),
    productId: product.id,
    productTitle: product.title,
    productStatus: product.status,
    vendor: product.vendor,
    auditAt: report.auditedAt,
    shopId: report.shop.id,
    primaryDomain: report.shop.primaryDomain,
    status: 'pending',
    createdAt: new Date().toISOString(),
    recommendations
  };
}

function createProductRepairPlanService({ file = defaultFile } = {}) {
  function list() {
    if (!fs.existsSync(file)) return [];
    const proposals = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(proposals)) {
      throw new Error('Product repair plan data is invalid.');
    }
    return proposals;
  }

  function write(proposals) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(proposals, null, 2), {
      mode: 0o600,
      flag: 'wx'
    });
    fs.renameSync(temporary, file);
    fs.chmodSync(file, 0o600);
  }

  function createFromAudit(report) {
    if (!report?.shop?.id || !Array.isArray(report.products)) {
      throw new Error('A verified Shopify product audit is required.');
    }

    const proposals = list();
    const pendingIds = new Set(proposals
      .filter(proposal => proposal.status === 'pending')
      .map(proposal => proposal.productId));
    const flagged = report.products.filter(product =>
      product.verdict === 'Needs attention'
    );
    const created = flagged
      .filter(product => !pendingIds.has(product.id))
      .map(product => buildProposal(product, report));

    if (created.length) write([...proposals, ...created]);
    return {
      created,
      alreadyPending: flagged.length - created.length,
      totalPending: proposals.filter(item => item.status === 'pending').length + created.length
    };
  }

  function review(id, status) {
    const proposals = list();
    const proposal = proposals.find(item => item.id === id);
    if (!proposal) throw new Error('Repair proposal not found.');
    if (proposal.status !== 'pending') {
      throw new Error('This repair proposal is no longer pending.');
    }
    proposal.status = status;
    if (status === 'approved') proposal.approvedAt = new Date().toISOString();
    else proposal.dismissedAt = new Date().toISOString();
    proposal.reviewedBy = 'owner';
    proposal.executionStatus = 'not-executed';
    write(proposals);
    return proposal;
  }

  return {
    list,
    createFromAudit,
    approveProposal: id => review(id, 'approved'),
    rejectProposal: id => review(id, 'dismissed')
  };
}

module.exports = {
  createProductRepairPlanService,
  ...createProductRepairPlanService()
};
