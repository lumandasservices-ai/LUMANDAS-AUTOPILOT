const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createProductRepairPlanService } = require('./product-repair-plan');

function makeReport() {
  return {
    auditedAt: '2026-12-17T12:00:00.000Z',
    shop: {
      id: 'gid://shopify/Shop/123',
      primaryDomain: 'lumandas.myshopify.com'
    },
    products: [{
      id: 'gid://shopify/Product/456',
      title: 'Desk lamp',
      status: 'DRAFT',
      vendor: 'Lumanda Supply',
      verdict: 'Needs attention',
      issues: [
        'Not published to Online Store',
        'Tracked inventory is zero or unavailable',
        'Missing description',
        'Missing product image',
        'Missing or zero variant price'
      ],
      invalidPriceVariants: [{ title: 'Default', price: '0.00' }],
      inventoryExceptions: [{
        title: 'Default',
        tracked: true,
        quantity: 0,
        policy: 'DENY'
      }]
    }, {
      id: 'gid://shopify/Product/789',
      title: 'Ready item',
      verdict: 'Ready to sell',
      issues: []
    }]
  };
}

function createService(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lumandas-repairs-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return createProductRepairPlanService({ file: path.join(folder, 'plan.json') });
}

test('repair plan creates prioritized proposals only for flagged products', t => {
  const service = createService(t);
  const result = service.createFromAudit(makeReport());

  assert.equal(result.created.length, 1);
  assert.equal(result.totalPending, 1);
  assert.deepEqual(
    result.created[0].recommendations.map(item => item.priority),
    ['P1', 'P2', 'P3', 'P4', 'P5']
  );
  assert.match(result.created[0].recommendations[0].action, /No price is inferred/);
  assert.match(result.created[0].recommendations[3].action, /Do not place an order/);
});

test('proposal creation is idempotent and owner approval does not execute repairs', t => {
  const service = createService(t);
  const proposal = service.createFromAudit(makeReport()).created[0];
  const repeated = service.createFromAudit(makeReport());

  assert.equal(repeated.created.length, 0);
  assert.equal(repeated.alreadyPending, 1);
  assert.equal(repeated.totalPending, 1);

  const approved = service.approveProposal(proposal.id);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.executionStatus, 'not-executed');
  assert.equal(service.list()[0].status, 'approved');
  assert.throws(() => service.approveProposal(proposal.id), /no longer pending/);
});

test('repair plan rejects unverified input and unknown proposal IDs', t => {
  const service = createService(t);
  assert.throws(() => service.createFromAudit({ products: [] }), /verified Shopify product audit/);
  assert.throws(() => service.approveProposal('unknown'), /not found/);
});
