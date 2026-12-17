const demandButton = document.getElementById('load-demand');
const demandCount = document.getElementById('demand-count');
const demandResults = document.getElementById('demand-results');

async function loadDemand() {
  demandButton.disabled = true;
  demandResults.textContent = 'Loading opportunities...';

  try {
    const response = await fetch('/api/demand');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Unable to load opportunities');
    }

    demandCount.textContent = data.total;
    demandResults.replaceChildren();

    if (!data.opportunities.length) {
      demandResults.textContent = 'No saved opportunities yet.';
    }

    for (const item of data.opportunities) {
      const card = document.createElement('div');
      card.className = 'card';

      const title = document.createElement('h3');
      title.textContent = item.product;
      card.appendChild(title);

      const score = document.createElement('p');
      score.textContent = 'Lead score: ' + item.leadScore + '/100';
      card.appendChild(score);

      const status = document.createElement('p');
      status.textContent = item.status;
      card.appendChild(status);

      if (/^https?:\/\//i.test(item.sourceUrl || '')) {
        const link = document.createElement('a');
        link.href = item.sourceUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'View Customer Demand';
        link.style.color = '#38bdf8';
        card.appendChild(link);
      }

      const researchButton = document.createElement('button');
      researchButton.type = 'button';
      researchButton.textContent = 'Prepare Product Research';

      researchButton.addEventListener('click', () => {
        const supplier = document.getElementById('supplier-name');
        const competitor = document.getElementById('competitor-name');

        if (supplier) supplier.value = item.product;
        if (competitor) competitor.value = item.product;

        if (supplier) {
          supplier.scrollIntoView({behavior: 'smooth', block: 'center'});
          supplier.focus();
        }
      });

      card.appendChild(researchButton);
      const controls = document.createElement('div');
      controls.style.marginTop = '12px';

      for (const decision of ['approve', 'hold', 'reject']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = decision.charAt(0).toUpperCase() + decision.slice(1);
        button.style.marginRight = '6px';

        button.addEventListener('click', async () => {
          button.disabled = true;

          try {
            const response = await fetch('/api/demand/review', {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({id: item.id, decision})
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
              throw new Error(result.error || 'Review failed');
            }

            await loadDemand();
          } catch (error) {
            alert(error.message);
          } finally {
            button.disabled = false;
          }
        });

        controls.appendChild(button);
      }

      card.appendChild(controls);
      demandResults.appendChild(card);
    }
  } catch (error) {
    demandResults.textContent = error.message;
  } finally {
    demandButton.disabled = false;
  }
}

demandButton.addEventListener('click', loadDemand);
loadDemand();
