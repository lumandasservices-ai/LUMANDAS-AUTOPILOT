function calculateProfit({
  sellingPrice,
  supplierCost,
  shippingCost,
  transactionFee,
  otherCosts = 0
}) {
  const values = [
    sellingPrice,
    supplierCost,
    shippingCost,
    transactionFee,
    otherCosts
  ];

  if (values.some(v =>
    !Number.isFinite(v) || v < 0
  ) || sellingPrice === 0) {
    throw new Error('Valid pricing and costs required');
  }

  const totalCost =
    supplierCost +
    shippingCost +
    transactionFee +
    otherCosts;

  const profit = sellingPrice - totalCost;

  return {
    sellingPrice,
    totalCost: Number(totalCost.toFixed(2)),
    estimatedProfit: Number(profit.toFixed(2)),
    profitMargin: Number(
      ((profit / sellingPrice) * 100).toFixed(2)
    ),
    profitable: profit > 0
  };
}

module.exports = { calculateProfit };
