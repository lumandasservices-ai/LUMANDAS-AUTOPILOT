function recommendPrice({
  totalCost,
  competitorPrice,
  minimumProfit = 0.20,
  undercut = 0.01
}) {
  const values = [
    totalCost, competitorPrice,
    minimumProfit, undercut
  ];

  if (values.some(v => !Number.isFinite(v) || v < 0)
      || competitorPrice === 0) {
    throw new Error('Invalid pricing information');
  }

  const minimum = Math.ceil(
    (totalCost + minimumProfit) * 100 - 0.000001
  );

  const target = Math.floor(
    (competitorPrice - undercut) * 100 + 0.000001
  );

  const recommended = Math.max(minimum, target) / 100;

  return {
    minimumSellingPrice: minimum / 100,
    recommendedPrice: recommended,
    competitorPrice,
    estimatedProfit: Number(
      (recommended - totalCost).toFixed(2)
    ),
    beatsCompetitor: recommended < competitorPrice,
    status: recommended < competitorPrice
      ? 'Competitive and profitable'
      : 'Lower supplier costs needed'
  };
}

module.exports = { recommendPrice };
