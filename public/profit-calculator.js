const profitForm = document.getElementById('profit-form');
const profitResult = document.getElementById('profit-result');

if (profitForm && profitResult) {
  profitForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const button = profitForm.querySelector('button');
    button.disabled = true;
    profitResult.textContent = 'Calculating...';

    try {
      const values = Object.fromEntries(
        Array.from(new FormData(profitForm))
          .map(([key, value]) => [key, Number(value)])
      );

      const response = await fetch('/api/products/profit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Calculation failed');
      }

      const r = data.result;

      profitResult.textContent =
        'Total cost: $' + r.totalCost.toFixed(2) +
        ' | Estimated profit: $' +
        r.estimatedProfit.toFixed(2) +
        ' | Margin: ' + r.profitMargin.toFixed(2) + '%';

      profitResult.style.color =
        r.profitable ? '#22c55e' : '#f87171';

    } catch (error) {
      profitResult.textContent = error.message;
      profitResult.style.color = '#f87171';
    } finally {
      button.disabled = false;
    }
  });
}
