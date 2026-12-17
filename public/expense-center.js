const expenseForm = document.getElementById('expense-form');
const expenseStatus = document.getElementById('expense-status');
const expenseResults = document.getElementById('expense-results');
const expenseTotal = document.getElementById('expense-total');

expenseForm.elements.date.value =
  new Date().toLocaleDateString('en-CA');

async function loadExpenses() {
  try {
    const response = await fetch('/api/expenses');
    const data = await response.json();

    if (!data.success) throw new Error(data.error);

    expenseTotal.textContent = '$' + data.total.toFixed(2);
    expenseResults.replaceChildren();

    if (!data.expenses.length) {
      expenseResults.textContent = 'No expenses recorded yet.';
    }

    for (const expense of data.expenses.slice().reverse()) {
      const row = document.createElement('p');
      row.textContent =
        expense.date + ' | ' +
        expense.category + ' | $' +
        expense.amount.toFixed(2) + ' | ' +
        expense.description;

      expenseResults.appendChild(row);
    }
  } catch (error) {
    expenseStatus.textContent = error.message;
  }
}

expenseForm.addEventListener('submit', async event => {
  event.preventDefault();

  const button = expenseForm.querySelector('button');
  button.disabled = true;

  try {
    const payload = Object.fromEntries(new FormData(expenseForm));
    payload.amount = Number(payload.amount);

    const response = await fetch('/api/expenses', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    });

    const data = await response.json();
    if (!data.success) throw new Error(data.error);

    expenseStatus.textContent = 'Expense saved successfully.';
    expenseForm.elements.amount.value = '';
    expenseForm.elements.description.value = '';

    await loadExpenses();
  } catch (error) {
    expenseStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.getElementById('load-expenses')
  .addEventListener('click', loadExpenses);

loadExpenses();
