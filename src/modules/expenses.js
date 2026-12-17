const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const file = path.resolve(__dirname, '../../data/expenses.json');

const categories = [
  'Supplier costs',
  'Shipping',
  'Shopify fees',
  'Transaction fees',
  'Advertising',
  'Software',
  'Business supplies',
  'Other'
];

function getExpenses() {
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function addExpense({category, amount, description, date}) {
  const cost = Number(amount);
  const note = String(description || '').trim();
  const expenseDate = date || new Date().toISOString().slice(0, 10);

  if (!categories.includes(category)) {
    throw new Error('Invalid expense category');
  }

  if (!Number.isFinite(cost) || cost <= 0) {
    throw new Error('Enter a valid expense amount');
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate) ||
      !Number.isFinite(Date.parse(expenseDate)) ||
      new Date(expenseDate).toISOString().slice(0, 10) !== expenseDate) {
    throw new Error('Invalid expense date');
  }

  const expense = {
    id: randomUUID(),
    category,
    amount: Number(cost.toFixed(2)),
    currency: 'USD',
    description: note,
    date: expenseDate,
    createdAt: new Date().toISOString()
  };

  const expenses = getExpenses();
  expenses.push(expense);

  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file + '.tmp', JSON.stringify(expenses, null, 2));
  fs.renameSync(file + '.tmp', file);

  return expense;
}

module.exports = { getExpenses, addExpense, categories };
