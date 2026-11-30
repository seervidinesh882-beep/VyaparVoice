import test from 'node:test';
import assert from 'node:assert/strict';
import { attachVoiceCustomerMatch, mergeCustomerAccounts, resolveCustomerName } from '../customer-matching.js';

const customers = [
  { id: 'r1', name: 'Ramesh Kumar', aliases: [] },
  { id: 'm1', name: 'Mohan', aliases: [] },
];

test('matches a spoken first name to one unique canonical customer', () => {
  const result = resolveCustomerName('Ramesh', customers);
  assert.equal(result.status, 'matched');
  assert.equal(result.customer.id, 'r1');
});

test('prefers exact aliases and preserves canonical customer name', () => {
  const withAlias = [{ id: 'r1', name: 'Ramesh Kumar', aliases: ['Ramesh'] }];
  const result = resolveCustomerName('Ramesh', withAlias);
  assert.equal(result.customer.name, 'Ramesh Kumar');
});

test('rejects ambiguous first-name matches instead of guessing', () => {
  const duplicateNames = [
    { id: 'r1', name: 'Ramesh Kumar' },
    { id: 'r2', name: 'Ramesh Gowda' },
  ];
  const result = resolveCustomerName('Ramesh', duplicateNames);
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.candidates.length, 2);
});

test('does not invent or create a customer for an unmatched voice draft', () => {
  const result = attachVoiceCustomerMatch({
    isBusinessTransaction: true,
    draft: { name: 'Unknown Person', amount: 500, kind: 'credit', status: 'pending', source: 'voice', note: 'Credit' },
    missingFields: [],
    clarificationQuestion: '',
  }, customers);
  assert.equal(result.draft, null);
  assert.equal(result.customerMatch.status, 'unmatched');
});

test('canonicalizes a matched voice draft before it can be saved', () => {
  const result = attachVoiceCustomerMatch({
    isBusinessTransaction: true,
    draft: { name: 'Ramesh', amount: 500, kind: 'credit', status: 'pending', source: 'voice', note: 'Credit' },
    missingFields: [],
    clarificationQuestion: '',
  }, customers);
  assert.equal(result.draft.name, 'Ramesh Kumar');
  assert.equal(result.customerMatch.customerId, 'r1');
});


test('merges duplicate account into canonical customer, moves transactions and stores alias', () => {
  const store = {
    customers: [
      { id: 'r-old', name: 'Ramesh', openingBalance: 0, aliases: [] },
      { id: 'r-main', name: 'Ramesh Kumar', openingBalance: 1950, aliases: [] },
    ],
    transactions: [
      { id: 'tx-voice', customerId: 'r-old', name: 'Ramesh', amount: 500, kind: 'credit', status: 'posted' },
      { id: 'tx-void', customerId: 'r-old', name: 'Ramesh', amount: 100, kind: 'credit', status: 'void' },
    ],
    auditLog: [],
  };
  const merged = mergeCustomerAccounts(store, 'r-old', 'r-main', '2026-11-29T18:00:00.000Z');
  assert.equal(merged.customer.id, 'r-main');
  assert.equal(merged.customer.openingBalance, 1950);
  assert.equal(merged.movedTransactions, 2);
  assert.deepEqual(store.customers.map((item) => item.id), ['r-main']);
  assert.equal(store.transactions[0].customerId, 'r-main');
  assert.equal(store.transactions[0].name, 'Ramesh Kumar');
  assert.equal(store.transactions[1].status, 'void', 'voided audit entry is retained');
  assert.ok(store.customers[0].aliases.includes('Ramesh'));
  assert.equal(resolveCustomerName('Ramesh', store.customers).customer.id, 'r-main');
  assert.equal(store.auditLog[0].action, 'customer_merged');
});
