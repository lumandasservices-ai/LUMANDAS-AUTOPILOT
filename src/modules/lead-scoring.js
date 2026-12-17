function scoreLead(lead) {
  const text = [
    lead.title || '',
    ...(lead.excerpts || [])
  ].join(' ').toLowerCase();

  let score = 0;
  const reasons = [];

  if (/looking for|looking to buy|need a|want to buy|recommendations/.test(text)) {
    score += 35;
    reasons.push('Buying intent');
  }

  if (/\$\s*\d+|budget|price range/.test(text)) {
    score += 25;
    reasons.push('Budget or pricing mentioned');
  }

  if (/replacement|broken|dying|urgent|asap/.test(text)) {
    score += 25;
    reasons.push('Urgency or replacement need');
  }

  const age = (Date.now() - Date.parse(lead.publish_date)) / 86400000;

  if (age >= 0 && age <= 7) {
    score += 15;
    reasons.push('Recent post');
  }

  return {
    ...lead,
    score,
    reasons,
    priority: score >= 80 ? 'High' :
              score >= 50 ? 'Medium' : 'Low'
  };
}

module.exports = { scoreLead };
