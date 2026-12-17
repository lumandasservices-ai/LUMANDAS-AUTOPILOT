const fs = require('fs');
const path = require('path');

const file = path.resolve(__dirname, '../../data/demand.json');

function getDemand() {
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function saveDemand(product, lead) {
  if (lead.score < 80 || lead.matchingProducts?.length !== 0) {
    return null;
  }

  const items = getDemand();

  if (items.some(item => item.sourceUrl === lead.url)) {
    return null;
  }

  const opportunity = {
    id: require('crypto').randomUUID(),
    product,
    sourceUrl: lead.url,
    leadScore: lead.score,
    discoveredAt: new Date().toISOString(),
    status: 'Awaiting owner review'
  };

  items.push(opportunity);

  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, JSON.stringify(items, null, 2));

  return opportunity;
}

module.exports = { getDemand, saveDemand };
