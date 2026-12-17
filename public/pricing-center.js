const pricingForm = document.getElementById('pricing-form');
const pricingResult = document.getElementById('pricing-result');

pricingForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const button = pricingForm.querySelector('button');
  button.disabled = true;
  pricingResult.textContent = 'Calculating...';

  try {
    const values = Object.fromEntries(
      Array.from(new FormData(pricingForm),
        ([key, value]) => [key, Number(value)])
    );

    const response = await fetch('/api/pricing/recommend', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(values)
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Calculation failed');
    }

    const r = data.result;

    pricingResult.textContent =
      'Recommended price: $' + r.recommendedPrice.toFixed(2) +
      ' | Minimum price: $' + r.minimumSellingPrice.toFixed(2) +
      ' | Estimated profit: $' + r.estimatedProfit.toFixed(2) +
      ' | Beats competitor: ' + (r.beatsCompetitor ? 'Yes' : 'No') +
      ' | ' + r.status;

    pricingResult.style.color =
      r.beatsCompetitor ? '#22c55e' : '#fbbf24';

  } catch (error) {
    pricingResult.textContent = error.message;
    pricingResult.style.color = '#ef4444';
  } finally {
    button.disabled = false;
  }
});
