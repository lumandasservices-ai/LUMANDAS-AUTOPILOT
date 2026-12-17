const fs = require('fs');
const path = require('path');
const { getDemand } = require('./demand');

const file = path.resolve(__dirname, '../../data/demand.json');

function reviewOpportunity(id, decision) {
  const statuses = {
    approve: 'Approved for further research',
    reject: 'Rejected by owner',
    hold: 'On hold'
  };

  if (!Object.hasOwn(statuses, decision)) {
    throw new Error('Invalid decision');
  }

  const items = getDemand();
  const item = items.find(entry => entry.id === id);

  if (!item) {
    throw new Error('Opportunity not found');
  }

  item.status = statuses[decision];
  item.reviewedAt = new Date().toISOString();

  fs.writeFileSync(file, JSON.stringify(items, null, 2));

  return item;
}

module.exports = { reviewOpportunity };
