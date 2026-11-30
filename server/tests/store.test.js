import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'vyaparvoice-store-'));
process.env.VV_DATA_DIR = temporaryDirectory;
const store = await import('../store.js');
const { customerBalanceCents, fromCents } = await import('../accounting.js');

test('local store seeds coherent demo ledger and persists changes', async () => {
  try {
    const initial = await store.readData();
    assert.equal(initial.customers.length, 5);
    assert.equal(initial.transactions.length, 5);
    const customer = initial.customers.find((item) => item.id === 'cust-ramesh');
    assert.equal(customer.openingBalance, 1950);
    const openingAndPostedBalances = initial.customers.reduce((sum, item) => sum + Math.max(0, customerBalanceCents(item, initial.transactions)), 0);
    assert.equal(fromCents(openingAndPostedBalances), 5130, 'sample customer balances should not double-count posted credits and payments');

    await store.updateData((data) => {
      data.customers.push({ id: 'cust-test', name: 'Test Customer', phone: '', openingBalance: 0, createdAt: new Date().toISOString() });
      return true;
    });
    const reread = await store.readData();
    assert.ok(reread.customers.some((item) => item.id === 'cust-test'));
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test('demo reset restores sample customer and transaction counts', async () => {
  const result = await store.resetDemoData();
  assert.equal(result.customers.length, 5);
  assert.equal(result.transactions.length, 5);
});
