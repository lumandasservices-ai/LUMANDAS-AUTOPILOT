const marketingForm = document.getElementById('marketing-form');
const marketingResults = document.getElementById('marketing-results');

marketingForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const button = marketingForm.querySelector('button');
  button.disabled = true;
  marketingResults.textContent = 'Generating promotional drafts...';

  try {
    const fields = Object.fromEntries(new FormData(marketingForm));

    const response = await fetch('/api/marketing/create', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(fields)
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Marketing generation failed');
    }

    marketingResults.replaceChildren();

    const drafts = [
      ['Advertising Headline', data.result.headline],
      ['Facebook Advertisement', data.result.facebook],
      ['Instagram Caption', data.result.instagram],
      ['Flyer Text', data.result.flyer]
    ];

    for (const [label, content] of drafts) {
      const card = document.createElement('div');
      card.className = 'card';

      const title = document.createElement('h3');
      title.textContent = label;
      card.appendChild(title);

      const draft = document.createElement('textarea');
      draft.value = content;
      draft.style.width = '100%';
      draft.style.minHeight = '150px';
      card.appendChild(draft);

      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Copy Draft';

      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(draft.value);
          copy.textContent = 'Copied!';
        } catch {
          draft.focus();
          draft.select();
          copy.textContent = 'Copy selected text manually';
        }
      });

      card.appendChild(copy);
      marketingResults.appendChild(card);
    }

    const status = document.createElement('p');
    status.textContent = data.result.status;
    marketingResults.appendChild(status);

  } catch (error) {
    marketingResults.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
