export const TRANSACTION_TYPES = Object.freeze([
  'credit',
  'payment',
  'sale',
  'expense',
  'supplier_payment',
]);

export function toCents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new TypeError('Amount must be a positive number.');
  }
  return Math.round((amount + Number.EPSILON) * 100);
}

export function fromCents(cents) {
  return Number((cents / 100).toFixed(2));
}

export function customerBalanceCents(customer, transactions) {
  let balance = Math.round(Number(customer.openingBalance || 0) * 100);
  for (const transaction of transactions) {
    if (transaction.status !== 'posted' || transaction.customerId !== customer.id) continue;
    const amount = Math.round(Number(transaction.amount) * 100);
    if (transaction.kind === 'credit') balance += amount;
    if (transaction.kind === 'payment') balance -= amount;
  }
  return balance;
}

export function summarizeTransactions(transactions, now = new Date()) {
  const businessDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const today = transactions.filter((transaction) =>
    transaction.status === 'posted' &&
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(transaction.createdAt)) === businessDate,
  );
  const sum = (kinds) => fromCents(today.reduce((total, transaction) =>
    kinds.includes(transaction.kind) ? total + Math.round(transaction.amount * 100) : total, 0));
  return {
    businessDate,
    sales: sum(['sale']),
    creditGiven: sum(['credit']),
    paymentsReceived: sum(['payment']),
    expenses: sum(['expense', 'supplier_payment']),
    supplierPayments: sum(['supplier_payment']),
    transactionCount: today.length,
  };
}

export function customerLedger(customer, transactions) {
  const entries = transactions
    .filter((transaction) => transaction.customerId === customer.id)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  let balance = Math.round(Number(customer.openingBalance || 0) * 100);
  const rows = [{
    id: `opening-${customer.id}`,
    kind: 'opening_balance',
    amount: Number(customer.openingBalance || 0),
    status: 'posted',
    description: 'Opening balance',
    createdAt: customer.createdAt,
    balance: fromCents(balance),
  }];
  for (const transaction of entries) {
    if (transaction.status === 'posted') {
      const amount = Math.round(transaction.amount * 100);
      if (transaction.kind === 'credit') balance += amount;
      if (transaction.kind === 'payment') balance -= amount;
    }
    rows.push({ ...transaction, balance: fromCents(balance) });
  }
  return { customer, balance: fromCents(balance), entries: rows };
}
