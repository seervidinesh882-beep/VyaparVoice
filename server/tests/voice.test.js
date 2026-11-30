import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeExtraction, isSarvamConfigured, interpretWithSarvam } from '../voice.js';

test('normalizes a Hindi/Hinglish customer credit into a pending draft', () => {
  const result = normalizeExtraction({
    is_business_transaction: true,
    kind: 'credit',
    account_name: 'Ramesh Kumar',
    amount: 500,
    description: 'Groceries on credit',
    confidence: 0.94,
    missing_fields: [],
    clarification_question: '',
  }, 'Ramesh ka 500 udhaar likh do');
  assert.equal(result.isBusinessTransaction, true);
  assert.equal(result.draft.kind, 'credit');
  assert.equal(result.draft.name, 'Ramesh Kumar');
  assert.equal(result.draft.amount, 500);
  assert.equal(result.draft.status, 'pending');
  assert.equal(result.draft.source, 'voice');
  assert.equal(result.confidence, 0.94);
});

test('normalizes a customer payment as a payment, not a credit', () => {
  const result = normalizeExtraction({
    is_business_transaction: true,
    kind: 'payment',
    account_name: 'Mohan',
    amount: 200,
    description: 'Payment received',
    confidence: 0.9,
    missing_fields: [],
    clarification_question: '',
  }, 'Mohan ne 200 de diye');
  assert.equal(result.draft.kind, 'payment');
  assert.equal(result.draft.name, 'Mohan');
});

test('does not create a draft when the amount or required account name is missing', () => {
  const missingAmount = normalizeExtraction({
    is_business_transaction: true, kind: 'credit', account_name: 'Ramesh Kumar', amount: null,
    description: 'Credit given', confidence: 0.65, missing_fields: ['amount'], clarification_question: 'How much?',
  }, 'Ramesh ko udhaar diya');
  assert.equal(missingAmount.draft, null);
  assert.ok(missingAmount.missingFields.includes('amount'));

  const missingName = normalizeExtraction({
    is_business_transaction: true, kind: 'supplier_payment', account_name: null, amount: 1500,
    description: 'Supplier payment', confidence: 0.72, missing_fields: ['account_name'], clarification_question: 'Which supplier?',
  }, 'Supplier ko 1500 diye');
  assert.equal(missingName.draft, null);
  assert.ok(missingName.missingFields.includes('account_name'));
});

test('does not turn unrelated conversation into an accounting entry', () => {
  const result = normalizeExtraction({
    is_business_transaction: false, kind: 'unknown', account_name: null, amount: null,
    description: '', confidence: 0.98, missing_fields: [], clarification_question: 'No shop transaction found.',
  }, 'What is the weather today?');
  assert.equal(result.draft, null);
  assert.equal(result.isBusinessTransaction, false);
});

test('rejects live interpretation until a Sarvam key is configured', async () => {
  const original = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  try {
    assert.equal(isSarvamConfigured(), false);
    await assert.rejects(() => interpretWithSarvam('Mohan ne 200 de diye'), (error) => error.code === 'AI_NOT_CONFIGURED' && error.status === 503);
  } finally {
    if (original === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = original;
  }
});
