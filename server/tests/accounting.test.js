import test from 'node:test';
import assert from 'node:assert/strict';
import { customerBalanceCents, customerLedger, fromCents, summarizeTransactions, toCents } from '../accounting.js';

test('amount helpers use integer paise and reject invalid values', () => {
  assert.equal(toCents(12.34), 1234);
  assert.equal(fromCents(1234), 12.34);
  assert.throws(() => toCents(0));
  assert.throws(() => toCents(-1));
  assert.throws(() => toCents('abc'));
});

test('customer balance includes posted credit less posted payments only', () => {
  const customer = { id: 'c1', openingBalance: 1000 };
  const transactions = [
    { id: '1', customerId: 'c1', amount: 500, kind: 'credit', status: 'posted' },
    { id: '2', customerId: 'c1', amount: 200, kind: 'payment', status: 'posted' },
    { id: '3', customerId: 'c1', amount: 300, kind: 'credit', status: 'pending' },
    { id: '4', customerId: 'c1', amount: 100, kind: 'credit', status: 'void' },
  ];
  assert.equal(fromCents(customerBalanceCents(customer, transactions)), 1300);
});

test('customer ledger carries balance forward and does not apply pending entries', () => {
  const customer = { id: 'c1', name: 'Asha', openingBalance: 500, createdAt: '2026-01-01T00:00:00.000Z' };
  const transactions = [
    { id: 'credit', customerId: 'c1', amount: 200, kind: 'credit', status: 'posted', createdAt: '2026-01-02T00:00:00.000Z' },
    { id: 'pending', customerId: 'c1', amount: 100, kind: 'payment', status: 'pending', createdAt: '2026-01-03T00:00:00.000Z' },
    { id: 'payment', customerId: 'c1', amount: 50, kind: 'payment', status: 'posted', createdAt: '2026-01-04T00:00:00.000Z' },
  ];
  const ledger = customerLedger(customer, transactions);
  assert.equal(ledger.balance, 650);
  assert.deepEqual(ledger.entries.map((entry) => entry.balance), [500, 700, 700, 650]);
});

test('summary totals distinguish sales, collections, credit and supplier expenses', () => {
  const now = new Date('2026-11-29T10:00:00.000Z');
  const todayIso = '2026-11-29T08:00:00.000Z';
  const transactions = [
    { amount: 850, kind: 'sale', status: 'posted', createdAt: todayIso },
    { amount: 500, kind: 'credit', status: 'posted', createdAt: todayIso },
    { amount: 200, kind: 'payment', status: 'posted', createdAt: todayIso },
    { amount: 100, kind: 'expense', status: 'posted', createdAt: todayIso },
    { amount: 1500, kind: 'supplier_payment', status: 'posted', createdAt: todayIso },
    { amount: 300, kind: 'credit', status: 'pending', createdAt: todayIso },
  ];
  const summary = summarizeTransactions(transactions, now);
  assert.equal(summary.sales, 850);
  assert.equal(summary.creditGiven, 500);
  assert.equal(summary.paymentsReceived, 200);
  assert.equal(summary.expenses, 1600);
  assert.equal(summary.supplierPayments, 1500);
  assert.equal(summary.transactionCount, 5);
});
